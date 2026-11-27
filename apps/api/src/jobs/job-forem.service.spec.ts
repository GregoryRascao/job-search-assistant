import { BadRequestException } from '@nestjs/common';
import { buildForemSearchUrl, buildProfileSearchQuery, mapForemRecords, mergeForemCandidatesByCanonicalUrl, rankAndDeduplicateForemItems, selectBalancedForemResults, ForemJobCandidate } from './job-forem.service';

describe('Forem Open Data search', () => {
  it('builds a query for the selected keywords and Brussels commuting area', () => {
    const url = buildForemSearchUrl({ query: 'développeur web, Node.js', area: 'brussels', limit: 25 });
    expect(url.origin).toBe('https://www.odwb.be');
    expect(url.pathname).toBe('/api/explore/v2.1/catalog/datasets/offres-d-emploi-forem/records');
    expect(url.searchParams.get('limit')).toBe('25');
    expect(url.searchParams.get('order_by')).toBe('datedebutdiffusion desc');
    expect(url.searchParams.get('where')).toContain('search(*, "Node.js")');
    expect(url.searchParams.get('where')).toContain('Province du Brabant wallon');
  });

  it('rejects short or overlong queries and unknown areas', () => {
    expect(() => buildForemSearchUrl({ query: 'x' })).toThrow(BadRequestException);
    expect(() => buildForemSearchUrl({ query: 'developer', area: 'moon' as any })).toThrow(BadRequestException);
    expect(() => buildForemSearchUrl({ query: 'x'.repeat(161) })).toThrow(BadRequestException);
  });

  it('maps records into CareerPilot jobs with location, contract and official offer URL', () => {
    const jobs = mapForemRecords([{
      numerooffreforem: 2132439,
      titreoffre: 'Développeur informatique',
      nomemployeur: 'Example SA',
      lieuxtravaillocalite: ['Wavre', 'WAVRE'],
      lieuxtravailregion: ['Belgique', 'Province du Brabant wallon', 'RÉGION WALLONNE'],
      typecontrat: 'Durée indéterminée',
      regimetravail: 'Temps plein',
      datedebutdiffusion: '2099-01-01',
      datefindiffusion: '2099-12-31',
      url: 'https://www.leforem.be/recherche-offres/offre-detail/2132439',
      source: 'Via site Forem',
      accroche: 'Développement de services backend.',
    }]);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      title: 'Développeur informatique', company: 'Example SA', locationText: 'Wavre, Province du Brabant wallon, RÉGION WALLONNE',
      sourceUrl: 'https://www.leforem.be/recherche-offres/offre-detail/2132439', employmentType: 'permanent',
      sourceOfferId: '2132439', publishedAt: '2099-01-01', description: 'Développement de services backend.',
    });
  });

  it('uses the official detail URL when the record ID exists and rejects expired records', () => {
    const jobs = mapForemRecords([
      { numerooffreforem: '2132439', titreoffre: 'Développeur', datefindiffusion: '2001-01-01' },
      { numerooffreforem: '2132440', titreoffre: 'Analyste', datefindiffusion: '2099-01-01' },
    ]);
    expect(jobs).toHaveLength(1);
    expect(jobs[0].sourceUrl).toBe('https://www.leforem.be/recherche-offres/offre-detail/2132440');
  });
});


