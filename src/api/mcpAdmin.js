import { apiRequest } from '@/api/client';

const BASE = '/mcp-admin';

export function fetchMcpAdminStatus() {
  return apiRequest(`${BASE}/status`);
}

export function patchMcpAdminConfig(body) {
  return apiRequest(`${BASE}/config`, { method: 'PATCH', body });
}

export function pauseMcpJwt() {
  return apiRequest(`${BASE}/jwt/pause`, { method: 'POST' });
}

export function resumeMcpJwt() {
  return apiRequest(`${BASE}/jwt/resume`, { method: 'POST' });
}

export function revokeMcpJwt() {
  return apiRequest(`${BASE}/jwt/revoke`, { method: 'POST' });
}
