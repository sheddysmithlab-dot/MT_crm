/**
 * Central audit trail — every create / update / delete that matters
 * lands in `audit_logs` with a full JSON snapshot (SQL JSON columns).
 */
import { generateUUID } from '@/db/dexie';

const SKIP_STORES = new Set([
  'audit_logs',
  'syncQueue',
  'offline_operations',
  'meta',
  'conflicts',
  'job_operations_queue',
  'sync_status',
  'system_logs',
  'backup_history',
  'user_page_visibility',
]);

const ACTION_LABEL = {
  CREATE: 'Added',
  UPDATE: 'Updated',
  DELETE: 'Deleted',
  CLEAR: 'Cleared',
};

let _writing = false;

/**
 * Read actor from zustand persist (avoids circular import with auth ↔ db).
 */
export function getAuditActor() {
  let user = null;
  let profile = null;
  try {
    const raw = localStorage.getItem('malwa-auth-storage');
    if (raw) {
      const parsed = JSON.parse(raw);
      const state = parsed?.state || parsed;
      user = state?.user || null;
      profile = state?.profile || null;
    }
  } catch {
    /* ignore */
  }

  const userId = user?.id || profile?.id || 'system';
  const userName =
    profile?.name ||
    user?.name ||
    user?.email ||
    profile?.email ||
    'System';

  const branchId =
    profile?.branch_id ||
    profile?.branchId ||
    user?.branch_id ||
    user?.branchId ||
    null;

  const branchName =
    profile?.branch_name ||
    profile?.branchName ||
    user?.branch_name ||
    user?.branchName ||
    null;

  return {
    userId: String(userId),
    userName: String(userName),
    branchId: branchId ? String(branchId) : null,
    branchName: branchName ? String(branchName) : '—',
  };
}

function summarizeRecord(storeName, record) {
  if (!record || typeof record !== 'object') return storeName;
  const name =
    record.name ||
    record.party_name ||
    record.partyName ||
    record.customer_name ||
    record.voucher_no ||
    record.voucherNo ||
    record.challan_no ||
    record.challanNo ||
    record.invoice_no ||
    record.invoiceNo ||
    record.vehicle_no ||
    record.vehicleNo ||
    record.title ||
    record.email ||
    null;
  const idHint = record.id ? String(record.id).slice(0, 8) : '';
  if (name) return `${storeName}: ${name}`;
  if (idHint) return `${storeName} (#${idHint})`;
  return storeName;
}

function buildLogPayload({
  actionType,
  entityType,
  entityId,
  description,
  details = null,
  metadata = {},
}) {
  const actor = getAuditActor();
  const now = new Date().toISOString();
  const action = String(actionType || 'UPDATE').toUpperCase();
  const snapshot =
    details && typeof details === 'object'
      ? details
      : details != null
        ? { value: details }
        : null;

  const meta = {
    userName: actor.userName,
    branchId: actor.branchId,
    branchName: actor.branchName,
    ...metadata,
  };

  return {
    id: generateUUID(),
    userId: actor.userId,
    user_id: actor.userId,
    userName: actor.userName,
    branchId: actor.branchId,
    branchName: actor.branchName,
    action,
    actionType: action,
    action_type: action,
    entityType: entityType || 'unknown',
    entity_type: entityType || 'unknown',
    entityId: entityId || null,
    entity_id: entityId || null,
    description:
      description ||
      `${ACTION_LABEL[action] || action} ${entityType || 'record'}`,
    message:
      description ||
      `${ACTION_LABEL[action] || action} ${entityType || 'record'}`,
    details: snapshot,
    metadata: meta,
    // Full document for SQL / MySQL data_json column
    data_json: {
      action,
      entityType,
      entityId,
      description,
      actor,
      snapshot,
      metadata: meta,
      at: now,
    },
    timestamp: now,
    createdAt: now,
    created_at: now,
    updated_at: now,
  };
}