describe('Forem profile-aware ranking and duplicate detection', () => {
  const target = (id: string) => id === 'java-junior-internship'
    ? { id, label: 'Java junior', targetTitles: ['Junior Java Developer'], mustHaveSkills: [], preferredSkills: ['Java', 'Spring Boot', 'SQL'], excludeTitles: ['Senior Java Developer'] }
    : id === 'fullstack-medior'
      ? { id, label: 'Fullstack medior', targetTitles: ['Full Stack Developer', 'React Developer'], mustHaveSkills: ['TypeScript'], preferredSkills: ['React', 'Node.js', 'NestJS'], excludeTitles: ['Principal Engineer'] }
      : { id, label: 'Backend Node.js / TypeScript', targetTitles: ['Backend Developer', 'Node.js Developer'], mustHaveSkills: ['Node.js', 'TypeScript'], preferredSkills: ['NestJS', 'REST API', 'GraphQL', 'MongoDB', 'SQL', 'Docker'], excludeTitles: ['Principal Engineer'] };

  const candidate = (overrides: Partial<ForemJobCandidate>): ForemJobCandidate => ({
    sourceName: 'Le Forem (Open Data)', sourceUrl: 'https://www.leforem.be/recherche-offres/offre-detail/2132439',
    canonicalUrl: 'https://www.leforem.be/recherche-offres/offre-detail/2132439', title: 'Backend Developer', country: 'Belgique',
    workMode: 'unknown', employmentType: 'permanent', seniority: 'unknown', description: '', ...overrides,
  });

  it('ranks a Node.js backend position above a generic BI developer for the backend profile', () => {
    const items = rankAndDeduplicateForemItems([
      candidate({ title: 'BI Developer', company: 'Smals', locationText: 'Saint-Gilles, Bruxelles', sourceUrl: 'https://www.leforem.be/recherche-offres/offre-detail/2132438', canonicalUrl: 'https://www.leforem.be/recherche-offres/offre-detail/2132438', description: 'Business intelligence, Power BI, data warehouse.' }),
      candidate({ title: 'Backend Developer Node.js', company: 'Example', locationText: 'Bruxelles', description: 'Node.js TypeScript NestJS API REST GraphQL MongoDB.' }),
    ], target('nodejs-backend-medior'));

    expect(items[0].title).toBe('Backend Developer Node.js');
    expect(items[0].relevanceScore).toBeGreaterThan(items[1].relevanceScore || 0);
    expect(items[0].relevanceLabel).toBe('Très pertinente');
    expect(items[1].relevanceLabel).toBe('Faible correspondance');
  });

  it('uses the active profile to rank Java junior results differently', () => {
    const items = rankAndDeduplicateForemItems([
      candidate({ title: 'Junior Java Developer', sourceUrl: 'https://www.leforem.be/recherche-offres/offre-detail/2132438', canonicalUrl: 'https://www.leforem.be/recherche-offres/offre-detail/2132438', description: 'Java Spring Boot SQL testing.' }),
      candidate({ title: 'Backend Developer Node.js', description: 'Node.js TypeScript NestJS API.' }),
    ], target('java-junior-internship'));

    expect(items[0].title).toBe('Junior Java Developer');
    expect(items[0].relevanceScore).toBeGreaterThan(items[1].relevanceScore || 0);
  });

  it('marks the second matching title/employer/city as a probable duplicate', () => {
    const items = rankAndDeduplicateForemItems([
      candidate({ title: 'BI Developer', company: 'Smals', locationText: 'Saint-Gilles, Région de Bruxelles-Capitale', sourceUrl: 'https://www.leforem.be/recherche-offres/offre-detail/2129457', canonicalUrl: 'https://www.leforem.be/recherche-offres/offre-detail/2129457' }),
      candidate({ title: 'BI Developer', company: 'SMALS', locationText: 'SAINT-GILLES, Région de Bruxelles-Capitale', sourceUrl: 'https://www.leforem.be/recherche-offres/offre-detail/2129458', canonicalUrl: 'https://www.leforem.be/recherche-offres/offre-detail/2129458' }),
    ], target('nodejs-backend-medior'));

    expect(items.filter(item => item.probableDuplicate)).toHaveLength(1);
    expect(items.find(item => item.probableDuplicate)?.duplicateOfTitle).toBe('BI Developer');
  });

  it('flags an offer as already imported by canonical URL or exact normalized title/company/city', () => {
    const item = candidate({ title: 'Backend Developer', company: 'Example SA', locationText: 'Wavre, Brabant wallon' });
    const byIdentity = rankAndDeduplicateForemItems([item], target('nodejs-backend-medior'), [{
      title: 'BACKEND DEVELOPER', company: 'Example SA', location_text: 'WAVRE, Province du Brabant wallon',
      source_url: 'https://www.leforem.be/recherche-offres/offre-detail/9999999', canonical_url: 'https://www.leforem.be/recherche-offres/offre-detail/9999999',
    }]);
    expect(byIdentity[0].alreadyImported).toBe(true);
  });
});


