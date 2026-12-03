import { apiRequest, getAccessToken, getApiBaseUrl } from '@/api/client';

export function publicFileUrl(token) {
  if (!token) return '';
  const path = `/api/public/files/${token}`;
  if (typeof window !== 'undefined' && window.location?.origin && !window.electron?.isElectron) {
    return `${window.location.origin}${path}`;
  }
  return `${getApiBaseUrl()}/public/files/${token}`;
}

export function uploadCrmFile(body) {
  return apiRequest('/files', { method: 'POST', body });
}

export function getFileStats() {
  return apiRequest('/files/stats');
}

/** Open a vault file in a new tab (public URL, or authenticated blob). */
export async function openCrmFile(file) {
  const url = typeof file === 'string' ? file : file?.url;
  if (url && (url.includes('/public/files/') || url.startsWith('http'))) {
    window.open(url.startsWith('http') ? url : url, '_blank', 'noopener');
    return;
  }
  const id = typeof file === 'string' ? file : file?.id || file?.vault_id;
  if (!id) return;
  const token = getAccessToken();
  const res = await fetch(`${getApiBaseUrl()}/files/${id}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error('File expired or missing (28 days)');
  const blob = await res.blob();
  const obj = URL.createObjectURL(blob);
  window.open(obj, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(obj), 60_000);
}
