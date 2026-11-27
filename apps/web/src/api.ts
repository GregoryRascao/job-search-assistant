export const API_BASE = import.meta.env.VITE_API_BASE || 'http://127.0.0.1:3000/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...(init?.headers || {}) },
  });
  const payload = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const message = payload?.message;
    throw new Error(Array.isArray(message) ? message.join(' ') : message || `Erreur API (${response.status})`);
  }
  return payload as T;
}

export const api = {
  profile: () => request<any>('/profile'),
  profiles: () => request<any[]>('/profiles'),
  jobs: (profileId: string) => request<any[]>(`/jobs?profileId=${encodeURIComponent(profileId)}`),
  addJob: (job: any) => request<any>('/jobs', { method: 'POST', body: JSON.stringify(job) }),
  previewJob: (input: { sourceUrl: string; mode?: 'url' | 'description'; description?: string }) => request<any>('/jobs/preview', { method: 'POST', body: JSON.stringify(input) }),
  previewFeed: (feedUrl: string) => request<any>('/jobs/feed-preview', { method: 'POST', body: JSON.stringify({ feedUrl }) }),
  searchForem: (input: { query?: string; area: 'brussels' | 'wallonia' | 'belgium'; limit?: number; profileId?: string; profileIds?: string[] }) => request<any>('/jobs/forem-search', { method: 'POST', body: JSON.stringify(input) }),
  savedSearches: () => request<any[]>('/saved-searches'),
  savedSearchDigest: () => request<any>('/saved-searches/digest'),
  markSavedSearchDigestReviewed: () => request<any>('/saved-searches/digest/mark-reviewed', { method: 'POST', body: JSON.stringify({}) }),
  createSavedSearch: (input: { name: string; query?: string; area: 'brussels' | 'wallonia' | 'belgium'; profileIds: string[]; intervalHours: number; enabled?: boolean }) => request<any>('/saved-searches', { method: 'POST', body: JSON.stringify(input) }),
  updateSavedSearch: (id: string, input: { enabled?: boolean; intervalHours?: number; name?: string; query?: string; area?: 'brussels' | 'wallonia' | 'belgium'; profileIds?: string[] }) => request<any>(`/saved-searches/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(input) }),
  deleteSavedSearch: (id: string) => request<any>(`/saved-searches/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  runSavedSearch: (id: string) => request<any>(`/saved-searches/${encodeURIComponent(id)}/run`, { method: 'POST', body: JSON.stringify({}) }),
  savedSearchResults: (id: string) => request<any>(`/saved-searches/${encodeURIComponent(id)}/results`),
  markSavedSearchReviewed: (id: string, sourceUrls?: string[]) => request<any>(`/saved-searches/${encodeURIComponent(id)}/mark-reviewed`, { method: 'POST', body: JSON.stringify({ sourceUrls }) }),
  importSavedSearchResults: (id: string, sourceUrls: string[]) => request<any>(`/saved-searches/${encodeURIComponent(id)}/import`, { method: 'POST', body: JSON.stringify({ sourceUrls }) }),
  importJobs: (jobs: any[]) => request<any>('/jobs/import', { method: 'POST', body: JSON.stringify({ jobs }) }),
  deleteJob: (id: string) => request<any>(`/jobs/${id}`, { method: 'DELETE' }),
  draft: (id: string, profileId: string) => request<any>(`/jobs/${id}/draft`, { method: 'POST', body: JSON.stringify({ profileId }) }),
  applications: () => request<any[]>('/applications'),
  saveApplication: (input: any) => request<any>('/applications', { method: 'PUT', body: JSON.stringify(input) }),
  updateApplication: (id: string, input: any) => request<any>(`/applications/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),
  deleteApplication: (id: string) => request<any>(`/applications/${id}`, { method: 'DELETE' }),
};
