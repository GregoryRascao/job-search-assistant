import { ChangeEvent, FormEvent, ReactNode, CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, AlertCircle, BriefcaseBusiness, Check, CheckCircle2, ChevronDown, ChevronRight,
  CircleHelp, ClipboardList, Clock3, Download, ExternalLink, FileCheck2, FileText, Filter,
  FolderSearch, Gauge, GraduationCap, Import, LoaderCircle, MapPin, Plus, RefreshCw, Search,
  Send, Settings2, Sparkles, Bell, BellRing,
  Target, Trash2, UserRound, X, Rss, CheckSquare, Square, BookmarkPlus, Eye, Pause, Play, Save,
} from 'lucide-react';
import { api } from './api';

type Screen = 'jobs' | 'applications' | 'profile';
type JobDraft = {
  title: string; company: string; sourceUrl: string; locationText: string; workMode: string;
  employmentType: string; seniority: string; publishedAt: string; description: string; sourceName: string;
};
type Banner = { kind: 'success' | 'error' | 'info'; message: string } | null;

const STATUS_LABELS: Record<string, string> = {
  to_review: 'À examiner', saved: 'Enregistrée', drafted: 'Candidature prête', applied: 'Envoyée',
  interview: 'Entretien', rejected: 'Refus', offer: 'Offre reçue', archived: 'Archivée',
};
const STATUS_OPTIONS = Object.entries(STATUS_LABELS);
const EMPTY_JOB: JobDraft = {
  title: '', company: '', sourceUrl: '', locationText: '', workMode: 'unknown',
  employmentType: 'unknown', seniority: 'unknown', publishedAt: '', description: '', sourceName: 'manual',
};
const formatDate = (value?: string | null) => {
  if (!value) return 'Non précisée';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('fr-BE', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
};
const formatDateTime = (value?: string | null) => {
  if (!value) return 'Non planifiée';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('fr-BE', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date);
};

function csvToRows(text: string): Record<string, string>[] {
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const delimiter = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' && quoted && text[i + 1] === '"') { cell += '"'; i++; }
    else if (ch === '"') quoted = !quoted;
    else if (ch === delimiter && !quoted) { row.push(cell.trim()); cell = ''; }
    else if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim()); cell = '';
      if (row.some(x => x !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell.trim()); if (row.some(x => x !== '')) rows.push(row); }
  if (rows.length < 2) return [];
  const headers = rows[0].map(h => h.replace(/^\uFEFF/, '').toLocaleLowerCase('fr-BE').trim());
  const aliases: Record<string, string[]> = {
    title: ['title', 'intitulé', 'intitule', 'poste', 'job title'], company: ['company', 'entreprise', 'employeur'],
    sourceUrl: ['sourceurl', 'source_url', 'url', 'lien', 'lien de l’offre', 'lien de l’offre', 'job url'],
    locationText: ['locationtext', 'location_text', 'location', 'lieu', 'localisation'], workMode: ['workmode', 'work_mode', 'mode', 'mode de travail'],
    employmentType: ['employmenttype', 'employment_type', 'contract', 'contrat', 'type de contrat'], seniority: ['seniority', 'level', 'niveau'],
    publishedAt: ['publishedat', 'published_at', 'date', 'date de publication'], description: ['description', 'job description', 'description du poste'], sourceName: ['sourcename', 'source_name', 'source'],
  };
  return rows.slice(1).map(values => {
    const record: Record<string, string> = {};
    Object.keys(aliases).forEach(key => {
      const idx = headers.findIndex(h => aliases[key].includes(h));
      if (idx >= 0) record[key] = values[idx] || '';
    });
    return record;
  }).filter(r => r.title && r.sourceUrl);
}

function downloadCsvTemplate() {
  const csv = 'title,company,sourceUrl,locationText,workMode,employmentType,seniority,publishedAt,description,sourceName\n"Backend Developer Node.js","Exemple SA","https://example.com/jobs/123","Bruxelles / Belgique","hybrid","permanent","medior","2026-10-28","Description complète de l’offre à remplacer par le texte réel.","manual"\n';
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = 'job-offers-template.csv'; a.click(); URL.revokeObjectURL(url);
}

