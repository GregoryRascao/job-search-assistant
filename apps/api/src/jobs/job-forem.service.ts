import { BadGatewayException, BadRequestException, Injectable } from '@nestjs/common';
import { inferFromDescription } from './job-preview.service';
import { DatabaseService } from '../database/database.service';
import { ProfileService } from '../profile/profile.service';

const FOREM_RECORDS_ENDPOINT = 'https://www.odwb.be/api/explore/v2.1/catalog/datasets/offres-d-emploi-forem/records';
const MAX_RESULTS = 100;
const MAX_MERGED_RESULTS = 120;
const MAX_RESPONSE_CHARS = 5 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 12000;
const PROFILE_IDS = ['nodejs-backend-medior', 'fullstack-medior', 'java-junior-internship'] as const;

type ForemProfileId = typeof PROFILE_IDS[number];
export type ForemArea = 'brussels' | 'wallonia' | 'belgium';
export interface ForemSearchInput {
  /** Optional extra keywords; each selected profile already contributes targeted search terms. */
  query?: string;
  area?: ForemArea;
  limit?: number;
  /** Legacy single-profile mode. Kept for compatibility with existing clients. */
  profileId?: string;
  /** Multi-profile search used by the current UI. */
  profileIds?: string[];
}
export interface ForemProfileMatch {
  profileId: string;
  profileLabel: string;
  score: number;
  relevanceLabel: 'Très pertinente' | 'À examiner' | 'Faible correspondance';
  reasons: string[];
}
export interface ForemJobCandidate {
  sourceName: string;
  sourceOfferId?: string;
  sourceUrl: string;
  canonicalUrl: string;
  title: string;
  company?: string;
  locationText?: string;
  country: string;
  workMode: string;
  employmentType: string;
  seniority: string;
  publishedAt?: string;
  description: string;
  /** full = long description; summary = teaser/short text; missing = no description field in the dataset. */
  descriptionQuality?: 'full' | 'summary' | 'missing';
  experienceRequired?: string;
  workRegime?: string;
  educationLevel?: string;
  originalSource?: string;
  relevanceScore?: number;
  relevanceLabel?: 'Très pertinente' | 'À examiner' | 'Faible correspondance';
  relevanceReasons?: string[];
  matchedProfileId?: string;
  matchedProfileLabel?: string;
  profileMatches?: ForemProfileMatch[];
  searchedByProfileIds?: string[];
  probableDuplicate?: boolean;
  duplicateOfTitle?: string;
  duplicateReason?: string;
  alreadyImported?: boolean;
}

const PROFILE_QUERY_TERMS: Record<ForemProfileId, string[]> = {
  'nodejs-backend-medior': [
    'Node.js', 'TypeScript', 'NestJS', 'backend developer', 'développeur backend', 'développeur logiciel',
  ],
  'fullstack-medior': [
    'full stack developer', 'développeur full stack', 'développeur web', 'React', 'TypeScript', 'Node.js',
  ],
  'java-junior-internship': [
    'Java developer', 'développeur Java', 'Spring Boot', 'Java junior', 'stage développeur Java', 'Java trainee',
  ],
};

function escapeOdsqlLiteral(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\u0000-\u001f]/g, ' ').trim();
}

function uniqueText(value: unknown): string[] {
  const values = Array.isArray(value) ? value : value == null ? [] : [value];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of values) {
    if (typeof item !== 'string' && typeof item !== 'number') continue;
    const text = String(item).replace(/\s+/g, ' ').trim();
    const key = text.toLocaleLowerCase('fr-BE');
    if (text && !seen.has(key)) { seen.add(key); result.push(text); }
  }
  return result;
}

function firstText(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const values = uniqueText(record[key]);
    if (values.length) return values.join(', ');
  }
  return undefined;
}

