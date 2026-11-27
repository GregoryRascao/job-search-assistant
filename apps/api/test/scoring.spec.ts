import { scoreJob } from '../src/jobs/scoring';
import candidateSeed from '../src/data/profile.seed.json';

const candidate = {
  profile: {
    skills: [
      { name: 'Node.js', level: 'professional_experience' },
      { name: 'TypeScript', level: 'professional_experience' },
      { name: 'NestJS', level: 'professional_experience' },
      { name: 'Java', level: 'in_training' },
      { name: 'Spring Boot', level: 'in_training' },
    ],
    languages: [{ name: 'French', level: null }],
  },
  preferences: { employmentTypes: ['permanent', 'fixed_term', 'contract_mission'] },
};
const backend = {
  id: 'nodejs-backend-medior', label: 'Développeur backend Node.js / TypeScript',
  seniorityTargets: ['medior', 'intermediate'], targetTitles: ['Backend Developer', 'Node.js Developer', 'Développeur backend'],
  mustHaveSkills: ['Node.js', 'TypeScript'], preferredSkills: ['NestJS', 'REST API', 'GraphQL', 'MongoDB', 'SQL', 'Docker'],
  excludeTitles: ['Principal Engineer'],
};

describe('scoreJob', () => {
  it('gives a stronger match to a backend role that fits the professional skills', () => {
    const score = scoreJob({ id: '1', title: 'Node.js Backend Developer', description: 'We need Node.js, TypeScript, NestJS, GraphQL and REST API experience. Mid-level role for a SaaS team.', company: 'Example', source_url: 'https://example.com/jobs/1', location_text: 'Brussels', work_mode: 'hybrid', employment_type: 'permanent', seniority: 'medior', published_at: new Date().toISOString() }, backend, candidate);
    expect(score.score).toBeGreaterThanOrEqual(65);
    expect(score.confidence).toBeGreaterThan(50);
  });


  it('recognizes self-assessed medior skills with documented professional experience', () => {
    const realProfile = candidateSeed as any;
    const score = scoreJob({
      id: 'seed-profile-check', title: 'Node.js Backend Developer',
      description: 'Node.js and TypeScript are required for backend API development.',
      source_url: 'https://example.com/jobs/backend', company: 'Example', location_text: 'Brussels',
      work_mode: 'hybrid', employment_type: 'permanent', seniority: 'medior',
      published_at: new Date().toISOString(),
    }, realProfile.profile.targetProfiles[0], realProfile);
    const essential = score.breakdown.find(x => x.key === 'requiredSkills');
    expect(essential?.value).toBe(1);
    expect(essential?.state).toBe('matched');
  });

  it('uses explicit must-have requirements from the full description and lowers confidence when they need verification', () => {
    const realProfile = candidateSeed as any;
    const description = [
      "We're looking for a Back End Developer.",
      'Job requirements',
      'Must-have',
      '- Bachelor or master degree in computer science or engineering.',
      '- 2+ years of experience with databases and query optimization.',
      '- Knowledge of PostgreSQL and MongoDB.',
      '- Knowledge of Docker.',
      '- Proficiency in at least one backend language (Ruby, Python, Go…).',
      '- Building APIs, writing tests, Git and code review.',
      'Nice-to-have',
      '- Experience with AWS and Kubernetes.',
    ].join('\n');
    const score = scoreJob({
      id: 'app-criteria', title: 'Back End Developer', description,
      source_url: 'https://example.com/jobs/app', company: 'Example', location_text: 'Brussels',
      work_mode: 'hybrid', employment_type: 'permanent', seniority: 'medior', published_at: new Date().toISOString(),
    }, realProfile.profile.targetProfiles[0], realProfile);
    const explicit = score.breakdown.find(x => x.key === 'explicitMustHave');
    expect(explicit?.state).toBe('partial');
    expect(explicit?.value).toBeLessThan(0.8);
    expect(score.score).toBeLessThan(90);
    expect(score.confidence).toBeLessThan(90);
  });

  it('does not claim a missing language level is a negative match', () => {
    const score = scoreJob({ title: 'Backend Developer', description: 'Node.js and TypeScript role. English required. Mid-level.', source_url: 'https://example.com/job', location_text: 'Brussels', work_mode: 'hybrid', employment_type: 'permanent', seniority: 'medior' }, backend, candidate);
    const language = score.breakdown.find(x => x.key === 'languages');
    expect(language?.state).toBe('unknown');
    expect(score.flags).toContain('required_language_unconfirmed');
  });

  it('keeps match confidence separate from the score when mandatory requirements are largely undocumented', () => {
    const realProfile = candidateSeed as any;
    const description = [
      "We're looking for a Back-End Developer.",
      'Job requirements',
      'Must-have',
      '- 5+ years of professional experience as a Back-end Developer.',
      '- 2+ years of hands-on experience in Python.',
      '- Experience with Django, including Django REST framework.',
      '- Experience with relational databases, such as PostgreSQL.',
      '- Strong understanding of software architecture principles and design patterns.',
      '- Strong problem-solving and debugging skills.',
      '- Ability to work independently and collaboratively in a fast-paced startup environment.',
      'Nice-to-have',
      '- Experience with Google Cloud Platform.',
      '- Previous startup experience.',
    ].join('\n');
    const score = scoreJob({
      id: 'sunrise-like', title: 'Back-End Developer', description,
      source_url: 'https://example.com/jobs/backend', company: 'Example', location_text: 'Wavre, Belgium',
      work_mode: 'hybrid', employment_type: 'permanent', seniority: 'medior',
    }, realProfile.profile.targetProfiles[0], realProfile);

    expect(score.confidence).toBeLessThan(82);
    expect(score.flags).toContain('must_have_requirements_need_review');
    expect(score.breakdown.find(x => x.key === 'explicitMustHave')?.value).toBeLessThan(0.6);
    expect(score.priority).toBe('low');
    expect(score.priority).toBe('low');
  });

});
