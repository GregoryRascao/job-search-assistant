import { BadRequestException, Injectable } from '@nestjs/common';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { PreviewJobDto } from './jobs.dto';

type PreviewResult = {
  sourceUrl: string;
  canonicalUrl?: string;
  sourceName: string;
  title?: string;
  company?: string;
  locationText?: string;
  workMode?: 'remote' | 'hybrid' | 'onsite' | 'unknown';
  employmentType?: 'permanent' | 'fixed_term' | 'contract_mission' | 'internship' | 'unknown';
  seniority?: 'internship' | 'junior' | 'medior' | 'senior' | 'lead' | 'unknown';
  publishedAt?: string;
  description?: string;
  fetched: boolean;
  method: 'structured-data' | 'page-metadata' | 'pasted-description' | 'url-only';
  detectedFields: string[];
  warnings: string[];
};

const MAX_HTML_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 4;
const FETCH_TIMEOUT_MS = 8000;

function decodeEntities(input: string): string {
  const named: Record<string, string> = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', copy: '©', reg: '®', trade: '™',
  };
  return input
    .replace(/&#(\d+);/g, (_, n: string) => { try { return String.fromCodePoint(Number(n)); } catch { return ''; } })
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => { try { return String.fromCodePoint(parseInt(n, 16)); } catch { return ''; } })
    .replace(/&([a-z]+);/gi, (match, entity: string) => named[entity.toLowerCase()] ?? match);
}

function cleanHtmlText(input: unknown): string {
  if (typeof input !== 'string') return '';
  return decodeEntities(input.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|section|article)\s*>/gi, '\n')
    .replace(/<[^>]*>/g, ' '))
    .replace(/[\t\f\v ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function attrsFromTag(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const body = tag.replace(/^<\w+/, '').replace(/\/?\s*>$/, '');
  const re = /([:\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(body))) attrs[match[1].toLowerCase()] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? '');
  return attrs;
}

function getHostnameLabel(url: URL): string {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host.includes('linkedin.com')) return 'LinkedIn';
  if (host === 'indeed.com' || host.endsWith('.indeed.com')) return 'Indeed';
  if (host === 'malt.com' || host.endsWith('.malt.com') || host === 'malt.fr' || host.endsWith('.malt.fr')) return 'Malt';
  if (host.includes('glassdoor.')) return 'Glassdoor';
  if (host.includes('actiris.brussels')) return 'Actiris';
  if (host.includes('leforem.be')) return 'Le Forem';
  if (host === 'jobs.lever.co' || host.endsWith('.lever.co')) return 'Lever';
  if (host === 'boards.greenhouse.io' || host.endsWith('.greenhouse.io')) return 'Greenhouse';
  if (host.endsWith('.workday.com')) return 'Workday';
  const first = host.split('.')[0] || 'web';
  return first.charAt(0).toUpperCase() + first.slice(1);
}

function isPrivateAddress(address: string): boolean {
  const value = address.toLowerCase().replace(/^\[|\]$/g, '');
  const family = isIP(value);
  if (family === 4) {
    const parts = value.split('.').map(Number);
    const [a, b, c] = parts;
    return a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 192 && b === 0 && c === 2) ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113);
  }
  if (family === 6) {
    if (value === '::' || value === '::1') return true;
    if (/^f[cd]/.test(value) || /^fe[89ab]/.test(value) || value.startsWith('ff')) return true;
    if (value.startsWith('::ffff:')) {
      const mapped = value.slice('::ffff:'.length);
      if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(mapped)) return isPrivateAddress(mapped);
      const hexParts = mapped.split(':');
      if (hexParts.length >= 1 && hexParts.length <= 2 && hexParts.every(part => /^[0-9a-f]{1,4}$/i.test(part))) {
        const packed = hexParts.length === 1 ? parseInt(hexParts[0].slice(-8), 16) : (parseInt(hexParts[0], 16) * 65536 + parseInt(hexParts[1], 16));
        if (Number.isFinite(packed) && packed >= 0 && packed <= 0xffffffff) {
          const ipv4 = [packed >>> 24, (packed >>> 16) & 255, (packed >>> 8) & 255, packed & 255].join('.');
          return isPrivateAddress(ipv4);
        }
      }
      return true;
    }
    return false;
  }
  return true;
}