function App() {
  const [screen, setScreen] = useState<Screen>('jobs');
  const [profile, setProfile] = useState<any>(null);
  const [targetProfiles, setTargetProfiles] = useState<any[]>([]);
  const [profileId, setProfileId] = useState('nodejs-backend-medior');
  const [jobs, setJobs] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [priority, setPriority] = useState('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [banner, setBanner] = useState<Banner>(null);
  const [jobModalOpen, setJobModalOpen] = useState(false);
  const [jobForm, setJobForm] = useState<JobDraft>(EMPTY_JOB);
  const [savingJob, setSavingJob] = useState(false);
  const [previewingJob, setPreviewingJob] = useState(false);
  const [parsingDescription, setParsingDescription] = useState(false);
  const [previewNotice, setPreviewNotice] = useState<{ kind: 'success' | 'warning' | 'error'; message: string } | null>(null);
  const [draftModal, setDraftModal] = useState<any>(null);
  const [draftLetter, setDraftLetter] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [draftAnalysis, setDraftAnalysis] = useState<any>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [feedModalOpen, setFeedModalOpen] = useState(false);
  const [feedUrl, setFeedUrl] = useState('');
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedNotice, setFeedNotice] = useState<{ kind: 'success' | 'warning' | 'error'; message: string } | null>(null);
  const [feedPreview, setFeedPreview] = useState<any>(null);
  const [feedSelected, setFeedSelected] = useState<Record<string, boolean>>({});
  const [foremModalOpen, setForemModalOpen] = useState(false);
  const [foremQuery, setForemQuery] = useState('');
  const [foremProfileIds, setForemProfileIds] = useState<string[]>(['nodejs-backend-medior', 'fullstack-medior', 'java-junior-internship']);
  const [foremArea, setForemArea] = useState<'brussels' | 'wallonia' | 'belgium'>('brussels');
  const [foremLoading, setForemLoading] = useState(false);
  const [foremNotice, setForemNotice] = useState<{ kind: 'success' | 'warning' | 'error'; message: string } | null>(null);
  const [foremResults, setForemResults] = useState<any>(null);
  const [foremSelected, setForemSelected] = useState<Record<string, boolean>>({});
  const [savedSearches, setSavedSearches] = useState<any[]>([]);
  const [savedSearchName, setSavedSearchName] = useState('');
  const [savedSearchIntervalHours, setSavedSearchIntervalHours] = useState(24);
  const [savedSearchBusyId, setSavedSearchBusyId] = useState<string | null>(null);
  const [savedSearchNotice, setSavedSearchNotice] = useState<{ kind: 'success' | 'warning' | 'error'; message: string } | null>(null);
  const [savedSearchResults, setSavedSearchResults] = useState<any>(null);
  const [savedSearchResultSelected, setSavedSearchResultSelected] = useState<Record<string, boolean>>({});
  const [savedSearchDigest, setSavedSearchDigest] = useState<any>(null);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(() => typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);
  const fileInput = useRef<HTMLInputElement>(null);

  const loadBase = useCallback(async () => {
    const [p, targets, apps] = await Promise.all([api.profile(), api.profiles(), api.applications()]);
    setProfile(p); setTargetProfiles(targets); setApplications(apps);
    if (targets.length && !targets.some(t => t.id === profileId)) setProfileId(targets[0].id);
  }, [profileId]);
  const loadJobs = useCallback(async (id = profileId) => setJobs(await api.jobs(id)), [profileId]);
  const refreshAll = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true); else setLoading(true);
    try { await loadBase(); await loadJobs(profileId); }
    catch (error: any) { setBanner({ kind: 'error', message: `Impossible de joindre l'API. Vérifie que le backend est lancé. ${error.message || ''}` }); }
    finally { setLoading(false); setRefreshing(false); }
  }, [loadBase, loadJobs, profileId]);
  const loadSavedSearches = useCallback(async () => setSavedSearches(await api.savedSearches()), []);
  const loadSavedSearchDigest = useCallback(async () => setSavedSearchDigest(await api.savedSearchDigest()), []);

  useEffect(() => { refreshAll(); }, []); // Initial load only.
  useEffect(() => {
    Promise.all([loadSavedSearches(), loadSavedSearchDigest()]).catch((e: any) => setBanner({ kind: 'error', message: `Impossible de charger le résumé des recherches. ${e.message || ''}` }));
  }, [loadSavedSearches, loadSavedSearchDigest]);
  useEffect(() => {
    // The local API runs a catch-up scan shortly after startup. Refresh the digest
    // after that pass, then keep it current while the browser tab remains open.
    const startupRefresh = window.setTimeout(() => { void Promise.all([loadSavedSearches(), loadSavedSearchDigest()]).catch(() => undefined); }, 15_000);
    const timer = window.setInterval(() => { void Promise.all([loadSavedSearches(), loadSavedSearchDigest()]).catch(() => undefined); }, 30_000);
    return () => { window.clearTimeout(startupRefresh); window.clearInterval(timer); };
  }, [loadSavedSearches, loadSavedSearchDigest]);
  useEffect(() => {
    const digest = savedSearchDigest;
    if (notificationPermission !== 'granted' || !digest?.notificationEligibleCount || !digest?.notificationKey || typeof Notification === 'undefined') return;
    try {
      const lastKey = window.localStorage.getItem('careerpilot:last-digest-notification');
      if (lastKey === digest.notificationKey) return;
      const bestItems = (digest.items || []).filter((item: any) => Number(item.relevanceScore) >= 40).slice(0, 2);
      const titles = bestItems.map((item: any) => item.title).filter(Boolean);
      const body = `${digest.priorityCounts?.high || 0} priorité(s) forte(s), ${digest.priorityCounts?.medium || 0} à examiner${titles.length ? ` : ${titles.join(' · ')}` : '.'}`;
      const notification = new Notification(`CareerPilot — ${digest.notificationEligibleCount} offre(s) à examiner`, { body, tag: 'careerpilot-daily-digest' });
      notification.onclick = () => { window.focus(); notification.close(); };
      window.localStorage.setItem('careerpilot:last-digest-notification', digest.notificationKey);
    } catch { /* Notifications are optional; the in-app digest remains available. */ }
  }, [savedSearchDigest, notificationPermission]);
  useEffect(() => { if (targetProfiles.length) loadJobs(profileId).catch((e: any) => setBanner({ kind: 'error', message: e.message })); }, [profileId]);
  useEffect(() => { if (!banner) return; const timer = window.setTimeout(() => setBanner(null), 5200); return () => window.clearTimeout(timer); }, [banner]);

  const filteredJobs = useMemo(() => jobs.filter(job => {
    const query = search.toLocaleLowerCase('fr-BE').trim();
    const searchable = `${job.title} ${job.company || ''} ${job.locationText || ''} ${job.description || ''}`.toLocaleLowerCase('fr-BE');
    const matchesSearch = !query || searchable.includes(query);
    const matchesPriority = priority === 'all' || job.match?.priority === priority;
    return matchesSearch && matchesPriority;
  }), [jobs, search, priority]);

  const metrics = useMemo(() => ({
    total: jobs.length,
    high: jobs.filter(j => j.match?.priority === 'high').length,
    drafted: applications.filter(a => ['drafted', 'saved'].includes(a.status)).length,
    applied: applications.filter(a => ['applied', 'interview', 'offer'].includes(a.status)).length,
  }), [jobs, applications]);
  const savedSearchUnreviewedCount = useMemo(() => savedSearchDigest ? (Number(savedSearchDigest.totalNew) || 0) : savedSearches.reduce((sum, item) => sum + (Number(item.unreviewedCount) || 0), 0), [savedSearchDigest, savedSearches]);

  function openAddJobModal() {
    setPreviewNotice(null);
    setJobForm(EMPTY_JOB);
    setJobModalOpen(true);
  }

  async function handleCreateJob(event: FormEvent) {
    event.preventDefault(); setSavingJob(true);
    try {
      await api.addJob({ ...jobForm, publishedAt: jobForm.publishedAt || undefined });
      setJobModalOpen(false); setJobForm(EMPTY_JOB); setPreviewNotice(null); await refreshAll(true);
      setBanner({ kind: 'success', message: 'Offre enregistrée et score calculé.' });
    } catch (e: any) { setBanner({ kind: 'error', message: e.message }); }
    finally { setSavingJob(false); }
  }

  function applyJobPreview(preview: any) {
    const applied: string[] = [];
    const isPasted = preview.method === 'pasted-description';
    const canFillText = (current: string, defaults: string[] = []) => !current.trim() || defaults.includes(current.trim());
    const shouldApplyText = (field: string, current: string, defaults: string[] = []) => {
      const value = String((preview as any)[field] ?? '').trim();
      if (!value) return false;
      // The complete pasted job description is the most authoritative source; it should
      // replace short/stale values inferred earlier from LinkedIn's public metadata.
      return isPasted || canFillText(current, defaults);
    };
    const shouldApplyEnum = (field: string, current: string, defaultValues: string[]) => {
      const value = String((preview as any)[field] ?? '');
      if (!value || value === 'unknown') return false;
      return isPasted || !current || defaultValues.includes(current);
    };
    const candidateFields: Array<[string, string, string[], 'text' | 'enum']> = [
      ['title', 'intitulé', [], 'text'],
      ['company', 'entreprise', [], 'text'],
      ['locationText', 'localisation', ['Bruxelles / Belgique'], 'text'],
      ['sourceName', 'source', ['manual'], 'text'],
      ['workMode', 'mode de travail', ['unknown'], 'enum'],
      ['employmentType', 'contrat', ['unknown', 'permanent'], 'enum'],
      ['seniority', 'niveau', ['unknown'], 'enum'],
      ['publishedAt', 'date', [], 'text'],
      ['description', 'description', [], 'text'],
    ];
    for (const [field, label, defaults, kind] of candidateFields) {
      const current = String((jobForm as any)[field] ?? '');
      const shouldApply = kind === 'enum'
        ? shouldApplyEnum(field, current, defaults)
        : shouldApplyText(field, current, defaults);
      if (shouldApply && String((preview as any)[field] ?? '') !== current) applied.push(label);
    }

    setJobForm(previous => {
      const next = { ...previous };
      const fillable = (current: string, defaults: string[] = []) => !current.trim() || defaults.includes(current.trim());
      const canReplaceText = (current: string, defaults: string[] = []) => isPasted || fillable(current, defaults);
      const canReplaceEnum = (current: string, defaults: string[]) => isPasted || !current || defaults.includes(current);
      if (preview.title && canReplaceText(previous.title)) next.title = String(preview.title).slice(0, 250);
      if (preview.company && canReplaceText(previous.company)) next.company = String(preview.company).slice(0, 250);
      if (preview.locationText && canReplaceText(previous.locationText, ['Bruxelles / Belgique'])) next.locationText = String(preview.locationText).slice(0, 250);
      if (preview.sourceName && canReplaceText(previous.sourceName, ['manual'])) next.sourceName = String(preview.sourceName).slice(0, 100);
      if (preview.workMode && preview.workMode !== 'unknown' && canReplaceEnum(previous.workMode, ['unknown'])) next.workMode = preview.workMode;
      if (preview.employmentType && preview.employmentType !== 'unknown' && canReplaceEnum(previous.employmentType, ['unknown', 'permanent'])) next.employmentType = preview.employmentType;
      if (preview.seniority && preview.seniority !== 'unknown' && canReplaceEnum(previous.seniority, ['unknown'])) next.seniority = preview.seniority;
      if (preview.publishedAt && canReplaceText(previous.publishedAt)) next.publishedAt = String(preview.publishedAt).slice(0, 10);
      if (preview.description && canReplaceText(previous.description)) next.description = String(preview.description).slice(0, 30000);
      return next;
    });
    const warnings = Array.isArray(preview.warnings) ? preview.warnings : [];
    const fieldsCount = Array.isArray(preview.detectedFields) ? preview.detectedFields.length : 0;
    const warningMessage = !preview.fetched && !isPasted ? warnings.join(' ') : (warnings[0] || 'Vérifie les champs avant d’enregistrer.');
    if (!fieldsCount && !applied.length) {
      setPreviewNotice({ kind: 'warning', message: warningMessage || 'Aucune information détectée. Vérifie le lien ou colle la description complète de l’annonce.' });
    } else {
      const descriptionShort = warnings.some((warning: string) => warning.toLowerCase().includes('description'));
      const sourceLabel = isPasted ? 'Analyse du texte collé' : 'Analyse du lien';
      const updatedMessage = applied.length
        ? `${applied.length} champ(s) mis à jour : ${applied.join(', ')}.`
        : 'Aucun champ différent à mettre à jour.';
      setPreviewNotice({
        kind: warnings.length && (descriptionShort || !preview.fetched && !isPasted) ? 'warning' : 'success',
        message: `${sourceLabel} : ${updatedMessage} ${warningMessage}`,
      });
    }
  }

  async function handlePreviewUrl() {
    if (!jobForm.sourceUrl.trim()) {
      setPreviewNotice({ kind: 'error', message: 'Colle d’abord l’URL de l’annonce.' });
      return;
    }
    setPreviewingJob(true); setPreviewNotice(null);
    try {
      const result = await api.previewJob({ sourceUrl: jobForm.sourceUrl.trim(), mode: 'url' });
      applyJobPreview(result);
    } catch (error: any) {
      setPreviewNotice({ kind: 'warning', message: error.message || 'Analyse impossible. Tu peux coller la description manuellement.' });
    } finally { setPreviewingJob(false); }
  }

  async function handleParseDescription() {
    if (jobForm.description.trim().length < 20) {
      setPreviewNotice({ kind: 'warning', message: 'Colle la description complète de l’annonce (au moins 20 caractères).' });
      return;
    }
    if (!jobForm.sourceUrl.trim()) {
      setPreviewNotice({ kind: 'error', message: 'Renseigne d’abord l’URL de l’annonce pour l’associer au texte.' });
      return;
    }
    setParsingDescription(true); setPreviewNotice(null);
    try {
      const result = await api.previewJob({ sourceUrl: jobForm.sourceUrl.trim(), mode: 'description', description: jobForm.description });
      applyJobPreview(result);
    } catch (error: any) {
      setPreviewNotice({ kind: 'error', message: error.message || 'Impossible d’analyser la description.' });
    } finally { setParsingDescription(false); }
  }

  function openForemSearchModal() {
    const supported = ['nodejs-backend-medior', 'fullstack-medior', 'java-junior-internship'];
    const available = targetProfiles.map((item: any) => item.id).filter((id: string) => supported.includes(id));
    setForemQuery('');
    setForemProfileIds(available.length ? available : supported);
    setForemArea('brussels'); setForemResults(null); setForemSelected({}); setForemNotice(null); setForemModalOpen(true);
  }

  async function handleSearchForem() {
    if (foremProfileIds.length === 0) {
      setForemNotice({ kind: 'warning', message: 'Sélectionne au moins un profil de recherche.' });
      return;
    }
    setForemLoading(true); setForemNotice(null); setForemResults(null); setForemSelected({});
    try {
      const result = await api.searchForem({ query: foremQuery.trim(), area: foremArea, limit: 80, profileIds: foremProfileIds });
      setForemResults(result);
      // Default-select relevant, not-yet-imported results. Missing descriptions remain visible for review.
      setForemSelected(Object.fromEntries((result.items || []).filter((item: any) => (item.relevanceScore ?? 0) >= 40 && !item.probableDuplicate && !item.alreadyImported).map((item: any) => [item.sourceUrl, true])));
      if (result.items?.length) {
        const selectable = result.items.filter((item: any) => !item.probableDuplicate && !item.alreadyImported);
        const high = selectable.filter((item: any) => (item.relevanceScore ?? 0) >= 65).length;
        const medium = selectable.filter((item: any) => (item.relevanceScore ?? 0) >= 40 && (item.relevanceScore ?? 0) < 65).length;
        const duplicates = result.items.filter((item: any) => item.probableDuplicate || item.alreadyImported).length;
        const searched = (result.profileSearches || []).map((item: any) => `${item.profileLabel}: ${item.resultCount}`).join(' · ');
        setForemNotice({ kind: 'success', message: `${result.items.length} offre(s) fusionnée(s) après ${result.profileSearches?.length || foremProfileIds.length} recherche(s) ciblée(s) : ${high} très pertinente(s), ${medium} à examiner, ${duplicates} doublon(s) probable(s) ou déjà importée(s). ${searched ? `Résultats par profil — ${searched}. ` : ''}Les offres pertinentes non dupliquées sont présélectionnées.` });
      } else {
        setForemNotice({ kind: 'warning', message: 'Aucune offre exploitable trouvée dans les profils sélectionnés. Essaie une autre zone ou ajoute un mot-clé complémentaire.' });
      }
    } catch (error: any) {
      setForemNotice({ kind: 'error', message: error.message || 'Impossible de consulter les offres du Forem. Vérifie la connexion Internet et réessaie.' });
    } finally { setForemLoading(false); }
  }

  async function handleImportForemItems() {
    const selected = (foremResults?.items || []).filter((item: any) => foremSelected[item.sourceUrl]).map((item: any) => {
      const metadata = [
        item.description?.trim(),
        item.descriptionQuality === 'missing' ? 'Description complète non fournie par le jeu Open Data du Forem. Consulter la fiche source avant de préparer une candidature.' : '',
        item.descriptionQuality === 'summary' ? 'Seul un résumé est fourni par le jeu Open Data du Forem. Vérifier les exigences sur la fiche source.' : '',
        item.workRegime ? `Régime de travail indiqué par Le Forem : ${item.workRegime}.` : '',
        item.experienceRequired ? `Expérience requise indiquée par Le Forem : ${item.experienceRequired}.` : '',
        item.educationLevel ? `Niveau d’études indiqué par Le Forem : ${item.educationLevel}.` : '',
        item.originalSource ? `Source de l’annonce répertoriée par Le Forem : ${item.originalSource}.` : '',
      ].filter(Boolean).join('\n\n');
      return {
        sourceName: item.sourceName || 'Le Forem (Open Data)',
        sourceOfferId: item.sourceOfferId,
        sourceUrl: item.sourceUrl,
        canonicalUrl: item.canonicalUrl || item.sourceUrl,
        title: item.title,
        company: item.company || undefined,
        locationText: item.locationText || undefined,
        country: item.country || 'Belgique',
        workMode: item.workMode || 'unknown',
        employmentType: item.employmentType || 'unknown',
        seniority: item.seniority || 'unknown',
        publishedAt: item.publishedAt || undefined,
        description: metadata,
      };
    });
    if (!selected.length) {
      setForemNotice({ kind: 'warning', message: 'Sélectionne au moins une offre à importer.' });
      return;
    }
    setForemLoading(true); setForemNotice(null);
    try {
      const result = await api.importJobs(selected);
      await refreshAll(true);
      setForemModalOpen(false); setForemResults(null); setForemSelected({});
      setBanner({ kind: 'success', message: `Import Le Forem terminé : ${result.added} nouvelle(s) offre(s), ${result.duplicates} doublon(s), sur ${result.received} sélectionnée(s).` });
    } catch (error: any) {
      setForemNotice({ kind: 'error', message: error.message || 'L’import des offres du Forem a échoué.' });
    } finally { setForemLoading(false); }
  }

  function defaultSavedSearchName() {
    const labels = foremProfileIds.map(id => targetProfiles.find((item: any) => item.id === id)?.label || id);
    const areaLabels: Record<string, string> = { brussels: 'Bruxelles', wallonia: 'Wallonie', belgium: 'Belgique' };
    return `${labels.join(' + ')} — ${areaLabels[foremArea] || 'Belgique'}`.slice(0, 120);
  }

  async function handleSaveCurrentSearch() {
    if (!foremProfileIds.length) {
      setSavedSearchNotice({ kind: 'warning', message: 'Sélectionne au moins un profil avant d’enregistrer la recherche.' });
      return;
    }
    setSavedSearchBusyId('creating'); setSavedSearchNotice(null);
    try {
      const saved = await api.createSavedSearch({
        name: savedSearchName.trim() || defaultSavedSearchName(),
        query: foremQuery.trim(),
        area: foremArea,
        profileIds: foremProfileIds,
        intervalHours: savedSearchIntervalHours,
        enabled: true,
      });
      await loadSavedSearches();
      setSavedSearchName('');
      setSavedSearchNotice({ kind: 'success', message: 'Recherche enregistrée. Premier contrôle en cours…' });
      // Run immediately once; subsequent refreshes are scheduled by the backend.
      await handleRunSavedSearch(saved.id);
    } catch (error: any) {
      setSavedSearchNotice({ kind: 'error', message: error.message || 'Impossible d’enregistrer cette recherche.' });
    } finally { setSavedSearchBusyId(null); }
  }

  async function handleRunSavedSearch(id: string) {
    setSavedSearchBusyId(id); setSavedSearchNotice(null);
    try {
      const run = await api.runSavedSearch(id);
      const results = await api.savedSearchResults(id);
      setSavedSearchResults(results);
      setSavedSearchResultSelected(Object.fromEntries((results.items || []).filter((item: any) => item.unreviewed && !item.alreadyImported).map((item: any) => [item.sourceUrl, true])));
      await Promise.all([loadSavedSearches(), loadSavedSearchDigest()]);
      setSavedSearchNotice({ kind: 'success', message: `${run.totalCount || 0} offre(s) examinée(s), ${run.newCount || 0} nouvelle(s) offre(s) à regarder. Prochaine actualisation prévue selon la fréquence configurée.` });
    } catch (error: any) {
      setSavedSearchNotice({ kind: 'error', message: error.message || 'La recherche enregistrée n’a pas pu être actualisée.' });
    } finally { setSavedSearchBusyId(null); }
  }

  async function handleViewSavedSearchResults(id: string) {
    setSavedSearchBusyId(id); setSavedSearchNotice(null);
    try {
      const result = await api.savedSearchResults(id);
      setSavedSearchResults(result);
      setSavedSearchResultSelected(Object.fromEntries((result.items || []).filter((item: any) => item.unreviewed && !item.alreadyImported).map((item: any) => [item.sourceUrl, true])));
    } catch (error: any) {
      setSavedSearchNotice({ kind: 'error', message: error.message || 'Impossible de charger les résultats de cette recherche.' });
    } finally { setSavedSearchBusyId(null); }
  }

  async function handleToggleSavedSearch(item: any) {
    setSavedSearchBusyId(item.id); setSavedSearchNotice(null);
    try {
      await api.updateSavedSearch(item.id, { enabled: !item.enabled });
      await loadSavedSearches();
      setSavedSearchNotice({ kind: 'success', message: item.enabled ? 'Recherche mise en pause.' : 'Recherche réactivée. Elle sera actualisée à la prochaine échéance.' });
    } catch (error: any) {
      setSavedSearchNotice({ kind: 'error', message: error.message || 'Impossible de modifier cette recherche.' });
    } finally { setSavedSearchBusyId(null); }
  }

  async function handleDeleteSavedSearch(item: any) {
    if (!window.confirm(`Supprimer la recherche « ${item.name} » et son historique de résultats ? Les offres déjà importées seront conservées.`)) return;
    setSavedSearchBusyId(item.id); setSavedSearchNotice(null);
    try {
      await api.deleteSavedSearch(item.id);
      if (savedSearchResults?.searchId === item.id) { setSavedSearchResults(null); setSavedSearchResultSelected({}); }
      await Promise.all([loadSavedSearches(), loadSavedSearchDigest()]);
      setSavedSearchNotice({ kind: 'success', message: 'Recherche et historique supprimés. Les offres déjà importées restent dans CareerPilot.' });
    } catch (error: any) {
      setSavedSearchNotice({ kind: 'error', message: error.message || 'Impossible de supprimer cette recherche.' });
    } finally { setSavedSearchBusyId(null); }
  }

  async function handleImportSavedSearchResults() {
    if (!savedSearchResults?.searchId) return;
    const selectedUrls = Object.entries(savedSearchResultSelected).filter(([, selected]) => selected).map(([url]) => url);
    if (!selectedUrls.length) {
      setSavedSearchNotice({ kind: 'warning', message: 'Sélectionne au moins une offre à importer.' });
      return;
    }
    setSavedSearchBusyId(savedSearchResults.searchId); setSavedSearchNotice(null);
    try {
      const result = await api.importSavedSearchResults(savedSearchResults.searchId, selectedUrls);
      await Promise.all([refreshAll(true), loadSavedSearches(), loadSavedSearchDigest()]);
      const updated = await api.savedSearchResults(savedSearchResults.searchId);
      setSavedSearchResults(updated); setSavedSearchResultSelected({});
      setSavedSearchNotice({ kind: 'success', message: `Import terminé : ${result.added} nouvelle(s) offre(s), ${result.duplicates} doublon(s), sur ${result.received} sélectionnée(s).` });
    } catch (error: any) {
      setSavedSearchNotice({ kind: 'error', message: error.message || 'L’import des offres sélectionnées a échoué.' });
    } finally { setSavedSearchBusyId(null); }
  }


  async function handleEnableDigestNotifications() {
    if (typeof Notification === 'undefined') {
      setSavedSearchNotice({ kind: 'warning', message: 'Les notifications de bureau ne sont pas prises en charge par ce navigateur.' });
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      setNotificationPermission(permission);
      if (permission === 'granted') {
        await loadSavedSearchDigest();
        setSavedSearchNotice({ kind: 'success', message: 'Notifications activées. CareerPilot signalera les nouvelles offres pertinentes lorsque l’application sera ouverte.' });
      } else if (permission === 'denied') {
        setSavedSearchNotice({ kind: 'warning', message: 'Les notifications sont bloquées par le navigateur. Tu peux les réactiver dans les paramètres du site.' });
      } else {
        setSavedSearchNotice({ kind: 'warning', message: 'Autorisation de notification non accordée.' });
      }
    } catch (error: any) {
      setSavedSearchNotice({ kind: 'error', message: error.message || 'Impossible d’activer les notifications.' });
    }
  }

  async function handleMarkDigestReviewed() {
    setSavedSearchBusyId('digest'); setSavedSearchNotice(null);
    try {
      const result = await api.markSavedSearchDigestReviewed();
      await Promise.all([loadSavedSearches(), loadSavedSearchDigest()]);
      setSavedSearchNotice({ kind: 'success', message: `${result.reviewed || 0} résultat(s) marqué(s) comme examiné(s).` });
    } catch (error: any) {
      setSavedSearchNotice({ kind: 'error', message: error.message || 'Impossible de marquer le résumé comme examiné.' });
    } finally { setSavedSearchBusyId(null); }
  }

  async function handleMarkSavedSearchResultsReviewed() {
    if (!savedSearchResults?.searchId) return;
    setSavedSearchBusyId(savedSearchResults.searchId); setSavedSearchNotice(null);
    try {
      await api.markSavedSearchReviewed(savedSearchResults.searchId);
      await Promise.all([loadSavedSearches(), loadSavedSearchDigest(), api.savedSearchResults(savedSearchResults.searchId).then(setSavedSearchResults)]);
      setSavedSearchResultSelected({});
      setSavedSearchNotice({ kind: 'success', message: 'Les résultats ont été marqués comme examinés.' });
    } catch (error: any) {
      setSavedSearchNotice({ kind: 'error', message: error.message || 'Impossible de mettre à jour l’état des résultats.' });
    } finally { setSavedSearchBusyId(null); }
  }

  async function handlePreviewFeed() {
    if (!feedUrl.trim()) {
      setFeedNotice({ kind: 'error', message: 'Colle l’URL HTTPS d’un flux RSS ou Atom public.' });
      return;
    }
    setFeedLoading(true); setFeedNotice(null); setFeedPreview(null); setFeedSelected({});
    try {
      const result = await api.previewFeed(feedUrl.trim());
      setFeedPreview(result);
      setFeedSelected(Object.fromEntries((result.items || []).map((item: any) => [item.sourceUrl, true])));
      setFeedNotice({ kind: 'success', message: `${result.total || result.items?.length || 0} annonce(s) détectée(s). Vérifie les éléments et sélectionne ceux à importer.` });
    } catch (error: any) {
      setFeedNotice({ kind: 'error', message: error.message || 'Impossible de lire ce flux. Vérifie son URL et qu’il s’agit d’un flux RSS/Atom public en HTTPS.' });
    } finally { setFeedLoading(false); }
  }

  async function handleImportFeedItems() {
    const selected = (feedPreview?.items || []).filter((item: any) => feedSelected[item.sourceUrl]).map((item: any) => ({
      ...item,
      sourceName: item.sourceName || `RSS/Atom · ${feedPreview?.feedTitle || 'flux public'}`,
      canonicalUrl: item.canonicalUrl || item.sourceUrl,
      description: item.description || '',
    }));
    if (!selected.length) {
      setFeedNotice({ kind: 'warning', message: 'Sélectionne au moins une annonce à importer.' });
      return;
    }
    setFeedLoading(true); setFeedNotice(null);
    try {
      const result = await api.importJobs(selected);
      await refreshAll(true);
      setFeedModalOpen(false); setFeedPreview(null); setFeedUrl(''); setFeedSelected({});
      setBanner({ kind: 'success', message: `Import du flux terminé : ${result.added} nouvelle(s) offre(s), ${result.duplicates} doublon(s), sur ${result.received} sélectionnée(s).` });
    } catch (error: any) {
      setFeedNotice({ kind: 'error', message: error.message || 'L’import des annonces sélectionnées a échoué.' });
    } finally { setFeedLoading(false); }
  }

  async function handleImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; if (!file) return;
    try {
      const rows = csvToRows(await file.text());
      if (!rows.length) throw new Error('Aucune ligne valide trouvée. Le CSV doit contenir au minimum les colonnes title et sourceUrl.');
      const normalize = (value: string | undefined, options: Record<string, string>) => {
        const key = (value || '').trim().toLocaleLowerCase('fr-BE');
        return options[key] || key || 'unknown';
      };
      const cleanRows = rows.map(row => ({
        ...row,
        workMode: normalize(row.workMode, { remote: 'remote', 'à distance': 'remote', teletravail: 'remote', hybrid: 'hybrid', hybride: 'hybrid', onsite: 'onsite', 'sur site': 'onsite', 'on-site': 'onsite', unknown: 'unknown' }),
        employmentType: normalize(row.employmentType, { permanent: 'permanent', cdi: 'permanent', 'full-time': 'permanent', 'full time': 'permanent', fixed_term: 'fixed_term', cdd: 'fixed_term', 'fixed-term': 'fixed_term', contract_mission: 'contract_mission', freelance: 'contract_mission', mission: 'contract_mission', internship: 'internship', stage: 'internship', trainee: 'internship', unknown: 'unknown' }),
        seniority: normalize(row.seniority, { internship: 'internship', intern: 'internship', trainee: 'internship', stage: 'internship', junior: 'junior', entry: 'junior', medior: 'medior', mid: 'medior', intermediate: 'medior', senior: 'senior', lead: 'lead', unknown: 'unknown' }),
        sourceName: row.sourceName?.trim() || 'manual',
        locationText: row.locationText?.trim() || undefined,
        publishedAt: row.publishedAt?.trim() || undefined,
        description: row.description || '',
      }));
      const result = await api.importJobs(cleanRows);
      await refreshAll(true);
      setBanner({ kind: 'success', message: `Import terminé : ${result.added} ajoutée(s), ${result.duplicates} doublon(s), sur ${result.received} ligne(s).` });
    } catch (e: any) { setBanner({ kind: 'error', message: e.message }); }
    finally { event.target.value = ''; }
  }

  async function changeStatus(job: any, status: string) {
    try {
      await api.saveApplication({ jobId: job.id, profileId, status });
      await Promise.all([loadJobs(profileId), api.applications().then(setApplications)]);
      setBanner({ kind: 'success', message: `Suivi mis à jour : ${STATUS_LABELS[status] || status}.` });
    } catch (e: any) { setBanner({ kind: 'error', message: e.message }); }
  }

  async function prepareDraft(job: any) {
    try {
      const draft = await api.draft(job.id, profileId);
      setDraftModal(draft); setDraftLetter(draft.coverLetter); setDraftNotes(draft.cvRecommendations); setDraftAnalysis(draft.applicationAnalysis || null);
      await Promise.all([loadJobs(profileId), api.applications().then(setApplications)]);
    } catch (e: any) { setBanner({ kind: 'error', message: e.message }); }
  }

  async function editExistingDraft(app: any) {
    setDraftModal({ applicationId: app.id, job: app.job, profileId: app.profileId, generatedBy: 'local-rules', requiresHumanReview: true });
    setDraftLetter(app.coverLetter || ''); setDraftNotes(app.cvRecommendations || ''); setDraftAnalysis(app.applicationAnalysis || null);
  }

  async function saveDraft() {
    if (!draftModal) return;
    setSavingDraft(true);
    try {
      if (!draftModal.applicationId) throw new Error('Référence de candidature introuvable. Regénère le brouillon.');
      await api.updateApplication(draftModal.applicationId, { status: 'drafted', coverLetter: draftLetter, cvRecommendations: draftNotes, applicationAnalysis: draftAnalysis || undefined });
      setDraftModal(null);
      await Promise.all([loadJobs(profileId), api.applications().then(setApplications)]);
      setBanner({ kind: 'success', message: 'Brouillon sauvegardé dans le suivi des candidatures.' });
    } catch (e: any) { setBanner({ kind: 'error', message: e.message }); }
    finally { setSavingDraft(false); }
  }

  async function removeJob(job: any) {
    if (!window.confirm(`Supprimer « ${job.title} » et le suivi associé ?`)) return;
    try { await api.deleteJob(job.id); await refreshAll(true); setBanner({ kind: 'success', message: 'Offre supprimée.' }); }
    catch (e: any) { setBanner({ kind: 'error', message: e.message }); }
  }

  const navItems = [
    { id: 'jobs' as Screen, label: 'Offres d’emploi', icon: FolderSearch, count: jobs.length },
    { id: 'applications' as Screen, label: 'Candidatures', icon: ClipboardList, count: applications.length },
    { id: 'profile' as Screen, label: 'Mon profil', icon: UserRound, count: null },
  ];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup">
          <div className="brand-icon"><Target size={22} strokeWidth={2.4} /></div>
          <div><div className="brand-name">CareerPilot</div><div className="brand-caption">PERSONAL JOB ASSISTANT</div></div>
        </div>
        <div className="workspace-label">ESPACE PERSONNEL</div>
        <nav className="nav-list" aria-label="Navigation principale">
          {navItems.map(item => {
            const Icon = item.icon;
            return <button key={item.id} className={`nav-item ${screen === item.id ? 'active' : ''}`} onClick={() => setScreen(item.id)}>
              <Icon size={18} /><span>{item.label}</span>{item.count !== null && <span className="nav-count">{item.count}</span>}
            </button>;
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-card"><div className="privacy-icon"><CheckCircle2 size={16}/></div><div><strong>Local & privé</strong><p>Les données restent dans ta base locale. Aucun envoi automatique de candidature.</p></div></div>
          <div className="user-mini"><div className="avatar">GR</div><div className="user-meta"><strong>{profile?.profile?.fullName || 'Ton profil'}</strong><span>Belgique · recherche active</span></div><Settings2 size={16} className="muted" /></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14}/><strong>{screen === 'jobs' ? 'Découverte des offres' : screen === 'applications' ? 'Suivi des candidatures' : 'Profil candidat'}</strong></div>
          <div className="top-actions"><span className="local-pill"><span className="online-dot"/> Application locale</span><button className="icon-button" title="Rafraîchir les données" onClick={() => refreshAll(true)} disabled={refreshing}>{refreshing ? <LoaderCircle className="spin" size={17}/> : <RefreshCw size={17}/>}</button></div>
        </header>

        {banner && <div className={`toast toast-${banner.kind}`} role="status"><span>{banner.kind === 'error' ? <AlertCircle size={18}/> : <CheckCircle2 size={18}/>}</span><div>{banner.message}</div><button onClick={() => setBanner(null)} aria-label="Fermer"><X size={16}/></button></div>}

        <div className="content-area">
          {screen === 'jobs' && <>
            <section className="page-heading">
              <div><div className="eyebrow">TON COCKPIT DE RECHERCHE</div><h1>Les bonnes opportunités,<br/><span>sans perdre des heures.</span></h1><p>Centralise les annonces, priorise les meilleures correspondances et prépare des candidatures ciblées.</p></div>
              <div className="heading-actions"><button className="button button-secondary" onClick={openForemSearchModal}><Search size={16}/> Chercher sur Le Forem {savedSearchUnreviewedCount > 0 && <span className="saved-search-header-badge">{savedSearchUnreviewedCount > 99 ? '99+' : savedSearchUnreviewedCount}</span>}</button><button className="button button-secondary" onClick={downloadCsvTemplate}><Download size={16}/> Modèle CSV</button><button className="button button-primary" onClick={openAddJobModal}><Plus size={17}/> Ajouter une offre</button><button className="button button-outline" onClick={() => fileInput.current?.click()}><Import size={16}/> Importer CSV</button><button className="button button-outline" onClick={() => { setFeedModalOpen(true); setFeedNotice(null); setFeedPreview(null); setFeedSelected({}); }}><Rss size={16}/> Flux RSS/Atom</button><input ref={fileInput} type="file" accept=".csv,text/csv" hidden onChange={handleImport}/></div>
            </section>

            <section className="metrics-grid">
              <Metric icon={<BriefcaseBusiness size={19}/>} label="Offres centralisées" value={metrics.total} hint="Dans ta base locale" tone="blue"/>
              <Metric icon={<Target size={19}/>} label="Priorité haute" value={metrics.high} hint="Score élevé et exigences suffisamment couvertes" tone="green"/>
              <Metric icon={<FileCheck2 size={19}/>} label="Dossiers préparés" value={metrics.drafted} hint="Brouillons ou offres sauvegardées" tone="violet"/>
              <Metric icon={<Send size={18}/>} label="Candidatures envoyées" value={metrics.applied} hint="Envoyées, entretien ou offre" tone="amber"/>
            </section>

            <section className="toolbar-panel">
              <div className="toolbar-main">
                <div className="section-heading"><div><h2>Offres détectées</h2><p>Classement local et explicable, sans prétendre prédire une embauche.</p></div><span className="results-badge">{filteredJobs.length} résultat(s)</span></div>
                <div className="filter-row">
                  <label className="search-box"><Search size={17}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Titre, entreprise, technologie…"/><kbd>⌕</kbd></label>
                  <label className="select-wrap"><Target size={16}/><select value={profileId} onChange={e => setProfileId(e.target.value)}>{targetProfiles.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select><ChevronDown size={14}/></label>
                  <label className="select-wrap"><Filter size={16}/><select value={priority} onChange={e => setPriority(e.target.value)}><option value="all">Toutes les pertinences</option><option value="high">Bonne cible</option><option value="good">Correspondance à examiner</option><option value="possible">Candidature à examiner</option><option value="low">Peu prioritaire</option></select><ChevronDown size={14}/></label>
                </div>
              </div>
            </section>

            {loading ? <LoadingState/> : filteredJobs.length === 0 ? <EmptyJobs hasJobs={jobs.length > 0} onAdd={() => setJobModalOpen(true)} onImport={() => fileInput.current?.click()}/> : <section className="jobs-list">
              {filteredJobs.map(job => <JobCard key={job.id} job={job} onDraft={() => prepareDraft(job)} onDelete={() => removeJob(job)} onStatus={s => changeStatus(job, s)} />)}
            </section>}
            <div className="footnote"><CircleHelp size={15}/><span>Le score mesure une correspondance estimée à partir des informations disponibles. Les critères inconnus diminuent la confiance et doivent être vérifiés manuellement.</span></div>
          </>}

          {screen === 'applications' && <ApplicationsScreen applications={applications} onEdit={editExistingDraft} onUpdate={async (app, status) => {
            try { await api.updateApplication(app.id, { status }); await Promise.all([api.applications().then(setApplications), loadJobs(profileId)]); setBanner({ kind: 'success', message: 'Statut de candidature mis à jour.' }); }
            catch (e: any) { setBanner({ kind: 'error', message: e.message }); }
          }} onDelete={async app => {
            if (!window.confirm('Supprimer ce dossier de candidature ?')) return;
            try { await api.deleteApplication(app.id); await Promise.all([api.applications().then(setApplications), loadJobs(profileId)]); }
            catch (e: any) { setBanner({ kind: 'error', message: e.message }); }
          }} />}

          {screen === 'profile' && <ProfileScreen data={profile} targetProfiles={targetProfiles} />}
        </div>
      </main>

      {foremModalOpen && <Modal large title="Chercher des offres sur Le Forem" subtitle="Recherche directe dans le jeu de données Open Data officiel. Vérifie les annonces et sélectionne celles à importer." onClose={() => { setForemModalOpen(false); setForemNotice(null); }}>
        <div className="feed-import-tool">
          <div className="feed-import-explainer"><BriefcaseBusiness size={18}/><div><strong>Source belge préconfigurée</strong><p>CareerPilot interroge l’API Open Data du Forem. Les résultats comprennent les offres publiées par le Forem et certains partenaires. Il s’agit parfois de métadonnées ou d’un résumé, pas de la description complète.</p></div></div>
          <div className="forem-profile-selection">
            <div className="forem-profile-selection-heading"><strong>Profils à rechercher</strong><span>La recherche est lancée séparément pour chaque profil, puis les résultats sont fusionnés.</span></div>
            <div className="forem-profile-chip-list">{targetProfiles.filter((item: any) => ['nodejs-backend-medior', 'fullstack-medior', 'java-junior-internship'].includes(item.id)).map((item: any) => <label className={`forem-profile-chip ${foremProfileIds.includes(item.id) ? 'selected' : ''}`} key={item.id}><input type="checkbox" checked={foremProfileIds.includes(item.id)} onChange={e => setForemProfileIds(current => e.target.checked ? [...new Set([...current, item.id])] : current.filter(id => id !== item.id))}/><span>{item.label}</span></label>)}</div>
          </div>
          <div className="forem-search-fields">
            <Field label="Mots-clés complémentaires (facultatif)"><input value={foremQuery} onChange={e => setForemQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void handleSearchForem(); } }} maxLength={160} placeholder="Ex. : junior, SaaS, API REST" /></Field>
            <Field label="Zone géographique"><select value={foremArea} onChange={e => setForemArea(e.target.value as 'brussels' | 'wallonia' | 'belgium')}><option value="brussels">Bruxelles et périphérie</option><option value="wallonia">Wallonie</option><option value="belgium">Toute la Belgique</option></select></Field>
          </div>
          <p className="forem-search-hint">CareerPilot ajoute automatiquement des mots-clés adaptés aux profils sélectionnés (backend Node.js, fullstack et Java junior). Les mots-clés complémentaires sont facultatifs et sont ajoutés comme alternatives aux termes ciblés ; ils élargissent la recherche. Les offres sans description complète restent visibles pour vérification.</p>
          <div className="feed-url-row"><button type="button" className="button button-primary" onClick={handleSearchForem} disabled={foremLoading || foremProfileIds.length === 0}>{foremLoading ? <LoaderCircle size={15} className="spin"/> : <Search size={15}/>} Rechercher les offres</button></div>
          {foremNotice && <div className={`preview-note preview-${foremNotice.kind}`} role="status"><AlertCircle size={15}/><span>{foremNotice.message}</span></div>}
          <section className="saved-search-panel">
            <div className="saved-search-panel-head"><BookmarkPlus size={17}/><div><strong>Enregistrer et actualiser cette recherche</strong><p>CareerPilot retrouvera les nouvelles annonces selon la fréquence choisie. L’actualisation fonctionne lorsque l’API locale est lancée.</p></div></div>
            <div className="saved-search-create-grid">
              <Field label="Nom de la recherche"><input value={savedSearchName} onChange={e => setSavedSearchName(e.target.value)} maxLength={120} placeholder={defaultSavedSearchName()} /></Field>
              <Field label="Fréquence d’actualisation"><select value={savedSearchIntervalHours} onChange={e => setSavedSearchIntervalHours(Number(e.target.value))}><option value={6}>Toutes les 6 heures</option><option value={12}>Toutes les 12 heures</option><option value={24}>Tous les jours</option><option value={48}>Tous les 2 jours</option><option value={72}>Tous les 3 jours</option></select></Field>
              <button type="button" className="button button-primary saved-search-save-button" onClick={handleSaveCurrentSearch} disabled={!!savedSearchBusyId || foremProfileIds.length === 0}>{savedSearchBusyId === 'creating' ? <LoaderCircle size={15} className="spin"/> : <Save size={15}/>} Enregistrer et lancer</button>
            </div>
            <p className="saved-search-scheduler-note"><Clock3 size={12}/> Les recherches actives sont vérifiées automatiquement par le backend, au maximum toutes les 60 secondes pour détecter les échéances. Le PC et CareerPilot doivent rester allumés ; au redémarrage, les recherches en retard sont relancées.</p>
            {savedSearchNotice && <div className={`preview-note preview-${savedSearchNotice.kind}`} role="status"><AlertCircle size={15}/><span>{savedSearchNotice.message}</span></div>}
            <section className="saved-search-digest" aria-live="polite">
              <div className="saved-search-digest-head">
                <div><strong>Résumé des nouvelles offres</strong><span>{savedSearchDigest ? `${savedSearchDigest.totalNew || 0} offre(s) à examiner` : 'Chargement du résumé…'}</span></div>
                <div className="saved-search-digest-tools">
                  {notificationPermission === 'granted'
                    ? <span className="digest-notification-state"><BellRing size={12}/> Notifications activées</span>
                    : notificationPermission === 'denied'
                      ? <span className="digest-notification-state muted"><Bell size={12}/> Notifications bloquées</span>
                      : notificationPermission === 'unsupported'
                        ? <span className="digest-notification-state muted">Notifications indisponibles</span>
                        : <button type="button" className="text-button" onClick={handleEnableDigestNotifications}><Bell size={12}/> Activer les notifications</button>}
                  {savedSearchDigest?.totalNew > 0 && <button type="button" className="text-button" onClick={handleMarkDigestReviewed} disabled={!!savedSearchBusyId}><Check size={12}/> Tout marquer comme examiné</button>}
                </div>
              </div>
              {savedSearchDigest && <>
                <div className="saved-search-digest-stats">
                  <span className="digest-stat digest-high"><strong>{savedSearchDigest.priorityCounts?.high || 0}</strong> forte(s)</span>
                  <span className="digest-stat digest-medium"><strong>{savedSearchDigest.priorityCounts?.medium || 0}</strong> à examiner</span>
                  <span className="digest-stat digest-low"><strong>{savedSearchDigest.priorityCounts?.low || 0}</strong> faible(s)</span>
                  <span className="digest-stat digest-unknown"><strong>{savedSearchDigest.priorityCounts?.unknown || 0}</strong> sans score</span>
                </div>
                {savedSearchDigest.totalNew > 0 ? <>
                  <div className="saved-search-digest-list">{(savedSearchDigest.items || []).slice(0, 6).map((item: any) => <article className="saved-search-digest-item" key={item.canonicalUrl || item.id}>
                    <div className="saved-search-digest-item-main"><strong>{item.title}</strong><span>{item.company || 'Employeur non renseigné'}{item.locationText ? ` · ${item.locationText}` : ''}</span><small>{(item.searches || []).map((search: any) => search.name).filter(Boolean).join(' · ') || 'Recherche enregistrée'}</small></div>
                    <div className="saved-search-digest-item-actions">{typeof item.relevanceScore === 'number' && <span className={`forem-relevance-pill ${item.relevanceScore >= 65 ? 'forem-relevance-high' : item.relevanceScore >= 40 ? 'forem-relevance-medium' : 'forem-relevance-low'}`}>{item.relevanceScore}/100</span>}<a href={item.sourceUrl} target="_blank" rel="noreferrer">Ouvrir <ExternalLink size={11}/></a>{item.searches?.[0]?.id && <button type="button" className="text-button" onClick={() => handleViewSavedSearchResults(item.searches[0].id)} disabled={!!savedSearchBusyId}>Voir la recherche</button>}</div>
                  </article>)}</div>
                  {savedSearchDigest.totalNew > 6 && <p className="saved-search-empty">Les {savedSearchDigest.totalNew - 6} autre(s) nouvelle(s) offre(s) sont disponibles dans les résultats de chaque recherche enregistrée.</p>}
                </> : <p className="saved-search-digest-empty">Aucune nouvelle offre à examiner pour le moment. Le résumé sera actualisé après les prochaines recherches.</p>}
                <p className="saved-search-digest-footnote">Dernière actualisation : {formatDateTime(savedSearchDigest.lastRefreshAt)} · Prochaine échéance : {formatDateTime(savedSearchDigest.nextRefreshAt)}. Si le PC est éteint, les recherches échues sont rattrapées au prochain démarrage de CareerPilot. Les notifications de bureau apparaissent lorsque l’application et le navigateur sont ouverts.</p>
              </>}
            </section>
            <div className="saved-search-list-heading"><strong>Mes recherches enregistrées</strong><span>{savedSearches.length} recherche(s)</span></div>
            {savedSearches.length === 0 && <p className="saved-search-empty">Aucune recherche enregistrée pour l’instant. Enregistre les critères ci-dessus pour recevoir les nouvelles offres lors des prochaines actualisations.</p>}
            <div className="saved-search-list">
              {savedSearches.map((item: any) => {
                const profileLabels = (item.profileIds || []).map((id: string) => targetProfiles.find((target: any) => target.id === id)?.label || id).join(' · ');
                const areaLabels: Record<string, string> = { brussels: 'Bruxelles et périphérie', wallonia: 'Wallonie', belgium: 'Toute la Belgique' };
                return <article className={`saved-search-card ${item.enabled ? '' : 'saved-search-disabled'}`} key={item.id}>
                  <div className="saved-search-card-top"><div><strong>{item.name}</strong><span className={`saved-search-state ${item.enabled ? 'active' : 'paused'}`}>{item.enabled ? 'Active' : 'En pause'}</span></div><span className="saved-search-unreviewed">{item.unreviewedCount || 0} nouvelle(s) à examiner</span></div>
                  <p>{profileLabels || 'Profil non précisé'} · {areaLabels[item.area] || item.area} · Toutes les {item.intervalHours} h</p>
                  <p className="saved-search-timing">Dernière actualisation : {formatDateTime(item.lastRunAt)} · Prochaine : {item.enabled ? formatDateTime(item.nextRunAt) : 'En pause'} · Dernier résultat : {item.lastTotalCount || 0}, dont {item.lastNewCount || 0} nouvelle(s)</p>
                  {item.lastError && <p className="saved-search-error">Dernière erreur : {item.lastError}</p>}
                  <div className="saved-search-card-actions"><button type="button" className="text-button" onClick={() => handleRunSavedSearch(item.id)} disabled={!!savedSearchBusyId}><RefreshCw size={12} className={savedSearchBusyId === item.id ? 'spin' : ''}/> Actualiser</button><button type="button" className="text-button" onClick={() => handleViewSavedSearchResults(item.id)} disabled={!!savedSearchBusyId}><Eye size={12}/> Voir les offres</button><button type="button" className="text-button" onClick={() => handleToggleSavedSearch(item)} disabled={!!savedSearchBusyId}>{item.enabled ? <Pause size={12}/> : <Play size={12}/>} {item.enabled ? 'Mettre en pause' : 'Reprendre'}</button><button type="button" className="text-button danger-text-button" onClick={() => handleDeleteSavedSearch(item)} disabled={!!savedSearchBusyId}><Trash2 size={12}/> Supprimer</button></div>
                </article>;
              })}
            </div>
            {savedSearchResults && <div className="saved-search-results-panel">
              <div className="saved-search-list-heading"><strong>Résultats — {savedSearches.find((item: any) => item.id === savedSearchResults.searchId)?.name || 'Recherche enregistrée'}</strong><span>{savedSearchResults.items?.length || 0} offre(s)</span></div>
              <div className="saved-search-results-actions"><button type="button" className="text-button" onClick={() => setSavedSearchResultSelected(Object.fromEntries((savedSearchResults.items || []).filter((item: any) => item.unreviewed && !item.alreadyImported).map((item: any) => [item.sourceUrl, true])))}><CheckSquare size={12}/> Sélectionner les nouvelles</button><button type="button" className="text-button" onClick={() => setSavedSearchResultSelected({})}><Square size={12}/> Tout désélectionner</button><button type="button" className="text-button" onClick={handleMarkSavedSearchResultsReviewed} disabled={!!savedSearchBusyId}>Marquer tout comme examiné</button></div>
              <div className="feed-items-list">{(savedSearchResults.items || []).map((item: any) => <label className={`feed-item ${item.alreadyImported ? 'feed-item-duplicate' : ''}`} key={item.sourceUrl}>
                <input type="checkbox" checked={!!savedSearchResultSelected[item.sourceUrl]} onChange={e => setSavedSearchResultSelected(previous => ({ ...previous, [item.sourceUrl]: e.target.checked }))} disabled={item.alreadyImported}/>
                <div className="feed-item-content"><div className="forem-result-heading"><strong>{item.title}</strong>{item.unreviewed && <span className="saved-search-new-badge">Nouveau</span>}{item.alreadyImported && <span className="forem-duplicate-note">Déjà importée</span>}</div><span>{item.company || 'Employeur non renseigné'}{item.locationText ? ` · ${item.locationText}` : ''}{item.publishedAt ? ` · Diffusée le ${formatDate(item.publishedAt)}` : ''}</span>{typeof item.relevanceScore === 'number' && <span className="forem-profile-match">Score de pré-sélection : {item.relevanceScore}/100</span>}{item.descriptionQuality === 'missing' && <span className="forem-data-quality">Description complète indisponible dans le résumé du Forem — ouvre la fiche source pour vérifier.</span>}{item.description && <p>{item.description.slice(0, 260)}{item.description.length > 260 ? '…' : ''}</p>}<a href={item.sourceUrl} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>{item.sourceUrl} <ExternalLink size={11}/></a></div>
              </label>)}</div>
              <div className="modal-actions"><span className="feed-selected-count">{Object.values(savedSearchResultSelected).filter(Boolean).length} offre(s) sélectionnée(s)</span><button type="button" className="button button-secondary" onClick={() => { setSavedSearchResults(null); setSavedSearchResultSelected({}); }}>Fermer les résultats</button><button type="button" className="button button-primary" onClick={handleImportSavedSearchResults} disabled={!!savedSearchBusyId || Object.values(savedSearchResultSelected).filter(Boolean).length === 0}>{savedSearchBusyId === savedSearchResults.searchId ? <LoaderCircle size={15} className="spin"/> : <Import size={15}/>} Importer la sélection</button></div>
            </div>}
          </section>
          {foremResults && <>
            <div className="feed-preview-heading"><div><strong>{foremResults.source || 'Le Forem — Open Data'}</strong><span>{foremResults.items?.length || 0} offre(s) exploitables · vérifiées le {formatDate(foremResults.fetchedAt)}</span></div><div className="feed-selection-actions"><button type="button" className="text-button" onClick={() => setForemSelected(Object.fromEntries((foremResults.items || []).map((item: any) => [item.sourceUrl, true])))}><CheckSquare size={13}/> Tout sélectionner</button><button type="button" className="text-button" onClick={() => setForemSelected(Object.fromEntries((foremResults.items || []).filter((item: any) => (item.relevanceScore ?? 0) >= 40 && !item.probableDuplicate && !item.alreadyImported).map((item: any) => [item.sourceUrl, true])))}><Target size={13}/> Sélectionner les pertinentes</button><button type="button" className="text-button" onClick={() => setForemSelected({})}><Square size={13}/> Tout désélectionner</button></div></div>
            {Array.isArray(foremResults.warnings) && foremResults.warnings.map((warning: string) => <p className="feed-warning" key={warning}><AlertCircle size={13}/>{warning}</p>)}
            <div className="feed-items-list">{(foremResults.items || []).map((item: any) => <label className={`feed-item ${item.probableDuplicate || item.alreadyImported ? 'feed-item-duplicate' : ''}`} key={item.sourceUrl}>
              <input type="checkbox" checked={!!foremSelected[item.sourceUrl]} onChange={e => setForemSelected(previous => ({ ...previous, [item.sourceUrl]: e.target.checked }))}/>
              <div className="feed-item-content"><div className="forem-result-heading"><strong>{item.title}</strong>{typeof item.relevanceScore === 'number' && <span className={`forem-relevance-pill ${item.relevanceScore >= 65 ? 'forem-relevance-high' : item.relevanceScore >= 40 ? 'forem-relevance-medium' : 'forem-relevance-low'}`}>{item.relevanceScore}/100 · {item.relevanceLabel}</span>}</div><span>{item.company || 'Employeur non renseigné'}{item.locationText ? ` · ${item.locationText}` : ''}{item.publishedAt ? ` · Diffusée le ${formatDate(item.publishedAt)}` : ''}{item.employmentType && item.employmentType !== 'unknown' ? ` · ${({ permanent: 'CDI', fixed_term: 'CDD', contract_mission: 'Intérim / mission', internship: 'Étudiant / stage' } as Record<string, string>)[item.employmentType] || item.employmentType}` : ''}</span>{item.matchedProfileLabel && <span className="forem-profile-match">Meilleure correspondance : {item.matchedProfileLabel}</span>}{Array.isArray(item.profileMatches) && item.profileMatches.length > 1 && <span className="forem-profile-score-list">{item.profileMatches.map((match: any) => `${match.profileLabel}: ${match.score}/100`).join(' · ')}</span>}{item.descriptionQuality === 'missing' && <span className="forem-data-quality">Description absente des données du Forem — résultat conservé sur les métadonnées ; ouvre la fiche pour vérifier.</span>}{item.descriptionQuality === 'summary' && <span className="forem-data-quality">Résumé disponible uniquement — vérifie les exigences sur la fiche source.</span>}{Array.isArray(item.relevanceReasons) && <p className="forem-relevance-reasons">{item.relevanceReasons.join(' · ')}</p>}{item.alreadyImported && <span className="forem-duplicate-note">Déjà présente ou très similaire à une offre enregistrée.</span>}{item.probableDuplicate && <span className="forem-duplicate-note">Doublon probable de « {item.duplicateOfTitle || item.title} » — vérifie les deux références.</span>}{item.description && <p>{item.description.slice(0, 320)}{item.description.length > 320 ? '…' : ''}</p>}<a href={item.sourceUrl} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>{item.sourceUrl} <ExternalLink size={11}/></a></div>
            </label>)}</div>
            <div className="modal-actions"><span className="feed-selected-count">{Object.values(foremSelected).filter(Boolean).length} offre(s) sélectionnée(s)</span><button type="button" className="button button-secondary" onClick={() => { setForemModalOpen(false); setForemNotice(null); }}>Annuler</button><button type="button" className="button button-primary" onClick={handleImportForemItems} disabled={foremLoading || Object.values(foremSelected).filter(Boolean).length === 0}>{foremLoading ? <LoaderCircle size={15} className="spin"/> : <Import size={15}/>} Importer la sélection</button></div>
          </>}
        </div>
      </Modal>}

      {feedModalOpen && <Modal large title="Importer un flux RSS / Atom" subtitle="Prévisualise un flux public, sélectionne les annonces pertinentes, puis confirme l’import." onClose={() => { setFeedModalOpen(false); setFeedNotice(null); }}>
        <div className="feed-import-tool">
          <div className="feed-import-explainer"><Rss size={18}/><div><strong>Collecte à la demande</strong><p>CareerPilot lit un flux RSS/Atom public en HTTPS. Ce premier incrément ne surveille pas encore les flux en arrière-plan. Les descriptions sont souvent des extraits : vérifie-les avant de préparer une candidature.</p></div></div>
          <div className="feed-url-row"><input type="url" value={feedUrl} onChange={e => { setFeedUrl(e.target.value); setFeedNotice(null); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void handlePreviewFeed(); } }} placeholder="https://exemple.be/jobs/feed.xml" aria-label="URL du flux RSS ou Atom"/><button type="button" className="button button-primary" onClick={handlePreviewFeed} disabled={feedLoading || !feedUrl.trim()}>{feedLoading ? <LoaderCircle size={15} className="spin"/> : <Search size={15}/>} Analyser le flux</button></div>
          {feedNotice && <div className={`preview-note preview-${feedNotice.kind}`} role="status"><AlertCircle size={15}/><span>{feedNotice.message}</span></div>}
          {feedPreview && <>
            <div className="feed-preview-heading"><div><strong>{feedPreview.feedTitle || 'Flux RSS/Atom'}</strong><span>{feedPreview.items?.length || 0} annonce(s) · aperçu du {formatDate(feedPreview.fetchedAt)}</span></div><div className="feed-selection-actions"><button type="button" className="text-button" onClick={() => setFeedSelected(Object.fromEntries((feedPreview.items || []).map((item: any) => [item.sourceUrl, true])))}><CheckSquare size={13}/> Tout sélectionner</button><button type="button" className="text-button" onClick={() => setFeedSelected({})}><Square size={13}/> Tout désélectionner</button></div></div>
            {Array.isArray(feedPreview.warnings) && feedPreview.warnings.map((warning: string) => <p className="feed-warning" key={warning}><AlertCircle size={13}/>{warning}</p>)}
            <div className="feed-items-list">{(feedPreview.items || []).map((item: any) => <label className="feed-item" key={item.sourceUrl}>
              <input type="checkbox" checked={!!feedSelected[item.sourceUrl]} onChange={e => setFeedSelected(previous => ({ ...previous, [item.sourceUrl]: e.target.checked }))}/>
              <div className="feed-item-content"><strong>{item.title}</strong><span>{item.company || 'Entreprise non détectée'}{item.locationText ? ` · ${item.locationText}` : ''}{item.publishedAt ? ` · ${formatDate(item.publishedAt)}` : ''}</span>{item.description && <p>{item.description.slice(0, 320)}{item.description.length > 320 ? '…' : ''}</p>}<a href={item.sourceUrl} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>{item.sourceUrl} <ExternalLink size={11}/></a></div>
            </label>)}</div>
            <div className="modal-actions"><span className="feed-selected-count">{Object.values(feedSelected).filter(Boolean).length} annonce(s) sélectionnée(s)</span><button type="button" className="button button-secondary" onClick={() => { setFeedModalOpen(false); setFeedNotice(null); }}>Annuler</button><button type="button" className="button button-primary" onClick={handleImportFeedItems} disabled={feedLoading || Object.values(feedSelected).filter(Boolean).length === 0}>{feedLoading ? <LoaderCircle size={15} className="spin"/> : <Import size={15}/>} Importer la sélection</button></div>
          </>}
        </div>
      </Modal>}

      {jobModalOpen && <Modal title="Ajouter une offre" subtitle="Colle le lien et laisse CareerPilot préremplir les informations accessibles." onClose={() => { setJobModalOpen(false); setPreviewNotice(null); }}><form className="job-form" onSubmit={handleCreateJob}>
        <div className="form-grid"><Field label="Intitulé du poste *"><input required maxLength={250} value={jobForm.title} onChange={e => setJobForm({ ...jobForm, title: e.target.value })} placeholder="Backend Developer Node.js"/></Field><Field label="Entreprise"><input value={jobForm.company} onChange={e => setJobForm({ ...jobForm, company: e.target.value })} placeholder="Nom de l’entreprise"/></Field></div>
        <Field label="URL de l’offre *"><div className="url-analyser-row"><input required type="url" value={jobForm.sourceUrl} onChange={e => { setJobForm({ ...jobForm, sourceUrl: e.target.value }); setPreviewNotice(null); }} placeholder="https://…"/><button type="button" className="button button-secondary" onClick={handlePreviewUrl} disabled={previewingJob || !jobForm.sourceUrl.trim()}>{previewingJob ? <LoaderCircle size={15} className="spin"/> : <Search size={15}/>} Analyser l’annonce</button></div></Field>
        {previewNotice && <div className={`preview-note preview-${previewNotice.kind}`} role="status"><AlertCircle size={15}/><span>{previewNotice.message}</span></div>}
        <div className="form-grid"><Field label="Localisation"><input value={jobForm.locationText} onChange={e => setJobForm({ ...jobForm, locationText: e.target.value })} placeholder="Ville / région, pays"/></Field><Field label="Source"><input value={jobForm.sourceName} onChange={e => setJobForm({ ...jobForm, sourceName: e.target.value })} placeholder="LinkedIn, Indeed, Malt…"/></Field></div>
        <div className="form-grid three-col"><Field label="Mode de travail"><select value={jobForm.workMode} onChange={e => setJobForm({ ...jobForm, workMode: e.target.value })}><option value="unknown">Non précisé</option><option value="hybrid">Hybride</option><option value="remote">Remote</option><option value="onsite">Sur site</option></select></Field><Field label="Contrat"><select value={jobForm.employmentType} onChange={e => setJobForm({ ...jobForm, employmentType: e.target.value })}><option value="unknown">Non précisé</option><option value="permanent">CDI / Permanent</option><option value="fixed_term">CDD / Fixed-term</option><option value="contract_mission">Mission / Contract</option><option value="internship">Stage / Internship</option></select></Field><Field label="Niveau"><select value={jobForm.seniority} onChange={e => setJobForm({ ...jobForm, seniority: e.target.value })}><option value="unknown">Non précisé</option><option value="internship">Stage / Trainee</option><option value="junior">Junior</option><option value="medior">Medior</option><option value="senior">Senior</option><option value="lead">Lead</option></select></Field></div>
        <Field label="Date de publication"><input type="date" value={jobForm.publishedAt} onChange={e => setJobForm({ ...jobForm, publishedAt: e.target.value })}/></Field>
        <Field label="Description complète de l’annonce"><textarea rows={7} value={jobForm.description} onChange={e => { setJobForm({ ...jobForm, description: e.target.value }); setPreviewNotice(null); }} placeholder="Si le site bloque l’accès, copie ici la description complète, puis clique sur « Analyser la description »."/><div className="description-tools"><span>La description améliore fortement le score et les recommandations.</span><button type="button" className="text-button" onClick={handleParseDescription} disabled={parsingDescription || jobForm.description.trim().length < 20}>{parsingDescription ? <LoaderCircle size={13} className="spin"/> : <Sparkles size={13}/>} Analyser la description</button></div></Field>
        <div className="form-note"><AlertCircle size={15}/> CareerPilot n’enregistre pas automatiquement l’offre : vérifie les informations détectées, puis confirme.</div>
        <div className="modal-actions"><button type="button" className="button button-secondary" onClick={() => { setJobModalOpen(false); setPreviewNotice(null); }}>Annuler</button><button className="button button-primary" disabled={savingJob || !jobForm.title.trim() || !jobForm.sourceUrl.trim()}>{savingJob ? <LoaderCircle size={16} className="spin"/> : <Plus size={16}/>} Enregistrer l’offre</button></div>
      </form></Modal>}

      {draftModal && <Modal large title="Dossier de candidature" subtitle={`${draftModal.job?.title || ''}${draftModal.job?.company ? ` · ${draftModal.job.company}` : ''}`} onClose={() => { setDraftModal(null); }}><div className="draft-banner"><Sparkles size={18}/><div><strong>Dossier personnalisé par règles</strong><p>L’analyse compare la description de l’offre aux informations de ton profil. Aucun modèle d’IA externe n’est appelé : vérifie les éléments signalés avant utilisation.</p></div></div>
        <ApplicationAnalysisPanel analysis={draftAnalysis}/>
        <Field label="Lettre de motivation — modifiable"><textarea className="letter-editor" rows={18} value={draftLetter} onChange={e => setDraftLetter(e.target.value)}/></Field>
        <Field label="Recommandations pour adapter ton CV — modifiables"><textarea className="recommendations-editor" rows={8} value={draftNotes} onChange={e => setDraftNotes(e.target.value)}/></Field>
        <div className="modal-actions"><button className="button button-secondary" onClick={() => { navigator.clipboard?.writeText(draftLetter).then(() => setBanner({ kind: 'success', message: 'Lettre copiée dans le presse-papiers.' })).catch(() => setBanner({ kind: 'info', message: 'La copie automatique n’est pas disponible dans ce navigateur.' })); }}><FileText size={16}/> Copier la lettre</button><button className="button button-primary" onClick={saveDraft} disabled={savingDraft}>{savingDraft ? <LoaderCircle size={16} className="spin"/> : <Check size={16}/>} Enregistrer le dossier</button></div>
      </Modal>}
    </div>
  );
}

