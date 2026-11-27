import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service';

const VALID_STATUSES = ['to_review', 'saved', 'drafted', 'applied', 'interview', 'rejected', 'offer', 'archived'];
const parseJson = (value: unknown) => { if (!value) return null; try { return typeof value === 'string' ? JSON.parse(value) : value; } catch { return null; } };
const serializeJson = (value: unknown) => value == null ? null : typeof value === 'string' ? value : JSON.stringify(value);
const mapRow = (r: any) => ({
  id: r.id,
  jobId: r.job_id,
  profileId: r.target_profile_id,
  status: r.status,
  appliedAt: r.applied_at,
  followUpAt: r.follow_up_at,
  notes: r.notes,
  coverLetter: r.cover_letter,
  cvRecommendations: r.cv_recommendations,
  applicationAnalysis: parseJson(r.application_analysis),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  job: { id: r.job_id, title: r.title, company: r.company, sourceUrl: r.source_url, locationText: r.location_text, publishedAt: r.published_at, sourceName: r.source_name },
  profileLabel: r.profile_label,
});

@Injectable()
export class ApplicationsService {
  constructor(private readonly database: DatabaseService) {}

  list(profileId?: string) {
    const query = `SELECT a.*, j.title, j.company, j.source_url, j.location_text, j.published_at, j.source_name, p.label AS profile_label
      FROM applications a JOIN job_offers j ON j.id = a.job_id JOIN target_profiles p ON p.id = a.target_profile_id
      ${profileId ? 'WHERE a.target_profile_id = ?' : ''} ORDER BY a.updated_at DESC`;
    const rows = (profileId ? this.database.db.prepare(query).all(profileId) : this.database.db.prepare(query).all()) as any[];
    return rows.map(mapRow);
  }

  upsert(input: any) {
    if (!input?.jobId || !input?.profileId) throw new BadRequestException('jobId et profileId sont obligatoires.');
    const status = input.status || 'to_review';
    if (!VALID_STATUSES.includes(status)) throw new BadRequestException(`Statut inconnu. Valeurs possibles : ${VALID_STATUSES.join(', ')}.`);
    const job = this.database.db.prepare('SELECT id FROM job_offers WHERE id = ?').get(input.jobId);
    const profile = this.database.db.prepare('SELECT id FROM target_profiles WHERE id = ?').get(input.profileId);
    if (!job || !profile) throw new NotFoundException('Offre ou profil de recherche introuvable.');
    const id = randomUUID();
    this.database.db.prepare(`
      INSERT INTO applications (id, job_id, target_profile_id, status, applied_at, follow_up_at, notes, cover_letter, cv_recommendations, application_analysis, updated_at)
      VALUES (@id, @jobId, @profileId, @status, @appliedAt, @followUpAt, @notes, @coverLetter, @cvRecommendations, @applicationAnalysis, CURRENT_TIMESTAMP)
      ON CONFLICT(job_id, target_profile_id) DO UPDATE SET
        status = excluded.status,
        applied_at = COALESCE(excluded.applied_at, applications.applied_at),
        follow_up_at = excluded.follow_up_at,
        notes = COALESCE(excluded.notes, applications.notes),
        cover_letter = COALESCE(excluded.cover_letter, applications.cover_letter),
        cv_recommendations = COALESCE(excluded.cv_recommendations, applications.cv_recommendations),
        application_analysis = COALESCE(excluded.application_analysis, applications.application_analysis),
        updated_at = CURRENT_TIMESTAMP
    `).run({
      id, jobId: input.jobId, profileId: input.profileId, status,
      appliedAt: input.appliedAt || (status === 'applied' ? new Date().toISOString().slice(0, 10) : null),
      followUpAt: input.followUpAt || null, notes: input.notes ?? null,
      coverLetter: input.coverLetter ?? null, cvRecommendations: input.cvRecommendations ?? null,
      applicationAnalysis: serializeJson(input.applicationAnalysis),
    });
    const row = this.database.db.prepare('SELECT id FROM applications WHERE job_id = ? AND target_profile_id = ?').get(input.jobId, input.profileId) as any;
    return this.getOne(row.id);
  }

  update(id: string, input: any) {
    const current = this.database.db.prepare('SELECT * FROM applications WHERE id = ?').get(id) as any;
    if (!current) throw new NotFoundException('Candidature introuvable.');
    if (input.status && !VALID_STATUSES.includes(input.status)) throw new BadRequestException(`Statut inconnu. Valeurs possibles : ${VALID_STATUSES.join(', ')}.`);
    const status = input.status ?? current.status;
    const appliedAt = input.appliedAt ?? (status === 'applied' && !current.applied_at ? new Date().toISOString().slice(0, 10) : current.applied_at);
    this.database.db.prepare(`UPDATE applications SET status = ?, applied_at = ?, follow_up_at = ?, notes = ?, cover_letter = ?, cv_recommendations = ?, application_analysis = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`)
      .run(status, appliedAt, input.followUpAt ?? current.follow_up_at, input.notes ?? current.notes, input.coverLetter ?? current.cover_letter, input.cvRecommendations ?? current.cv_recommendations, input.applicationAnalysis === undefined ? current.application_analysis : serializeJson(input.applicationAnalysis), id);
    return this.getOne(id);
  }

  getOne(id: string) {
    const row = this.database.db.prepare(`SELECT a.*, j.title, j.company, j.source_url, j.location_text, j.published_at, j.source_name, p.label AS profile_label
      FROM applications a JOIN job_offers j ON j.id = a.job_id JOIN target_profiles p ON p.id = a.target_profile_id WHERE a.id = ?`).get(id) as any;
    if (!row) throw new NotFoundException('Candidature introuvable.');
    return mapRow(row);
  }

  remove(id: string) {
    const result = this.database.db.prepare('DELETE FROM applications WHERE id = ?').run(id);
    if (!result.changes) throw new NotFoundException('Candidature introuvable.');
    return { deleted: true, id };
  }
}
