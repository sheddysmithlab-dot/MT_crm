/**
 * Old desktop CRM kept offline JSON on C:/malwa-crm.
 * That file pull/push is retired. Browser IndexedDB ↔ MySQL stays on.
 */
export const LEGACY_C_DRIVE_SYNC_ENABLED = false;

function isLegacyDrivePath(filePath) {
  if (typeof filePath !== 'string') return false;
  const normalized = filePath.replace(/\\/g, '/').toLowerCase();
  return normalized.includes('malwa-crm');
}

function skipped() {
  return Promise.resolve({
    success: true,
    skipped: true,
    reason: 'legacy-c-drive-sync-disabled',
  });
}

function wrapMethod(target, method) {
  try {
    const orig = target?.[method];
    if (typeof orig !== 'function' || orig.__legacyBlocked) return;
    const wrapped = function (filePath, ...rest) {
      if (isLegacyDrivePath(filePath)) return skipped();
      return orig.call(this, filePath, ...rest);
    };
    wrapped.__legacyBlocked = true;
    target[method] = wrapped;
  } catch {
    /* contextBridge objects are frozen — call sites are gated separately */
  }
}

export function blockLegacyCDriveIo() {
  if (LEGACY_C_DRIVE_SYNC_ENABLED) return;
  if (typeof window === 'undefined' || !window.electron || window.electron.__legacyCDriveBlocked) {
    return;
  }
  window.electron.__legacyCDriveBlocked = true;

  const api = window.electron;
  for (const bucket of [api.fs, api.cache, api]) {
    if (!bucket) continue;
    for (const method of [
      'writeFile',
      'readFile',
      'appendFile',
      'ensureDir',
      'ensureDirectory',
      'deleteFile',
      'pathExists',
      'listFiles',
    ]) {
      wrapMethod(bucket, method);
    }
  }

  if (typeof api.importDatabasePathToMysql === 'function') {
    try {
      api.importDatabasePathToMysql = async () => ({
        skipped: true,
        reason: 'legacy-c-drive-sync-disabled',
        totalOk: 0,
        totalFail: 0,
        results: {},
      });
    } catch {
      /* frozen */
    }
  }
  if (typeof api.initDbStructure === 'function') {
    try {
      api.initDbStructure = async () => ({
        success: true,
        skipped: true,
        message: 'C:/malwa-crm sync is disabled',
      });
    } catch {
      /* frozen */
    }
  }
}

blockLegacyCDriveIo();

if (typeof window !== 'undefined') {
  window.__MALWA_LEGACY_CDRIVE_SYNC__ = LEGACY_C_DRIVE_SYNC_ENABLED;
}