async function assertPublicHttpUrl(url: URL): Promise<void> {
  if (!['http:', 'https:'].includes(url.protocol)) throw new BadRequestException('Seules les URL HTTP et HTTPS sont acceptées.');
  if (url.username || url.password) throw new BadRequestException('Les URL avec identifiants intégrés ne sont pas acceptées.');
  if (url.port && !['80', '443'].includes(url.port)) throw new BadRequestException('Les ports personnalisés ne sont pas acceptés pour l’analyse d’URL.');
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local') || hostname.endsWith('.internal') || !hostname.includes('.') && !isIP(hostname)) {
    throw new BadRequestException('Cette adresse ne ressemble pas à un site public.');
  }
  if (isIP(hostname)) {
    if (isPrivateAddress(hostname)) throw new BadRequestException('Les adresses locales ou privées ne peuvent pas être analysées.');
    return;
  }
  let addresses: { address: string; family: number }[];
  try { addresses = await lookup(hostname, { all: true, verbatim: true }); }
  catch { throw new BadRequestException('Le nom de domaine ne peut pas être résolu. Vérifie le lien.'); }
  if (!addresses.length || addresses.some(item => isPrivateAddress(item.address))) {
    throw new BadRequestException('Le domaine pointe vers une adresse non publique et ne peut pas être analysé.');
  }
}

async function readBodyLimited(response: Response): Promise<string> {
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > MAX_HTML_BYTES) throw new Error('La page est trop volumineuse pour l’analyse automatique.');
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_HTML_BYTES) {
      await reader.cancel().catch(() => undefined);
      throw new Error('La page est trop volumineuse pour l’analyse automatique.');
    }
    chunks.push(value);
  }
  const buffer = Buffer.concat(chunks.map(chunk => Buffer.from(chunk)));
  return new TextDecoder('utf-8').decode(buffer);
}

function normalizeDate(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const date = new Date(value.trim());
  if (Number.isNaN(date.getTime())) {
    const european = value.trim().match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})$/);
    if (european) return `${european[3]}-${european[2].padStart(2, '0')}-${european[1].padStart(2, '0')}`;
    return undefined;
  }
  return date.toISOString().slice(0, 10);
}

function extractJsonLd(html: string): any[] {
  const records: any[] = [];
  const scripts = html.match(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi) || [];
  const walk = (input: any) => {
    if (!input) return;
    if (Array.isArray(input)) { input.forEach(walk); return; }
    if (typeof input !== 'object') return;
    const types = Array.isArray(input['@type']) ? input['@type'] : [input['@type']];
    if (types.some((type: any) => String(type).toLowerCase().endsWith('jobposting'))) records.push(input);
    if (input['@graph']) walk(input['@graph']);
    if (input.mainEntity) walk(input.mainEntity);
  };
  for (const script of scripts) {
    const body = script.replace(/^<script\b[^>]*>/i, '').replace(/<\/script>$/i, '').trim();
    try { walk(JSON.parse(body)); } catch { /* Ignore malformed structured data and fall back to metadata. */ }
  }
  return records;
}

function orgName(value: any): string | undefined {
  if (typeof value === 'string') return value.trim() || undefined;
  if (value && typeof value.name === 'string') return value.name.trim() || undefined;
  return undefined;
}

function locationName(value: any): string | undefined {
  const locations = Array.isArray(value) ? value : value ? [value] : [];
  const names = locations.map((item: any) => {
    if (typeof item === 'string') return item;
    const address = item?.address || item?.geo?.address;
    if (typeof address === 'string') return address;
    if (address && typeof address === 'object') {
      return [address.addressLocality, address.addressRegion, address.postalCode, address.addressCountry?.name || address.addressCountry]
        .filter(Boolean).join(', ');
    }
    return item?.name || '';
  }).filter(Boolean);
  return names.length ? [...new Set(names)].join(' / ') : undefined;
}

function mapEmploymentType(value: unknown): PreviewResult['employmentType'] {
  const text = (Array.isArray(value) ? value.join(' ') : String(value || '')).toLowerCase();
  if (/intern|trainee|stagiaire|stage/.test(text)) return 'internship';
  if (/contractor|contract|freelance|consultant/.test(text)) return 'contract_mission';
  if (/temporary|fixed.?term|term.?time|part.?time|cdd/.test(text)) return 'fixed_term';
  if (/full.?time|permanent|employee|cdi/.test(text)) return 'permanent';
  return inferEmploymentType(text);
}

