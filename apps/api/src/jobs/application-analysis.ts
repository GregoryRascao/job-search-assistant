import type { ScoredJob } from './scoring';

export type RequirementCategory = 'must_have' | 'preferred' | 'responsibility' | 'technology';
export type RequirementStatus = 'supported' | 'partial' | 'not_documented' | 'review' | 'gap';
export type EvidenceStatus = 'professional' | 'training' | 'limited' | 'not_documented';

export interface RequirementFinding {
  text: string;
  category: RequirementCategory;
  status: RequirementStatus;
  label: string;
  evidence: string[];
  note: string;
}

export interface SkillFinding {
  name: string;
  status: EvidenceStatus;
  label: string;
  evidence: string;
}

export interface ExperienceHighlight {
  source: string;
  title: string;
  evidence: string;
}

export type RecommendationPriorityLevel = 'high' | 'medium' | 'low';

export interface RecommendationPriority {
  level: RecommendationPriorityLevel;
  label: string;
  rationale: string;
  mustHaveCount: number;
  supportedMustHaves: number;
  partialMustHaves: number;
  unresolvedMustHaves: number;
  apparentGaps: number;
  signals: string[];
}

export interface PriorityAssessmentInput {
  score: number;
  confidence: number;
  mustHaveCount: number;
  supportedMustHaves: number;
  partialMustHaves: number;
  notDocumentedMustHaves: number;
  reviewMustHaves: number;
  apparentGaps: number;
}

/**
 * Prioritizes whether an application deserves attention, separately from the numeric match score.
 * Undocumented evidence is treated as uncertainty, not as proof that the candidate lacks a skill.
 */
export function assessRecommendationPriority(input: PriorityAssessmentInput): RecommendationPriority {
  const unresolvedMustHaves = input.notDocumentedMustHaves + input.reviewMustHaves + input.apparentGaps;
  const hasExplicitMustHaves = input.mustHaveCount > 0;

  let level: RecommendationPriorityLevel;
  let rationale: string;
  if (input.score < 50 || input.apparentGaps >= 2 || unresolvedMustHaves >= 3) {
    level = 'low';
    if (input.apparentGaps >= 2 || unresolvedMustHaves >= 3) {
      rationale = `${unresolvedMustHaves} critère(s) obligatoire(s) restent à confirmer ou présentent un écart apparent, dont ${input.apparentGaps} écart(s) de durée ou de niveau. Priorise d’abord des offres plus proches de ton profil, puis reviens sur celle-ci si tu peux confirmer les éléments manquants.`;
    } else {
      rationale = 'Le score de correspondance documentée est inférieur à 50/100. Cette offre semble moins alignée avec les profils ciblés et mérite une priorité plus faible.';
    }
  } else if (
    hasExplicitMustHaves &&
    input.score >= 75 &&
    input.confidence >= 65 &&
    input.apparentGaps === 0 &&
    unresolvedMustHaves <= 1 &&
    input.supportedMustHaves + input.partialMustHaves >= Math.max(1, input.mustHaveCount - 1)
  ) {
    level = 'high';
    rationale = 'La correspondance est élevée et la plupart des exigences obligatoires sont étayées par ton profil. Vérifie le ou les derniers points avant de postuler.';
  } else {
    level = 'medium';
    if (!hasExplicitMustHaves) {
      rationale = 'Le score donne un premier signal, mais aucune liste explicite d’exigences obligatoires n’a été détectée. Garde cette offre dans la liste à examiner plutôt que de la considérer comme une cible prioritaire.';
    } else if (unresolvedMustHaves > 0) {
      rationale = `${input.supportedMustHaves} exigence(s) obligatoire(s) sont étayées et ${input.partialMustHaves} sont partiellement couvertes ; ${unresolvedMustHaves} point(s) obligatoire(s) demandent encore une vérification. Candidature envisageable si les points manquants sont transférables ou peuvent être clarifiés.`;
    } else {
      rationale = 'Le profil présente une correspondance intéressante. Compare les exigences détaillées et les conditions du poste avant de décider de la priorité.';
    }
  }

  const label = level === 'high'
    ? 'Bonne cible'
    : level === 'medium'
      ? 'Candidature envisageable'
      : 'Candidature peu prioritaire';
  const signals = [
    `${input.mustHaveCount} exigence(s) obligatoire(s) analysée(s)`,
    `${input.supportedMustHaves} étayée(s)`,
    `${input.partialMustHaves} partiellement couverte(s)`,
    `${unresolvedMustHaves} à confirmer`,
  ];
  if (input.apparentGaps) signals.push(`${input.apparentGaps} écart(s) apparent(s)`);
  if (!hasExplicitMustHaves) signals.push('liste d’exigences obligatoires non détectée');

  return {
    level,
    label,
    rationale,
    mustHaveCount: input.mustHaveCount,
    supportedMustHaves: input.supportedMustHaves,
    partialMustHaves: input.partialMustHaves,
    unresolvedMustHaves,
    apparentGaps: input.apparentGaps,
    signals,
  };
}

export interface ApplicationAnalysis {
  version: 2;
  language: 'en' | 'fr';
  match: ScoredJob;
  applicationPriority: RecommendationPriority;
  summary: string;
  strengths: SkillFinding[];
  skillsToVerify: SkillFinding[];
  requirements: RequirementFinding[];
  experienceHighlights: ExperienceHighlight[];
  cvRecommendations: string[];
  pointsToCheck: string[];
  limitations: string[];
}

const SKILLS: Record<string, string[]> = {
  'Node.js': ['node.js', 'nodejs', 'node js'],
  TypeScript: ['typescript', 'type script'],
  JavaScript: ['javascript', 'java script'],
  NestJS: ['nestjs', 'nest.js', 'nest js'],
  React: ['react', 'react.js', 'reactjs'],
  Angular: ['angular', 'angularjs', 'angular js'],
  GraphQL: ['graphql', 'graph ql'],
  MongoDB: ['mongodb', 'mongo db'],
  CouchDB: ['couchdb', 'couch db'],
  SQL: ['sql', 'mysql', 'sqlite', 'sql server'],
  PostgreSQL: ['postgresql', 'postgres'],
  Django: ['django'],
  'Django REST Framework': ['django rest framework', 'drf'],
  'Google Cloud Platform': ['google cloud platform', 'gcp'],
  Docker: ['docker', 'containerization', 'containerisation'],
  Kubernetes: ['kubernetes', 'k8s'],
  Java: ['java'],
  'Spring Boot': ['spring boot', 'springboot'],
  Python: ['python'],
  Ruby: ['ruby'],
  Go: ['golang'],
  AWS: ['aws', 'amazon web services'],
  ClickHouse: ['clickhouse', 'click house'],
  'REST API': ['rest api', 'rest apis', 'restful api', 'restful apis'],
  Testing: ['unit test', 'unit tests', 'testing', 'test-driven', 'jest', 'junit'],
  Git: ['git', 'github'],
  'Code review': ['code review', 'code reviews', 'pull request', 'pull requests'],
  ETL: ['etl', 'data ingestion', 'data pipeline', 'data pipelines', 'scraper', 'scrapers', 'crawlers'],
  Monitoring: ['monitoring', 'observability', 'prometheus', 'grafana'],
  'Message queues': ['message queue', 'message queues', 'queue systems', 'rabbitmq', 'kafka'],
  Performance: ['performance', 'optimize queries', 'optimise queries', 'query optimization', 'query optimisation', 'under heavy load'],
  Terraform: ['terraform'],
  Azure: ['azure', 'azure devops'],
  Ansible: ['ansible'],
  Jenkins: ['jenkins'],
  'GitHub Actions': ['github actions'],
};