function descriptionFromFields(fields: Record<string, unknown>): { text: string; quality: 'full' | 'summary' | 'missing' } {
  const longDescription = firstText(fields, ['descriptionoffre', 'description', 'descriptif', 'texteoffre', 'contenuoffre']);
  if (longDescription) {
    return { text: longDescription, quality: longDescription.trim().length >= 500 ? 'full' : 'summary' };
  }
  const teaser = firstText(fields, ['accroche', 'resumeoffre', 'resume', 'summary']);
  return teaser ? { text: teaser, quality: 'summary' } : { text: '', quality: 'missing' };
}

function toIsoDate(value?: string): string | undefined {
  if (!value) return undefined;
  const normalized = value.trim();
  const iso = normalized.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString().slice(0, 10);
}

function isExpired(endDate?: string): boolean {
  const iso = toIsoDate(endDate);
  if (!iso) return false; // An unknown expiry date is not enough to discard an offer.
  return iso < new Date().toISOString().slice(0, 10);
}

function normalizeEmploymentType(raw?: string): string {
  if (!raw) return 'unknown';
  const value = raw.toLocaleLowerCase('fr-BE');
  if (/stage|étudiant|etudiant|alternance/.test(value)) return 'internship';
  if (/intérim|interim|indépendant|independant|freelance|mission|remplacement/.test(value)) return 'contract_mission';
  if (/durée déterminée|duree determinee|temporaire|CDD/i.test(value)) return 'fixed_term';
  if (/durée indéterminée|duree indeterminee|CDI|permanent/i.test(value)) return 'permanent';
  return 'unknown';
}

function isSafeForemOfferUrl(value: unknown, offerId?: string): string | undefined {
  if (typeof value === 'string' && value.trim()) {
    try {
      const url = new URL(value.trim());
      if (url.protocol === 'https:' && (url.hostname === 'leforem.be' || url.hostname.endsWith('.leforem.be'))) {
        url.hash = '';
        return url.toString();
      }
    } catch { /* Fall back to the official URL pattern if an API record has a malformed URL. */ }
  }
  if (offerId && /^\d{4,12}$/.test(offerId)) return `https://www.leforem.be/recherche-offres/offre-detail/${offerId}`;
  return undefined;
}