function ApplicationAnalysisPanel({ analysis }: { analysis: any }) {
  if (!analysis) return <div className="application-analysis-empty"><AlertCircle size={15}/> Cette ancienne candidature ne contient pas encore d’analyse détaillée. Génère à nouveau le dossier depuis l’offre pour l’ajouter.</div>;
  const categoryLabels: Record<string, string> = { must_have: 'Obligatoire', preferred: 'Souhaité', responsibility: 'Responsabilité', technology: 'Technologie' };
  const stateClasses: Record<string, string> = { supported: 'supported', partial: 'partial', not_documented: 'not-documented', review: 'review' };
  const stateLabels: Record<string, string> = { supported: 'Étayé', partial: 'Partiel', not_documented: 'Non documenté', review: 'À vérifier' };
  const score = Number(analysis.match?.score || 0);
  const confidence = Number(analysis.match?.confidence || 0);
  const priority = analysis.applicationPriority || {
    level: score >= 75 && confidence >= 65 ? 'high' : score >= 50 ? 'medium' : 'low',
    label: score >= 75 && confidence >= 65 ? 'Bonne cible' : score >= 50 ? 'Candidature envisageable' : 'Candidature peu prioritaire',
    rationale: 'Ancienne analyse : la priorité détaillée n’est pas enregistrée. Regénère le dossier pour l’obtenir.',
    signals: [],
  };
  return <section className="application-analysis">
    <div className="application-analysis-head"><div><div className="analysis-eyebrow">ANALYSE DE CORRESPONDANCE</div><h3>{score}/100 <span>· confiance {confidence}%</span></h3></div><div className={`analysis-score-pill ${score >= 70 ? 'high' : score >= 50 ? 'medium' : 'low'}`}>{score >= 70 ? 'Score élevé' : score >= 50 ? 'Score intermédiaire' : 'Score faible'}</div></div>
    <div className={`application-priority-panel app-priority-${priority.level}`}>
      <div className="application-priority-top"><div><div className="analysis-eyebrow">PRIORITÉ DE CANDIDATURE</div><strong>{priority.label}</strong></div><span className={`application-priority-badge app-priority-badge-${priority.level}`}>{priority.level === 'high' ? 'Priorité haute' : priority.level === 'medium' ? 'Priorité moyenne' : 'Priorité basse'}</span></div>
      <p>{priority.rationale}</p>
      {priority.signals?.length > 0 && <div className="application-priority-signals">{priority.signals.map((signal: string) => <span key={signal}>{signal}</span>)}</div>}
    </div>
    <p className="application-analysis-summary">{analysis.summary}</p>
    <div className="analysis-subgrid">
      <section className="analysis-subpanel"><h4><CheckCircle2 size={14}/> Points forts identifiés</h4>{analysis.strengths?.length ? <ul>{analysis.strengths.slice(0, 8).map((item: any) => <li key={item.name}><strong>{item.name}</strong><span>{item.evidence}</span></li>)}</ul> : <p>Aucune compétence de l’annonce n’est actuellement étayée comme expérience professionnelle dans le profil.</p>}</section>
      <section className="analysis-subpanel"><h4><AlertCircle size={14}/> À vérifier / à présenter avec nuance</h4>{analysis.skillsToVerify?.length ? <ul>{analysis.skillsToVerify.slice(0, 8).map((item: any) => <li key={item.name}><strong>{item.name} · {item.label}</strong><span>{item.evidence}</span></li>)}</ul> : <p>Aucune lacune technique explicite détectée dans les compétences reconnues.</p>}</section>
    </div>
    {analysis.requirements?.length > 0 && <section className="analysis-requirements"><h4>Exigences et responsabilités détectées</h4><div className="requirement-list">{analysis.requirements.slice(0, 12).map((item: any, index: number) => <article className="requirement-row" key={`${item.category}-${index}`}><div className="requirement-title"><span className="requirement-category">{categoryLabels[item.category] || 'À examiner'}</span><strong>{item.text}</strong><span className={`requirement-status ${stateClasses[item.status] || 'review'}`}>{item.label || stateLabels[item.status] || 'À vérifier'}</span></div><p>{item.note}</p>{item.evidence?.length > 0 && <div className="requirement-evidence">Éléments du profil : {item.evidence.join(' · ')}</div>}</article>)}</div></section>}
    {analysis.experienceHighlights?.length > 0 && <section className="analysis-requirements"><h4>Expériences à valoriser</h4><div className="highlight-list">{analysis.experienceHighlights.map((item: any, index: number) => <article key={`${item.source}-${index}`}><span>{item.source}</span><strong>{item.title}</strong><p>{item.evidence}</p></article>)}</div></section>}
    {analysis.pointsToCheck?.length > 0 && <section className="analysis-checklist"><h4><AlertCircle size={14}/> Avant de postuler</h4><ul>{analysis.pointsToCheck.map((item: string) => <li key={item}>{item}</li>)}</ul></section>}
    <p className="analysis-disclaimer">Analyse locale fondée sur le profil enregistré et une détection par règles. « Non documenté » ne signifie pas que tu ne possèdes pas la compétence. Vérifie les exigences et les faits avant d’envoyer ta candidature.</p>
  </section>;
}