const normalize = (value: unknown) => String(value ?? '').toLocaleLowerCase('fr-BE')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9+#]+/g, ' ').replace(/\s+/g, ' ').trim();

function containsPhrase(text: string, phrase: string): boolean {
  const haystack = ` ${normalize(text)} `;
  const needle = ` ${normalize(phrase)} `;
  return Boolean(normalize(phrase)) && haystack.includes(needle);
}

function skillWasMentioned(text: string, name: string): boolean {
  if (name === 'Go') return /\bgolang\b|(?:ruby\s*[,/]\s*python\s*[,/]\s*go\b)|\bgo\s+(?:language|programming)\b/i.test(text);
  return (SKILLS[name] || [name]).some(alias => containsPhrase(text, alias));
}

function profileSkill(profileWrap: any, name: string): any | undefined {
  const skills = profileWrap?.profile?.skills || profileWrap?.skills || [];
  const aliases = SKILLS[name] || [name];
  return skills.find((item: any) => {
    const itemName = normalize(item.name);
    return itemName === normalize(name) || aliases.some(alias => itemName === normalize(alias));
  });
}

function profileExperiences(profileWrap: any): any[] {
  const items = profileWrap?.profile?.experience || profileWrap?.experience || [];
  return Array.isArray(items) ? items : [];
}

function profileEducation(profileWrap: any): any[] {
  const items = profileWrap?.profile?.education || profileWrap?.education || [];
  return Array.isArray(items) ? items : [];
}

function experienceLabel(experience: any): string {
  return String(experience.company || experience.title || 'Expérience professionnelle');
}

function educationLabel(education: any): string {
  return [education.institution, education.program].filter(Boolean).join(' — ') || 'Formation';
}

function skillAliases(name: string): string[] {
  return SKILLS[name] || [name];
}

function textMentionsSkill(text: string, name: string): boolean {
  return skillAliases(name).some(alias => containsPhrase(text, alias));
}

function evidenceStatus(profileWrap: any, name: string): EvidenceStatus {
  const item = profileSkill(profileWrap, name);
  if (item) {
    const level = normalize(item.level);
    const kind = normalize(item.evidenceType);
    if (kind.includes('training and cv listed') && /medior|intermediate/.test(level)) return 'limited';
    if (/in training|junior in training|training/.test(level)) return 'training';
    if (/junior|limited|past experience|scope to detail|scope to confirm/.test(level)) return 'limited';
    if (kind.includes('professional experience') && !kind.includes('only personal')) return 'professional';
    if (kind.includes('professional') && !/scope to detail|scope to confirm/.test(level) && !/junior|limited|past experience/.test(level)) return 'professional';
    if (kind.includes('training') && !kind.includes('professional experience')) return 'training';
    return 'limited';
  }

  // Some facts are documented in work history or course topics instead of the skills list.
  // Treat these as evidence, not as proof of an advanced level.
  const experiences = profileExperiences(profileWrap);
  const professionalText = experiences.map((experience: any) => [
    experience.title,
    experience.company,
    experience.focus,
    ...(Array.isArray(experience.stack) ? experience.stack : []),
    ...(Array.isArray(experience.responsibilities) ? experience.responsibilities : []),
    experience.domain,
  ].join(' ')).join('\n');
  if (textMentionsSkill(professionalText, name)) return 'professional';

  const educationText = profileEducation(profileWrap).map((education: any) => [
    education.institution,
    education.program,
    ...(Array.isArray(education.topics) ? education.topics : []),
  ].join(' ')).join('\n');
  if (textMentionsSkill(educationText, name)) return 'training';
  return 'not_documented';
}

function statusLabel(status: EvidenceStatus): string {
  return ({ professional: 'Expérience professionnelle', training: 'Formation', limited: 'Expérience limitée / à préciser', not_documented: 'Non documenté dans le profil' })[status];
}

function requirementStatusLabel(status: RequirementStatus): string {
  return ({ supported: 'Étayé par le profil', partial: 'Partiel / formation', not_documented: 'Non documenté', review: 'À vérifier', gap: 'Écart apparent — à confirmer' })[status];
}

