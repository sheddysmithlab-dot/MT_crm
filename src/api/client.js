/**
 * HTTP client for Malwa CRM Python API (Option B).
 * Set VITE_API_URL (e.g. https://crm.malwatrolley.com/api) and VITE_USE_API=true
 */
const TOKEN_KEY = 'malwa_crm_api_token';

export function getApiBaseUrl() {
  // Production web: always same-origin /api (Hostinger api-bridge.php → VPS :8015)
  if (typeof window !== 'undefined' && !window.electron?.isElectron) {
    const envUrl = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
    // Prefer relative /api so File Manager deploy works without CORS / IP issues
    if (!envUrl || envUrl.includes('malwatrolley.com') || envUrl.includes('127.0.0.1') || envUrl.includes('localhost')) {
      return `${window.location.origin}/api`;
    }
    return envUrl;
  }
  // Electron desktop → Hostinger bridge (same MySQL as Web CRM)
  const raw =
    import.meta.env.VITE_API_URL ||
    'https://crm.malwatrolley.com/api';
  return raw.replace(/\/$/, '');
}

export function isApiModeEnabled() {
  // Explicit off keeps pure local/desktop-file mode
  if (import.meta.env.VITE_USE_API === 'false') return false;
  if (import.meta.env.VITE_USE_API === 'true') return true;
  // Default ON for web AND Electron so job-sheet credits reach Hostinger MySQL
  return typeof window !== 'undefined';
}

export function getAccessToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAccessToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function clearAccessToken() {
  localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  constructor(message, { status, detail } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

export async function apiRequest(path, options = {}) {
  const { method = 'GET', body, auth = true, headers: extraHeaders = {} } = options;
  const url = `${getApiBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;

  const headers = {
    Accept: 'application/json',
    ...extraHeaders,
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (auth) {
    const token = getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    throw new ApiError(err.message || 'Network error', { status: 0, detail: 'offline' });
  }

  const text = await response.text();
  const contentType = response.headers.get('content-type') || '';
  const looksLikeHtml =
    /^\s*</.test(text) || contentType.includes('text/html');

  let data = null;
  if (text && !looksLikeHtml) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (looksLikeHtml || (response.ok && text && data === null)) {
    throw new ApiError(
      `API not reachable at ${url}. Frontend is calling ${getApiBaseUrl()} but Docker backend may be on :8015 — set Nginx proxy /api → 127.0.0.1:8015 or rebuild with correct VITE_API_URL.`,
      { status: response.status || 0, detail: 'html_instead_of_json' }
    );
  }

  if (!response.ok) {
    const detail = data?.detail || data?.error || response.statusText;
    const message = typeof detail === 'string' ? detail : JSON.stringify(detail);
    throw new ApiError(message, { status: response.status, detail });
  }

  return data;
}