describe('Forem multi-profile search helpers', () => {
  const target = (id: string, priority: number) => id === 'java-junior-internship'
    ? { id, priority, label: 'Java junior / trainee', targetTitles: ['Junior Java Developer'], mustHaveSkills: [], preferredSkills: ['Java', 'Spring Boot', 'SQL'], excludeTitles: ['Senior Java Developer'] }
    : id === 'fullstack-medior'
      ? { id, priority, label: 'Fullstack medior', targetTitles: ['Full Stack Developer', 'React Developer'], mustHaveSkills: ['TypeScript'], preferredSkills: ['React', 'Node.js', 'NestJS'], excludeTitles: ['Principal Engineer'] }
      : { id, priority, label: 'Backend Node.js', targetTitles: ['Backend Developer', 'Node.js Developer'], mustHaveSkills: ['Node.js', 'TypeScript'], preferredSkills: ['NestJS', 'REST API', 'GraphQL', 'MongoDB', 'SQL', 'Docker'], excludeTitles: ['Principal Engineer'] };
  const candidate = (overrides: Partial<ForemJobCandidate>): ForemJobCandidate => ({
    sourceName: 'Le Forem (Open Data)', sourceUrl: 'https://www.leforem.be/recherche-offres/offre-detail/1234567',
    canonicalUrl: 'https://www.leforem.be/recherche-offres/offre-detail/1234567', title: 'Backend Developer', country: 'Belgique',
    workMode: 'unknown', employmentType: 'unknown', seniority: 'unknown', description: '', descriptionQuality: 'missing', ...overrides,
  });

  it('builds focused, short queries for each profile and allows two optional extra terms', () => {
    const backend = buildProfileSearchQuery('nodejs-backend-medior', 'Bruxelles, SaaS, junior, Python');
    const java = buildProfileSearchQuery('java-junior-internship');
    expect(backend).toContain('Node.js');
    expect(backend).toContain('développeur backend');
    expect(backend).toContain('Bruxelles');
    expect(backend).toContain('SaaS');
    expect(backend).not.toContain('junior');
    expect(java).toContain('Spring Boot');
    expect(java).toContain('Java junior');
    expect(backend.length).toBeLessThanOrEqual(160);
    expect(java.length).toBeLessThanOrEqual(160);
  });

  it('ranks the same candidate separately across profiles and returns its best matching profile', () => {
    const item = candidate({ title: 'Full Stack Developer React TypeScript', description: 'Build a React frontend with TypeScript and Node.js APIs.', descriptionQuality: 'summary' });
    const ranked = rankAndDeduplicateForemItems([item], [target('nodejs-backend-medior', 1), target('fullstack-medior', 2), target('java-junior-internship', 3)]);
    expect(ranked[0].matchedProfileId).toBe('fullstack-medior');
    expect(ranked[0].profileMatches).toHaveLength(3);
    expect(ranked[0].profileMatches?.find(match => match.profileId === 'fullstack-medior')?.score).toBeGreaterThan(ranked[0].profileMatches?.find(match => match.profileId === 'java-junior-internship')?.score || 0);
  });

  it('keeps records with missing descriptions and exposes their data quality', () => {
    const mapped = mapForemRecords([{ numerooffreforem: '1234567', titreoffre: 'Développeur backend', nomemployeur: 'Example', datefindiffusion: '2099-01-01' }]);
    expect(mapped).toHaveLength(1);
    expect(mapped[0].description).toBe('');
    expect(mapped[0].descriptionQuality).toBe('missing');
    const ranked = rankAndDeduplicateForemItems(mapped, target('nodejs-backend-medior', 1));
    expect(ranked[0].relevanceReasons?.join(' ')).toContain('Description absente');
  });

  it('recognizes duplicate titles when one source appends the employer and gender suffix', () => {
    const items = rankAndDeduplicateForemItems([
      candidate({ title: 'BI Developer, Smals (H/F/X)', company: 'Smals', locationText: 'Saint-Gilles, Région de Bruxelles-Capitale', sourceUrl: 'https://www.leforem.be/recherche-offres/offre-detail/1234501', canonicalUrl: 'https://www.leforem.be/recherche-offres/offre-detail/1234501' }),
      candidate({ title: 'BI Developer (H/F/X)', company: 'SMALS', locationText: 'SAINT-GILLES, Région de Bruxelles-Capitale', sourceUrl: 'https://www.leforem.be/recherche-offres/offre-detail/1234502', canonicalUrl: 'https://www.leforem.be/recherche-offres/offre-detail/1234502' }),
    ], target('nodejs-backend-medior', 1));
    expect(items.filter(item => item.probableDuplicate)).toHaveLength(1);
  });

  it('merges exact same source URLs across profile searches and keeps the richer description', () => {
    const first = candidate({ description: 'Short summary', descriptionQuality: 'summary', searchedByProfileIds: ['nodejs-backend-medior'] });
    const second = candidate({ description: 'A much longer full job description with requirements and responsibilities.', descriptionQuality: 'full', searchedByProfileIds: ['fullstack-medior'] });
    const merged = mergeForemCandidatesByCanonicalUrl([first, second]);
    expect(merged).toHaveLength(1);
    expect(merged[0].descriptionQuality).toBe('full');
    expect(merged[0].searchedByProfileIds).toEqual(['nodejs-backend-medior', 'fullstack-medior']);
  });

  it('balances selected results across profiles before filling by overall score', () => {
    const profiles = [target('nodejs-backend-medior', 1), target('fullstack-medior', 2), target('java-junior-internship', 3)];
    const source = [
      candidate({ title: 'Backend Developer Node.js', sourceUrl: 'https://www.leforem.be/recherche-offres/offre-detail/1000001', canonicalUrl: 'https://www.leforem.be/recherche-offres/offre-detail/1000001' }),
      candidate({ title: 'Full Stack Developer', sourceUrl: 'https://www.leforem.be/recherche-offres/offre-detail/1000002', canonicalUrl: 'https://www.leforem.be/recherche-offres/offre-detail/1000002' }),
      candidate({ title: 'Junior Java Developer', sourceUrl: 'https://www.leforem.be/recherche-offres/offre-detail/1000003', canonicalUrl: 'https://www.leforem.be/recherche-offres/offre-detail/1000003' }),
    ];
    const ranked = rankAndDeduplicateForemItems(source, profiles);
    const selected = selectBalancedForemResults([...ranked, ...ranked.map((item, index) => ({ ...item, sourceUrl: `https://www.leforem.be/recherche-offres/offre-detail/100000${index + 4}`, canonicalUrl: `https://www.leforem.be/recherche-offres/offre-detail/100000${index + 4}` }))], profiles, 4);
    expect(selected).toHaveLength(4);
    expect(selected.some(item => item.title === 'Junior Java Developer')).toBe(true);
  });
});