function parseRequirementLines(description: string): Array<{ text: string; category: RequirementCategory }> {
  const lines = String(description || '').replace(/\r/g, '\n').split('\n').map(line => line.trim()).filter(Boolean);
  let category: RequirementCategory = 'responsibility';
  let sectionRecognized = false;
  const found: Array<{ text: string; category: RequirementCategory }> = [];
  const seen = new Set<string>();

  const cleanLine = (line: string) => line
    .replace(/^\s*(?:[-*•▪◦]+|\d+[.)])\s*/, '')
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  for (const raw of lines) {
    const line = cleanLine(raw);
    const n = normalize(line);
    if (!n) continue;
    const isBulletLine = /^\s*(?:[-*•▪◦]+|\d+[.)])\s+/.test(raw);

    if (/^(job requirements|requirements|must have|must-have|required|qualifications|what you bring|your profile|profil recherche|competences requises|pre requis)$/.test(n)) { category = 'must_have'; sectionRecognized = true; continue; }
    if (/^(nice to have|nice-to-have|preferred|bonus|would be a plus|atouts|appreciated|souhaitable)$/.test(n)) { category = 'preferred'; sectionRecognized = true; continue; }
    if (/^(what you ll do|what you will do|responsibilities|your responsibilities|your mission|missions|responsabilites|ce que vous ferez|your focus)$/.test(n)) { category = 'responsibility'; sectionRecognized = true; continue; }
    if (/^(technologies we use|tech stack|technology stack|stack technique|tools we use)$/.test(n)) { category = 'technology'; sectionRecognized = true; continue; }
    if (/^(about the company|who are we|what s in it for you|benefits|about us|a propos de l entreprise|qui sommes nous)$/.test(n)) { category = 'responsibility'; sectionRecognized = true; continue; }
    // Do not interpret LinkedIn UI and promotional material as job requirements.
    if (/premium|reactivate premium|people clicked apply|personnes ont clique|save this job|enregistrer cette offre|postuler|apply now|see how you compare|insights exclusifs/.test(n)) continue;
    if (!sectionRecognized && !isBulletLine) continue;
    if (line.length < 18 || line.length > 420) continue;

    // Short section-like lines are headings, not individual requirements.
    if (!/[.!?:;]/.test(line) && line.length < 58 && !/^[-*•▪◦]/.test(raw) && /^(location|where|our team|the role|the position|your role)$/i.test(line)) continue;
    const key = `${category}:${n}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ text: line, category });
  }

  const byCategory = (c: RequirementCategory, limit: number) => found.filter(x => x.category === c).slice(0, limit);
  const requirements = [
    ...byCategory('must_have', 8),
    ...byCategory('preferred', 5),
    ...byCategory('responsibility', 4),
    ...byCategory('technology', 4),
  ];
  return requirements;
}

function evidenceForSkill(profileWrap: any, name: string): string[] {
  const item = profileSkill(profileWrap, name);
  if (item) {
    const evidence = Array.isArray(item.evidence) ? item.evidence.filter(Boolean) : [];
    const note = String(item.note || '').trim();
    return [...evidence, ...(note ? [note] : [])].slice(0, 3);
  }

  const experiences = profileExperiences(profileWrap);
  const fromExperience = experiences.find((experience: any) => {
    const text = [experience.title, experience.company, experience.focus, experience.domain,
      ...(Array.isArray(experience.stack) ? experience.stack : []),
      ...(Array.isArray(experience.responsibilities) ? experience.responsibilities : [])].join(' ');
    return textMentionsSkill(text, name);
  });
  if (fromExperience) {
    const matchingResponsibility = (fromExperience.responsibilities || []).find((item: string) => textMentionsSkill(item, name));
    return [`${fromExperience.company || fromExperience.title || 'Expérience professionnelle'}${matchingResponsibility ? ` : ${matchingResponsibility}` : ` : technologie ou pratique mentionnée dans l’expérience`}`].slice(0, 3);
  }

  const education = profileEducation(profileWrap).find((item: any) => textMentionsSkill([item.program, ...(item.topics || [])].join(' '), name));
  if (education) return [`${education.institution || 'Formation'} — ${education.program || 'formation'} : thème couvert au programme`];
  return [];
}

function experienceMatches(jobText: string, profileWrap: any): ExperienceHighlight[] {
  const normalizedText = normalize(jobText);
  const highlights: ExperienceHighlight[] = [];
  const add = (source: string, title: string, evidence: string) => {
    if (!highlights.some(x => x.source === source && x.evidence === evidence)) highlights.push({ source, title, evidence });
  };

  const categories = [
    { job: /data|database|etl|scraper|crawler|pipeline|json|excel|report|query|sql|mongodb|postgres/, profile: /data|database|etl|pipeline|json|excel|report|query|sql|mongodb|postgres/ },
    { job: /api|backend|microservice|service|data model|graphql|nestjs|node|typescript/, profile: /api|backend|microservice|service|data model|graphql|nestjs|node|typescript/ },
    { job: /radiolog|medical imaging|imagerie medicale|healthcare|hospital/, profile: /radiolog|medical imaging|imagerie medicale|healthcare|hospital/ },
    { job: /docker|kubernetes|aws|infrastructure|deployment|deploy|monitoring|observability|production|server|ssh|ci cd/, profile: /docker|kubernetes|aws|infrastructure|deployment|monitoring|observability|server|ssh|ci cd/ },
  ];

  for (const experience of profileExperiences(profileWrap)) {
    const details = [
      experience.title,
      experience.focus,
      experience.domain,
      ...(Array.isArray(experience.stack) ? experience.stack : []),
      ...(Array.isArray(experience.responsibilities) ? experience.responsibilities : []),
    ];
    const normalizedDetails = normalize(details.join(' '));
    if (!categories.some(category => category.job.test(normalizedText) && category.profile.test(normalizedDetails))) continue;
    const responsibilities = (experience.responsibilities || []).filter((item: string) => {
      const normalizedItem = normalize(item);
      return categories.some(category => category.job.test(normalizedText) && category.profile.test(normalizedItem));
    });
    add(
      experienceLabel(experience),
      String(experience.title || 'Expérience professionnelle'),
      String(responsibilities.join(' ') || experience.focus || experience.domain || 'Expérience renseignée dans le profil.'),
    );
  }

  if (/react|frontend|front end|user interface|web application/.test(normalizedText)) {
    const projects = profileWrap?.profile?.projects || profileWrap?.projects || [];
    for (const project of Array.isArray(projects) ? projects : []) {
      const projectText = normalize([project.name, project.description, ...(project.stack || [])].join(' '));
      if (!/react|frontend|front end|user interface|web application/.test(projectText)) continue;
      add(String(project.name || 'Projet personnel'), 'Projet', String(project.description || 'Projet renseigné dans le profil.'));
    }
  }

  if (/docker|kubernetes|aws|infrastructure|deployment|deploy|monitoring|observability|production|server|ssh|ci cd/.test(normalizedText)) {
    for (const education of profileEducation(profileWrap)) {
      const educationText = normalize([education.program, education.institution, ...(education.topics || [])].join(' '));
      if (!/devops|docker|kubernetes|terraform|azure|jenkins|ansible|monitoring|observability/.test(educationText)) continue;
      add(educationLabel(education), 'Formation et travaux pratiques', `Formation documentée : ${education.program || education.institution}.`);
    }
  }

  return highlights.slice(0, 5);
}

function monthIndex(value: unknown, end = false): number | null {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const month = text.match(/^(\d{4})-(\d{2})$/);
  if (month) {
    const year = Number(month[1]);
    const m = Number(month[2]);
    if (m < 1 || m > 12) return null;
    return year * 12 + (m - 1) + (end ? 1 : 0);
  }
  const year = text.match(/^(\d{4})$/);
  if (year) return Number(year[1]) * 12 + (end ? 12 : 0);
  return null;
}

function mergeMonthIntervals(intervals: Array<{ start: number; end: number }>): number {
  if (!intervals.length) return 0;
  const sorted = intervals.filter(x => x.end > x.start).sort((a, b) => a.start - b.start);
  if (!sorted.length) return 0;
  const merged: Array<{ start: number; end: number }> = [];
  for (const current of sorted) {
    const previous = merged[merged.length - 1];
    if (!previous || current.start > previous.end) merged.push({ ...current });
    else previous.end = Math.max(previous.end, current.end);
  }
  return merged.reduce((sum, item) => sum + item.end - item.start, 0);
}

function documentedBackendMonths(profileWrap: any): number | null {
  const intervals: Array<{ start: number; end: number }> = [];
  for (const experience of profileExperiences(profileWrap)) {
    const text = normalize([
      experience.title,
      experience.focus,
      experience.domain,
      ...(Array.isArray(experience.stack) ? experience.stack : []),
      ...(Array.isArray(experience.responsibilities) ? experience.responsibilities : []),
    ].join(' '));
    const backendEvidence = /backend|back end|node js|nodejs|nestjs|microservice|graphql api|server side/.test(text);
    if (!backendEvidence) continue;
    const start = monthIndex(experience.startDate);
    const end = monthIndex(experience.endDate, true);
    if (start === null || end === null || end <= start) continue;
    intervals.push({ start, end });
  }
  return intervals.length ? mergeMonthIntervals(intervals) : null;
}

function durationLabel(months: number): string {
  const years = Math.floor(months / 12);
  const remainingMonths = months % 12;
  const yearLabel = years === 1 ? 'an' : 'ans';
  if (years && remainingMonths) return `${years} ${yearLabel} et ${remainingMonths} mois`;
  if (years) return `${years} ${yearLabel}`;
  return `${remainingMonths} mois`;
}

function startupEvidence(profileWrap: any): string | null {
  const experience = profileExperiences(profileWrap).find((item: any) => {
    const context = normalize([item.domain, item.focus, ...(item.responsibilities || [])].join(' '));
    return /startup|scale up|fintech|saas/.test(context);
  });
  return experience ? `${experienceLabel(experience)} : environnement startup/SaaS mentionné dans le profil.` : null;
}

function evaluateRequirement(text: string, category: RequirementCategory, profileWrap: any): RequirementFinding {
  const mentionedSkills = Object.keys(SKILLS).filter(name => skillWasMentioned(text, name));
  const skillEvidence = mentionedSkills.map(name => ({ name, status: evidenceStatus(profileWrap, name), evidence: evidenceForSkill(profileWrap, name) }));
  const professional = skillEvidence.filter(x => x.status === 'professional');
  const training = skillEvidence.filter(x => x.status === 'training');
  const limited = skillEvidence.filter(x => x.status === 'limited');
  const unproven = skillEvidence.filter(x => x.status === 'not_documented');
  const evidence = skillEvidence.filter(x => x.evidence.length).map(x => `${x.name} : ${x.evidence[0]}`).slice(0, 4);
  let status: RequirementStatus = 'not_documented';
  let note = 'Cette exigence n’est pas clairement étayée dans le profil actuel. Cela ne prouve pas que tu ne possèdes pas la compétence : vérifie ton expérience avant de conclure.';
  const n = normalize(text);

  const degreeRequirement = /bachelor|master|degree|diploma|diplome|bachelier|licence|universit/.test(n);
  const equivalentExperienceAllowed = /equivalent professional experience|equivalent work experience|or equivalent experience|experience professionnelle equivalente/.test(n);
  if (degreeRequirement) {
    const backendMonths = documentedBackendMonths(profileWrap);
    if (equivalentExperienceAllowed && backendMonths !== null && backendMonths >= 36) {
      status = 'partial';
      note = `L’annonce accepte un diplôme OU une expérience professionnelle équivalente. Le profil documente environ ${durationLabel(backendMonths)} d’expérience backend (${backendMonths} mois selon les périodes fournies), mais aucun bachelor/master n’est listé. Mets en avant l’expérience et confirme avec le recruteur ce qui est considéré comme équivalent.`;
      const backendExperiences = profileExperiences(profileWrap).filter((experience: any) => {
        const content = normalize([experience.title, experience.focus, ...(experience.stack || [])].join(' '));
        return /backend|back end|node js|nodejs|nestjs|microservice/.test(content);
      });
      evidence.push(...backendExperiences.slice(0, 3).map((experience: any) => `${experienceLabel(experience)} : expérience backend documentée.`));
    } else {
      status = 'review';
      note = equivalentExperienceAllowed
        ? 'L’annonce prévoit une alternative par expérience professionnelle équivalente. Le profil ne documente pas de diplôme universitaire ; vérifie si l’expérience présentée satisfait cette alternative.'
        : 'Le profil ne liste pas de diplôme universitaire correspondant. Vérifie si le diplôme est strictement obligatoire et n’en revendique pas un qui n’a pas été obtenu.';
    }
  } else {
    const requiredYearsMatch = n.match(/(\d+)\+?\s+years?\s+(?:of\s+)?(?:professional\s+)?experience/);
    const isBackendTenureRequirement = Boolean(requiredYearsMatch) && /professional experience.{0,55}(?:back end|backend) developer|(?:back end|backend) developer.{0,45}(?:professional experience|years? of experience)|experience professionnelle.{0,60}developpeur backend/.test(n);
    if (isBackendTenureRequirement && requiredYearsMatch) {
      const requestedMonths = Number(requiredYearsMatch[1]) * 12;
      const documentedMonths = documentedBackendMonths(profileWrap);
      if (documentedMonths === null) {
        status = 'review';
        note = 'L’annonce précise une durée d’expérience backend, mais les dates des expériences pertinentes ne sont pas suffisamment renseignées pour comparer la durée. Vérifie et complète les dates.';
      } else if (documentedMonths < requestedMonths) {
        status = 'gap';
        const shortfall = requestedMonths - documentedMonths;
        note = `Les périodes backend documentées couvrent environ ${durationLabel(documentedMonths)} (${documentedMonths} mois), alors que l’annonce demande ${Number(requiredYearsMatch[1])}+ ans. Cela crée un écart apparent d’environ ${durationLabel(shortfall)} sur les éléments actuellement enregistrés ; cet écart reste à confirmer. Si une autre expérience pertinente manque au profil, ajoute-la avant de conclure.`;
        evidence.push(`Expériences datées : environ ${durationLabel(documentedMonths)} de backend documenté.`);
      } else {
        status = 'partial';
        note = `Les périodes backend documentées totalisent environ ${durationLabel(documentedMonths)}, ce qui atteint le seuil de durée annoncé. Le périmètre exact des responsabilités et leur continuité restent à confirmer.`;
        evidence.push(`Expériences datées : environ ${durationLabel(documentedMonths)} de backend documenté.`);
      }
    } else if (/\d+\+?\s*years?.{0,50}\bpython\b|\bpython\b.{0,50}\d+\+?\s*years?/.test(n) && evidenceStatus(profileWrap, 'Python') === 'not_documented') {
      status = 'not_documented';
      note = 'L’annonce demande une durée d’expérience pratique en Python, mais le profil ne documente actuellement ni utilisation professionnelle ni durée de pratique Python. Cela reste à confirmer ; ne présente pas cette expérience comme acquise sans élément concret.';
    } else if (/previous startup experience|startup experience|experience in a startup|start up experience|experience in a scale up|experience in a scale-up/.test(n)) {
      const startup = startupEvidence(profileWrap);
      if (startup) {
        status = 'supported';
        note = 'Le profil mentionne un environnement startup/SaaS. Cette expérience peut être pertinente pour le critère ; la taille et le stade exact de l’entreprise restent à vérifier.';
        evidence.push(startup);
      } else {
        status = 'review';
        note = 'Le profil ne documente pas explicitement un environnement startup. Vérifie si l’un de tes employeurs correspond à la définition du recruteur.';
      }
    } else if (/software architecture|architecture principles|architectural principles|design patterns|system design|principes d architecture|patterns de conception/.test(n)) {
      const experiences = profileExperiences(profileWrap);
      const architectureEvidence = experiences.filter((experience: any) => {
        const content = normalize([experience.title, experience.focus, ...(experience.stack || []), ...(experience.responsibilities || [])].join(' '));
        return /microservice|graphql api|modular|modulaire|refactoring|refactor/.test(content);
      });
      if (architectureEvidence.length) {
        status = 'partial';
        note = 'Le profil documente des expériences liées aux API, aux services ou à la modularité. Cela apporte des éléments pertinents pour l’architecture, mais les design patterns précis et le niveau de responsabilité architecturale ne sont pas détaillés.';
        evidence.push(...architectureEvidence.slice(0, 3).map((experience: any) => `${experienceLabel(experience)} : expérience liée à l’architecture logicielle.`));
      }
    } else if (/problem solving|problem-solving|debugging skills|debugging|troubleshoot|troubleshooting|resolution de problemes|depannage/.test(n)) {
      const experiences = profileExperiences(profileWrap);
      const debuggingEvidence = experiences.filter((experience: any) => {
        const content = normalize([experience.title, experience.focus, ...(experience.responsibilities || [])].join(' '));
        return /refactor|performance|under heavy load|ssh|troubleshoot|maintenance|debug/.test(content);
      });
      if (debuggingEvidence.length) {
        status = 'partial';
        note = 'Le profil mentionne des expériences de refactoring, de performance, de dépannage ou de maintenance. Ces éléments sont pertinents pour le debugging, mais l’annonce demande une compétence forte qui gagnerait à être illustrée par un exemple concret.';
        evidence.push(...debuggingEvidence.slice(0, 3).map((experience: any) => `${experienceLabel(experience)} : expérience de résolution de problèmes documentée.`));
      }
    } else if (/ability to work independently|work independently|collaboratively|fast paced startup|fast-paced startup|autonom(e|ie)|travail en equipe|working in a team/.test(n)) {
      const startup = startupEvidence(profileWrap);
      const experiences = profileExperiences(profileWrap);
      if (startup || experiences.length) {
        status = 'review';
        note = 'Le parcours documente une expérience en équipe dans le développement de produits et un environnement fintech/SaaS. L’autonomie et la collaboration en contexte rapide ne sont pas prouvées par une réalisation précise : prépare un exemple concret pour l’entretien.';
        if (startup) evidence.push(startup);
      }
    } else if (/interest in devops|interet pour le devops|interest in cybersecurity|interest in cyber security|interet pour la cybersecurite/.test(n)) {
      if (/devops/.test(n) && profileEducation(profileWrap).some((education: any) => /devops engineer/i.test(String(education.program || '')))) {
        status = 'partial';
        note = 'Le profil documente une formation DevOps terminée, mais l’intérêt personnel pour ce domaine n’est pas formulé explicitement. À confirmer si utile pour la candidature.';
        const education = profileEducation(profileWrap).find((item: any) => /devops engineer/i.test(String(item.program || '')));
        if (education) evidence.push(`${educationLabel(education)} : formation DevOps documentée.`);
      }
    } else if (/postgresql|postgres/.test(n) && /database|databases|relational|base de donnees|data model|query/.test(n)) {
      const postgresStatus = evidenceStatus(profileWrap, 'PostgreSQL');
      const mongoStatus = evidenceStatus(profileWrap, 'MongoDB');
      const couchStatus = evidenceStatus(profileWrap, 'CouchDB');
      const sqlStatus = evidenceStatus(profileWrap, 'SQL');
      if (postgresStatus === 'professional') {
        status = 'supported';
        note = 'PostgreSQL est explicitement étayé par le profil ; confirme que le niveau de modélisation et d’optimisation demandé correspond à ton expérience.';
      } else if (mongoStatus === 'professional' || couchStatus === 'professional' || sqlStatus === 'training' || sqlStatus === 'limited') {
        status = 'partial';
        note = `Le profil documente MongoDB/CouchDB en contexte professionnel${sqlStatus === 'training' || sqlStatus === 'limited' ? ' ainsi que SQL et la modélisation de données via le CV/la formation' : ''}, mais ne documente pas d’utilisation directe de PostgreSQL. La partie relationnelle et l’optimisation de requêtes restent à confirmer.`;
        evidence.push(...['MongoDB', 'CouchDB', 'SQL'].filter(skill => evidenceStatus(profileWrap, skill) === 'professional' || evidenceStatus(profileWrap, skill) === 'training' || evidenceStatus(profileWrap, skill) === 'limited').map(skill => `${skill} : expérience ou formation documentée.`));
      }
    } else if (/database|databases|base de donnees|data model|query|queries|optimis(e|ing) queries|modele de donnees/.test(n) && ['MongoDB', 'CouchDB', 'SQL'].some(skill => evidenceStatus(profileWrap, skill) === 'professional' || evidenceStatus(profileWrap, skill) === 'limited' || evidenceStatus(profileWrap, skill) === 'training')) {
      const dbSkills = ['MongoDB', 'CouchDB', 'SQL'].filter(skill => ['professional', 'limited', 'training'].includes(evidenceStatus(profileWrap, skill)));
      const documentedMonths = documentedBackendMonths(profileWrap);
      const hasDuration = /\b\d+\s*years?\b|\b\d+\s*ans\b/.test(n);
      status = hasDuration ? 'partial' : (dbSkills.some(skill => evidenceStatus(profileWrap, skill) === 'professional') ? 'supported' : 'partial');
      note = hasDuration
        ? `Les expériences backend datées couvrent environ ${documentedMonths === null ? 'une durée non calculable' : durationLabel(documentedMonths)} ; les stacks professionnelles mentionnent ${dbSkills.join(', ')}. Le périmètre exact de la modélisation des données et de l’optimisation des requêtes à grande échelle n’est pas assez détaillé pour confirmer toute l’exigence.`
        : `Le profil documente une pratique de base de données (${dbSkills.join(', ')}). Confirme que les opérations et le volume demandés correspondent à ton expérience réelle.`;
      evidence.push(...dbSkills.map(skill => `${skill} : technologie ou formation renseignée dans le profil.`));
    } else if (/at least one|one of/.test(n) && /backend language|programming language|ruby.*python.*go|ruby.*go.*python/.test(n) && (evidenceStatus(profileWrap, 'Node.js') === 'professional' || evidenceStatus(profileWrap, 'TypeScript') === 'professional')) {
      status = 'partial';
      note = 'Le profil documente une expérience backend professionnelle en Node.js/TypeScript, tandis que l’annonce cite Ruby/Python/Go comme exemples. Vérifie si une expérience backend transférable est acceptée ; ne revendique pas Ruby, Python ou Go sans expérience réelle.';
      evidence.push('Node.js / TypeScript : expérience backend professionnelle documentée.');
    } else if (/building and maintaining apis|api or services|api|backend|microservice/.test(n) && ['Node.js', 'TypeScript', 'NestJS', 'GraphQL', 'REST API'].some(skill => evidenceStatus(profileWrap, skill) === 'professional')) {
      const technical = ['Node.js', 'TypeScript', 'NestJS', 'GraphQL', 'REST API'].filter(skill => evidenceStatus(profileWrap, skill) === 'professional');
      status = /test|code review|git/.test(n) ? 'partial' : 'supported';
      note = status === 'partial'
        ? `Le développement backend et les API sont étayés (${technical.join(', ')}). La preuve détaillée des tests, de Git et des revues de code n’est pas précisée dans le profil actuel.`
        : `Le profil contient une expérience professionnelle du backend et des API (${technical.join(', ')}). Vérifie l'adéquation avec l’architecture et les pratiques précises de l’équipe.`;
      evidence.push(`Expérience professionnelle : ${technical.join(', ')}.`);
    } else if (professional.length > 0 && (training.length > 0 || limited.length > 0 || unproven.length > 0)) {
      status = 'partial';
      note = `Une partie de cette exigence est étayée (${professional.map(x => x.name).join(', ')}), mais d’autres éléments sont en formation, limités ou non documentés (${[...training, ...limited, ...unproven].map(x => x.name).join(', ')}).`;
    } else if (professional.length > 0) {
      status = 'supported';
      note = `Le profil contient une expérience professionnelle pertinente pour : ${professional.map(x => x.name).join(', ')}. Vérifie que les responsabilités exactes correspondent à ce qui est demandé.`;
    } else if (training.length > 0 || limited.length > 0) {
      status = 'partial';
      note = `Le profil fait état d'une formation ou d'une pratique limitée pour : ${[...training, ...limited].map(x => x.name).join(', ')}. Présente ce niveau avec précision et ne le transforme pas en expérience de production.`;
    } else if (category === 'responsibility') {
      status = 'review';
      note = 'Il s’agit d’une responsabilité du poste plutôt que d’une technologie isolée. Compare-la aux expériences détaillées ci-dessous et confirme ce que tu as réellement fait.';
    }
  }

  return { text, category, status, label: requirementStatusLabel(status), evidence: [...new Set(evidence)], note };
}

