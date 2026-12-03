/**
 * TEMP LOCAL DEV ONLY — remove before production deploy.
 *
 * Auto-logs a Super Admin on localhost so UI can be tested without API login.
 * Hard-gated: Vite DEV mode + localhost/127.0.0.1 only.
 * `vite build` / crm.malwatrolley.com → never active.
 */

export const LOCAL_DEV_BYPASS_USER = {
  id: 'local-dev-bypass-admin',
  email: 'admin@malwatrolley.com',
  name: 'Local Dev Admin',
  role: 'Super Admin',
  status: 'active',
};

export const LOCAL_DEV_BYPASS_PROFILE = {
  id: LOCAL_DEV_BYPASS_USER.id,
  user_id: LOCAL_DEV_BYPASS_USER.id,
  email: LOCAL_DEV_BYPASS_USER.email,
  name: LOCAL_DEV_BYPASS_USER.name,
  role: 'Super Admin',
  permissions: ['*'],
  status: 'active',
};

/** Permanently disabled — plan finish / deploy safety. */
export function isLocalDevAuthBypassEnabled() {
  return false;
}

/** Apply mock Super Admin session into the auth store setter. */
export function applyLocalDevAuthBypass(set) {
  if (!isLocalDevAuthBypassEnabled() || typeof set !== 'function') return false;
  console.warn(
    '[DEV] Localhost login bypass ON — remove src/utils/localDevAuthBypass.js wiring before deploy'
  );
  set({
    isAuthenticated: true,
    user: LOCAL_DEV_BYPASS_USER,
    profile: LOCAL_DEV_BYPASS_PROFILE,
    permissions: ['*'],
    permissionsInitialized: true,
    permissionsLoading: false,
    currentRole: 'Super Admin',
    authLoading: false,
  });
  return true;
}