function inferWorkMode(text: string, explicit?: string): PreviewResult['workMode'] {
  const value = `${explicit || ''} ${text}`.toLowerCase();
  if (/telecommute|\bremote\b|télétravail|fully remote|fully-remote|remote work|remote position|remote-first|100\s*%\s*(remote|télétravail)|entièrement à distance|travail à distance/.test(value)) return 'remote';
  if (/hybrid|hybride|hybride|hybrid working/.test(value)) return 'hybrid';
  if (/on[- ]?site|onsite|sur site|présentiel|in the office/.test(value)) return 'onsite';
  return 'unknown';
}

function inferEmploymentType(text: string): PreviewResult['employmentType'] {
  if (/\b(internship|intern|trainee|stage|stagiaire|alternance)\b/i.test(text)) return 'internship';
  if (/\b(freelance|contractor|contract mission|consultant indépendant|mission freelance|indépendant)\b/i.test(text)) return 'contract_mission';
  if (/\b(cdd|fixed[- ]term|temporary|contrat à durée déterminée)\b/i.test(text)) return 'fixed_term';
  if (/\b(cdi|permanent|full[- ]time|temps plein|indefinite contract)\b/i.test(text)) return 'permanent';
  return 'unknown';
}

function inferSeniority(text: string): PreviewResult['seniority'] {
  const value = text.toLowerCase();
  if (/\b(internship|intern|trainee|stagiaire|stage)\b/.test(value)) return 'internship';
  if (/\b(junior|jr\.?|entry[- ]level|débutant|débutante|graduate)\b/.test(value)) return 'junior';
  if (/\b(medior|mid[- ]level|midlevel|mid[- ]senior|intermediate)\b/.test(value)) return 'medior';
  if (/\b(lead|tech lead|team lead|principal)\b/.test(value)) return 'lead';
  if (/\b(senior|sr\.?|confirmé|confirmée)\b/.test(value)) return 'senior';
  return 'unknown';
}

function labelledValue(text: string, labels: string): string | undefined {
  const re = new RegExp(`(?:^|\\n)\\s*(?:${labels})\\s*[:：-]\\s*([^\\n]{2,180})`, 'i');
  const found = text.match(re)?.[1]?.trim();
  return found && found.length < 200 ? found : undefined;
}

