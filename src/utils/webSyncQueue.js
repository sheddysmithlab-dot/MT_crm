/**
 * Browser offline sync queue (Option B).
 * Stores pending mutations in localStorage (simple v1).
 */
import { syncPush, syncPull } from '@/api/sync';
import { isApiModeEnabled, getAccessToken } from '@/api/client';
import { createEntity, updateEntity, deleteEntity } from '@/api/resources';
import { isOnline } from '@/utils/networkStatus';

const QUEUE_KEY = 'malwa_web_sync_queue';
const META_KEY = 'malwa_web_sync_meta';

/** Dexie store name → API resource name (must match apiDbBridge) */
const TABLE_ALIAS = {
  sellchallan: 'sell_challans',
  sell_challan: 'sell_challans',
  gstledger: 'gst_ledger',
  gst_ledger: 'gst_ledger',
  voucher: 'vouchers',
};

/** Tables that must not be written while offline (architecture Option B) */
export const ONLINE_ONLY_TABLES = new Set([
  'payments',
  'cash_receipts',
  'vouchers',
  'stock_movements',
  'stock_transactions',
  'invoices',
  'journal_entries',
  'journal_lines',
]);

function loadQueue() {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveQueue(items) {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
}

function loadMeta() {
  try {
    return JSON.parse(localStorage.getItem(META_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveMeta(meta) {
  localStorage.setItem(META_KEY, JSON.stringify(meta));
}

function uuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `q_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

export function resolveSyncTable(table) {
  const t = String(table || '').trim();
  return TABLE_ALIAS[t] || t;
}

export function getPendingCount() {
  return loadQueue().length;
}

export function getPendingQueue() {
  return loadQueue();
}

export function clearSyncQueue() {
  saveQueue([]);
}

export function canWriteOffline(table) {
  const resolved = resolveSyncTable(table);
  return !ONLINE_ONLY_TABLES.has(table) && !ONLINE_ONLY_TABLES.has(resolved);
}

/**
 * Enqueue a mutation. If online + API mode, flush immediately.
 */
export async function enqueueMutation({ table, recordId, operation, data }) {
  const resolved = resolveSyncTable(table);
  if (!canWriteOffline(table) && !isOnline()) {
    const err = new Error(`'${resolved}' requires internet. Connect and try again.`);
    err.code = 'ONLINE_ONLY';
    throw err;
  }

  const item = {
    queue_id: uuid(),
    table: resolved,
    record_id: recordId,
    operation: operation || 'upsert',
    data: data || null,
    updated_at: new Date().toISOString(),
    client_id: localStorage.getItem('malwa_client_id') || 'web',
    attempts: 0,
  };

  const queue = loadQueue();
  queue.push(item);
  saveQueue(queue);

  if (isOnline() && isApiModeEnabled() && getAccessToken()) {
    await flushSyncQueue();
  }

  return item;
}

function isPermanentFailure(error = '') {
  const msg = String(error || '').toLowerCase();
  return (
    msg.includes('not syncable') ||
    msg.includes('online-only') ||
    msg.includes('unknown resource') ||
    msg.includes('not found') && msg.includes('resource')
  );
}

/**
 * Online-only rows that landed in the queue (legacy / race): push via REST CRUD.
 */
async function flushOnlineOnlyItem(item) {
  const table = resolveSyncTable(item.table);
  const op = item.operation || 'upsert';
  try {
    if (op === 'delete') {
      await deleteEntity(table, item.record_id);
    } else {
      const payload = { ...(item.data || {}), id: item.record_id };
      try {
        await updateEntity(table, item.record_id, payload);
      } catch (err) {
        if (err?.status === 404) {
          await createEntity(table, payload);
        } else {
          throw err;
        }
      }
    }
    return { queue_id: item.queue_id, success: true };
  } catch (err) {
    return {
      queue_id: item.queue_id,
      success: false,
      error: err?.message || String(err),
    };
  }
}

export async function flushSyncQueue() {
  if (!isApiModeEnabled() || !getAccessToken() || !isOnline()) {
    return { success: false, reason: 'offline_or_disabled', flushed: 0, remaining: getPendingCount() };
  }

  let queue = loadQueue().map((q) => ({
    ...q,
    table: resolveSyncTable(q.table),
  }));
  if (!queue.length) return { success: true, flushed: 0, remaining: 0 };

  // Split: online-only → direct REST; rest → /sync/push
  const onlineOnly = [];
  const syncable = [];
  for (const item of queue) {
    if (ONLINE_ONLY_TABLES.has(item.table)) onlineOnly.push(item);
    else syncable.push(item);
  }

  const results = [];
  let flushed = 0;
  const keep = [];

  for (const item of onlineOnly) {
    const r = await flushOnlineOnlyItem(item);
    results.push(r);
    if (r.success) flushed += 1;
    else if (isPermanentFailure(r.error) || (item.attempts || 0) >= 5) {
      console.warn('[webSync] dropping poison online-only item', item.table, item.record_id, r.error);
    } else {
      keep.push({ ...item, attempts: (item.attempts || 0) + 1, last_error: r.error });
    }
  }

  if (syncable.length) {
    const response = await syncPush(
      syncable.map(({ attempts, last_error, ...rest }) => rest)
    );
    const byId = new Map((response.results || []).map((r) => [r.queue_id, r]));
    for (const item of syncable) {
      const r = byId.get(item.queue_id);
      results.push(r || { queue_id: item.queue_id, success: false, error: 'No result from API' });
      if (r?.success) {
        flushed += 1;
        continue;
      }
      const err = r?.error || 'push failed';
      const attempts = (item.attempts || 0) + 1;
      // Permanent skip / not syncable / online-only → drop so UI unsticks
      if (r?.skipped || isPermanentFailure(err) || attempts >= 8) {
        console.warn('[webSync] dropping failed queue item', item.table, item.record_id, err);
        continue;
      }
      keep.push({ ...item, attempts, last_error: err });
    }
  }

  saveQueue(keep);

  return {
    success: keep.length === 0,
    flushed,
    remaining: keep.length,
    results,
    errors: results.filter((r) => !r.success).map((r) => r.error).filter(Boolean),
  };
}

export async function pullTable(table) {
  if (!isApiModeEnabled() || !getAccessToken() || !isOnline()) {
    return { success: false, records: [], deleted_ids: [] };
  }
  const meta = loadMeta();
  const resolved = resolveSyncTable(table);
  const since = meta[`last_pull_${resolved}`] || null;
  const result = await syncPull(resolved, since);
  if (result?.pulled_at) {
    meta[`last_pull_${resolved}`] = result.pulled_at;
    saveMeta(meta);
  }
  return result;
}

let autoStarted = false;

/** Call once from App — flush queue when browser goes online */
export function startWebSyncListeners() {
  if (autoStarted || typeof window === 'undefined') return;
  autoStarted = true;

  window.addEventListener('online', () => {
    flushSyncQueue().catch((err) => console.warn('[webSync] flush failed', err));
  });

  const onHide = () => {
    if (document.visibilityState === 'hidden' || document.visibilityState === undefined) {
      flushSyncQueue().catch(() => {});
    }
  };
  window.addEventListener('pagehide', onHide);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') onHide();
  });

  if (isOnline()) {
    flushSyncQueue().catch(() => {});
  }
}