function detectLanguage(text: string): 'en' | 'fr' {
  const normalized = normalize(text);
  const en = (normalized.match(/\b(the|you|your|we|with|experience|requirements|responsibilities|team|developer|engineer|what|will|and|for|looking|role|position)\b/g) || []).length;
  const fr = (normalized.match(/\b(le|la|les|des|vous|votre|nous|avec|experience|competences|responsabilites|equipe|developpeur|poste|recherche|pour|dans|une|un)\b/g) || []).length;
  return en >= fr ? 'en' : 'fr';
}

function summarizeFocus(text: string, language: 'en' | 'fr'): string {
  const normalized = normalize(text);
  const topics: string[] = [];
  if (/etl|pipeline|data ingestion|scraper|crawler|json|data processing/.test(normalized)) topics.push(language === 'en' ? 'data processing and ingestion' : 'traitement et ingestion de données');
  if (/api|backend|microservice|service/.test(normalized)) topics.push(language === 'en' ? 'backend services and APIs' : 'services backend et API');
  if (/database|databases|postgres|mongodb|sql|data model/.test(normalized)) topics.push(language === 'en' ? 'database-backed applications' : 'applications reposant sur des bases de données');
  if (/performance|monitoring|observability|production|incident/.test(normalized)) topics.push(language === 'en' ? 'performance and production reliability' : 'performance et fiabilité en production');
  return [...new Set(topics)].slice(0, 3).join(language === 'en' ? ', ' : ', ');
}

