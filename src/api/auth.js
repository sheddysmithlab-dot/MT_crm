import { apiRequest, setAccessToken, clearAccessToken } from './client';

export async function apiLogin(email, password) {
  const data = await apiRequest('/auth/login', {
    method: 'POST',
    auth: false,
    body: { email, password },
  });
  if (data?.access_token) {
    setAccessToken(data.access_token);
  }
  return data;
}

export async function apiMe() {
  return apiRequest('/auth/me');
}

/** Merge self preferences (Developer Mode flags) into crm_users.preferences */
export async function apiPatchMyPreferences(partial) {
  return apiRequest('/auth/me/preferences', {
    method: 'PATCH',
    body: partial,
  });
}

export async function apiLogout() {
  try {
    await apiRequest('/auth/logout', { method: 'POST' });
  } finally {
    clearAccessToken();
  }
}

/** User Management — create user in MySQL with bcrypt password */
export async function apiCreateManagedUser(payload) {
  return apiRequest('/auth/users', {
    method: 'POST',
    body: payload,
  });
}

export async function apiUpdateManagedUser(userId, payload) {
  return apiRequest(`/auth/users/${userId}`, {
    method: 'PUT',
    body: payload,
  });
}

export async function apiListManagedUsers() {
  return apiRequest('/auth/users');
}