/**
 * Write one audit row. Never throws to callers.
 */
export async function recordAuditEvent(opts) {
  if (_writing) return null;
  try {
    const { dbOperations } = await import('@/lib/db');
    const log = buildLogPayload(opts);
    _writing = true;
    await dbOperations.insert('audit_logs', log);
    return log;
  } catch (err) {
    console.warn('[audit] write failed:', err?.message || err);
    return null;
  } finally {
    _writing = false;
  }
}

/**
 * Auto-log a DB mutation (create / update / delete).
 */
export async function recordDbChange(action, storeName, record, entityId) {
  if (!storeName || SKIP_STORES.has(storeName)) return null;
  const actionType = String(action || 'UPDATE').toUpperCase();
  const id = entityId || record?.id || null;
  const label = ACTION_LABEL[actionType] || actionType;
  const summary = summarizeRecord(storeName, record || { id });

  return recordAuditEvent({
    actionType,
    entityType: storeName,
    entityId: id ? String(id) : null,
    description: `${label} ${summary}`,
    details: record || { id },
    metadata: {
      store: storeName,
      operation: actionType,
    },
  });
}

export function shouldAuditStore(storeName) {
  return Boolean(storeName) && !SKIP_STORES.has(storeName);
}

/**
 * Clear every audit log row (password gate is UI-side).
 */
export async function clearAllAuditLogs() {
  const { dbOperations } = await import('@/lib/db');
  const all = await dbOperations.getAll('audit_logs');
  for (const row of all || []) {
    if (!row?.id) continue;
    try {
      await dbOperations.delete('audit_logs', row.id);
    } catch (err) {
      console.warn('[audit] clear row failed', row.id, err?.message || err);
    }
  }
  // Leave a single breadcrumb that clear happened
  await recordAuditEvent({
    actionType: 'CLEAR',
    entityType: 'audit_logs',
    entityId: null,
    description: `Cleared ${all?.length || 0} audit log entries`,
    details: { clearedCount: all?.length || 0 },
    metadata: { clearedCount: all?.length || 0 },
  });
  return all?.length || 0;
}

export function normalizeAuditLog(row) {
  if (!row || typeof row !== 'object') return null;
  const dataJson =
    (typeof row.data_json === 'object' && row.data_json) ||
    (typeof row.dataJson === 'object' && row.dataJson) ||
    {};
  const meta =
    (typeof row.metadata === 'object' && row.metadata) ||
    dataJson.metadata ||
    {};
  const actor = dataJson.actor || {};
  const details =
    (typeof row.details === 'object' && row.details) ||
    dataJson.snapshot ||
    null;

  const createdAt =
    row.createdAt ||
    row.created_at ||
    row.timestamp ||
    dataJson.at ||
    null;

  return {
    ...row,
    id: row.id,
    userId: row.userId || row.user_id || actor.userId || 'system',
    userName:
      row.userName ||
      meta.userName ||
      actor.userName ||
      'Unknown User',
    branchId: row.branchId || meta.branchId || actor.branchId || null,
    branchName:
      row.branchName ||
      meta.branchName ||
      actor.branchName ||
      '—',
    actionType: String(
      row.actionType || row.action_type || row.action || dataJson.action || 'UPDATE'
    ).toUpperCase(),
    entityType: row.entityType || row.entity_type || dataJson.entityType || '—',
    entityId: row.entityId || row.entity_id || dataJson.entityId || null,
    description: row.description || row.message || dataJson.description || '—',
    details,
    metadata: meta,
    data_json: Object.keys(dataJson).length ? dataJson : {
      snapshot: details,
      metadata: meta,
      actor,
    },
    createdAt,
  };
}

/**
 * Extract restoreable record snapshot from an audit log row.
 */