function buildCoverLetter(job: any, target: any, profileWrap: any, analysis: ApplicationAnalysis): string {
  const profile = profileWrap?.profile || {};
  const fullName = profile.fullName || (analysis.language === 'en' ? '[Your name]' : '[Votre nom]');
  const role = job.title || '[Intitulé du poste]';
  const company = job.company || '[Nom de l’entreprise]';
  const focus = summarizeFocus(job.description || '', analysis.language);
  const isJavaTarget = target.id === 'java-junior-internship';
  const experienceHighlights = experienceMatches(`${job.title || ''}\n${job.description || ''}`, profileWrap).slice(0, 3);
  const experienceSummary = experienceHighlights.map(item => `${item.source} (${item.title}) : ${item.evidence}`).join(' ');
  const professionalSkills = (profile.skills || [])
    .filter((skill: any) => /professional/.test(normalize(skill.evidenceType || skill.level)))
    .map((skill: any) => skill.name)
    .filter(Boolean)
    .slice(0, 5);
  const javaEducation = profileEducation(profileWrap).find((education: any) =>
    /java|spring boot/.test(normalize([education.program, ...(education.topics || [])].join(' '))),
  );
  const relevantProjects = (profile.projects || []).filter((project: any) =>
    /react|frontend|front end|user interface/.test(normalize([project.name, project.description, ...(project.stack || [])].join(' '))),
  );

  if (analysis.language === 'en') {
    const paragraphs = [
      `Dear Hiring Team,\n\nI am applying for the ${role} position at ${company}. My background includes ${professionalSkills.length ? `experience or training with ${professionalSkills.join(', ')}` : 'the experience and skills described in my profile'}.`,
    ];
    if (experienceSummary) paragraphs.push(`Relevant experience from my profile: ${experienceSummary}`);
    if (isJavaTarget) {
      if (javaEducation) {
        const status = javaEducation.status === 'in_progress' ? 'I am currently completing' : 'My profile includes';
        const institution = javaEducation.institution ? ` at ${javaEducation.institution}` : '';
        paragraphs.push(`${status} ${javaEducation.program || 'Java/Spring Boot training'}${institution}. I am interested in a junior or trainee role where I can build on my documented experience while developing these skills.`);
      } else {
        paragraphs.push('I am interested in a junior or trainee role and will describe my current Java and Spring Boot experience accurately.');
      }
    } else if (relevantProjects.length) {
      paragraphs.push(`Relevant project work includes: ${relevantProjects.slice(0, 2).map((project: any) => `${project.name || 'a project'} — ${project.description || (project.stack || []).join(', ')}`).join('; ')}.`);
    }
    if (focus) paragraphs.push(`The role particularly interests me because of its focus on ${focus}. I would welcome the opportunity to discuss how my documented backend and data-processing experience could contribute to your team.`);
    else paragraphs.push('I would welcome the opportunity to discuss the team’s priorities and how my background could contribute to your projects.');
    paragraphs.push(`Thank you for your time and consideration.\n\nKind regards,\n${fullName}`);
    return paragraphs.join('\n\n');
  }

  const paragraphs = [
    `Madame, Monsieur,\n\nJe vous présente ma candidature au poste de ${role} chez ${company}. Mon profil fait état de ${professionalSkills.length ? `compétences ou expériences en ${professionalSkills.join(', ')}` : 'compétences et expériences décrites dans mon profil'}.`,
  ];
  if (experienceSummary) paragraphs.push(`Expériences pertinentes renseignées dans mon profil : ${experienceSummary}`);
  if (isJavaTarget) {
    if (javaEducation) {
      const status = javaEducation.status === 'in_progress' ? 'Je suis actuellement' : 'Mon profil mentionne';
      const institution = javaEducation.institution ? ` à ${javaEducation.institution}` : '';
      paragraphs.push(`${status} la formation ${javaEducation.program || 'Java/Spring Boot'}${institution}. Je recherche une opportunité junior ou trainee pour valoriser mon expérience documentée tout en développant ces compétences.`);
    } else {
      paragraphs.push('Je recherche une opportunité junior ou trainee et présenterai avec précision mon niveau actuel en Java et Spring Boot.');
    }
  } else if (relevantProjects.length) {
    paragraphs.push(`Parmi les projets pertinents renseignés dans mon profil : ${relevantProjects.slice(0, 2).map((project: any) => `${project.name || 'un projet'} — ${project.description || (project.stack || []).join(', ')}`).join('; ')}.`);
  }
  if (focus) paragraphs.push(`Cette opportunité m’intéresse notamment pour son orientation vers ${focus}. Je serais heureux d’échanger sur la manière dont mon expérience backend et en traitement de données, étayée par mon parcours, pourrait contribuer à votre équipe.`);
  else paragraphs.push('Je serais heureux d’échanger sur les priorités de votre équipe et sur la manière dont mon parcours pourrait contribuer à vos projets.');
  paragraphs.push(`Je vous remercie pour l’attention portée à ma candidature.\n\nCordialement,\n${fullName}`);
  return paragraphs.join('\n\n');
}

