import candidateSeed from '../data/profile.seed.json';
import { assessRecommendationPriority, buildApplicationDossier } from './application-analysis';
import { ScoredJob } from './scoring';

const target = candidateSeed.profile.targetProfiles[0] as any;
const match: ScoredJob = {
  score: 68, confidence: 72, priority: 'good', flags: [],
  breakdown: [{ key: 'requiredSkills', label: 'Compétences essentielles', weight: 25, state: 'partial', value: 0.75, explanation: 'Test fixture' }],
};
const job = {
  id: 'apptweak', title: 'Back End Developer', company: 'AppTweak', locationText: 'Bruxelles', workMode: 'hybrid',
  description: [
    "We're looking for a motivated Back End Developer to join our team.",
    'What you’ll do',
    '- Architect and build scrapers and ETL pipelines that ingest data.',
    '- Build APIs that make the data available.',
    'Job requirements',
    'Must-have',
    '- Bachelor or master degree in computer science or engineering.',
    '- 2+ years of experience working with databases, building data models and optimizing queries.',
    '- Knowledge of PostgreSQL and MongoDB.',
    '- Knowledge of Docker.',
    '- Proficiency in at least one backend language (Ruby, Python, Go…).',
    '- Building and maintaining APIs or services, writing tests, Git and code review.',
    'Nice-to-have',
    '- Experience with AWS and Kubernetes.',
    '- Knowledge of OLAP databases (ClickHouse).',
    'Technologies we use',
    '- Ruby, TypeScript, Python, AWS and Kubernetes.',
  ].join('\n'),
};

describe('buildApplicationDossier', () => {
  it('distinguishes professional strengths from training and skills not documented', () => {
    const result = buildApplicationDossier(job, target, candidateSeed, match);
    const strengthNames = result.analysis.strengths.map(x => x.name);
    const verifyNames = result.analysis.skillsToVerify.map(x => x.name);
    expect(strengthNames).toEqual(expect.arrayContaining(['Node.js', 'TypeScript', 'MongoDB']));
    expect(verifyNames).toEqual(expect.arrayContaining(['Docker', 'Python', 'Ruby', 'AWS', 'Kubernetes']));
    expect(result.analysis.requirements.some(x => x.text.includes('Bachelor') && x.status === 'review')).toBe(true);
    expect(result.analysis.pointsToCheck.some(x => x.includes('diplôme'))).toBe(true);
  });

  it('extracts explicit required and preferred criteria without treating unknown as failure', () => {
    const result = buildApplicationDossier(job, target, candidateSeed, match);
    expect(result.analysis.requirements.some(x => x.category === 'must_have' && x.text.includes('PostgreSQL'))).toBe(true);
    expect(result.analysis.requirements.some(x => x.category === 'preferred' && x.text.includes('AWS'))).toBe(true);
    const degree = result.analysis.requirements.find(x => x.text.includes('Bachelor'));
    expect(degree?.status).toBe('review');
    expect(degree?.note).toContain('ne liste pas de diplôme universitaire');
  });

  it('drafts an English letter grounded in the profile data-processing work', () => {
    const result = buildApplicationDossier(job, target, candidateSeed, match);
    expect(result.analysis.language).toBe('en');
    expect(result.coverLetter).toContain('AppTweak');
    expect(result.coverLetter).toContain('JSON');
    expect(result.coverLetter).toContain('Entreprise Exemple');
    expect(result.coverLetter).not.toMatch(/professional experience with Ruby/i);
    expect(result.cvRecommendations).toContain('Entreprise Exemple');
  });

  it('marks an apparent tenure gap using the dated backend employment history', () => {
    const description = [
      'Job requirements',
      'Must-have',
      '- 5+ years of professional experience as a Back-end Developer.',
      '- 2+ years of hands-on experience in Python.',
      '- Experience with Django, including Django REST framework.',
    ].join('\n');
    const result = buildApplicationDossier({ ...job, description }, target, candidateSeed, match);
    const tenure = result.analysis.requirements.find(x => /5\+ years|5 years/.test(x.text));
    const python = result.analysis.requirements.find(x => /hands-on experience in Python/i.test(x.text));
    const django = result.analysis.requirements.find(x => /Django REST framework/i.test(x.text));

    expect(tenure?.status).toBe('gap');
    expect(tenure?.label).toContain('Écart apparent');
    expect(tenure?.note).toContain('3 ans');
    expect(tenure?.note).toContain('à confirmer');
    expect(python?.status).toBe('not_documented');
    expect(python?.note).toContain('durée d’expérience pratique en Python');
    expect(django?.status).toBe('not_documented');
    expect(result.analysis.applicationPriority.level).toBe('low');
    expect(result.analysis.applicationPriority.label).toBe('Candidature peu prioritaire');
  });

  it('uses experience and training evidence instead of calling them undocumented', () => {
    const description = [
      'Job requirements',
      'Must-have',
      '- Strong understanding of software architecture principles and design patterns.',
      '- Strong problem-solving and debugging skills.',
      '- Experience with relational databases, such as PostgreSQL.',
      'Nice-to-have',
      '- Previous startup experience.',
      '- Interest in DevOps.',
    ].join('\n');
    const result = buildApplicationDossier({ ...job, description }, target, candidateSeed, match);
    const architecture = result.analysis.requirements.find(x => /software architecture principles/i.test(x.text));
    const debugging = result.analysis.requirements.find(x => /problem-solving and debugging/i.test(x.text));
    const db = result.analysis.requirements.find(x => /relational databases/i.test(x.text));
    const startup = result.analysis.requirements.find(x => /Previous startup experience/i.test(x.text));
    const devops = result.analysis.requirements.find(x => /Interest in DevOps/i.test(x.text));

    expect(architecture?.status).toBe('partial');
    expect(architecture?.note).toContain('architecture');
    expect(debugging?.status).toBe('partial');
    expect(debugging?.note).toContain('refactoring');
    expect(db?.status).toBe('partial');
    expect(db?.note).toContain('ne documente pas d’utilisation directe de PostgreSQL');
    expect(startup?.status).toBe('review');
    expect(devops?.status).toBe('partial');
  });

  it('handles a degree requirement with an explicit equivalent-professional-experience alternative', () => {
    const description = [
      'Job requirements',
      'Must-have',
      '- Bachelor degree in Computer Science or equivalent professional experience.',
    ].join('\n');
    const result = buildApplicationDossier({ ...job, description }, target, candidateSeed, match);
    const degree = result.analysis.requirements.find(x => /Bachelor degree/i.test(x.text));
    expect(degree?.status).toBe('partial');
    expect(degree?.note).toContain('diplôme OU une expérience professionnelle équivalente');
    expect(result.analysis.pointsToCheck.some(x => x.includes('accepte un diplôme OU une expérience professionnelle équivalente'))).toBe(true);
  });

});


