/**
 * Roles + permissions: API-first (MySQL) with Dexie mirror.
 */
import { dbOperations } from '@/lib/db';
import { isApiModeEnabled } from '@/api/client';
import { isOnline } from '@/utils/networkStatus';
import {
  listEntities,
  createEntity,
  updateEntity,
  deleteEntity,
} from '@/api/resources';

const DEFAULT_ROLES = [
  { id: 'role_super_admin', name: 'Super Admin', status: 'active', isDefault: 1 },
  { id: 'role_admin', name: 'Admin', status: 'active', isDefault: 1 },
  { id: 'role_accountant', name: 'Accountant', status: 'active', isDefault: 0 },
  { id: 'role_manager', name: 'Manager', status: 'active', isDefault: 0 },
  { id: 'role_employee', name: 'Employee', status: 'active', isDefault: 0 },
  { id: 'role_readonly', name: 'Read Only', status: 'active', isDefault: 0 },
  { id: 'role_user', name: 'User', status: 'active', isDefault: 0 },
];

function nowIso() {
  return new Date().toISOString();
}

/** MySQL PKs are VARCHAR(36) — must be ≤36 chars (bare UUID). */
function newId(_prefix) {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  // 36-char fallback
  const s = `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
  return s.slice(0, 36).padEnd(36, '0');
}

async function mirrorLocal(store, rows) {
  for (const row of rows || []) {
    try {
      await dbOperations.put(store, row);
    } catch {
      /* ignore */
    }
  }
}

function isActiveRole(role) {
  if (!role || !role.id) return false;
  if (role.deleted_at || role.deletedAt) return false;
  const status = String(role.status || '').toLowerCase();
  if (status === 'deleted') return false;
  const name = String(role.name || '');
  if (name.includes('__deleted__')) return false;
  return true;
}

export async function loadRolesFromServerOrLocal() {
  if (isApiModeEnabled() && isOnline()) {
    try {
      let roles = await listEntities('roles', { limit: 500 });
      roles = (roles || []).filter(isActiveRole);
      if (roles.length === 0) {
        for (const role of DEFAULT_ROLES) {
          const payload = {
            ...role,
            createdAt: nowIso(),
            created_at: nowIso(),
            updated_at: nowIso(),
          };
          await createEntity('roles', payload);
        }
        roles = (await listEntities('roles', { limit: 500 })) || [];
        roles = roles.filter(isActiveRole);
      }
      await mirrorLocal('roles', roles);
      return roles;
    } catch (err) {
      console.warn('[roles] API load failed, local fallback', err);
    }
  }
  let roles = ((await dbOperations.getAll('roles')) || []).filter(isActiveRole);
  if (roles.length === 0) {
    for (const role of DEFAULT_ROLES) {
      const payload = {
        ...role,
        createdAt: nowIso(),
        created_at: nowIso(),
        updated_at: nowIso(),
      };
      await dbOperations.put('roles', payload);
    }
    roles = ((await dbOperations.getAll('roles')) || []).filter(isActiveRole);
  }
  return roles || [];
}

async function fetchAllResourcePages(resource, { limit = 500 } = {}) {
  const all = [];
  let skip = 0;
  for (let i = 0; i < 200; i += 1) {
    const batch = await listEntities(resource, { skip, limit });
    if (!Array.isArray(batch) || batch.length === 0) break;
    all.push(...batch.filter((r) => r && r.id));
    if (batch.length < limit) break;
    skip += limit;
  }
  return all;
}

export async function loadPermissionsFromServerOrLocal() {
  if (isApiModeEnabled() && isOnline()) {
    try {
      const perms = await fetchAllResourcePages('permissions');
      await mirrorLocal('permissions', perms);
      return perms;
    } catch (err) {
      console.warn('[permissions] API load failed, local fallback', err);
    }
  }
  return (await dbOperations.getAll('permissions')) || [];
}

export async function saveRoleRecord(role, { isUpdate = false } = {}) {
  const payload = {
    ...role,
    id: (role.id && String(role.id).length <= 36 ? role.id : null) || newId('role'),
    updated_at: nowIso(),
    created_at: role.created_at || role.createdAt || nowIso(),
    createdAt: role.createdAt || role.created_at || nowIso(),
  };
  try {
    await dbOperations.put('roles', payload);
  } catch {
    /* ignore */
  }
  if (isApiModeEnabled() && isOnline()) {
    try {
      const saved = isUpdate
        ? await updateEntity('roles', payload.id, payload)
        : await createEntity('roles', payload);
      const merged = saved && typeof saved === 'object' ? { ...payload, ...saved } : payload;
      await dbOperations.put('roles', merged);
      return merged;
    } catch (apiErr) {
      console.warn('[roles] API save failed, local kept:', apiErr?.message || apiErr);
      return payload;
    }
  }
  return payload;
}

export async function deleteRoleRecord(roleId) {
  let apiError = null;
  if (isApiModeEnabled() && isOnline()) {
    try {
      await deleteEntity('roles', roleId);
    } catch (err) {
      if (err?.status !== 404) {
        apiError = err;
        console.warn('[roles] API delete failed:', err?.message || err);
      }
    }
  }
  try {
    await dbOperations.delete('roles', roleId);
  } catch {
    /* ignore */
  }
  if (apiError) {
    throw new Error(apiError?.message || 'Failed to delete role on server');
  }
}

export async function savePermissionRecord(perm, { isUpdate = false } = {}) {
  const payload = {
    ...perm,
    id: (perm.id && String(perm.id).length <= 36 ? perm.id : null) || newId('perm'),
    granted: perm.granted == null ? 1 : perm.granted,
    updated_at: nowIso(),
    created_at: perm.created_at || perm.createdAt || nowIso(),
    createdAt: perm.createdAt || perm.created_at || nowIso(),
  };

  // Always mirror local first so Apply never loses data if MySQL rejects
  try {
    await dbOperations.put('permissions', payload);
  } catch (localErr) {
    console.warn('[permissions] local put failed', localErr?.message || localErr);
  }

  if (isApiModeEnabled() && isOnline()) {
    try {
      const saved = isUpdate
        ? await updateEntity('permissions', payload.id, payload)
        : await createEntity('permissions', payload);
      const merged = saved && typeof saved === 'object' ? { ...payload, ...saved } : payload;
      try {
        await dbOperations.put('permissions', merged);
      } catch {
        /* ignore */
      }
      return merged;
    } catch (apiErr) {
      // Duplicate / truncate / network — keep local + queue for retry
      console.warn('[permissions] API save failed, queued:', apiErr?.message || apiErr);
      try {
        const { enqueueMutation, canWriteOffline } = await import('@/utils/webSyncQueue');
        if (canWriteOffline('permissions')) {
          await enqueueMutation({
            table: 'permissions',
            recordId: payload.id,
            operation: 'upsert',
            data: payload,
          });
        }
      } catch {
        /* ignore */
      }
      return payload;
    }
  }

  return payload;
}

export async function deletePermissionRecord(permId) {
  if (!permId) return;
  if (isApiModeEnabled() && isOnline()) {
    try {
      await deleteEntity('permissions', permId);
    } catch (err) {
      // 404 / already gone — fine
      if (err?.status !== 404) {
        console.warn('[permissions] API delete failed:', err?.message || err);
      }
    }
  }
  try {
    await dbOperations.delete('permissions', permId);
  } catch {
    /* ignore */
  }
}

export function buildPermissionMap(permissionsData) {
  const permMap = {};
  (permissionsData || []).forEach((perm) => {
    const roleKey = perm.roleId || perm.role_id;
    if (!roleKey) return;
    if (!permMap[roleKey]) permMap[roleKey] = {};
    const resource = perm.resource || perm.module;
    if (!resource) return;
    if (!permMap[roleKey][resource]) permMap[roleKey][resource] = [];
    if (perm.action && !permMap[roleKey][resource].includes(perm.action)) {
      permMap[roleKey][resource].push(perm.action);
    }
  });
  return permMap;
}