function buildCvRecommendations(job: any, target: any, profileWrap: any, analysis: ApplicationAnalysis): string[] {
  const text = `${job.title || ''}\n${job.description || ''}`;
  const result: string[] = [];
  const profile = profileWrap?.profile || profileWrap || {};

  result.push(`Titre conseillé pour cette candidature : ${target.id === 'java-junior-internship' ? 'Junior Java / Backend Developer | Java, Spring Boot, REST APIs (training in progress)' : target.id === 'fullstack-medior' ? 'Full Stack Developer | TypeScript, Node.js, NestJS, React' : 'Backend Developer | Node.js, TypeScript, NestJS, APIs & Data Processing'}.`);

  const relevantExperience = experienceMatches(text, profileWrap);
  for (const experience of relevantExperience.slice(0, 3)) {
    result.push(`Mets en valeur ${experience.title} (${experience.source}) : ${experience.evidence}`);
  }
  const relevantProjects = (profile.projects || []).filter((project: any) =>
    /react|frontend|front end|user interface/.test(normalize([project.name, project.description, ...(project.stack || [])].join(' '))),
  );
  if (/react|frontend|front end|user interface/i.test(text) && relevantProjects.length) {
    result.push(`Pour un poste frontend/fullstack, présente le ou les projets pertinents renseignés dans ton profil : ${relevantProjects.slice(0, 2).map((project: any) => project.name || project.description).filter(Boolean).join(', ')}.`);
  }
  if (/docker|kubernetes|aws|terraform|azure|jenkins|ansible|monitoring|observability/i.test(text)) {
    result.push('Distingue les outils DevOps vus en formation des compétences utilisées récemment en production. Ne présente pas Docker, Kubernetes, AWS ou les outils IaC comme de l’expérience de production si ce n’est pas le cas.');
  }
  if (target.id === 'java-junior-internship' || /spring boot|\bjava\b/i.test(text)) {
    const training = profileEducation(profileWrap).find((education: any) =>
      /java|spring boot/.test(normalize([education.program, ...(education.topics || [])].join(' '))),
    );
    if (training) result.push(`Présente ${training.program || 'Java / Spring Boot'} dans la rubrique Formation et indique son statut réel. Ne le présente pas comme une expérience professionnelle si ce n'est pas le cas.`);
  }
  const notDocumented = analysis.skillsToVerify.filter(x => x.status === 'not_documented').map(x => x.name);
  if (notDocumented.length) result.push(`Ne rajoute pas comme compétences acquises les technologies non documentées suivantes : ${[...new Set(notDocumented)].slice(0, 8).join(', ')}. Si tu les connais réellement, complète d’abord le profil avec le contexte et le niveau exact.`);
  if (/bachelor|master|degree|diploma|bachelier|licence|universit/i.test(text)) {
    if (/equivalent professional experience|or equivalent experience|equivalent work experience/i.test(text)) result.push('L’annonce accepte un diplôme ou une expérience professionnelle équivalente. Mets en avant les expériences pertinentes documentées dans ton profil sans revendiquer un diplôme qui n’a pas été obtenu ; confirme avec le recruteur ce qu’il accepte comme équivalence.');
    else result.push('Vérifie l’exigence de diplôme : le profil ne documente pas de diplôme de bachelor/master. Ne laisse pas entendre que tu en possèdes un si ce n’est pas le cas.');
  }
  result.push('Adapte les mots-clés seulement lorsqu’ils correspondent à une expérience, un projet ou une formation vérifiable. Ne modifie pas les intitulés ni les dates pour correspondre artificiellement à l’annonce.');
  if (!profile.projects?.length) result.push('Ajoute un lien GitHub ou une démonstration si tu as un projet pertinent et publiable.');
  return [...new Set(result)];
}