describe('assessRecommendationPriority', () => {
  it('downgrades a high-looking score when several mandatory requirements remain unconfirmed', () => {
    const priority = assessRecommendationPriority({
      score: 65,
      confidence: 68,
      mustHaveCount: 8,
      supportedMustHaves: 0,
      partialMustHaves: 4,
      notDocumentedMustHaves: 2,
      reviewMustHaves: 1,
      apparentGaps: 1,
    });
    expect(priority.level).toBe('low');
    expect(priority.label).toBe('Candidature peu prioritaire');
    expect(priority.rationale).toContain('critère(s) obligatoire(s)');
    expect(priority.signals).toContain('4 partiellement couverte(s)');
  });

  it('marks a role as a good target when the score is strong and nearly all mandatory criteria are documented', () => {
    const priority = assessRecommendationPriority({
      score: 84,
      confidence: 78,
      mustHaveCount: 5,
      supportedMustHaves: 3,
      partialMustHaves: 2,
      notDocumentedMustHaves: 0,
      reviewMustHaves: 0,
      apparentGaps: 0,
    });
    expect(priority.level).toBe('high');
    expect(priority.label).toBe('Bonne cible');
  });

  it('does not infer a high priority when no explicit mandatory section was detected', () => {
    const priority = assessRecommendationPriority({
      score: 88,
      confidence: 81,
      mustHaveCount: 0,
      supportedMustHaves: 0,
      partialMustHaves: 0,
      notDocumentedMustHaves: 0,
      reviewMustHaves: 0,
      apparentGaps: 0,
    });
    expect(priority.level).toBe('medium');
    expect(priority.rationale).toContain('aucune liste explicite');
  });
});
