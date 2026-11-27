import { BadRequestException, ConflictException, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service';
import { JobsService } from './jobs.service';
import { JobForemService } from './job-forem.service';
import { CreateSavedSearchDto, UpdateSavedSearchDto } from './saved-searches.dto';

const ALLOWED_PROFILE_IDS = ['nodejs-backend-medior', 'fullstack-medior', 'java-junior-internship'];
const ALLOWED_AREAS = ['brussels', 'wallonia', 'belgium'];
const ALLOWED_INTERVAL_HOURS = [6, 12, 24, 48, 72];
const MAX_STORED_RESULTS = 150;
const TIMER_INTERVAL_MS = 60_000;
const FIRST_RUN_GRACE_MS = 5 * 60_000;

export function calculateNextRunAt(intervalHours: number, from = new Date()): string {
  return new Date(from.getTime() + intervalHours * 60 * 60 * 1000).toISOString();
}

export function isSavedSearchDue(enabled: boolean | number, nextRunAt: string | null | undefined, now = new Date()): boolean {
  if (!Boolean(enabled)) return false;
  if (!nextRunAt) return true;
  const next = Date.parse(nextRunAt);
  return Number.isFinite(next) && next <= now.getTime();
}

function toPublicSearch(row: any) {
  return {
    id: row.id,
    name: row.name,
    query: row.query || '',
    area: row.area,
    profileIds: safeJsonArray(row.profile_ids_json),
    intervalHours: Number(row.interval_hours) || 24,
    enabled: Boolean(row.enabled),
    lastRunAt: row.last_run_at || null,
    nextRunAt: row.next_run_at || null,
    lastTotalCount: Number(row.last_total_count) || 0,
    lastNewCount: Number(row.last_new_count) || 0,
    unreviewedCount: Number(row.unreviewed_count) || 0,
    lastError: row.last_error || null,
    latestRunStatus: row.latest_run_status || null,
    latestRunError: row.latest_run_error || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}



export type SavedSearchDigestMeta = {
  lastRefreshAt?: string | null;
  nextRefreshAt?: string | null;
  enabledSearchCount?: number;
  overdueSearchCount?: number;
};

/** Build a compact cross-search digest, deduplicated by canonical URL. */
export function buildSavedSearchDigest(rows: any[], meta: SavedSearchDigestMeta = {}, now = new Date()) {
  const distinct = new Map<string, any>();
  for (const row of rows || []) {
    let source: any = {};
    try { source = JSON.parse(String(row.item_json || '{}')); } catch { source = {}; }
    const canonicalUrl = String(row.canonical_url || source.canonicalUrl || row.source_url || source.sourceUrl || '').trim();
    if (!canonicalUrl) continue;
    const scoreValue = source.relevanceScore ?? row.relevance_score;
    const score = scoreValue === null || scoreValue === undefined || scoreValue === '' || !Number.isFinite(Number(scoreValue))
      ? null : Math.max(0, Math.min(100, Math.round(Number(scoreValue))));
    const searchRef = { id: String(row.saved_search_id || ''), name: String(row.search_name || 'Recherche enregistrée') };
    const item = {
      id: String(row.id || canonicalUrl),
      canonicalUrl,
      sourceUrl: String(row.source_url || source.sourceUrl || canonicalUrl),
      title: String(row.title || source.title || 'Offre sans intitulé'),
      company: row.company || source.company || null,
      locationText: row.location_text || source.locationText || null,
      publishedAt: row.published_at || source.publishedAt || null,
      firstSeenAt: row.first_seen_at || null,
      relevanceScore: score,
      matchedProfileLabel: source.matchedProfileLabel || null,
      profileMatches: Array.isArray(source.profileMatches) ? source.profileMatches : [],
      descriptionQuality: source.descriptionQuality || 'unknown',
      searches: [searchRef],
    };
    const previous = distinct.get(canonicalUrl);
    if (!previous) {
      distinct.set(canonicalUrl, item);
      continue;
    }
    if (!previous.searches.some((entry: any) => entry.id === searchRef.id)) previous.searches.push(searchRef);
    const previousTime = Date.parse(previous.firstSeenAt || '') || 0;
    const currentTime = Date.parse(item.firstSeenAt || '') || 0;
    if (item.relevanceScore !== null && (previous.relevanceScore === null || item.relevanceScore > previous.relevanceScore)) {
      const searches = previous.searches;
      distinct.set(canonicalUrl, { ...item, firstSeenAt: previous.firstSeenAt || item.firstSeenAt, searches });
    } else if (currentTime && (!previousTime || currentTime < previousTime)) {
      previous.firstSeenAt = item.firstSeenAt;
    }
  }

  const allItems = [...distinct.values()].sort((a, b) => {
    const scoreA = a.relevanceScore === null ? -1 : a.relevanceScore;
    const scoreB = b.relevanceScore === null ? -1 : b.relevanceScore;
    if (scoreA !== scoreB) return scoreB - scoreA;
    return (Date.parse(b.firstSeenAt || '') || 0) - (Date.parse(a.firstSeenAt || '') || 0);
  });
  const priorityCounts = { high: 0, medium: 0, low: 0, unknown: 0 };
  for (const item of allItems) {
    if (item.relevanceScore === null) priorityCounts.unknown++;
    else if (item.relevanceScore >= 65) priorityCounts.high++;
    else if (item.relevanceScore >= 40) priorityCounts.medium++;
    else priorityCounts.low++;
  }
  const relevantCount = priorityCounts.high + priorityCounts.medium;
  const notificationIds = allItems
    .filter(item => item.relevanceScore !== null && item.relevanceScore >= 40)
    .map(item => item.canonicalUrl)
    .sort();
  const notificationKey = notificationIds.length
    ? createHash('sha256').update(notificationIds.join('\n')).digest('hex')
    : '';

  return {
    generatedAt: now.toISOString(),
    totalNew: allItems.length,
    relevantNewCount: relevantCount,
    priorityCounts,
    searchCount: new Set(allItems.flatMap(item => item.searches.map((search: any) => search.id))).size,
    enabledSearchCount: Number(meta.enabledSearchCount) || 0,
    overdueSearchCount: Number(meta.overdueSearchCount) || 0,
    lastRefreshAt: meta.lastRefreshAt || null,
    nextRefreshAt: meta.nextRefreshAt || null,
    notificationEligibleCount: relevantCount,
    notificationKey,
    items: allItems.slice(0, 12),
  };
}

function safeJsonArray(value: unknown): string[] {
  try {
    const parsed = JSON.parse(String(value || '[]'));
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch { return []; }
}

function canonicalKey(value: string): string {
  try {
    const url = new URL(value.trim());
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) if (/^(utm_.+|ref|source|trk|trackingid)$/i.test(key)) url.searchParams.delete(key);
    url.searchParams.sort();
    return url.toString().replace(/\/$/, '');
  } catch { return value.trim().replace(/\/$/, ''); }
}

@Injectable()
export class SavedSearchesService implements OnModuleInit, OnModuleDestroy {
  private scheduler?: NodeJS.Timeout;
  private startupTimer?: NodeJS.Timeout;
  private readonly inFlight = new Set<string>();

  constructor(private readonly database: DatabaseService, private readonly forem: JobForemService, private readonly jobs: JobsService) {}

  onModuleInit() {
    // Searches are refreshed only while the local API is running. Due searches are checked
    // shortly after startup to catch up after the computer was off.
    this.startupTimer = setTimeout(() => { void this.runDueSearches(); }, 10_000);
    this.startupTimer.unref?.();
    this.scheduler = setInterval(() => { void this.runDueSearches(); }, TIMER_INTERVAL_MS);
    this.scheduler.unref?.();
  }

  onModuleDestroy() {
    if (this.startupTimer) clearTimeout(this.startupTimer);
    if (this.scheduler) clearInterval(this.scheduler);
  }

  private getSearchRow(id: string): any {
    const row = this.database.db.prepare('SELECT * FROM saved_searches WHERE id = ?').get(id) as any;
    if (!row) throw new NotFoundException('Recherche enregistrée introuvable.');
    return row;
  }

  private getSearchListRow(id: string): any {
    return this.database.db.prepare(`
      SELECT s.*,
        (SELECT COUNT(*) FROM saved_search_results r WHERE r.saved_search_id = s.id AND r.unreviewed = 1 AND NOT EXISTS (SELECT 1 FROM job_offers j WHERE j.canonical_url = r.canonical_url OR j.source_url = r.source_url)) AS unreviewed_count,
        (SELECT status FROM saved_search_runs h WHERE h.saved_search_id = s.id ORDER BY h.started_at DESC LIMIT 1) AS latest_run_status,
        (SELECT error FROM saved_search_runs h WHERE h.saved_search_id = s.id ORDER BY h.started_at DESC LIMIT 1) AS latest_run_error
      FROM saved_searches s WHERE s.id = ?
    `).get(id) as any;
  }

  list() {
    const rows = this.database.db.prepare(`
      SELECT s.*,
        (SELECT COUNT(*) FROM saved_search_results r WHERE r.saved_search_id = s.id AND r.unreviewed = 1 AND NOT EXISTS (SELECT 1 FROM job_offers j WHERE j.canonical_url = r.canonical_url OR j.source_url = r.source_url)) AS unreviewed_count,
        (SELECT status FROM saved_search_runs h WHERE h.saved_search_id = s.id ORDER BY h.started_at DESC LIMIT 1) AS latest_run_status,
        (SELECT error FROM saved_search_runs h WHERE h.saved_search_id = s.id ORDER BY h.started_at DESC LIMIT 1) AS latest_run_error
      FROM saved_searches s ORDER BY s.enabled DESC, COALESCE(s.next_run_at, s.created_at) ASC
    `).all() as any[];
    return rows.map(toPublicSearch);
  }

  create(input: CreateSavedSearchDto) {
    const name = String(input.name || '').trim();
    if (!name) throw new BadRequestException('Donne un nom à cette recherche.');
    if (name.length > 120) throw new BadRequestException('Le nom de la recherche est limité à 120 caractères.');
    const query = String(input.query || '').trim();
    if (query.length > 160) throw new BadRequestException('Les mots-clés sont limités à 160 caractères.');
    if (!ALLOWED_AREAS.includes(input.area)) throw new BadRequestException('Zone de recherche inconnue.');
    const profileIds = [...new Set(input.profileIds || [])];
    if (!profileIds.length || profileIds.length > 3 || profileIds.some(id => !ALLOWED_PROFILE_IDS.includes(id))) throw new BadRequestException('Sélectionne au moins un profil CareerPilot valide.');
    const intervalHours = Number(input.intervalHours);
    if (!ALLOWED_INTERVAL_HOURS.includes(intervalHours)) throw new BadRequestException('La fréquence doit être de 6, 12, 24, 48 ou 72 heures.');
    const id = randomUUID();
    const now = new Date();
    const firstDue = new Date(now.getTime() + FIRST_RUN_GRACE_MS).toISOString();
    this.database.db.prepare(`
      INSERT INTO saved_searches (id, name, query, area, profile_ids_json, interval_hours, enabled, next_run_at)
      VALUES (@id, @name, @query, @area, @profileIds, @intervalHours, @enabled, @nextRunAt)
    `).run({ id, name, query, area: input.area, profileIds: JSON.stringify(profileIds), intervalHours, enabled: input.enabled === false ? 0 : 1, nextRunAt: firstDue });
    return toPublicSearch(this.getSearchListRow(id));
  }

  update(id: string, input: UpdateSavedSearchDto) {
    const row = this.getSearchRow(id);
    const name = input.name === undefined ? row.name : String(input.name).trim();
    const query = input.query === undefined ? row.query : String(input.query).trim();
    const area = input.area === undefined ? row.area : input.area;
    const profileIds = input.profileIds === undefined ? safeJsonArray(row.profile_ids_json) : [...new Set(input.profileIds)];
    const intervalHours = input.intervalHours === undefined ? Number(row.interval_hours) : Number(input.intervalHours);
    const enabled = input.enabled === undefined ? Number(row.enabled) : Number(input.enabled);
    if (!name || name.length > 120) throw new BadRequestException('Le nom doit contenir entre 1 et 120 caractères.');
    if (query.length > 160) throw new BadRequestException('Les mots-clés sont limités à 160 caractères.');
    if (!ALLOWED_AREAS.includes(area)) throw new BadRequestException('Zone de recherche inconnue.');
    if (!profileIds.length || profileIds.length > 3 || profileIds.some((value: string) => !ALLOWED_PROFILE_IDS.includes(value))) throw new BadRequestException('Sélectionne au moins un profil CareerPilot valide.');
    if (!ALLOWED_INTERVAL_HOURS.includes(intervalHours)) throw new BadRequestException('La fréquence doit être de 6, 12, 24, 48 ou 72 heures.');
    let nextRunAt = row.next_run_at;
    if (input.enabled === true && !Boolean(row.enabled)) nextRunAt = new Date(Date.now() + 30_000).toISOString();
    if (input.intervalHours !== undefined) nextRunAt = calculateNextRunAt(intervalHours);
    this.database.db.prepare(`
      UPDATE saved_searches SET name = @name, query = @query, area = @area, profile_ids_json = @profileIds,
        interval_hours = @intervalHours, enabled = @enabled, next_run_at = @nextRunAt,
        updated_at = CURRENT_TIMESTAMP WHERE id = @id
    `).run({ id, name, query, area, profileIds: JSON.stringify(profileIds), intervalHours, enabled, nextRunAt });
    return toPublicSearch(this.getSearchListRow(id));
  }

  remove(id: string) {
    this.getSearchRow(id);
    if (this.inFlight.has(id)) throw new ConflictException('Attends la fin de l’actualisation avant de supprimer cette recherche.');
    this.database.db.prepare('DELETE FROM saved_searches WHERE id = ?').run(id);
    return { deleted: true, id };
  }

  async runNow(id: string) {
    return this.runSearch(id, false);
  }

  private async runSearch(id: string, schedulerTriggered: boolean) {
    const search = this.getSearchRow(id);
    if (this.inFlight.has(id)) throw new ConflictException('Cette recherche est déjà en cours.');
    this.inFlight.add(id);
    const runId = randomUUID();
    const startedAt = new Date().toISOString();
    this.database.db.prepare(`INSERT INTO saved_search_runs (id, saved_search_id, status, started_at) VALUES (?, ?, 'running', ?)`)
      .run(runId, id, startedAt);
    try {
      const result = await this.forem.search({
        query: search.query || '',
        area: search.area,
        limit: 80,
        profileIds: safeJsonArray(search.profile_ids_json),
      });
      const finishedAt = new Date().toISOString();
      let newCount = 0;
      let addedToTracking = 0;
      const totalCount = Array.isArray(result.items) ? result.items.length : 0;
      const tx = this.database.db.transaction(() => {
        const findExisting = this.database.db.prepare('SELECT id, unreviewed FROM saved_search_results WHERE saved_search_id = ? AND canonical_url = ?');
        const insert = this.database.db.prepare(`
          INSERT INTO saved_search_results (id, saved_search_id, source_url, canonical_url, title, company, location_text, published_at, relevance_score, unreviewed, item_json, first_seen_at, last_seen_at, last_seen_run_id)
          VALUES (@id, @savedSearchId, @sourceUrl, @canonicalUrl, @title, @company, @locationText, @publishedAt, @relevanceScore, @unreviewed, @itemJson, @firstSeenAt, @lastSeenAt, @runId)
        `);
        const update = this.database.db.prepare(`
          UPDATE saved_search_results SET source_url=@sourceUrl, title=@title, company=@company, location_text=@locationText,
            published_at=@publishedAt, relevance_score=@relevanceScore, item_json=@itemJson, last_seen_at=@lastSeenAt,
            last_seen_run_id=@runId, unreviewed=CASE WHEN @alreadyImported = 1 THEN 0 ELSE unreviewed END
          WHERE id=@id
        `);
        for (const item of result.items || []) {
          if (!item?.sourceUrl || !item?.title) continue;
          const sourceUrl = String(item.sourceUrl);
          const canonicalUrl = canonicalKey(String(item.canonicalUrl || sourceUrl));
          const existing = findExisting.get(id, canonicalUrl) as any;
          const alreadyImported = Boolean(item.alreadyImported);
          const rowValues = {
            savedSearchId: id,
            sourceUrl,
            canonicalUrl,
            title: String(item.title).slice(0, 250),
            company: item.company ? String(item.company).slice(0, 250) : null,
            locationText: item.locationText ? String(item.locationText).slice(0, 250) : null,
            publishedAt: item.publishedAt ? String(item.publishedAt).slice(0, 80) : null,
            relevanceScore: Number.isFinite(Number(item.relevanceScore)) ? Math.max(0, Math.min(100, Math.round(Number(item.relevanceScore)))) : null,
            itemJson: JSON.stringify(item),
            lastSeenAt: finishedAt,
            runId,
          };
          if (existing) {
            update.run({
              sourceUrl: rowValues.sourceUrl,
              title: rowValues.title,
              company: rowValues.company,
              locationText: rowValues.locationText,
              publishedAt: rowValues.publishedAt,
              relevanceScore: rowValues.relevanceScore,
              itemJson: rowValues.itemJson,
              lastSeenAt: rowValues.lastSeenAt,
              runId: rowValues.runId,
              id: existing.id,
              alreadyImported: alreadyImported ? 1 : 0,
            });
          } else {
            const resultId = randomUUID();
            const isNew = !alreadyImported;
            insert.run({ ...rowValues, id: resultId, firstSeenAt: finishedAt, unreviewed: isNew ? 1 : 0 });
            addedToTracking++;
            if (isNew) newCount++;
          }
        }
        this.database.db.prepare(`
          UPDATE saved_search_runs SET status='success', total_count=?, new_count=?, finished_at=?, summary_json=?, error=NULL WHERE id=?
        `).run(totalCount, newCount, finishedAt, JSON.stringify({ warnings: result.warnings || [], profileSearches: result.profileSearches || [] }), runId);
        const intervalHours = Number(search.interval_hours) || 24;
        this.database.db.prepare(`
          UPDATE saved_searches SET last_run_at=?, next_run_at=?, last_total_count=?, last_new_count=?, last_error=NULL, updated_at=CURRENT_TIMESTAMP WHERE id=?
        `).run(finishedAt, calculateNextRunAt(intervalHours, new Date(finishedAt)), totalCount, newCount, id);
      });
      tx();
      const summary = {
        savedSearchId: id,
        runId,
        status: 'success',
        totalCount,
        newCount,
        trackedCount: addedToTracking,
        finishedAt,
        scheduled: schedulerTriggered,
        warnings: result.warnings || [],
      };
      return { ...summary, search: toPublicSearch(this.getSearchListRow(id)) };
    } catch (error: any) {
      const finishedAt = new Date().toISOString();
      const message = String(error?.message || 'La recherche enregistrée a échoué.').slice(0, 1000);
      this.database.db.prepare(`UPDATE saved_search_runs SET status='error', finished_at=?, error=? WHERE id=?`).run(finishedAt, message, runId);
      this.database.db.prepare(`UPDATE saved_searches SET last_run_at=?, next_run_at=?, last_error=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`)
        .run(finishedAt, calculateNextRunAt(Number(search.interval_hours) || 24, new Date(finishedAt)), message, id);
      if (schedulerTriggered) return { savedSearchId: id, runId, status: 'error', totalCount: 0, newCount: 0, error: message, finishedAt };
      throw error;
    } finally {
      this.inFlight.delete(id);
    }
  }

  async runDueSearches() {
    const now = new Date();
    const rows = this.database.db.prepare('SELECT id, enabled, next_run_at FROM saved_searches WHERE enabled = 1 ORDER BY next_run_at ASC LIMIT 20').all() as any[];
    for (const row of rows) {
      if (!isSavedSearchDue(row.enabled, row.next_run_at, now)) continue;
      try { await this.runSearch(row.id, true); } catch { /* The run record captures the error; the scheduler continues. */ }
    }
  }


  digest() {
    const now = new Date();
    const rows = this.database.db.prepare(`
      SELECT r.id, r.saved_search_id, r.source_url, r.canonical_url, r.title, r.company,
        r.location_text, r.published_at, r.relevance_score, r.item_json, r.first_seen_at,
        s.name AS search_name
      FROM saved_search_results r
      JOIN saved_searches s ON s.id = r.saved_search_id
      WHERE r.unreviewed = 1
        AND NOT EXISTS (
          SELECT 1 FROM job_offers j
          WHERE j.canonical_url = r.canonical_url OR j.source_url = r.source_url
        )
      ORDER BY r.first_seen_at DESC
    `).all() as any[];
    const meta = this.database.db.prepare(`
      SELECT MAX(last_run_at) AS last_refresh_at,
        MIN(CASE WHEN enabled = 1 THEN next_run_at END) AS next_refresh_at,
        SUM(CASE WHEN enabled = 1 THEN 1 ELSE 0 END) AS enabled_search_count,
        SUM(CASE WHEN enabled = 1 AND next_run_at IS NOT NULL AND next_run_at <= ? THEN 1 ELSE 0 END) AS overdue_search_count
      FROM saved_searches
    `).get(now.toISOString()) as any;
    return buildSavedSearchDigest(rows, {
      lastRefreshAt: meta?.last_refresh_at || null,
      nextRefreshAt: meta?.next_refresh_at || null,
      enabledSearchCount: Number(meta?.enabled_search_count) || 0,
      overdueSearchCount: Number(meta?.overdue_search_count) || 0,
    }, now);
  }

  markDigestReviewed() {
    const result = this.database.db.prepare(`UPDATE saved_search_results SET unreviewed = 0 WHERE unreviewed = 1`).run();
    return { reviewed: Number(result.changes) || 0, digest: this.digest() };
  }

  getResults(id: string) {
    this.getSearchRow(id);
    const rows = this.database.db.prepare(`SELECT * FROM saved_search_results WHERE saved_search_id = ? ORDER BY unreviewed DESC, first_seen_at DESC LIMIT ${MAX_STORED_RESULTS}`).all(id) as any[];
    const hasJob = this.database.db.prepare('SELECT 1 FROM job_offers WHERE canonical_url = ? OR source_url = ? LIMIT 1');
    const items = rows.map(row => {
      let item: any = {};
      try { item = JSON.parse(row.item_json); } catch { item = {}; }
      const imported = Boolean(hasJob.get(row.canonical_url, row.source_url));
      return {
        ...item,
        id: row.id,
        firstSeenAt: row.first_seen_at,
        lastSeenAt: row.last_seen_at,
        unreviewed: Boolean(row.unreviewed) && !imported,
        alreadyImported: Boolean(item.alreadyImported) || imported,
      };
    });
    return { searchId: id, items, unreviewedCount: items.filter((item: any) => item.unreviewed).length };
  }

  markReviewed(id: string, sourceUrls?: string[]) {
    this.getSearchRow(id);
    const urls = [...new Set((sourceUrls || []).filter(value => typeof value === 'string' && value.trim()).map(canonicalKey))];
    if (urls.length > 100) throw new BadRequestException('Tu peux marquer au maximum 100 annonces à la fois.');
    if (!urls.length) {
      this.database.db.prepare('UPDATE saved_search_results SET unreviewed = 0 WHERE saved_search_id = ?').run(id);
      return { reviewed: 'all', unreviewedCount: 0 };
    }
    const update = this.database.db.prepare('UPDATE saved_search_results SET unreviewed = 0 WHERE saved_search_id = ? AND canonical_url = ?');
    const tx = this.database.db.transaction(() => urls.forEach(url => update.run(id, url)));
    tx();
    const count = this.database.db.prepare('SELECT COUNT(*) AS count FROM saved_search_results WHERE saved_search_id = ? AND unreviewed = 1').get(id) as any;
    return { reviewed: urls.length, unreviewedCount: Number(count?.count) || 0 };
  }

  importResults(id: string, sourceUrls: string[]) {
    this.getSearchRow(id);
    const urls = [...new Set((sourceUrls || []).filter(value => typeof value === 'string' && value.trim()).map(canonicalKey))];
    if (!urls.length) throw new BadRequestException('Sélectionne au moins une nouvelle annonce à importer.');
    if (urls.length > 100) throw new BadRequestException('Tu peux importer au maximum 100 annonces à la fois.');
    const select = this.database.db.prepare('SELECT * FROM saved_search_results WHERE saved_search_id = ? AND canonical_url = ?');
    const inputs: any[] = [];
    for (const url of urls) {
      const row = select.get(id, url) as any;
      if (!row) continue;
      let item: any;
      try { item = JSON.parse(row.item_json); } catch { continue; }
      const descriptionParts = [
        item.description?.trim(),
        item.descriptionQuality === 'missing' ? 'Description complète non fournie par le jeu Open Data du Forem. Consulter la fiche source avant de préparer une candidature.' : '',
        item.descriptionQuality === 'summary' ? 'Seul un résumé est fourni par le jeu Open Data du Forem. Vérifier les exigences sur la fiche source.' : '',
        item.workRegime ? `Régime de travail indiqué par Le Forem : ${item.workRegime}.` : '',
        item.experienceRequired ? `Expérience requise indiquée par Le Forem : ${item.experienceRequired}.` : '',
        item.educationLevel ? `Niveau d’études indiqué par Le Forem : ${item.educationLevel}.` : '',
        item.originalSource ? `Source de l’annonce répertoriée par Le Forem : ${item.originalSource}.` : '',
      ].filter(Boolean);
      inputs.push({
        sourceName: item.sourceName || 'Le Forem (Open Data)',
        sourceOfferId: item.sourceOfferId || undefined,
        sourceUrl: item.sourceUrl || row.source_url,
        canonicalUrl: item.canonicalUrl || row.canonical_url,
        title: item.title || row.title,
        company: item.company || row.company || undefined,
        locationText: item.locationText || row.location_text || undefined,
        country: item.country || 'Belgique',
        workMode: item.workMode || 'unknown',
        employmentType: item.employmentType || 'unknown',
        seniority: item.seniority || 'unknown',
        publishedAt: item.publishedAt || row.published_at || undefined,
        description: descriptionParts.join('\n\n'),
      });
    }
    if (!inputs.length) throw new NotFoundException('Aucune des annonces sélectionnées n’a été trouvée dans les résultats enregistrés. Actualise la recherche et réessaie.');
    const result = this.jobs.importMany(inputs);
    this.markReviewed(id, urls);
    return result;
  }
}