export function scoreExplicitMustHaveRequirements(description: string, profileWrap: any): {
  count: number;
  value: number | null;
  confidence: number | null;
  state: 'matched' | 'partial' | 'missing' | 'unknown';
  explanation: string;
  supportedCount: number;
  partialCount: number;
  notDocumentedCount: number;
  reviewCount: number;
  gapCount: number;
} {
  const items = parseRequirementLines(description).filter(item => item.category === 'must_have');
  if (!items.length) return {
    count: 0, value: null, confidence: null, state: 'unknown',
    explanation: 'Aucune section explicite « exigences obligatoires » reconnue ; les critères généraux du poste restent à vérifier.',
    supportedCount: 0, partialCount: 0, notDocumentedCount: 0, reviewCount: 0, gapCount: 0,
  };
  const findings = items.map(item => evaluateRequirement(item.text, item.category, profileWrap));
  const statusCounts = {
    supportedCount: findings.filter(item => item.status === 'supported').length,
    partialCount: findings.filter(item => item.status === 'partial').length,
    notDocumentedCount: findings.filter(item => item.status === 'not_documented').length,
    reviewCount: findings.filter(item => item.status === 'review').length,
    gapCount: findings.filter(item => item.status === 'gap').length,
  };
  // Match-fit value and assessment confidence are separate: an unsupported requirement lowers fit,
  // while a clearly documented gap still has more assessment evidence than a missing profile fact.
  const valueFor = (finding: RequirementFinding) => ({ supported: 1, partial: 0.58, gap: 0.18, review: 0.42, not_documented: 0.15 }[finding.status]);
  const confidenceFor = (finding: RequirementFinding) => ({ supported: 0.95, partial: 0.7, gap: 0.62, review: 0.42, not_documented: 0.18 }[finding.status]);
  const values = findings.map(valueFor);
  const confidenceValues = findings.map(confidenceFor);
  const value = values.reduce<number>((sum, item) => sum + item, 0) / values.length;
  const confidence = confidenceValues.reduce<number>((sum, item) => sum + item, 0) / confidenceValues.length;
  const state: 'matched' | 'partial' | 'missing' = value >= 0.8 ? 'matched' : value >= 0.48 ? 'partial' : 'missing';
  return {
    count: items.length,
    value,
    confidence,
    state,
    explanation: `${items.length} exigence(s) obligatoire(s) extraite(s) de l’annonce. La valeur mesure l’adéquation documentée ; la confiance tient aussi compte des compétences et critères non documentés. Les écarts de durée sont indiqués comme apparents, pas comme une certitude sur tout le parcours.`,
    ...statusCounts,
  };
}