export function getAuditRestoreSnapshot(log) {
  if (!log || typeof log !== 'object') return null;
  const snap =
    (typeof log.details === 'object' && log.details) ||
    (typeof log.data_json?.snapshot === 'object' && log.data_json.snapshot) ||
    null;
  if (!snap || typeof snap !== 'object' || Array.isArray(snap)) return null;
  // Need a real record — not just a meta breadcrumb like { clearedCount: N }
  const id = snap.id || log.entityId;
  if (!id) return null;
  const keys = Object.keys(snap);
  if (keys.length <= 1 && keys[0] === 'id') return null;
  if (keys.length === 1 && 'clearedCount' in snap) return null;
  return { ...snap, id: String(id) };
}

/**
 * Upsert a snapshot, clearing soft-delete flags.
 * Soft-deleted MySQL rows still occupy the PK — insert → 409; update used to 404.
 * Order: try update (revive), then insert; on 409 fall back to update.
 */
export async function reviveOrUpsertRecord(storeName, snapshot, { sourceAction } = {}) {
  if (!storeName || !snapshot?.id) {
    throw new Error('Missing store or record id for restore');
  }
  const { dbOperations } = await import('@/lib/db');
  const id = String(snapshot.id);
  const statusRaw = snapshot.status;
  const status =
    String(statusRaw || '').toLowerCase() === 'deleted'
      ? 'active'
      : statusRaw || 'active';

  const record = {
    ...snapshot,
    id,
    status,
    deleted_at: null,
    deletedAt: null,
    updated_at: new Date().toISOString(),
  };

  let existing = null;
  try {
    existing = await dbOperations.getById(storeName, id);
  } catch {
    existing = null;
  }

  const preferUpdate =
    Boolean(existing) ||
    String(sourceAction || '').toUpperCase() === 'DELETE';

  const tryUpdate = async () => {
    const result = await dbOperations.update(storeName, id, record);
    return { result: result || record, mode: existing ? 'update' : 'undelete' };
  };
  const tryInsert = async () => {
    const result = await dbOperations.insert(storeName, record);
    return { result: result || record, mode: 'insert' };
  };

  try {
    if (preferUpdate) {
      try {
        return await tryUpdate();
      } catch (updErr) {
        const msg = String(updErr?.message || '');
        if (/not found|404/i.test(msg)) {
          return await tryInsert();
        }
        throw updErr;
      }
    }
    try {
      return await tryInsert();
    } catch (insErr) {
      const msg = String(insErr?.message || '');
      if (/already exists|409|duplicate/i.test(msg)) {
        return await tryUpdate();
      }
      throw insErr;
    }
  } catch (err) {
    throw err;
  }
}

/**
 * Restore entity data from an audit log snapshot (create / update / delete history).
 * Writes back into the original store and logs a RESTORE audit event.
 */
export async function restoreFromAuditLog(log, { source = 'audit_restore' } = {}) {
  const normalized = normalizeAuditLog(log) || log;
  const storeName =
    normalized?.metadata?.store ||
    normalized?.entityType ||
    null;

  if (!storeName || storeName === '—' || SKIP_STORES.has(storeName)) {
    throw new Error('This audit entry cannot be restored');
  }

  const snapshot = getAuditRestoreSnapshot(normalized);
  if (!snapshot) {
    throw new Error('No restoreable data found in this audit log');
  }

  const id = String(snapshot.id);
  const { result, mode } = await reviveOrUpsertRecord(storeName, snapshot, {
    sourceAction: normalized?.actionType,
  });

  await recordAuditEvent({
    actionType: 'RESTORE',
    entityType: storeName,
    entityId: id,
    description: `Restored ${summarizeRecord(storeName, result || snapshot)} from audit`,
    details: result || snapshot,
    metadata: {
      store: storeName,
      operation: 'RESTORE',
      restoreMode: mode,
      source,
      sourceAuditId: normalized?.id || null,
      sourceAction: normalized?.actionType || null,
    },
  });

  return { storeName, id, mode, record: result || snapshot };
}
