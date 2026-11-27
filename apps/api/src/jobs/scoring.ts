import { assessRecommendationPriority, scoreExplicitMustHaveRequirements } from './application-analysis';

export type CriterionState = 'matched' | 'partial' | 'missing' | 'unknown';
export interface Criterion { key: string; label: string; weight: number; state: CriterionState; value: number | null; explanation: string; }
export interface ScoredJob { score: number; confidence: number; priority: 'high' | 'good' | 'possible' | 'low'; breakdown: Criterion[]; flags: string[]; }

const SKILL_ALIASES: Record<string, string[]> = {
  'Node.js': ['node.js', 'nodejs', 'node js'],
  TypeScript: ['typescript', 'type script'],
  JavaScript: ['javascript', 'java script'],
  NestJS: ['nestjs', 'nest.js', 'nest js'],
  React: ['react', 'react.js', 'reactjs'],
  Angular: ['angular', 'angularjs'],
  GraphQL: ['graphql', 'graph ql'],
  MongoDB: ['mongodb', 'mongo db'],
  CouchDB: ['couchdb', 'couch db'],
  'REST API': ['rest api', 'restful api', 'rest apis'],
  SQL: ['sql', 'sql server'],
  PostgreSQL: ['postgresql', 'postgres'],
  MySQL: ['mysql'],
  Python: ['python'],
  Django: ['django'],
  'Django REST Framework': ['django rest framework', 'drf'],
  Ruby: ['ruby'],
  Go: ['golang'],
  AWS: ['aws', 'amazon web services'],
  'Google Cloud Platform': ['google cloud platform', 'gcp'],
  Git: ['git', 'github'],
  Monitoring: ['monitoring', 'observability', 'prometheus', 'grafana'],
  Performance: ['performance', 'query optimization', 'query optimisation', 'optimize queries', 'optimise queries', 'under heavy load'],
  Docker: ['docker', 'containerization', 'containerisation'],
  Kubernetes: ['kubernetes', 'k8s'],
  Java: ['java'],
  'Spring Boot': ['spring boot', 'springboot'],
  Testing: ['testing', 'unit test', 'unit testing', 'jest', 'junit'],
  'Object-Oriented Programming': ['object-oriented', 'object oriented', 'oop', 'programmation orientée objet'],
  Terraform: ['terraform', 'infrastructure as code', 'iac'],
  Azure: ['azure', 'azure devops'],
  Ansible: ['ansible'],
  Jenkins: ['jenkins'],
  'GitHub Actions': ['github actions'],
};
const norm = (s: any) => String(s ?? '').toLocaleLowerCase('fr-BE').normalize('NFD').replace(/[\u0300-\u036f]/g, ' ').replace(/[^a-z0-9+#]+/g, ' ').replace(/\s+/g, ' ').trim();
const containsTerm = (text: string, term: string) => {
  const t = norm(text), n = norm(term);
  if (!t || !n) return false;
  // Match full tokens/phrases to avoid false positives such as Java inside JavaScript.
  return t === n || t.startsWith(`${n} `) || t.endsWith(` ${n}`) || t.includes(` ${n} `);
};
const skillMentioned = (text: string, skill: string) => (SKILL_ALIASES[skill] || [skill]).some(alias => containsTerm(text, alias));
const makeCriterion = (key: string, label: string, weight: number, state: CriterionState, explanation: string): Criterion => ({ key, label, weight, state, value: state === 'matched' ? 1 : state === 'partial' ? 0.5 : state === 'missing' ? 0 : null, explanation });

function detectSeniority(job: any): string {
  const explicit = norm(job.seniority);
  if (explicit && explicit !== 'unknown') return explicit;
  const text = norm(`${job.title} ${job.description}`);
  if (/\b(intern|internship|stage|trainee|graduate)\b/.test(text)) return 'internship';
  if (/\b(junior|jr\.?|entry level|entry-level|débutant)\b/.test(text)) return 'junior';
  if (/\b(lead|principal|staff|engineering manager|manager)\b/.test(text)) return 'senior';
  if (/\b(senior|senior developer|senior engineer|sr\.?|expert)\b/.test(text)) return 'senior';
  if (/\b(medior|mid level|mid-level|intermediate)\b/.test(text)) return 'medior';
  return 'unknown';
}
function candidateSkillStatus(profile: any, skill: string): 'professional' | 'training' | 'listed' | 'absent' {
  const skillItems = (profile.profile?.skills || profile.skills || []);
  const item = skillItems.find((x: any) => norm(x.name) === norm(skill) || (SKILL_ALIASES[skill] || []).some(a => norm(x.name) === norm(a)));
  if (item) {
    const level = norm(item.level);
    const evidenceType = norm(item.evidenceType);
    if (evidenceType.includes('training and cv listed') && /medior|intermediate/.test(level)) return 'listed';
    if (level.includes('in training') || level.includes('junior in training') || level.includes('training')) return 'training';
    if (level.includes('junior') || level.includes('limited') || level.includes('past experience') || level.includes('scope to detail') || level.includes('scope to confirm')) return 'listed';
    if (level.includes('professional experience')) return 'professional';
    if (evidenceType.includes('professional experience')) return 'professional';
    if (evidenceType.includes('professional') && !evidenceType.includes('training')) return 'professional';
    if (evidenceType.includes('training')) return 'training';
    return 'listed';
  }

  const aliases = SKILL_ALIASES[skill] || [skill];
  const experiences = profile.profile?.experience || profile.experience || [];
  const experienceText = (Array.isArray(experiences) ? experiences : []).map((x: any) => [
    x.title, x.focus, x.domain, ...(x.stack || []), ...(x.responsibilities || []),
  ].join(' ')).join('\n');
  if (aliases.some(alias => containsTerm(experienceText, alias))) return 'professional';

  const education = profile.profile?.education || profile.education || [];
  const educationText = (Array.isArray(education) ? education : []).map((x: any) => [
    x.program, x.institution, ...(x.topics || []),
  ].join(' ')).join('\n');
  if (aliases.some(alias => containsTerm(educationText, alias))) return 'training';
  return 'absent';
}

function extractRequestedSkills(text: string): string[] {
  return Object.keys(SKILL_ALIASES).filter(skill => skillMentioned(text, skill));
}

export function scoreJob(job: any, target: any, profile: any, now = new Date()): ScoredJob {
  const text = `${job.title || ''}\n${job.description || ''}`;
  const nTitle = norm(job.title);
  const nText = norm(text);
  const breakdown: Criterion[] = [];
  const flags: string[] = [];

  const titleHit = target.id === 'nodejs-backend-medior'
    ? /\b(backend|back end|node\.js|node js|nodejs|nestjs|typescript developer|développeur backend|développeur node)\b/.test(nTitle)
    : target.id === 'fullstack-medior'
      ? /\b(full stack|fullstack|react developer|frontend|front end|full stack engineer|développeur fullstack)\b/.test(nTitle)
      : /\b(java|spring boot|trainee|internship|intern|stage|graduate)\b/.test(nTitle);
  const broadTitle = /\b(developer|développeur|engineer|ingénieur|software|backend|back end|fullstack|full stack|java|node)\b/.test(nTitle);
  const excluded = (target.excludeTitles || []).some((t: string) => containsTerm(nTitle, t));
  breakdown.push(makeCriterion('title', 'Intitulé du poste', 15, excluded ? 'missing' : titleHit ? 'matched' : broadTitle ? 'partial' : 'missing', excluded ? 'Intitulé éloigné du profil cible.' : titleHit ? 'L’intitulé correspond à la famille de postes recherchée.' : broadTitle ? 'Intitulé technique apparenté ; à vérifier manuellement.' : 'L’intitulé semble éloigné des postes ciblés.'));

  const required = (target.mustHaveSkills || []) as string[];
  const requestedRequired = required.filter(skill => skillMentioned(text, skill));
  if (!requestedRequired.length) {
    breakdown.push(makeCriterion('requiredSkills', 'Compétences essentielles', 15, 'unknown', 'L’annonce ne précise pas suffisamment les compétences essentielles du profil ciblé.'));
  } else {
    const values = requestedRequired.map(skill => {
      const status = candidateSkillStatus(profile, skill);
      if (status === 'professional') return 1;
      if (status === 'training' || status === 'listed') return 0.5;
      return 0;
    });
    const avg = values.reduce<number>((a, b) => a + b, 0) / values.length;
    const state: CriterionState = avg >= 0.99 ? 'matched' : avg > 0 ? 'partial' : 'missing';
    breakdown.push({ ...makeCriterion('requiredSkills', 'Compétences essentielles', 15, state, `${requestedRequired.length} compétence(s) essentielle(s) du profil cible sont mentionnées ; distinction faite entre expérience professionnelle, formation et compétence à confirmer.`), value: avg });
    if (state === 'missing') flags.push('required_skill_gap');
  }

  const explicitRequirements = scoreExplicitMustHaveRequirements(String(job.description || ''), profile);
  if (explicitRequirements.value === null) {
    breakdown.push(makeCriterion('explicitMustHave', 'Exigences obligatoires de l’annonce', 20, 'unknown', explicitRequirements.explanation));
  } else {
    breakdown.push({ ...makeCriterion('explicitMustHave', 'Exigences obligatoires de l’annonce', 20, explicitRequirements.state, explicitRequirements.explanation), value: explicitRequirements.value });
    if (explicitRequirements.state !== 'matched') flags.push('must_have_requirements_need_review');
  }

  const requestedSkills = extractRequestedSkills(text);
  const knownCandidateSkills = requestedSkills.map(skill => ({ skill, status: candidateSkillStatus(profile, skill) })).filter(x => x.status !== 'absent');
  if (!requestedSkills.length) {
    breakdown.push(makeCriterion('preferredSkills', 'Compétences souhaitées', 10, 'unknown', 'Aucune compétence reconnue par le moteur n’a été trouvée dans le texte.'));
  } else {
    const points = requestedSkills.map(skill => {
      const status = candidateSkillStatus(profile, skill);
      if (status === 'professional') return 1;
      if (status === 'training') return 0.5;
      if (status === 'listed') return 0.5;
      return 0;
    });
    const avg = points.reduce<number>((a, b) => a + b, 0) / points.length;
    const state: CriterionState = avg >= 0.8 ? 'matched' : avg >= 0.25 ? 'partial' : 'missing';
    breakdown.push({ ...makeCriterion('preferredSkills', 'Couverture des compétences', 10, state, `${knownCandidateSkills.length} compétence(s) reconnue(s) sur ${requestedSkills.length} détectée(s) dans l’annonce. Les compétences en formation sont pondérées à la baisse.`), value: avg });
  }

  const seniority = detectSeniority(job);
  if (seniority === 'unknown') {
    breakdown.push(makeCriterion('seniority', 'Séniorité', 10, 'unknown', 'Le niveau du poste n’est pas explicitement identifiable.'));
  } else {
    const targets = (target.seniorityTargets || []).map((x: string) => norm(x));
    const jobSeniority = seniority === 'internship' ? ['internship', 'trainee', 'graduate', 'stage'] : [seniority, seniority === 'medior' ? 'intermediate' : seniority];
    const fits = jobSeniority.some(x => targets.includes(norm(x)));
    const maybeFits = (target.id === 'nodejs-backend-medior' || target.id === 'fullstack-medior') && seniority === 'unknown';
    breakdown.push(makeCriterion('seniority', 'Séniorité', 10, fits ? 'matched' : maybeFits ? 'partial' : 'missing', fits ? `Niveau détecté : ${seniority}, compatible avec le profil ciblé.` : `Niveau détecté : ${seniority}, à comparer avec le profil cible ${target.label}.`));
    if (!fits && seniority !== 'unknown') flags.push('seniority_mismatch');
  }

  const stackWanted = target.preferredSkills || [];
  const stackSeen = stackWanted.filter((skill: string) => skillMentioned(text, skill));
  if (!stackSeen.length) {
    breakdown.push(makeCriterion('stack', 'Stack technique', 8, 'unknown', 'La stack attendue n’est pas assez détaillée dans l’annonce.'));
  } else {
    const stackStatus = stackSeen.map((skill: string) => candidateSkillStatus(profile, skill));
    const avg = stackStatus.reduce((sum: number, status: string) => sum + (status === 'professional' ? 1 : status === 'absent' ? 0 : 0.5), 0) / stackStatus.length;
    const state: CriterionState = avg >= 0.8 ? 'matched' : avg > 0 ? 'partial' : 'missing';
    breakdown.push({ ...makeCriterion('stack', 'Stack technique', 8, state, `${stackSeen.length} technologie(s) de la stack ciblée sont présentes dans l’annonce.`), value: avg });
  }

  const domainTerms = ['saas', 'api', 'microservices', 'data integration', 'intégration de données', 'fintech', 'healthcare', 'medical', 'compliance', 'conformité', 'distributed storage'];
  const domainHits = domainTerms.filter(term => containsTerm(nText, term));
  breakdown.push(makeCriterion('domain', 'Domaine et expérience transférable', 4, domainHits.length >= 1 ? 'matched' : nText.length < 80 ? 'unknown' : 'partial', domainHits.length ? `Domaine ou problématique transférable détecté(e) : ${domainHits.slice(0, 3).join(', ')}.` : 'Aucun domaine précis détecté ; les compétences techniques peuvent rester transférables.'));

  const location = norm(job.location_text);
  const mode = norm(job.work_mode);
  if (!location && (!mode || mode === 'unknown')) {
    breakdown.push(makeCriterion('location', 'Localisation et mode de travail', 6, 'unknown', 'Localisation et mode de travail non précisés.'));
  } else {
    const local = /brussels|bruxelles|belgium|belgique|uccle|ixelles|etterbeek|schaerbeek|anderlecht|auderghem|woluwe|forest|watermael|zaventem|vilvoorde|leuven|louvain/.test(location);
    const remoteOk = /remote|hybrid|hybride|télétravail|teletravail/.test(mode) || /remote|hybrid|hybride|télétravail|teletravail/.test(nText);
    const incompatible = !local && !remoteOk && location.length > 0;
    const state = local || remoteOk ? 'matched' : incompatible ? 'missing' : 'partial';
    breakdown.push(makeCriterion('location', 'Localisation et mode de travail', 6, state, local ? 'Lieu compatible avec la zone bruxelloise/Belgique.' : remoteOk ? 'L’annonce mentionne le travail à distance ou hybride.' : 'Lieu potentiellement éloigné ; préférence géographique à confirmer.'));
    if (incompatible) flags.push('location_mismatch');
  }

  const type = norm(job.employment_type);
  if (!type || type === 'unknown') {
    breakdown.push(makeCriterion('contract', 'Type de contrat', 3, 'unknown', 'Type de contrat non précisé.'));
  } else {
    const candidateTypes = (profile.preferences?.employmentTypes || []).map((x: string) => norm(x));
    const mapped = type.includes('permanent') || type.includes('full time') || type.includes('full-time') || type.includes('salari') ? 'permanent' : type.includes('fixed') || type.includes('cdd') ? 'fixed_term' : type.includes('contract') || type.includes('freelance') || type.includes('mission') ? 'contract_mission' : type.includes('intern') || type.includes('stage') || type.includes('trainee') ? 'internship' : type;
    const state: CriterionState = candidateTypes.includes(mapped) || (mapped === 'internship' && target.id === 'java-junior-internship') ? 'matched' : 'missing';
    breakdown.push(makeCriterion('contract', 'Type de contrat', 3, state, state === 'matched' ? 'Type de contrat compatible avec les préférences actuelles.' : `Type détecté (${type}) à confirmer avec tes préférences.`));
    if (state === 'missing') flags.push('employment_type_mismatch');
  }

  const languageMatches = ['french', 'français', 'english', 'anglais', 'dutch', 'néerlandais', 'dutch'].filter(lang => containsTerm(nText, lang));
  if (!languageMatches.length) {
    breakdown.push(makeCriterion('languages', 'Langues', 4, 'unknown', 'Aucune exigence linguistique claire détectée. Les niveaux du profil candidat restent à confirmer.'));
  } else {
    const knownLevels = (profile.profile?.languages || []).filter((x: any) => x.level);
    breakdown.push(makeCriterion('languages', 'Langues', 4, knownLevels.length ? 'partial' : 'unknown', knownLevels.length ? 'Niveaux disponibles, comparaison linguistique à affiner.' : `Langue(s) mentionnée(s) (${[...new Set(languageMatches)].join(', ')}), mais niveau candidat non renseigné.`));
    if (!knownLevels.length) flags.push('required_language_unconfirmed');
  }

  const published = job.published_at ? new Date(job.published_at) : null;
  if (!published || Number.isNaN(published.getTime())) {
    breakdown.push(makeCriterion('freshness', 'Fraîcheur de l’annonce', 3, 'unknown', 'Date de publication inconnue.'));
  } else {
    const days = Math.max(0, (now.getTime() - published.getTime()) / 86400000);
    const state = days <= 30 ? 'matched' : days <= 90 ? 'partial' : 'missing';
    breakdown.push(makeCriterion('freshness', 'Fraîcheur de l’annonce', 3, state, `Annonce publiée il y a environ ${Math.floor(days)} jour(s).`));
    if (days > 90) flags.push('expired_or_stale');
  }

  const complete = Boolean(job.title && job.source_url && job.company && String(job.description || '').trim().length >= 120);
  breakdown.push(makeCriterion('completeness', 'Complétude de l’annonce', 2, complete ? 'matched' : 'partial', complete ? 'Titre, entreprise, URL et description sont disponibles.' : 'Informations manquantes ou description courte ; vérifier la source.'));
  if (String(job.description || '').trim().length < 80) flags.push('insufficient_data');

  const evaluable = breakdown.filter(c => c.value !== null);
  const totalWeight = evaluable.reduce((sum, c) => sum + c.weight, 0);
  const weighted = evaluable.reduce((sum, c) => sum + c.weight * (c.value ?? 0), 0);
  const score = totalWeight ? Math.round((weighted / totalWeight) * 100) : 0;

  // Confidence expresses how well the match can be assessed from the available evidence,
  // not how high the match score is. Missing mandatory proof must not yield an 80–90% confidence.
  const criterionConfidence: Record<CriterionState, number> = { matched: 0.95, partial: 0.72, missing: 0.62, unknown: 0.18 };
  const criteriaWeight = breakdown.filter(c => c.key !== 'explicitMustHave').reduce((sum, c) => sum + c.weight, 0);
  const criteriaEvidence = criteriaWeight
    ? breakdown.filter(c => c.key !== 'explicitMustHave').reduce((sum, c) => sum + c.weight * criterionConfidence[c.state], 0) / criteriaWeight
    : 0.5;
  const descriptionLength = String(job.description || '').trim().length;
  const descriptionConfidence = descriptionLength >= 500 ? 1 : descriptionLength >= 250 ? 0.9 : descriptionLength >= 120 ? 0.72 : descriptionLength >= 40 ? 0.5 : 0.2;
  const fieldSignals = [
    Boolean(job.title), Boolean(job.company), Boolean(job.source_url || job.sourceUrl), Boolean(job.location_text || job.locationText),
    Boolean(job.work_mode && norm(job.work_mode) !== 'unknown'), Boolean(job.employment_type && norm(job.employment_type) !== 'unknown'),
    Boolean(job.seniority && norm(job.seniority) !== 'unknown'), Boolean(job.published_at || job.publishedAt),
  ];
  const fieldCoverage = fieldSignals.filter(Boolean).length / fieldSignals.length;
  const jobDataConfidence = descriptionConfidence * 0.65 + fieldCoverage * 0.35;
  const requirementsConfidence = explicitRequirements.confidence ?? criteriaEvidence;
  const confidence = Math.round(100 * (0.25 * jobDataConfidence + 0.25 * criteriaEvidence + 0.5 * requirementsConfidence));
  // Keep job-list priority consistent with the more detailed application dossier. A high
  // keyword score alone must not outrank a role with several unverified mandatory requirements.
  const recommendation = assessRecommendationPriority({
    score,
    confidence,
    mustHaveCount: explicitRequirements.count,
    supportedMustHaves: explicitRequirements.supportedCount,
    partialMustHaves: explicitRequirements.partialCount,
    notDocumentedMustHaves: explicitRequirements.notDocumentedCount,
    reviewMustHaves: explicitRequirements.reviewCount,
    apparentGaps: explicitRequirements.gapCount,
  });
  const priority: ScoredJob['priority'] = recommendation.level === 'high'
    ? 'high'
    : recommendation.level === 'low'
      ? 'low'
      : score >= 65 ? 'good' : 'possible';
  return { score, confidence, priority, breakdown, flags: [...new Set(flags)] };
}
