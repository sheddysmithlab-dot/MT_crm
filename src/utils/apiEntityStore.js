/**
 * Shared helpers — thin wrappers around dbOperations (single data gateway).
 * Prefer calling dbOperations directly from stores/helpers (old-project flow).
 *
 * Flow (web API mode):
 *   UI → store/helper → dbOperations → Dexie (fast) + FastAPI/MySQL (source of truth)
 */
import { dbOperations } from '@/lib/db';

export async function apiListOrLocal(resource, localLoader) {
  // Always go through dbOperations so local-first + background refresh stays consistent.
  // localLoader kept for call-site compatibility.
  if (typeof localLoader === 'function') {
    try {
      return await dbOperations.getAll(resource);
    } catch (err) {
      console.warn(`[apiEntity] getAll ${resource} failed, localLoader fallback`, err);
      return localLoader();
    }
  }
  return dbOperations.getAll(resource);
}

export async function apiSaveEntity(resource, record, { isUpdate = false, localSave } = {}) {
  const id = record?.id;
  let saved;
  if (isUpdate && id) {
    saved = await dbOperations.update(resource, id, record);
  } else {
    saved = await dbOperations.insert(resource, record);
  }
  // Optional extra local mirror (usually unnecessary — dbOperations already mirrors)
  if (typeof localSave === 'function') {
    try {
      await localSave(saved, true);
    } catch {
      /* ignore */
    }
  }
  return saved;
}

export async function apiDeleteEntity(resource, id, localDelete) {
  await dbOperations.delete(resource, id);
  if (typeof localDelete === 'function') {
    try {
      // Already deleted via dbOperations — skip second delete if same path
      // Only call if caller provided a non-dbOperations cleanup.
      const name = localDelete.name || '';
      if (name && !String(localDelete).includes("dbOperations.delete")) {
        await localDelete(id);
      }
    } catch {
      /* ignore */
    }
  }
  return { success: true };
}
