import { BadRequestException, Injectable } from '@nestjs/common';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { inferFromDescription } from './job-preview.service';

const MAX_FEED_BYTES = 2 * 1024 * 1024;
const MAX_ITEMS = 50;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 12000;

type FeedCandidate = {
  sourceName: string;
  sourceOfferId?: string;
  sourceUrl: string;
  canonicalUrl: string;
  title: string;
  company?: string;
  locationText?: string;
  country?: string;
  workMode: string;
  employmentType: string;
  seniority: string;
  publishedAt?: string;
  description: string;
};

export type ParsedJobFeed = {
  feedUrl: string;
  feedTitle: string;
  fetchedAt: string;
  total: number;
  items: FeedCandidate[];
  warnings: string[];
};

function isPrivateOrReservedIp(address: string): boolean {
  const normalized = address.toLowerCase().split('%')[0];
  const mappedV4 = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1];
  if (mappedV4) return isPrivateOrReservedIp(mappedV4);
  const version = isIP(normalized);
  if (version === 4) {
    const parts = normalized.split('.').map(Number);
    const [a, b, c] = parts;
    return a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 192 && b === 0 && c === 2) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113) ||
      (a === 255 && b === 255 && c === 255);
  }
  if (version === 6) {
    if (normalized === '::' || normalized === '::1') return true;
    if (/^(fc|fd|fe[89ab]|ff)/i.test(normalized)) return true;
    if (normalized.startsWith('2001:db8:')) return true; // documentation range
    const firstGroup = parseInt(normalized.split(':')[0] || '0', 16);
    // Accept only globally routable unicast currently allocated from 2000::/3.
    return !(firstGroup >= 0x2000 && firstGroup <= 0x3fff);
  }
  return false;
}

/** Shape validation is exported so tests can verify SSRF guardrails without network calls. */
export function validateFeedUrlShape(rawUrl: string): URL {
  let url: URL;
  try { url = new URL(rawUrl); }
  catch { throw new BadRequestException('URL de flux invalide.'); }
  if (url.protocol !== 'https:') throw new BadRequestException('Seuls les flux HTTPS publics sont acceptés.');
  if (url.username || url.password) throw new BadRequestException('Les URL contenant des identifiants ne sont pas acceptées.');
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local') || hostname.endsWith('.internal') || hostname.endsWith('.test')) {
    throw new BadRequestException('Le flux doit provenir d’un hôte public.');
  }
  if (isIP(hostname) && isPrivateOrReservedIp(hostname)) throw new BadRequestException('Les adresses IP privées ou réservées ne sont pas acceptées.');
  url.hash = '';
  return url;
}

function safeCodePoint(raw: string, radix: number): string {
  const point = parseInt(raw, radix);
  return Number.isInteger(point) && point >= 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff)
    ? String.fromCodePoint(point) : '';
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => safeCodePoint(hex, 16))
    .replace(/&#(\d+);/g, (_, dec: string) => safeCodePoint(dec, 10))
    .replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"').replace(/&apos;/gi, "'");
}