function Metric({ icon, label, value, hint, tone }: { icon: ReactNode; label: string; value: number; hint: string; tone: string }) {
  return <div className={`metric-card metric-${tone}`}><div className="metric-top"><div className="metric-icon">{icon}</div><span className="metric-dot"/></div><div className="metric-label">{label}</div><div className="metric-value">{value}</div><div className="metric-hint">{hint}</div></div>;
}

function JobCard({ job, onDraft, onDelete, onStatus }: { job: any; onDraft: () => void; onDelete: () => void; onStatus: (status: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const score = job.match?.score ?? 0;
  const priority = job.match?.priority || 'low';
  const matchedSkills = job.match?.breakdown?.filter((c: any) => c.state === 'matched').length || 0;
  const unknownSkills = job.match?.breakdown?.filter((c: any) => c.state === 'unknown').length || 0;
  return <article className="job-card">
    <div className="job-card-main">
      <div className="company-avatar">{String(job.company || job.sourceName || job.title).replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase() || 'CO'}</div>
      <div className="job-content">
        <div className="job-topline"><span className="source-label">{job.sourceName || 'Source manuelle'}</span><span className="dot-sep">·</span><span className="published-label">{formatDate(job.publishedAt)}</span>{job.application && <span className={`status-chip status-${job.application.status}`}>{STATUS_LABELS[job.application.status] || job.application.status}</span>}</div>
        <h3>{job.title}</h3><div className="company-name">{job.company || 'Entreprise non renseignée'}</div>
        <div className="job-meta"><span><MapPin size={14}/>{job.locationText || 'Localisation inconnue'}</span><span><BriefcaseBusiness size={14}/>{({ permanent: 'CDI / Permanent', fixed_term: 'CDD', contract_mission: 'Mission', internship: 'Stage', unknown: 'Contrat non précisé' } as any)[job.employmentType] || job.employmentType}</span><span><Activity size={14}/>{({ medior: 'Medior', junior: 'Junior', internship: 'Stage / Trainee', senior: 'Senior', lead: 'Lead', unknown: 'Niveau non précisé' } as any)[job.seniority] || job.seniority}</span></div>
        {job.description && <p className={`job-description ${expanded ? 'expanded' : ''}`}>{job.description}</p>}
        <div className="job-tags"><span className="tag tag-neutral">{job.workMode === 'hybrid' ? 'Hybride' : job.workMode === 'remote' ? 'Remote' : job.workMode === 'onsite' ? 'Sur site' : 'Mode à vérifier'}</span><span className="tag tag-skill"><CheckCircle2 size={12}/>{matchedSkills} critères confirmés</span>{unknownSkills > 0 && <span className="tag tag-warning"><CircleHelp size={12}/>{unknownSkills} inconnus</span>}</div>
      </div>
    </div>
    <aside className="match-panel">
      <div className="score-ring-wrap"><div className={`score-ring score-${priority}`} style={{ '--score-angle': `${score * 3.6}deg` } as CSSProperties & { '--score-angle': string }}><div><strong>{score}</strong><small>/100</small></div></div></div>
      <div className={`priority-label priority-${priority}`}>{priority === 'high' ? 'Bonne cible' : priority === 'good' ? 'Correspondance à examiner' : priority === 'possible' ? 'Candidature envisageable' : 'Peu prioritaire'}</div>
      <div className="confidence-label">Confiance : {job.match?.confidence ?? 0}%</div>
      <div className="match-divider"/>
      <div className="match-actions"><button className="button button-primary button-small" onClick={onDraft}><Sparkles size={14}/> Préparer candidature</button><div className="action-row"><button className="text-button" onClick={() => setExpanded(x => !x)}>{expanded ? 'Réduire' : 'Voir l’analyse'} <ChevronDown size={13}/></button><button className="icon-button tiny" onClick={onDelete} title="Supprimer l’offre"><Trash2 size={14}/></button></div>
        <label className="status-select"><span>Suivi</span><select value={job.application?.status || 'to_review'} onChange={e => onStatus(e.target.value)}>{STATUS_OPTIONS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      </div>
    </aside>
    {expanded && <div className="analysis-panel"><div className="analysis-heading"><Gauge size={16}/><strong>Détail du score</strong><span>Les inconnus ne sont pas comptés comme des échecs.</span></div><div className="criteria-grid">{job.match.breakdown.map((c: any) => <div key={c.key} className={`criterion criterion-${c.state}`}><div className="criterion-head"><span>{c.label}</span><b>{c.state === 'matched' ? 'OK' : c.state === 'partial' ? 'Partiel' : c.state === 'missing' ? 'Manquant' : 'Inconnu'}</b></div><div className="criterion-explanation">{c.explanation}</div><div className="criterion-weight">Poids : {c.weight} pts</div></div>)}</div>{job.match.flags?.length > 0 && <div className="flag-row">{job.match.flags.map((flag: string) => <span key={flag} className="flag-chip">{flag.replace(/_/g, ' ')}</span>)}</div>}</div>}
    <a className="job-open-link" href={job.sourceUrl} target="_blank" rel="noreferrer"><ExternalLink size={14}/> Ouvrir l’annonce</a>
  </article>;
}

function ApplicationsScreen({ applications, onEdit, onUpdate, onDelete }: { applications: any[]; onEdit: (app: any) => void; onUpdate: (app: any, status: string) => void; onDelete: (app: any) => void }) {
  const [query, setQuery] = useState(''); const [filter, setFilter] = useState('all');
  const list = applications.filter(a => `${a.job?.title || ''} ${a.job?.company || ''}`.toLocaleLowerCase('fr-BE').includes(query.toLocaleLowerCase('fr-BE')) && (filter === 'all' || a.status === filter));
  return <>
    <section className="page-heading compact"><div><div className="eyebrow">ORGANISATION & SUIVI</div><h1>Le pipeline de tes candidatures.</h1><p>Chaque annonce suivie dispose de son statut, de ses notes et, si tu le prépares, de son brouillon de lettre.</p></div></section>
    <section className="toolbar-panel"><div className="filter-row"><label className="search-box"><Search size={17}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Rechercher une candidature…"/></label><label className="select-wrap"><Filter size={16}/><select value={filter} onChange={e => setFilter(e.target.value)}><option value="all">Tous les statuts</option>{STATUS_OPTIONS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select><ChevronDown size={14}/></label></div></section>
    {list.length === 0 ? <div className="empty-state"><div className="empty-illustration"><ClipboardList size={30}/></div><h3>Aucune candidature dans ce filtre</h3><p>Depuis l’onglet Offres d’emploi, utilise « Préparer candidature » ou choisis un statut de suivi.</p></div> : <div className="applications-list">{list.map(app => <article className="application-card" key={app.id}><div className="company-avatar">{String(app.job?.company || 'CO').replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase()}</div><div className="application-content"><div className="job-topline"><span className={`status-chip status-${app.status}`}>{STATUS_LABELS[app.status] || app.status}</span><span className="dot-sep">·</span><span className="published-label">Mis à jour le {formatDate(app.updatedAt)}</span></div><h3>{app.job?.title}</h3><div className="company-name">{app.job?.company || 'Entreprise non renseignée'} · {app.profileLabel}</div><div className="application-meta">{app.job?.locationText && <span><MapPin size={14}/>{app.job.locationText}</span>}{app.appliedAt && <span><Send size={13}/>Envoyée le {formatDate(app.appliedAt)}</span>}{app.followUpAt && <span><Clock3 size={13}/>Relance le {formatDate(app.followUpAt)}</span>}</div>{app.notes && <p className="application-notes">{app.notes}</p>}</div><div className="application-actions"><label className="status-select"><span>Statut</span><select value={app.status} onChange={e => onUpdate(app, e.target.value)}>{STATUS_OPTIONS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>{app.coverLetter && <button className="button button-secondary button-small" onClick={() => onEdit(app)}><FileText size={14}/> Ouvrir le brouillon</button>}<a href={app.job?.sourceUrl} className="text-link" target="_blank" rel="noreferrer">Annonce <ExternalLink size={13}/></a><button className="icon-button tiny" title="Supprimer le suivi" onClick={() => onDelete(app)}><Trash2 size={14}/></button></div></article>)}</div>}
  </>;
}

function ProfileScreen({ data, targetProfiles }: { data: any; targetProfiles: any[] }) {
  const p = data?.profile; if (!p) return <LoadingState/>;
  const confirmationItems = data?.dataQuality?.itemsToConfirm || [];
  return <>
    <section className="page-heading compact"><div><div className="eyebrow">SOURCE DE VÉRITÉ</div><h1>Le profil qui alimente le matching.</h1><p>Le moteur utilise ces données pour évaluer les offres. Corriger le profil ici améliore les scores et les brouillons.</p></div></section>
    <section className="profile-hero"><div className="avatar large">{String(p.fullName || 'GR').split(' ').map((x: string) => x[0]).join('').slice(0, 2)}</div><div className="profile-hero-text"><h2>{p.fullName}</h2><div>{p.contact?.city}, {p.contact?.country}</div><p>{p.summary}</p><div className="profile-contact"><span>{p.contact?.email}</span><span>{p.contact?.phone}</span></div></div><span className="local-pill"><CheckCircle2 size={14}/> Profil local</span></section>
    <div className="profile-grid"><section className="panel"><div className="panel-heading"><BriefcaseBusiness size={17}/><h3>Expérience professionnelle</h3></div>{(p.experience || []).map((x: any) => <div className="timeline-item" key={x.id}><div className="timeline-dot"/><div><strong>{x.title} · {x.company}</strong><span className="muted-line">{x.startDate} — {x.endDate} · {x.location}</span><p>{x.responsibilities?.join(' ')}</p><div className="skill-chips">{x.stack?.map((skill: string) => <span key={skill}>{skill}</span>)}</div></div></div>)}</section>
      <section className="panel"><div className="panel-heading"><GraduationCap size={18}/><h3>Formations</h3></div>{(p.education || []).map((x: any) => <div className="education-item" key={x.id}><div className="education-title">{x.program}</div><div className="education-school">{x.institution}</div><div className="muted-line">{x.startDate} — {x.endDate}</div><span className={`status-chip ${x.status === 'in_progress' ? 'status-drafted' : 'status-saved'}`}>{x.status === 'in_progress' ? 'En cours' : x.status === 'completed' ? 'Terminée' : 'À confirmer'}</span></div>)}</section>
      <section className="panel"><div className="panel-heading"><Target size={17}/><h3>Profils recherchés</h3></div>{targetProfiles.map(t => <div className="target-profile" key={t.id}><div><strong>{t.label}</strong><span>Priorité {t.priority}</span></div><div className="skill-chips">{[...(t.mustHaveSkills || []), ...(t.preferredSkills || [])].slice(0, 7).map((s: string) => <span key={s}>{s}</span>)}</div></div>)}</section>
      <section className="panel"><div className="panel-heading"><CircleHelp size={17}/><h3>Informations à compléter</h3></div><p className="panel-intro">Les champs inconnus diminuent la confiance du matching. Ils ne sont pas traités comme des compétences manquantes.</p>{confirmationItems.length > 0 ? <ul className="confirm-list">{confirmationItems.map((item: string) => <li key={item}><span className="confirm-bullet"/>{item}</li>)}</ul> : <p className="profile-complete-note"><CheckCircle2 size={14}/> Aucune information bloquante à compléter pour le matching. Les préférences principales sont renseignées.</p>}</section>
    </div>
  </>;
}

function Modal({ title, subtitle, onClose, children, large }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode; large?: boolean }) {
  useEffect(() => { const handle = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', handle); return () => window.removeEventListener('keydown', handle); }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><div className={`modal ${large ? 'modal-large' : ''}`} role="dialog" aria-modal="true"><div className="modal-header"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button className="icon-button" aria-label="Fermer" onClick={onClose}><X size={18}/></button></div><div className="modal-body">{children}</div></div></div>;
}
function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="field"><span>{label}</span>{children}</label>; }
function LoadingState() { return <div className="empty-state loading-state"><LoaderCircle size={26} className="spin"/><h3>Chargement des données…</h3><p>Connexion au backend local.</p></div>; }
function EmptyJobs({ hasJobs, onAdd, onImport }: { hasJobs: boolean; onAdd: () => void; onImport: () => void }) {
  return <div className="empty-state"><div className="empty-illustration"><FolderSearch size={31}/></div><h3>{hasJobs ? 'Aucune offre ne correspond aux filtres' : 'Prêt à centraliser tes premières offres ?'}</h3><p>{hasJobs ? 'Modifie les filtres ou la recherche. Les annonces restent enregistrées dans ta base.' : 'Ajoute une annonce, importe un CSV ou prévisualise un flux RSS/Atom public pour centraliser les offres et lancer le matching.'}</p><div className="empty-actions"><button className="button button-primary" onClick={onAdd}><Plus size={16}/> Ajouter une offre</button><button className="button button-secondary" onClick={onImport}><Import size={16}/> Importer un CSV</button></div></div>;
}

export default App;