export function buildApplicationDossier(job: any, target: any, profileWrap: any, match: ScoredJob) {
  const description = String(job.description || '');
  const jobText = `${job.title || ''}\n${description}`;
  const language = detectLanguage(jobText);
  const mentioned = Object.keys(SKILLS).filter(name => skillWasMentioned(jobText, name));
  const isBackendRole = /backend|back end|api|microservice|data ingestion|data pipeline|database|developer|engineer/i.test(`${job.title || ''} ${description}`);
  const transferableSkills = isBackendRole ? ['Node.js', 'TypeScript', 'NestJS', 'GraphQL', 'MongoDB', 'CouchDB', 'REST API'] : [];
  const relevantSkillNames = [...new Set([...mentioned, ...transferableSkills])];
  const strengths: SkillFinding[] = relevantSkillNames
    .map(name => ({ name, status: evidenceStatus(profileWrap, name) }))
    .filter(x => x.status === 'professional')
    .map(x => ({ name: x.name, status: x.status, label: statusLabel(x.status), evidence: evidenceForSkill(profileWrap, x.name)[0] || 'Compétence documentée dans le profil professionnel.' }))
    .slice(0, 10);
  const skillsToVerify: SkillFinding[] = mentioned
    .map(name => ({ name, status: evidenceStatus(profileWrap, name) }))
    .filter(x => x.status !== 'professional')
    .map(x => ({ name: x.name, status: x.status, label: statusLabel(x.status), evidence: evidenceForSkill(profileWrap, x.name)[0] || 'Aucune preuve détaillée n’est enregistrée dans le profil.' }))
    .slice(0, 12);

  const requirements = parseRequirementLines(description).map(item => evaluateRequirement(item.text, item.category, profileWrap));
  const mustHaveFindings = requirements.filter(item => item.category === 'must_have');
  const applicationPriority = assessRecommendationPriority({
    score: match.score,
    confidence: match.confidence,
    mustHaveCount: mustHaveFindings.length,
    supportedMustHaves: mustHaveFindings.filter(item => item.status === 'supported').length,
    partialMustHaves: mustHaveFindings.filter(item => item.status === 'partial').length,
    notDocumentedMustHaves: mustHaveFindings.filter(item => item.status === 'not_documented').length,
    reviewMustHaves: mustHaveFindings.filter(item => item.status === 'review').length,
    apparentGaps: mustHaveFindings.filter(item => item.status === 'gap').length,
  });
  const experienceHighlights = experienceMatches(jobText, profileWrap);
  const pointsToCheck: string[] = [];
  if (description.trim().length < 120) pointsToCheck.push('La description de l’offre est courte : colle le texte complet pour améliorer l’analyse.');
  if (!job.company) pointsToCheck.push('Le nom de l’entreprise n’est pas renseigné.');
  if (!job.locationText) pointsToCheck.push('La localisation n’est pas renseignée.');
  if (/bachelor|master|degree|diploma|bachelier|licence|universit/i.test(description)) {
    if (/equivalent professional experience|or equivalent experience|equivalent work experience/i.test(description)) pointsToCheck.push('L’annonce accepte un diplôme OU une expérience professionnelle équivalente. Le CV ne liste pas de bachelor/master ; mets en avant les expériences documentées et confirme l’équivalence avec le recruteur.');
    else pointsToCheck.push('Vérifier l’exigence de diplôme : le profil ne documente actuellement pas de diplôme universitaire.');
  }
  if (/ruby|python|golang|\bgo\b/i.test(description) && !mentioned.some(x => ['Ruby', 'Python', 'Go'].includes(x))) pointsToCheck.push('L’annonce mentionne Ruby, Python ou Go. Le profil documente principalement Node.js/TypeScript pour le backend ; vérifier si ce parcours est recevable.');
  if (skillsToVerify.some(x => x.status === 'training' || x.status === 'limited')) pointsToCheck.push(`Présenter comme formation ou pratique limitée les compétences suivantes : ${skillsToVerify.filter(x => x.status === 'training' || x.status === 'limited').map(x => x.name).join(', ')}.`);
  if (!requirements.length) pointsToCheck.push('Aucune liste de responsabilités/exigences structurée n’a été détectée. Vérifier manuellement la description et les critères impératifs.');

  const strongCount = strengths.length;
  const partialCount = skillsToVerify.filter(x => x.status === 'training' || x.status === 'limited').length;
  let summary = strongCount
    ? `${strongCount} compétence(s) détectée(s) dans l’annonce sont étayées par le profil professionnel.`
    : 'Peu de compétences mentionnées dans cette annonce sont directement étayées par le profil professionnel.';
  if (partialCount) summary += ` ${partialCount} autre(s) compétence(s) sont à présenter comme formation ou pratique limitée.`;
  const tenureGaps = requirements.filter(item => item.status === 'gap').length;
  if (tenureGaps) summary += ` ${tenureGaps} exigence(s) de durée semblent dépasser les périodes actuellement documentées : à confirmer avant de conclure.`;
  if (match.confidence < 65) summary += ' La confiance du score reste modérée : certains critères d’offre ou de profil sont inconnus.';

  const analysis: ApplicationAnalysis = {
    version: 2,
    language,
    match,
    applicationPriority,
    summary,
    strengths,
    skillsToVerify,
    requirements,
    experienceHighlights,
    cvRecommendations: [],
    pointsToCheck: [...new Set(pointsToCheck)],
    limitations: [
      'Analyse locale fondée sur des règles et les données du profil ; aucun modèle d’IA externe n’a été interrogé.',
      '« Non documenté » signifie que le profil ne contient pas de preuve explicite, pas que la compétence est nécessairement absente.',
      'Le dossier doit être relu par le candidat. CareerPilot n’envoie pas automatiquement la candidature et ne vérifie pas les affirmations auprès des anciens employeurs.',
    ],
  };
  analysis.cvRecommendations = buildCvRecommendations(job, target, profileWrap, analysis);
  const coverLetter = buildCoverLetter(job, target, profileWrap, analysis);
  return { analysis, coverLetter, cvRecommendations: analysis.cvRecommendations.join('\n\n') };
}