function cleanXmlText(value?: string): string {
  if (!value) return '';
  let text = value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  text = decodeXmlEntities(text);
  text = text.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, ' ')
    .replace(/<br\b[^>]*\/?\s*>/gi, '\n')
    .replace(/<\/(?:p|div|li|ul|ol|h[1-6]|section|article|tr)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  text = decodeXmlEntities(text)
    .split(/\r?\n/)
    .map(line => line.replace(/[\t ]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim();
  return text;
}

function readTag(xml: string, names: string[]): string | undefined {
  for (const name of names) {
    const safeName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = xml.match(new RegExp(`<${safeName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${safeName}\\s*>`, 'i'));
    if (match?.[1]) {
      const value = cleanXmlText(match[1]);
      if (value) return value;
    }
  }
  return undefined;
}

function readLink(block: string, feedUrl: string): string | undefined {
  const linkTags = [...block.matchAll(/<(?:[\w.-]+:)?link\b([^>]*)\/?\s*>/gi)];
  for (const match of linkTags) {
    const attrs = match[1] || '';
    const href = attrs.match(/\bhref\s*=\s*(["'])(.*?)\1/i)?.[2];
    const rel = attrs.match(/\brel\s*=\s*(["'])(.*?)\1/i)?.[2]?.toLowerCase();
    if (href && (!rel || rel === 'alternate')) {
      try {
        const parsed = new URL(decodeXmlEntities(href), feedUrl);
        if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && !parsed.username && !parsed.password) return parsed.toString();
      } catch { /* Ignore malformed item URL. */ }
    }
  }
  const rawLink = readTag(block, ['link']);
  if (!rawLink) return undefined;
  try {
    const parsed = new URL(rawLink, feedUrl);
    if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && !parsed.username && !parsed.password) return parsed.toString();
  } catch { /* Ignore malformed item URL. */ }
  return undefined;
}

function toIsoDate(raw?: string): string | undefined {
  if (!raw) return undefined;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString().slice(0, 10);
}

export function parseJobFeedXml(feedUrl: string, xml: string): ParsedJobFeed {
  if (!xml || xml.length > MAX_FEED_BYTES) throw new BadRequestException('Le contenu du flux est vide ou trop volumineux.');
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new BadRequestException('Le flux contient une déclaration XML non prise en charge.');
  const normalizedUrl = validateFeedUrlShape(feedUrl).toString();
  const itemMatches = [...xml.matchAll(/<(item|entry)\b[^>]*>[\s\S]*?<\/\1\s*>/gi)];
  if (!itemMatches.length || !/<(?:rss|feed|rdf:RDF)\b/i.test(xml)) {
    throw new BadRequestException('Ce document ne ressemble pas à un flux RSS ou Atom valide.');
  }
  const firstItemIndex = itemMatches[0].index ?? xml.length;
  const header = xml.slice(0, firstItemIndex);
  const parsedFeedTitle = readTag(header, ['title']) || readTag(xml, ['title']);
  const feedHost = new URL(normalizedUrl).hostname;
  const feedTitle = (parsedFeedTitle || feedHost).slice(0, 180);
  const sourceName = `RSS/Atom · ${feedTitle}`.slice(0, 100);
  const seenLinks = new Set<string>();
  const items: FeedCandidate[] = [];
  for (const match of itemMatches.slice(0, MAX_ITEMS * 2)) {
    if (items.length >= MAX_ITEMS) break;
    const block = match[0];
    const link = readLink(block, normalizedUrl);
    const title = readTag(block, ['title']);
    if (!link || !title || seenLinks.has(link)) continue;
    seenLinks.add(link);
    const body = readTag(block, ['content:encoded', 'content', 'description', 'summary', 'subtitle']) || '';
    const combined = [title, body].filter(Boolean).join('\n');
    const inferred = inferFromDescription(link, sourceName, combined);
    const id = readTag(block, ['guid', 'id', 'identifier']);
    items.push({
      sourceName,
      sourceOfferId: id?.slice(0, 250),
      sourceUrl: link,
      canonicalUrl: link,
      title: title.slice(0, 250),
      company: inferred.company?.slice(0, 250),
      locationText: inferred.locationText?.slice(0, 250),
      country: 'Belgique',
      workMode: inferred.workMode || 'unknown',
      employmentType: inferred.employmentType || 'unknown',
      seniority: inferred.seniority || 'unknown',
      publishedAt: toIsoDate(readTag(block, ['pubDate', 'published', 'updated', 'dc:date', 'date'])),
      description: body.slice(0, 30000),
    });
  }
  if (!items.length) throw new BadRequestException('Le flux a été lu, mais aucune offre avec un titre et un lien valides n’a été trouvée.');
  return {
    feedUrl: normalizedUrl,
    feedTitle,
    fetchedAt: new Date().toISOString(),
    total: items.length,
    items,
    warnings: ['Aperçu uniquement : vérifie les annonces avant import. Les flux contiennent souvent un extrait, pas la description complète.'],
  };
}

async function readResponseTextLimited(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      size += value.byteLength;
      if (size > MAX_FEED_BYTES) {
        await reader.cancel();
        throw new BadRequestException('Le flux dépasse la limite de 2 Mo.');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder('utf-8').decode(body);
}

@Injectable()
export class JobFeedService {
  private async assertPublicHost(url: URL): Promise<void> {
    const hostname = url.hostname.replace(/^\[|\]$/g, '');
    if (isIP(hostname)) {
      if (isPrivateOrReservedIp(hostname)) throw new BadRequestException('Les adresses IP privées ou réservées ne sont pas acceptées.');
      return;
    }
    let records: Array<{ address: string; family: number }>;
    try { records = await lookup(hostname, { all: true, verbatim: true }); }
    catch { throw new BadRequestException('Impossible de résoudre le domaine du flux.'); }
    if (!records.length || records.some(record => isPrivateOrReservedIp(record.address))) {
      throw new BadRequestException('Le flux doit résoudre uniquement vers des adresses publiques.');
    }
  }

  private async downloadFeed(inputUrl: string): Promise<{ url: string; xml: string }> {
    let current = validateFeedUrlShape(inputUrl);
    for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect++) {
      await this.assertPublicHost(current);
      let response: Response;
      try {
        response = await fetch(current.toString(), {
          headers: { Accept: 'application/atom+xml, application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.5', 'User-Agent': 'CareerPilot-Local/0.2 (public feed preview)' },
          redirect: 'manual',
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
      } catch (error: any) {
        if (error?.name === 'TimeoutError' || error?.name === 'AbortError') throw new BadRequestException('Le flux a dépassé le délai de réponse de 12 secondes.');
        throw new BadRequestException('Impossible de récupérer le flux. Vérifie l’URL et la connexion réseau.');
      }
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location');
        if (!location || redirect === MAX_REDIRECTS) throw new BadRequestException('Le flux comporte trop de redirections ou une redirection invalide.');
        try { current = validateFeedUrlShape(new URL(location, current).toString()); }
        catch (error) { throw error instanceof BadRequestException ? error : new BadRequestException('Redirection de flux invalide.'); }
        continue;
      }
      if (!response.ok) throw new BadRequestException(`Le serveur du flux a répondu avec le statut HTTP ${response.status}.`);
      const contentLength = Number(response.headers.get('content-length') || 0);
      if (contentLength > MAX_FEED_BYTES) throw new BadRequestException('Le flux dépasse la limite de 2 Mo.');
      const xml = await readResponseTextLimited(response);
      return { url: current.toString(), xml };
    }
    throw new BadRequestException('Impossible de récupérer le flux.');
  }

  async preview(feedUrl: string): Promise<ParsedJobFeed> {
    const url = validateFeedUrlShape(feedUrl).toString();
    const downloaded = await this.downloadFeed(url);
    return parseJobFeedXml(downloaded.url, downloaded.xml);
  }
}
