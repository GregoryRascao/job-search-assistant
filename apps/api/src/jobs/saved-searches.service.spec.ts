import { buildSavedSearchDigest, calculateNextRunAt, isSavedSearchDue } from './saved-searches.service';

describe('saved-search scheduling helpers', () => {
  it('calculates the next refresh in UTC with the selected interval', () => {
    const start = new Date('2026-10-29T12:00:00.000Z');
    expect(calculateNextRunAt(24, start)).toBe('2026-10-30T12:00:00.000Z');
    expect(calculateNextRunAt(6, start)).toBe('2026-10-29T18:00:00.000Z');
  });

  it('treats enabled searches without a next run as due', () => {
    expect(isSavedSearchDue(true, null, new Date('2026-10-29T12:00:00.000Z'))).toBe(true);
    expect(isSavedSearchDue(false, null, new Date('2026-10-29T12:00:00.000Z'))).toBe(false);
  });

  it('only treats enabled searches with a past or current time as due', () => {
    const now = new Date('2026-10-29T12:00:00.000Z');
    expect(isSavedSearchDue(true, '2026-10-29T11:59:59.000Z', now)).toBe(true);
    expect(isSavedSearchDue(true, '2026-10-29T12:00:00.000Z', now)).toBe(true);
    expect(isSavedSearchDue(true, '2026-10-29T12:00:01.000Z', now)).toBe(false);
    expect(isSavedSearchDue(false, '2026-10-29T11:00:00.000Z', now)).toBe(false);
  });
});


describe('buildSavedSearchDigest', () => {
  const row = (id: string, searchId: string, canonicalUrl: string, score: number | null, title: string, searchName = 'Recherche') => ({
    id, saved_search_id: searchId, search_name: searchName, source_url: canonicalUrl,
    canonical_url: canonicalUrl, title, company: 'Example', location_text: 'Bruxelles',
    published_at: null, relevance_score: score, first_seen_at: '2026-11-02T08:00:00.000Z',
    item_json: JSON.stringify({ relevanceScore: score, matchedProfileLabel: 'Backend Node.js', descriptionQuality: 'summary' }),
  });

  it('deduplicates the same offer across searches and keeps its best score', () => {
    const digest = buildSavedSearchDigest([
      row('1', 'search-a', 'https://example.com/job/1', 55, 'Backend Developer', 'Backend'),
      row('2', 'search-b', 'https://example.com/job/1', 72, 'Backend Developer', 'Fullstack'),
      row('3', 'search-a', 'https://example.com/job/2', 30, 'Other Developer', 'Backend'),
    ]);
    expect(digest.totalNew).toBe(2);
    expect(digest.priorityCounts.high).toBe(1);
    expect(digest.priorityCounts.medium).toBe(0);
    expect(digest.priorityCounts.low).toBe(1);
    expect(digest.items[0].relevanceScore).toBe(72);
    expect(digest.items[0].searches).toHaveLength(2);
    expect(digest.notificationEligibleCount).toBe(1);
    expect(digest.notificationKey).toBeTruthy();
  });

  it('keeps offers without a score visible but does not notify for them', () => {
    const digest = buildSavedSearchDigest([row('1', 'search-a', 'https://example.com/job/unknown', null, 'Unknown score')]);
    expect(digest.totalNew).toBe(1);
    expect(digest.priorityCounts.unknown).toBe(1);
    expect(digest.notificationEligibleCount).toBe(0);
    expect(digest.notificationKey).toBe('');
  });
});
