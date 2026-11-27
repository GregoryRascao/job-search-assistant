import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service';
import { ProfileService } from '../profile/profile.service';
import { scoreJob } from './scoring';
import { buildApplicationDossier } from './application-analysis';
import { CreateJobDto } from './jobs.dto';

const ALLOWED_PROFILE_IDS = ['nodejs-backend-medior', 'fullstack-medior', 'java-junior-internship'];
const normalizeUrl = (value: string) => {
  try {
    const u = new URL(value.trim());
    u.hash = '';
    // Remove common tracking query parameters while preserving other query fields.
    for (const key of [...u.searchParams.keys()]) if (/^(utm_.+|ref|source|trk|trackingid)$/i.test(key)) u.searchParams.delete(key);
    u.searchParams.sort();
    return u.toString().replace(/\/$/, '');
  } catch { throw new BadRequestException('L’URL de l’offre est invalide.'); }
};
const mapJob = (row: any) => ({
  id: row.id,
  sourceName: row.source_name,
  sourceOfferId: row.source_offer_id,
  sourceUrl: row.source_url,
  canonicalUrl: row.canonical_url,
  title: row.title,
  company: row.company,
  locationText: row.location_text,
  country: row.country,
  workMode: row.work_mode,
  employmentType: row.employment_type,
  seniority: row.seniority,
  description: row.description,
  publishedAt: row.published_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

@Injectable()
export class JobsService {
  constructor(private readonly database: DatabaseService, private readonly profiles: ProfileService) {}

  private getTarget(profileId: string) {
    if (!ALLOWED_PROFILE_IDS.includes(profileId)) throw new BadRequestException('Profil de recherche inconnu.');
    const row = this.database.db.prepare('SELECT * FROM target_profiles WHERE id = ? AND active = 1').get(profileId) as any;
    if (!row) throw new NotFoundException('Profil de recherche introuvable.');
    return JSON.parse(row.profile_json);
  }

  list(options: { q?: string; profileId?: string; priority?: string } = {}) {
    const profileId = options.profileId || 'nodejs-backend-medior';
    const target = this.getTarget(profileId);
    const profile = this.profiles.getProfile();
    let rows = this.database.db.prepare('SELECT * FROM job_offers ORDER BY COALESCE(published_at, created_at) DESC, created_at DESC').all() as any[];
    if (options.q?.trim()) {
      const q = options.q.toLocaleLowerCase('fr-BE').trim();
      rows = rows.filter(row => `${row.title} ${row.company || ''} ${row.location_text || ''} ${row.description || ''}`.toLocaleLowerCase('fr-BE').includes(q));
    }
    const enriched = rows.map(row => {
      const score = scoreJob(row, target, profile);
      const application = this.database.db.prepare('SELECT id, status, updated_at FROM applications WHERE job_id = ? AND target_profile_id = ?').get(row.id, profileId) as any;
      return { ...mapJob(row), match: score, application: application ? { id: application.id, status: application.status, updatedAt: application.updated_at } : null, profileId };
    });
    if (options.priority === 'high') return enriched.filter(x => x.match.priority === 'high');
    return enriched.sort((a, b) => b.match.score - a.match.score || b.match.confidence - a.match.confidence);
  }

  getById(id: string) {
    const row = this.database.db.prepare('SELECT * FROM job_offers WHERE id = ?').get(id) as any;
    if (!row) throw new NotFoundException('Offre introuvable.');
    return mapJob(row);
  }

  create(input: CreateJobDto) {
    const url = normalizeUrl(input.canonicalUrl || input.sourceUrl);
    const existing = this.database.db.prepare('SELECT * FROM job_offers WHERE canonical_url = ?').get(url) as any;
    if (existing) return { ...mapJob(existing), duplicate: true };
    const id = randomUUID();
    this.database.db.prepare(`
      INSERT INTO job_offers (id, source_name, source_offer_id, source_url, canonical_url, title, company, location_text, country, work_mode, employment_type, seniority, description, published_at)
      VALUES (@id, @sourceName, @sourceOfferId, @sourceUrl, @canonicalUrl, @title, @company, @locationText, @country, @workMode, @employmentType, @seniority, @description, @publishedAt)
    `).run({
      id,
      sourceName: input.sourceName?.trim() || 'manual',
      sourceOfferId: input.sourceOfferId || null,
      sourceUrl: input.sourceUrl.trim(),
      canonicalUrl: url,
      title: input.title.trim(),
      company: input.company?.trim() || null,
      locationText: input.locationText?.trim() || null,
      country: input.country?.trim() || 'Belgique',
      workMode: input.workMode || 'unknown',
      employmentType: input.employmentType || 'unknown',
      seniority: input.seniority || 'unknown',
      description: input.description?.trim() || '',
      publishedAt: input.publishedAt?.trim() || null,
    });
    return { ...this.getById(id), duplicate: false };
  }

  importMany(inputs: CreateJobDto[]) {
    const results = inputs.map(input => this.create(input));
    return { received: inputs.length, added: results.filter(x => !x.duplicate).length, duplicates: results.filter(x => x.duplicate).length, results };
  }

  delete(id: string) {
    const result = this.database.db.prepare('DELETE FROM job_offers WHERE id = ?').run(id);
    if (!result.changes) throw new NotFoundException('Offre introuvable.');
    return { deleted: true, id };
  }

  prepareDraft(jobId: string, profileId: string) {
    const row = this.database.db.prepare('SELECT * FROM job_offers WHERE id = ?').get(jobId) as any;
    if (!row) throw new NotFoundException('Offre introuvable.');
    const job = mapJob(row);
    const target = this.getTarget(profileId);
    const profile = this.profiles.getProfile();
    const match = scoreJob(row, target, profile);
    const dossier = buildApplicationDossier(job, target, profile, match);
    const existing = this.database.db.prepare('SELECT id FROM applications WHERE job_id = ? AND target_profile_id = ?').get(jobId, profileId) as any;
    const applicationId = existing?.id || randomUUID();
    const applicationAnalysisJson = JSON.stringify(dossier.analysis);

    this.database.db.prepare(`
      INSERT INTO applications (id, job_id, target_profile_id, status, cover_letter, cv_recommendations, application_analysis, updated_at)
      VALUES (?, ?, ?, 'drafted', ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(job_id, target_profile_id) DO UPDATE SET
        status = CASE WHEN applications.status IN ('applied','interview','offer') THEN applications.status ELSE 'drafted' END,
        cover_letter = excluded.cover_letter,
        cv_recommendations = excluded.cv_recommendations,
        application_analysis = excluded.application_analysis,
        updated_at = CURRENT_TIMESTAMP
    `).run(applicationId, jobId, profileId, dossier.coverLetter, dossier.cvRecommendations, applicationAnalysisJson);
    const saved = this.database.db.prepare('SELECT id, status FROM applications WHERE job_id = ? AND target_profile_id = ?').get(jobId, profileId) as any;
    return {
      applicationId: saved.id,
      status: saved.status,
      job,
      profileId,
      coverLetter: dossier.coverLetter,
      cvRecommendations: dossier.cvRecommendations,
      applicationAnalysis: dossier.analysis,
      generatedBy: 'local-rules',
      requiresHumanReview: true,
    };
  }
}
