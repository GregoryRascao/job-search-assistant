import { inferFromDescription } from './job-preview.service';

describe('inferFromDescription', () => {
  it('extracts common labelled fields and infers a hybrid junior internship', () => {
    const text = [
      'Java Developer Junior - Brussels',
      'Company: Example SA',
      'Location: Brussels, Belgium',
      'Work mode: Hybrid',
      'Contract: Internship',
      'Published: 2026-10-20',
      'Responsibilities',
      'Build REST APIs with Java and Spring Boot. Collaborate with the backend team.',
    ].join('\n');

    const result = inferFromDescription('https://example.com/jobs/java-developer', 'Example', text);
    expect(result.title).toContain('Java Developer Junior');
    expect(result.company).toBe('Example SA');
    expect(result.locationText).toBe('Brussels, Belgium');
    expect(result.workMode).toBe('hybrid');
    expect(result.employmentType).toBe('internship');
    expect(result.seniority).toBe('junior');
    expect(result.publishedAt).toBe('2026-10-20');
    expect(result.detectedFields).toContain('description');
  });


  it('parses a LinkedIn-style copied job posting header and keeps the real job description', () => {
    const text = [
      '[Logo de l’entreprise, AppTweak.](https://www.linkedin.com/company/apptweak-com/life/)',
      '[**AppTweak**](https://www.linkedin.com/company/apptweak-com/life/)',
      '**Back End Developer**',
      'Bruxelles, Région de Bruxelles-Capitale, Belgique · il y a 18 heures · 31 personnes ont cliqué sur Postuler',
      'Réponses gérées en dehors de LinkedIn',
      '[**Hybride**](https://www.linkedin.com/jobs/view/4483864530/)',
      '[**Temps plein**](https://www.linkedin.com/jobs/view/4483864530/)',
      '**À propos de l’offre d’emploi**',
      "We're looking for a motivated Back End Developer to join our team as we continue to scale.",
      'Location: Brussels, hybrid setting (min. 3 days per week at the office).',
      'Must-have',
      '2+ years of experience working with databases and optimizing queries.',
      'Knowledge of PostgreSQL and MongoDB. Knowledge of Docker.',
      'Technologies we use: Ruby, TypeScript, Python, AWS and Kubernetes.',
    ].join('\n');

    const result = inferFromDescription('https://www.linkedin.com/jobs/view/4483864530/', 'LinkedIn', text);
    expect(result.title).toBe('Back End Developer');
    expect(result.company).toBe('AppTweak');
    expect(result.locationText).toBe('Bruxelles, Région de Bruxelles-Capitale, Belgique');
    expect(result.workMode).toBe('hybrid');
    expect(result.employmentType).toBe('permanent');
    expect(result.description).toContain('2+ years of experience');
    expect(result.description).not.toContain('Premium');
    expect(result.detectedFields).toEqual(expect.arrayContaining(['title', 'company', 'locationText', 'workMode', 'employmentType', 'description']));
  });


  it('overrides generic URL metadata with the more complete pasted LinkedIn header', () => {
    const text = [
      'Back-End Developer at Sunrise — Wavre, Walloon Region, Belgium',
      'Full-time Mid-Senior level role',
      'About the job',
      'We are looking for a backend developer to maintain APIs and data services.',
    ].join('\n');
    const result = inferFromDescription('https://www.linkedin.com/jobs/view/44858752602/', 'LinkedIn', text);
    expect(result.title).toBe('Back-End Developer');
    expect(result.company).toBe('Sunrise');
    expect(result.locationText).toContain('Wavre');
    expect(result.employmentType).toBe('permanent');
    expect(result.seniority).toBe('medior');
    expect(result.description).toContain('maintain APIs');
  });

  it('extracts fields from a short flattened LinkedIn preview when the full page text is unavailable', () => {
    const text = 'Apply for Back-End Developer at Sunrise in Wavre, Walloon Region, Belgium. Full-time Mid-Senior level role. See responsibilities, qualifications, and similar jobs on LinkedIn.';
    const result = inferFromDescription('https://www.linkedin.com/jobs/view/44858752602/', 'LinkedIn', text);
    expect(result.title).toBe('Back-End Developer');
    expect(result.company).toBe('Sunrise');
    expect(result.locationText).toBe('Wavre, Walloon Region, Belgium');
    expect(result.employmentType).toBe('permanent');
    expect(result.seniority).toBe('medior');
  });

  it('does not invent a company when a pasted description does not name one', () => {
    const result = inferFromDescription('https://example.com/jobs/backend', 'Example', 'Backend Developer\nBuild Node.js APIs and write tests.');
    expect(result.title).toBe('Backend Developer');
    expect(result.company).toBeUndefined();
  });
});