function splitTerms(query: string): string[] {
  const seen = new Set<string>();
  return query.split(/[,;\n|]+/).map(term => term.trim()).filter(Boolean).filter(term => {
    const key = normalizeSearchText(term);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Builds one profile-specific query; optional user keywords supplement, not replace, the profile terms. */
export function buildProfileSearchQuery(profileId: string, extraQuery = ''): string {
  const base = PROFILE_QUERY_TERMS[profileId as ForemProfileId] || PROFILE_QUERY_TERMS['nodejs-backend-medior'];
  const extras = splitTerms(extraQuery).slice(0, 2);
  const combined: string[] = [];
  for (const term of [...base, ...extras]) {
    const candidate = [...combined, term];
    if (combined.length >= 8 || candidate.join(', ').length > 158) continue;
    if (!combined.some(existing => normalizeSearchText(existing) === normalizeSearchText(term))) combined.push(term);
  }
  return combined.join(', ');
}

export function buildForemSearchUrl(input: ForemSearchInput): URL {
  const query = (input.query || '').trim();
  if (query.length < 2) throw new BadRequestException('Saisis au moins deux caractères ou sélectionne un profil de recherche.');
  if (query.length > 160) throw new BadRequestException('La recherche est limitée à 160 caractères.');
  const area = input.area || 'brussels';
  if (!['brussels', 'wallonia', 'belgium'].includes(area)) throw new BadRequestException('Zone de recherche inconnue.');
  const limit = Math.max(1, Math.min(MAX_RESULTS, Math.floor(input.limit || 80)));
  const terms = splitTerms(query).slice(0, 8);
  if (!terms.length) throw new BadRequestException('Saisis au moins un mot-clé de recherche.');
  const keywordExpression = terms.map(term => `search(*, "${escapeOdsqlLiteral(term)}")`).join(' OR ');
  let where = `(${keywordExpression})`;
  if (area === 'brussels') {
    where += ' AND (search(lieuxtravailregion, "RÉGION DE BRUXELLES-CAPITALE") OR search(lieuxtravailregion, "Province du Brabant wallon") OR search(lieuxtravailregion, "Province du Brabant flamand"))';
  } else if (area === 'wallonia') {
    where += ' AND search(lieuxtravailregion, "RÉGION WALLONNE")';
  }
  const url = new URL(FOREM_RECORDS_ENDPOINT);
  url.searchParams.set('where', where);
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('order_by', 'datedebutdiffusion desc');
  return url;
}

/** Convert Opendatasoft Explore API records into CareerPilot's common job shape. */
export function mapForemRecords(records: unknown[]): ForemJobCandidate[] {
  const seen = new Set<string>();
  const output: ForemJobCandidate[] = [];
  for (const item of records) {
    if (!item || typeof item !== 'object') continue;
    const outer = item as Record<string, unknown>;
    const fields = (outer.fields && typeof outer.fields === 'object' ? outer.fields : outer) as Record<string, unknown>;
    const title = firstText(fields, ['titreoffre', 'intitule', 'title', 'titre']);
    const numericId = firstText(fields, ['numerooffreforem', 'id_offre', 'id']);
    const offerId = numericId?.match(/\d{4,12}/)?.[0];
    const sourceUrl = isSafeForemOfferUrl(fields.url || fields.urlforem, offerId);
    if (!title || !sourceUrl) continue;
    if (isExpired(firstText(fields, ['datefindiffusion', 'date_fin_diffusion', 'datefin']))) continue;
    const canonicalUrl = sourceUrl.replace(/\/$/, '');
    if (seen.has(canonicalUrl)) continue;
    seen.add(canonicalUrl);

    const localities = uniqueText(fields.lieuxtravaillocalite || fields.localite || fields.lieu);
    const regions = uniqueText(fields.lieuxtravailregion || fields.region || fields.regions)
      .filter(value => !/^belgique$/i.test(value) && !/^(BE|BE\d{1,2})$/i.test(value));
    const locationText = [...localities.slice(0, 2), ...regions].filter(Boolean).join(', ') || undefined;
    const company = firstText(fields, ['nomemployeur', 'employeur', 'entreprise', 'company']);
    const employmentRaw = firstText(fields, ['typecontrat', 'type_de_contrat', 'contract_type']);
    const publishedAt = toIsoDate(firstText(fields, ['datedebutdiffusion', 'date_debut_diffusion', 'publishedAt']));
    const experienceRequired = firstText(fields, ['experiencerequise', 'experience_requise']);
    const workRegime = firstText(fields, ['regimetravail', 'regime_travail']);
    const educationLevel = firstText(fields, ['niveauxetudes', 'niveau_etudes']);
    const originalSource = firstText(fields, ['source', 'sourceoffre']);
    const descriptionResult = descriptionFromFields(fields);
    const description = descriptionResult.text;
    const combined = [title, description, experienceRequired, workRegime, educationLevel].filter(Boolean).join('\n');
    const inferred = inferFromDescription(sourceUrl, 'Le Forem (Open Data)', combined);
    const sourceOfferId = firstText(fields, ['numerooffreforem', 'referenceexterne', 'recordid']) || offerId;
    output.push({
      sourceName: 'Le Forem (Open Data)', sourceOfferId: sourceOfferId?.slice(0, 250), sourceUrl, canonicalUrl,
      title: title.slice(0, 250), company: company?.slice(0, 250), locationText: locationText?.slice(0, 250), country: 'Belgique',
      workMode: inferred.workMode || 'unknown', employmentType: normalizeEmploymentType(employmentRaw), seniority: inferred.seniority || 'unknown',
      publishedAt, description: description.slice(0, 30000), descriptionQuality: descriptionResult.quality,
      experienceRequired: experienceRequired?.slice(0, 250), workRegime: workRegime?.slice(0, 100),
      educationLevel: educationLevel?.slice(0, 150), originalSource: originalSource?.slice(0, 100), searchedByProfileIds: [],
    });
  }
  return output;
}

type TargetProfileLike = {
  id?: string;
  label?: string;
  priority?: number;
  targetTitles?: string[];
  mustHaveSkills?: string[];
  preferredSkills?: string[];
  excludeTitles?: string[];
  seniorityTargets?: string[];
};

type ExistingJobLike = {
  title?: string;
  company?: string;
  location_text?: string;
  source_url?: string;
  canonical_url?: string;
};

function normalizeSearchText(value: unknown): string {
  return String(value ?? '').toLocaleLowerCase('fr-BE')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9+#]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function hasPhrase(haystack: string, phrase: string): boolean {
  const normalizedPhrase = normalizeSearchText(phrase);
  return Boolean(normalizedPhrase) && (` ${normalizeSearchText(haystack)} `).includes(` ${normalizedPhrase} `);
}

function canonicalKey(value?: string): string {
  if (!value) return '';
  try {
    const url = new URL(value);
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) if (/^(utm_.+|ref|source|trk|trackingid)$/i.test(key)) url.searchParams.delete(key);
    url.searchParams.sort();
    return url.toString().replace(/\/$/, '').toLocaleLowerCase('en');
  } catch { return value.trim().replace(/\/$/, '').toLocaleLowerCase('en'); }
}

function escapeRegex(value: string): string { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function duplicateIdentity(item: Pick<ForemJobCandidate, 'title' | 'company' | 'locationText'>): string {
  let rawTitle = String(item.title || '').replace(/\(\s*h\s*\/\s*f\s*\/\s*x\s*\)/ig, ' ')
    .replace(/\(\s*m\s*\/\s*f\s*\)/ig, ' ')
    .replace(/\b(?:h\/f\/x|m\/f|h\/f)\b/ig, ' ').trim();
  const companyRaw = String(item.company || '').trim();
  if (companyRaw.length >= 3) rawTitle = rawTitle.replace(new RegExp(`(?:[,|–—-]\\s*)?${escapeRegex(companyRaw)}\\s*$`, 'i'), ' ').trim();
  const title = normalizeSearchText(rawTitle);
  const company = normalizeSearchText(item.company);
  const location = normalizeSearchText(String(item.locationText || '').split(',')[0]);
  return title && company && location ? `${title}|${company}|${location}` : '';
}

function getProfileTitleTerms(profileId: string): { strong: string[]; weak: string[]; negative: string[] } {
  if (profileId === 'fullstack-medior') return {
    strong: ['full stack', 'fullstack', 'react developer', 'frontend developer', 'front end developer', 'web developer', 'développeur web', 'développeur fullstack', 'développeur full stack'],
    weak: ['node.js', 'nodejs', 'typescript', 'javascript', 'software engineer', 'développeur', 'developer', 'engineer'],
    negative: ['business intelligence', 'bi developer', 'data scientist', 'devops engineer', 'system administrator'],
  };
  if (profileId === 'java-junior-internship') return {
    strong: ['java developer', 'développeur java', 'spring boot', 'java trainee', 'java intern', 'junior java', 'java graduate', 'stage java'],
    weak: ['java', 'backend developer', 'back end developer', 'développeur backend', 'software developer', 'developer', 'développeur'],
    negative: ['senior java', 'lead java', 'principal engineer', 'engineering manager'],
  };
  return {
    strong: ['backend developer', 'back end developer', 'back end', 'backend', 'node.js developer', 'nodejs developer', 'nestjs', 'typescript developer', 'software engineer backend', 'développeur backend', 'développeur back end', 'développeur node'],
    weak: ['node.js', 'nodejs', 'typescript', 'javascript', 'api developer', 'software engineer', 'software developer', 'développeur informatique', 'développeur logiciel', 'developer', 'développeur', 'engineer', 'ingénieur'],
    negative: ['business intelligence', 'bi developer', 'data scientist', 'devops engineer', 'system administrator', 'c# developer', '.net developer', 'php developer'],
  };
}

function rankForemItem(item: ForemJobCandidate, target: TargetProfileLike): ForemJobCandidate {
  const profileId = target.id || 'nodejs-backend-medior';
  const title = normalizeSearchText(item.title);
  const body = normalizeSearchText(`${item.title} ${item.description} ${item.experienceRequired || ''} ${item.educationLevel || ''} ${item.workRegime || ''}`);
  const terms = getProfileTitleTerms(profileId);
  const reasons: string[] = [];
  let score = 0;
  const configuredTitleHit = (target.targetTitles || []).some(term => {
    const candidate = normalizeSearchText(term);
    return candidate.length >= 8 && title.includes(candidate);
  });
  const strongTitleHit = terms.strong.find(term => hasPhrase(title, term));
  const weakTitleHit = terms.weak.find(term => hasPhrase(title, term));
  if (configuredTitleHit || strongTitleHit) {
    score += 42;
    reasons.push(`Intitulé proche du profil « ${target.label || profileId} »`);
  } else if (weakTitleHit) {
    score += 19;
    reasons.push('Intitulé de développeur apparenté, mais spécialisation à vérifier');
  } else {
    score += /developer|developpeur|developpeuse|engineer|ingenieur|programmeur|software/.test(title) ? 10 : 0;
    reasons.push('Intitulé générique ou éloigné du profil ciblé');
  }
  const negativeHit = terms.negative.find(term => hasPhrase(title, term));
  if (negativeHit) { score -= 18; reasons.push(`Spécialisation potentiellement éloignée : ${negativeHit}`); }
  const exclusion = (target.excludeTitles || []).find(term => hasPhrase(title, term));
  if (exclusion) { score -= 25; reasons.push(`Intitulé exclu par le profil : ${exclusion}`); }

  const required = (target.mustHaveSkills || []).filter(skill => hasPhrase(body, skill));
  const preferred = (target.preferredSkills || []).filter(skill => hasPhrase(body, skill));
  if (required.length) { score += Math.min(24, required.length * 12); reasons.push(`Technologie(s) essentielle(s) détectée(s) : ${required.slice(0, 3).join(', ')}`); }
  if (preferred.length) { score += Math.min(18, preferred.length * 6); reasons.push(`Technologie(s) utile(s) détectée(s) : ${preferred.slice(0, 3).join(', ')}`); }

  if (profileId === 'java-junior-internship') {
    if (/\b(junior|trainee|intern|internship|stage|graduate|starter)\b/.test(title)) { score += 12; reasons.push('Niveau junior ou début de carrière détecté'); }
    if (/\b(senior|lead|principal|manager|architecte|architect)\b/.test(title)) score -= 20;
  } else if (/\b(senior|principal|staff|lead|manager|head of)\b/.test(title)) {
    score -= 12; reasons.push('Niveau senior/lead potentiellement supérieur au profil recherché');
  }
  if (item.descriptionQuality === 'full' || (item.description && item.description.length > 120)) score += 4;
  if (item.descriptionQuality === 'missing' || !item.description.trim()) {
    reasons.push('Description absente : résultat conservé sur la base des métadonnées ; vérifier la fiche source');
  } else if (item.descriptionQuality === 'summary' || item.description.length <= 120) {
    reasons.push('Description courte : pertinence à confirmer sur la fiche source');
  }
  score = Math.max(0, Math.min(100, Math.round(score)));
  const relevanceLabel = score >= 65 ? 'Très pertinente' : score >= 40 ? 'À examiner' : 'Faible correspondance';
  return { ...item, relevanceScore: score, relevanceLabel, relevanceReasons: [...new Set(reasons)].slice(0, 4) };
}

export function mergeForemCandidatesByCanonicalUrl(items: ForemJobCandidate[]): ForemJobCandidate[] {
  const merged = new Map<string, ForemJobCandidate>();
  for (const item of items) {
    const key = canonicalKey(item.canonicalUrl || item.sourceUrl);
    const existing = merged.get(key);
    if (!existing) { merged.set(key, { ...item, searchedByProfileIds: [...new Set(item.searchedByProfileIds || [])] }); continue; }
    const useIncomingDescription = (item.description || '').length > (existing.description || '').length;
    const combined: ForemJobCandidate = {
      ...existing,
      ...(useIncomingDescription ? { description: item.description, descriptionQuality: item.descriptionQuality } : {}),
      sourceOfferId: existing.sourceOfferId || item.sourceOfferId,
      company: existing.company || item.company,
      locationText: existing.locationText || item.locationText,
      publishedAt: existing.publishedAt || item.publishedAt,
      experienceRequired: existing.experienceRequired || item.experienceRequired,
      workRegime: existing.workRegime || item.workRegime,
      educationLevel: existing.educationLevel || item.educationLevel,
      searchedByProfileIds: [...new Set([...(existing.searchedByProfileIds || []), ...(item.searchedByProfileIds || [])])],
    };
    merged.set(key, combined);
  }
  return [...merged.values()];
}

function scoreForProfile(item: ForemJobCandidate, profileId: string): number {
  return item.profileMatches?.find(match => match.profileId === profileId)?.score ?? -1;
}

/** Choose a balanced result set so one profile's broad query cannot crowd out the others. */
export function selectBalancedForemResults(items: ForemJobCandidate[], targets: TargetProfileLike[], limit: number): ForemJobCandidate[] {
  if (items.length <= limit || targets.length <= 1) return items.slice(0, limit);
  const chosen = new Map<string, ForemJobCandidate>();
  const lists = targets.map(target => ({
    id: target.id || '',
    items: [...items].sort((a, b) => scoreForProfile(b, target.id || '') - scoreForProfile(a, target.id || '')
      || String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''))),
    cursor: 0,
  }));
  while (chosen.size < limit) {
    let added = false;
    for (const list of lists) {
      while (list.cursor < list.items.length) {
        const candidate = list.items[list.cursor++];
        const key = canonicalKey(candidate.canonicalUrl || candidate.sourceUrl);
        if (chosen.has(key)) continue;
        chosen.set(key, candidate);
        added = true;
        break;
      }
      if (chosen.size >= limit) break;
    }
    if (!added) break;
  }
  return [...chosen.values()].sort((a, b) => (b.relevanceScore || 0) - (a.relevanceScore || 0)
    || String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
}

export function rankAndDeduplicateForemItems(
  items: ForemJobCandidate[],
  targetOrTargets: TargetProfileLike | TargetProfileLike[],
  existingJobs: ExistingJobLike[] = [],
): ForemJobCandidate[] {
  const targets = (Array.isArray(targetOrTargets) ? targetOrTargets : [targetOrTargets]).filter(target => target.id);
  const ranked = items.map(item => {
    const byProfile = targets.map(target => {
      const candidate = rankForemItem(item, target);
      return { target, candidate, score: candidate.relevanceScore || 0 };
    }).sort((a, b) => b.score - a.score || (a.target.priority || 99) - (b.target.priority || 99));
    const best = byProfile[0];
    if (!best) return item;
    return {
      ...best.candidate,
      matchedProfileId: best.target.id,
      matchedProfileLabel: best.target.label || best.target.id,
      profileMatches: byProfile.map(entry => ({
        profileId: entry.target.id || '', profileLabel: entry.target.label || entry.target.id || '',
        score: entry.score, relevanceLabel: entry.candidate.relevanceLabel || 'Faible correspondance',
        reasons: entry.candidate.relevanceReasons || [],
      })),
    };
  }).sort((a, b) => (b.relevanceScore || 0) - (a.relevanceScore || 0)
    || String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));

  const existingUrls = new Set(existingJobs.flatMap(item => [canonicalKey(item.canonical_url), canonicalKey(item.source_url)]).filter(Boolean));
  const existingIdentities = new Set(existingJobs.map(item => duplicateIdentity({ title: item.title || '', company: item.company, locationText: item.location_text })).filter(Boolean));
  const seenIdentity = new Map<string, ForemJobCandidate>();
  for (const item of ranked) {
    const identity = duplicateIdentity(item);
    const alreadyImported = existingUrls.has(canonicalKey(item.canonicalUrl)) || Boolean(identity && existingIdentities.has(identity));
    if (alreadyImported) {
      item.alreadyImported = true;
      item.duplicateReason = 'Une offre avec la même URL ou le même intitulé/employeur/lieu existe déjà dans CareerPilot.';
    }
    if (identity && seenIdentity.has(identity)) {
      const original = seenIdentity.get(identity)!;
      item.probableDuplicate = true;
      item.duplicateOfTitle = original.title;
      item.duplicateReason = 'Même intitulé, même employeur et même localité qu’une autre annonce de ces résultats ; vérifie si les références correspondent à une seule offre.';
    } else if (identity) {
      seenIdentity.set(identity, item);
    }
  }
  return ranked;
}

@Injectable()
export class JobForemService {
  constructor(private readonly profiles: ProfileService, private readonly database: DatabaseService) {}

  private async fetchRecords(query: string, area: ForemArea, limit: number): Promise<{ records: unknown[]; totalAvailable: number }> {
    const url = buildForemSearchUrl({ query, area, limit });
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'CareerPilot local job-search assistant' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error: any) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') throw new Error('Le service Open Data du Forem ne répond pas dans le délai prévu.');
      throw new Error('Impossible de joindre l’API Open Data du Forem. Vérifie ta connexion Internet.');
    }
    if (!response.ok) throw new Error(`L’API Open Data du Forem a renvoyé le statut ${response.status}.`);
    const declaredLength = Number(response.headers.get('content-length') || 0);
    if (declaredLength > MAX_RESPONSE_CHARS) throw new Error('La réponse du Forem est trop volumineuse.');
    const text = await response.text();
    if (text.length > MAX_RESPONSE_CHARS) throw new Error('La réponse du Forem est trop volumineuse.');
    let payload: any;
    try { payload = JSON.parse(text); } catch { throw new Error('L’API Open Data du Forem a renvoyé une réponse JSON invalide.'); }
    const records = Array.isArray(payload?.results) ? payload.results : Array.isArray(payload?.records) ? payload.records : [];
    const total = Number(payload?.total_count);
    return { records, totalAvailable: Number.isFinite(total) ? total : records.length };
  }

  async search(input: ForemSearchInput) {
    const area = input.area || 'brussels';
    if (!['brussels', 'wallonia', 'belgium'].includes(area)) throw new BadRequestException('Zone de recherche inconnue.');
    const allTargets = this.profiles.getTargetProfiles() as TargetProfileLike[];
    const requestedIds = input.profileIds?.length
      ? [...new Set(input.profileIds)]
      : input.profileId ? [input.profileId] : ['nodejs-backend-medior'];
    if (requestedIds.length > PROFILE_IDS.length) throw new BadRequestException('Sélectionne au maximum les trois profils CareerPilot actuels.');
    const targets = requestedIds.map(id => allTargets.find(target => target.id === id));
    if (!targets.length || targets.some(target => !target)) throw new BadRequestException('Un ou plusieurs profils de recherche sont inconnus.');
    const selectedTargets = targets as TargetProfileLike[];
    const multiProfileMode = Boolean(input.profileIds?.length);
    const rawQuery = String(input.query || '').trim();
    if (rawQuery.length > 160) throw new BadRequestException('Les mots-clés complémentaires sont limités à 160 caractères.');
    if (!multiProfileMode && rawQuery.length < 2) throw new BadRequestException('Saisis au moins deux caractères pour rechercher des offres.');
    const areaValue = area as ForemArea;
    const perProfileLimit = Math.max(25, Math.min(MAX_RESULTS, Math.floor(input.limit || 80)));
    const requests = selectedTargets.map(async target => {
      const query = multiProfileMode ? buildProfileSearchQuery(target.id || '', rawQuery) : rawQuery;
      const result = await this.fetchRecords(query, areaValue, perProfileLimit);
      const mapped = mapForemRecords(result.records).map(item => ({
        ...item,
        searchedByProfileIds: [...new Set([...(item.searchedByProfileIds || []), target.id || ''])].filter(Boolean),
      }));
      return { target, query, ...result, items: mapped };
    });
    const settled = await Promise.allSettled(requests);
    const successful = settled.filter((result): result is PromiseFulfilledResult<Awaited<(typeof requests)[number]>> => result.status === 'fulfilled').map(result => result.value);
    const failed = settled.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
    if (!successful.length) {
      const reason = failed[0]?.reason;
      throw new BadGatewayException(reason instanceof Error ? reason.message : 'Impossible de consulter les offres du Forem. Réessaie plus tard.');
    }

    const mergedItems = mergeForemCandidatesByCanonicalUrl(successful.flatMap(result => result.items));
    const existingJobs = this.database.db.prepare('SELECT title, company, location_text, source_url, canonical_url FROM job_offers').all() as ExistingJobLike[];
    const rankedAll = rankAndDeduplicateForemItems(mergedItems, selectedTargets, existingJobs);
    const requestedLimit = Math.max(20, Math.min(MAX_MERGED_RESULTS, Math.floor(input.limit || 80)));
    const items = selectBalancedForemResults(rankedAll, selectedTargets, requestedLimit);
    const missingDescriptions = items.filter(item => item.descriptionQuality === 'missing' || !item.description.trim()).length;
    const extraTerms = splitTerms(rawQuery);
    const warnings = [
      'Les données du Forem peuvent contenir uniquement des métadonnées ou un résumé. Une annonce sans description complète reste visible et doit être vérifiée sur sa fiche d’origine.',
      'Les recherches sont lancées séparément pour chaque profil sélectionné, puis les résultats exacts sont fusionnés et dédoublonnés avant le classement final.',
      ...(failed.length ? [`${failed.length} recherche(s) de profil n’ont pas pu aboutir ; les résultats des autres profils sont conservés.`] : []),
      ...(extraTerms.length > 2 && multiProfileMode ? ['Pour garder chaque recherche ciblée, seuls les deux premiers mots-clés complémentaires sont ajoutés à chaque profil.'] : []),
      ...(items.some(item => item.probableDuplicate) ? ['Des doublons probables ont été repérés à partir de l’intitulé normalisé, de l’employeur et de la localité. Vérifie les références avant import.'] : []),
      ...(items.some(item => item.alreadyImported) ? ['Certaines offres semblent déjà présentes dans CareerPilot ; elles sont signalées avant import.'] : []),
      ...(missingDescriptions ? [`${missingDescriptions} offre(s) affichée(s) sans description dans le jeu de données ; elles ne sont pas exclues mais leur pertinence reste incertaine.`] : []),
    ];
    const profileSearches = successful.map(result => ({
      profileId: result.target.id,
      profileLabel: result.target.label || result.target.id,
      query: result.query,
      resultCount: result.items.length,
      totalAvailable: result.totalAvailable,
    }));
    return {
      source: 'Le Forem — Open Data',
      query: rawQuery,
      area: areaValue,
      profileIds: selectedTargets.map(target => target.id),
      profileLabel: selectedTargets.length === 1 ? (selectedTargets[0].label || selectedTargets[0].id) : `${selectedTargets.length} profils sélectionnés`,
      profileSearches,
      fetchedAt: new Date().toISOString(),
      totalAvailable: successful.reduce((sum, result) => sum + result.totalAvailable, 0),
      uniqueTotal: rankedAll.length,
      total: items.length,
      items,
      warnings,
    };
  }
}