export function inferFromDescription(sourceUrl: string, sourceName: string, description: string): Omit<PreviewResult, 'canonicalUrl' | 'fetched' | 'warnings'> {
  // Accept plain text copied from a job board as well as Markdown-like text produced by rich-text copy tools.
  const normalized = decodeEntities(description
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)]*\)/g, '$1')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/`([^`]*)`/g, '$1'));
  const clean = normalized.split('\n')
    .map(line => line.replace(/^\s*[•●▪◦*-]\s*/, '').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, 30000);
  const lines = clean.split('\n').map(line => line.trim()).filter(Boolean);
  const bodyHeading = lines.findIndex(line => /^(?:à propos de l’offre d’emploi|à propos de l'offre d'emploi|about the job|about this job|job description)$/i.test(line));
  const headerText = lines.slice(0, bodyHeading >= 0 ? bodyHeading : Math.min(lines.length, 12)).join('\n');
  const titleLabels = labelledValue(headerText, 'job title|title|intitulé du poste|intitule du poste|poste') || labelledValue(clean, 'job title|title|intitulé du poste|intitule du poste|poste');
  const flattenedApply = clean.match(/\b(?:apply for|postuler pour)\s+(.+?)\s+(?:at|chez)\s+(.+?)\s+(?:in|à)\s+(.+?)(?=\.\s*(?:full.?time|part.?time|mid[- ]senior|see responsibilities|voir les responsabilités)|[.\n]|$)/i);
  const isLikelyTitle = (line: string) => line.length <= 130 &&
    /\b(developer|engineer|développeur|développeuse|software|full.?stack|backend|back.?end|frontend|front.?end|devops|data analyst|architect|java|react|typescript|node\.?js)\b/i.test(line) &&
    !/^(about|à propos|description|responsibilities|responsabilités|requirements|exigences|apply|postuler)\b/i.test(line);
  const titleIndex = lines.findIndex(isLikelyTitle);
  const titleLine = titleIndex >= 0 ? lines[titleIndex] : undefined;
  let title = titleLabels || titleLine || flattenedApply?.[1]?.trim();
  let embeddedLocation: string | undefined;
  // Some job previews flatten LinkedIn's title and metadata into one line, e.g.
  // "Back-End Developer at Sunrise — Wavre, Walloon Region, Belgium".
  // Split only this explicit "at/chez Company — Location" pattern.
  const titleAtCompany = titleLine?.match(/^(.+?)\s+(?:at|chez)\s+(.+?)\s+(?:[—–]\s+|in\s+|à\s+)(.+)$/i);
  if (titleAtCompany && !titleLabels) {
    title = titleAtCompany[1].replace(/^apply for\s+/i, '').trim();
    embeddedLocation = titleAtCompany[3].split(/\s+[·|]\s+/)[0]
      .replace(/\s*[.!?]\s*(?:full.?time|part.?time|mid[- ]senior|junior|senior|associate|see responsibilities|voir les responsabilités)\b[\s\S]*$/i, '')
      .trim();
  }

  let company = labelledValue(headerText, 'company|employer|entreprise|employeur|organisation|organization') || labelledValue(clean, 'company|employer|entreprise|employeur|organisation|organization');
  if (!company && titleAtCompany) company = titleAtCompany[2].trim();
  if (!company && flattenedApply) company = flattenedApply[2].trim();
  // LinkedIn's visible header often places the employer on a short line immediately before the job title,
  // without an explicit "Company:" label. Only infer from nearby concise header lines, never from body text.
  if (!company && titleIndex > 0) {
    const candidates = lines.slice(Math.max(0, titleIndex - 4), titleIndex).reverse();
    company = candidates.find(line => {
      if (line.length < 2 || line.length > 100) return false;
      if (/\b(logo|linkedin|apply|postuler|save|enregistrer|personnes? ont cliqu|click(ed)? apply|réponses gérées|responses managed|il y a \d+)\b/i.test(line)) return false;
      if (/\b(brussels|bruxelles|belgium|belgique|antwerp|anvers|ghent|gand|leuven|louvain|liège|charleroi|namur|hybrid|hybride|remote|télétravail|on.?site|sur site)\b/i.test(line)) return false;
      if (isLikelyTitle(line) || /^\d+\s+(?:personnes|people|applicants|candidates)\b/i.test(line)) return false;
      return !/^(about|à propos|description|responsibilities|responsabilités|requirements|exigences|jobs?|offres d'emploi)$/i.test(line);
    });
  }

  const locationTerms = /\b(Brussels|Bruxelles|Uccle|Wavre|Waterloo|Ottignies|Louvain-la-Neuve|Belgium|Belgique|Walloon Region|Wallonia|Wallonie|Région wallonne|Région de Bruxelles-Capitale|Brussels Region|Flanders|Vlaanderen|Vlaams-Brabant|Brabant wallon|Antwerp|Anvers|Ghent|Gand|Leuven|Louvain|Liège|Liege|Charleroi|Namur|Mons|Tournai|Hasselt|Mechelen|Malines|Bruges|Brugge|Kortrijk|Courtrai|Aalst|Alost|Genk|Ostend|Ostende|Sint-Niklaas)\b/i;
  let locationText = labelledValue(headerText, 'location|location de travail|localisation|lieu|based in|lieu de travail');
  if (!locationText) {
    const headerLocationLine = lines.slice(0, bodyHeading >= 0 ? bodyHeading : Math.min(lines.length, 12)).find(line => {
      const firstSegment = line.split(/\s+[·|]\s+/)[0].trim();
      return firstSegment.length <= 180 && locationTerms.test(firstSegment) && !isLikelyTitle(firstSegment) && !/\b(apply|postuler|responsibilities|requirements|full.?time|part.?time|mid[- ]senior)\b/i.test(firstSegment);
    });
    if (headerLocationLine) locationText = headerLocationLine.split(/\s+[·|]\s+/)[0].trim();
  }
  if (!locationText) locationText = labelledValue(clean, 'location|location de travail|localisation|lieu|based in|lieu de travail');
  if (!locationText && embeddedLocation && locationTerms.test(embeddedLocation)) locationText = embeddedLocation;
  const flattenedLocation = flattenedApply?.[3]?.trim();
  if (!locationText && flattenedLocation && locationTerms.test(flattenedLocation)) locationText = flattenedLocation;
  if (!locationText) {
    const locationLine = lines.find(line => {
      const firstSegment = line.split(/\s+[·|]\s+/)[0].trim();
      return line.length <= 220 && locationTerms.test(firstSegment) &&
        !isLikelyTitle(firstSegment) &&
        !/\b(people|personnes|click(ed)? apply|ont cliqué|responsibilities|requirements|full.?time|part.?time|mid[- ]senior)\b/i.test(firstSegment);
    });
    if (locationLine && locationLine !== titleLine) locationText = locationLine.split(/\s+[·|]\s+/)[0].trim();
  }
  const posted = labelledValue(clean, 'date posted|published|published at|date de publication|publié le|publiée le');
  const publishedAt = normalizeDate(posted);
  const workMode = inferWorkMode(clean);
  const employmentType = inferEmploymentType(clean);
  // Seniority and employment type are independent dimensions. Prefer an explicit seniority
  // in the extracted job title (e.g. "Java Developer Junior") over words such as
  // "Internship" in a separate Contract field. Only fall back to the header context when
  // the title does not identify a level (e.g. "Back-End Developer" + "Mid-Senior level role").
  const titleSeniority = inferSeniority(title || '');
  const seniorityContext = [
    headerText,
    lines.slice(0, bodyHeading >= 0 ? Math.min(bodyHeading + 3, lines.length) : Math.min(8, lines.length)).join(' '),
  ].filter(Boolean).join('\n');
  const seniority = titleSeniority !== 'unknown' ? titleSeniority : inferSeniority(seniorityContext);

  // When a copied LinkedIn page includes its navigation and premium upsell, use the actual job body
  // as the saved description, while keeping the full pasted text available for field inference.
  const body = bodyHeading >= 0 ? lines.slice(bodyHeading + 1).join('\n') : clean;
  const cleanedDescription = body.trim().slice(0, 30000);
  const detectedFields = [title && 'title', company && 'company', locationText && 'locationText', workMode !== 'unknown' && 'workMode', employmentType !== 'unknown' && 'employmentType', seniority !== 'unknown' && 'seniority', publishedAt && 'publishedAt', cleanedDescription && 'description'].filter(Boolean) as string[];
  return { sourceUrl, sourceName, title, company, locationText, workMode, employmentType, seniority, publishedAt, description: cleanedDescription || undefined, method: 'pasted-description', detectedFields };
}

function metadataFromHtml(sourceUrl: string, html: string): Partial<PreviewResult> {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  const metadata: Record<string, string> = {};
  for (const tag of tags) {
    const attrs = attrsFromTag(tag);
    const key = (attrs.property || attrs.name || attrs.itemprop || '').toLowerCase();
    if (key && attrs.content && !metadata[key]) metadata[key] = attrs.content;
  }
  const jsonLd = extractJsonLd(html)[0];
  const rawTitle = jsonLd?.title || metadata['og:title'] || metadata['twitter:title'] || html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  let title = cleanHtmlText(rawTitle)?.replace(/\s*[|–—-]\s*(LinkedIn|Indeed|Glassdoor)\s*$/i, '').trim();
  if (title && /^(linkedin|indeed|glassdoor|sign in|log in|login|jobs?|careers?|find jobs|job search|page not found)$/i.test(title)) title = undefined;
  const rawDescription = jsonLd?.description || metadata['og:description'] || metadata['description'] || metadata['twitter:description'];
  let description = cleanHtmlText(rawDescription);
  if (!jsonLd && !title && /^(linkedin|indeed|glassdoor)$/i.test(metadata['og:site_name'] || '')) description = '';
  const employmentType = mapEmploymentType(jsonLd?.employmentType);
  const locationText = locationName(jsonLd?.jobLocation) || metadata['jobLocation'];
  const explicitWorkMode = String(jsonLd?.jobLocationType || '');
  const textForInference = `${title || ''}\n${description || ''}`;
  const result: Partial<PreviewResult> = {
    sourceUrl,
    canonicalUrl: (() => { const c = html.match(/<link\b[^>]*rel\s*=\s*["']canonical["'][^>]*>/i); return c ? attrsFromTag(c[0])['href'] : undefined; })(),
    title: title && title.slice(0, 250),
    company: orgName(jsonLd?.hiringOrganization),
    locationText,
    workMode: jsonLd?.jobLocationType ? inferWorkMode(textForInference, explicitWorkMode) : inferWorkMode(textForInference),
    employmentType: employmentType !== 'unknown' ? employmentType : inferEmploymentType(textForInference),
    seniority: inferSeniority(title || ''),
    publishedAt: normalizeDate(jsonLd?.datePosted || metadata['datepublished'] || metadata['article:published_time']),
    description: description && description.length >= 40 ? description.slice(0, 30000) : undefined,
  };
  const isStructured = Boolean(jsonLd);
  (result as any).__method = isStructured ? 'structured-data' : 'page-metadata';
  return result;
}

@Injectable()
export class JobPreviewService {
  async preview(input: PreviewJobDto): Promise<PreviewResult> {
    let initialUrl: URL;
    try { initialUrl = new URL(input.sourceUrl); }
    catch { throw new BadRequestException('L’URL fournie n’est pas valide.'); }
    if (!['http:', 'https:'].includes(initialUrl.protocol)) throw new BadRequestException('Seules les URL HTTP et HTTPS sont acceptées.');
    const sourceName = getHostnameLabel(initialUrl);

    if (input.mode === 'description') {
      const parsed = inferFromDescription(input.sourceUrl, sourceName, input.description || '');
      return { ...parsed, fetched: false, method: 'pasted-description', warnings: parsed.detectedFields.length > 0
        ? ['Les champs détectés à partir du texte sont des suggestions : vérifie-les avant enregistrement.']
        : ['Aucun champ exploitable n’a été détecté. Colle la description complète de l’annonce, y compris son intitulé et l’entreprise si possible.'] };
    }

    await assertPublicHttpUrl(initialUrl);
    let currentUrl = new URL(input.sourceUrl);
    try {
      let response: Response | undefined;
      for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
        await assertPublicHttpUrl(currentUrl);
        response = await fetch(currentUrl, {
          method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          headers: {
            'user-agent': 'CareerPilot local job-import/0.2',
            accept: 'text/html,application/xhtml+xml;q=0.9,text/plain;q=0.7,*/*;q=0.2',
          },
        });
        if ([301, 302, 303, 307, 308].includes(response.status)) {
          const location = response.headers.get('location');
          if (!location) break;
          if (redirectCount === MAX_REDIRECTS) throw new Error('Trop de redirections.');
          currentUrl = new URL(location, currentUrl);
          continue;
        }
        break;
      }
      if (!response) throw new Error('Aucune réponse reçue du site.');
      if (!response.ok) throw new Error(`Le site a répondu avec le statut HTTP ${response.status}.`);
      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
        throw new Error('Le site ne fournit pas une page HTML exploitable.');
      }
      const html = await readBodyLimited(response);
      const metadata = metadataFromHtml(currentUrl.toString(), html);
      const fallback = inferFromDescription(currentUrl.toString(), sourceName, metadata.description || '');
      const combined: PreviewResult = {
        sourceUrl: input.sourceUrl,
        canonicalUrl: metadata.canonicalUrl,
        sourceName,
        title: metadata.title || fallback.title,
        company: metadata.company || fallback.company,
        locationText: metadata.locationText || fallback.locationText,
        workMode: metadata.workMode || fallback.workMode,
        employmentType: metadata.employmentType || fallback.employmentType,
        seniority: metadata.seniority || fallback.seniority,
        publishedAt: metadata.publishedAt || fallback.publishedAt,
        description: metadata.description || fallback.description,
        fetched: true,
        method: (metadata as any).__method || 'page-metadata',
        detectedFields: [],
        warnings: [],
      };
      combined.detectedFields = ['title', 'company', 'locationText', 'workMode', 'employmentType', 'seniority', 'publishedAt', 'description']
        .filter(field => { const value = (combined as any)[field]; if (!value || value === 'unknown') return false; return field !== 'description' || String(value).trim().length >= 40; });
      if (!combined.detectedFields.length) combined.warnings.push('La page est accessible, mais ne contient pas de métadonnées d’offre exploitables. Colle la description dans le champ prévu à cet effet.');
      else if (!combined.description || combined.description.length < 250) combined.warnings.push('Le site n’a fourni qu’une description courte ou aucune description complète. Colle le texte intégral de l’annonce pour améliorer le matching.');
      else combined.warnings.push('Vérifie les champs préremplis avant l’enregistrement : les pages peuvent contenir des métadonnées incomplètes.');
      return combined;
    } catch (error: any) {
      // URL parsing remains useful even when the source blocks anonymous access (common for job boards).
      return {
        sourceUrl: input.sourceUrl,
        canonicalUrl: input.sourceUrl,
        sourceName,
        fetched: false,
        method: 'url-only',
        detectedFields: [],
        warnings: [
          'Le contenu de cette annonce n’a pas pu être lu automatiquement. Le site peut demander une connexion ou bloquer les accès automatisés.',
          'Colle la description complète dans le champ prévu puis clique sur « Analyser la description » pour remplir les champs détectables.',
        ],
      };
    }
  }
}
