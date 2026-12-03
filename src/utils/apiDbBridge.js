/**
 * Direct MySQL connectivity via FastAPI /resources/*
 * Local-first: Dexie (IndexedDB) is the fast temporary cache; API refreshes in background.
 */
import { isApiModeEnabled, getAccessToken } from '@/api/client';
import {
  listEntities,
  getEntity,
  createEntity,
  updateEntity,
  deleteEntity,
  hydrateEntities,
} from '@/api/resources';
import { isOnline } from '@/utils/networkStatus';
import { getPendingQueue, resolveSyncTable } from '@/utils/webSyncQueue';

/** Dexie store name → API resource name */
const STORE_RESOURCE_ALIAS = {
  sellchallan: 'sell_challans',
  gstledger: 'gst_ledger',
  gst_ledger: 'gst_ledger',
  challan: 'challan',
  challans: 'challans',
};

/** Never hit remote API for these (local queue / UI state) */
export const LOCAL_ONLY_STORES = new Set([
  'syncQueue',
  'offline_operations',
  'job_operations_queue',
  'meta',
  'conflicts',
  'user_page_visibility',
  'backup_history',
  'sync_status',
  'system_logs',
]);

/** Masters / settings — safe to pull without nested blobs */
const SUMMARY_HYDRATE_STORES = new Set([
  'labour',
  'vendors',
  'suppliers',
  'customers',
  'roles',
  'permissions',
  'profiles',
  'inventory_categories',
  'inventory_items',
  'daily_tasks',
  'approval_requests',
  'bug_reports',
]);

/** How long in-memory / local cache is considered fresh (ms) */
export const CACHE_TTL_MS = 20 * 1000; // 20 seconds — WS is primary; this is fallback
/** After full hydrate, still refresh often so a dropped WS cannot leave a PC stale */
export const LOCAL_READY_TTL_MS = 30 * 1000; // 30 seconds

const META_KEY = 'malwa_crm_table_cache_meta';
/** v2 = full pagination (no 8k row cap). Old v1 ready flags force a fresh SQL pull. */
const LOCAL_READY_KEY = 'malwa_crm_full_local_ready_v2';
const LEGACY_LOCAL_READY_KEYS = ['malwa_crm_full_local_ready'];
const refreshInFlight = new Map();
const lastSoftRefreshAt = new Map();
// Bumped on every local write so a list fetch that started earlier cannot
// mirror stale rows back over a delete or edit.
const storeWriteGen = new Map();

function storeKey(storeName) {
  return resolveResource(storeName);
}

export function markStoreMutated(storeName) {
  if (!storeName) return;
  const key = storeKey(storeName);
  storeWriteGen.set(key, (storeWriteGen.get(key) || 0) + 1);
}

export function beginStoreRead(storeName) {
  return storeWriteGen.get(storeKey(storeName)) || 0;
}

export function isStoreReadCurrent(storeName, token) {
  return (storeWriteGen.get(storeKey(storeName)) || 0) === token;
}
const SOFT_REFRESH_MIN_MS = 60 * 1000; // at most once per minute per store

function clearLegacyLocalReadyFlags() {
  try {
    for (const key of LEGACY_LOCAL_READY_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    /* ignore */
  }
}

export function isFullLocalReady() {
  try {
    clearLegacyLocalReadyFlags();
    return localStorage.getItem(LOCAL_READY_KEY) === '1';
  } catch {
    return false;
  }
}

export function markFullLocalReady(ready) {
  try {
    clearLegacyLocalReadyFlags();
    if (ready) localStorage.setItem(LOCAL_READY_KEY, '1');
    else localStorage.removeItem(LOCAL_READY_KEY);
  } catch {
    /* ignore */
  }
}

function loadCacheMeta() {
  try {
    return JSON.parse(localStorage.getItem(META_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveCacheMeta(meta) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    /* quota — ignore */
  }
}

export function getCacheAgeMs(storeName) {
  const meta = loadCacheMeta();
  const at = meta[storeName]?.pulledAt;
  if (!at) return Number.POSITIVE_INFINITY;
  return Date.now() - new Date(at).getTime();
}

export function isCacheFresh(storeName, ttlMs) {
  const ttl = ttlMs ?? (isFullLocalReady() ? LOCAL_READY_TTL_MS : CACHE_TTL_MS);
  return getCacheAgeMs(storeName) < ttl;
}

export function markCachePulled(storeName, count = 0) {
  const meta = loadCacheMeta();
  meta[storeName] = { pulledAt: new Date().toISOString(), count };
  saveCacheMeta(meta);
}

export function invalidateCache(storeName) {
  const meta = loadCacheMeta();
  if (storeName) {
    delete meta[storeName];
  } else {
    Object.keys(meta).forEach((k) => delete meta[k]);
  }
  saveCacheMeta(meta);
}

export function resolveResource(storeName) {
  return STORE_RESOURCE_ALIAS[storeName] || storeName;
}

export function shouldUseApiDb(storeName) {
  if (!storeName || LOCAL_ONLY_STORES.has(storeName)) return false;
  if (!isApiModeEnabled()) return false;
  if (!isOnline()) return false;
  if (!getAccessToken()) return false;
  return true;
}

/**
 * Pull every page until the API returns a short/empty batch.
 * Backend orders newest-first — a low page cap used to drop old rows.
 * limit max is 500 (FastAPI Query le=500).
 */
async function fetchAllPages(resource, { maxPages = 2000, limit = 500, fields } = {}) {
  const all = [];
  let skip = 0;
  let complete = false;
  for (let i = 0; i < maxPages; i += 1) {
    const batch = await listEntities(resource, { skip, limit, fields });
    if (!Array.isArray(batch) || batch.length === 0) {
      complete = Array.isArray(batch);
      break;
    }
    all.push(...batch.filter((r) => r && !r.deleted_at));
    if (batch.length < limit) {
      complete = true;
      break;
    }
    skip += limit;
  }
  if (!complete) {
    console.warn(
      `[apiDb] ${resource}: hit page safety cap (${maxPages}×${limit}). Some older rows may still be missing.`
    );
  }
  // mirrorRowsToDexie only prunes server-deleted rows when it knows the list is the full table
  all.complete = complete;
  return all;
}

export async function apiListAll(storeName) {
  const resource = resolveResource(storeName);
  const fields = SUMMARY_HYDRATE_STORES.has(storeName) ? 'summary' : undefined;
  return fetchAllPages(resource, { fields });
}

export async function apiGetById(storeName, id) {
  const resource = resolveResource(storeName);
  try {
    return await getEntity(resource, id);
  } catch (err) {
    if (err?.status === 404) return null;
    throw err;
  }
}

export async function apiInsert(storeName, record) {
  markStoreMutated(storeName);
  const resource = resolveResource(storeName);
  invalidateCache(storeName);
  return createEntity(resource, record);
}

export async function apiUpdate(storeName, id, record) {
  markStoreMutated(storeName);
  const resource = resolveResource(storeName);
  invalidateCache(storeName);
  return updateEntity(resource, id, record);
}

export async function apiDelete(storeName, id) {
  markStoreMutated(storeName);
  const resource = resolveResource(storeName);
  invalidateCache(storeName);
  await deleteEntity(resource, id);
  return true;
}

/** Core CRM tables to warm into Dexie after login (background) */
export const HYDRATE_TABLES = [
  // Masters first — labour/vendor were failing behind heavy ledger pulls
  'labour',
  'vendors',
  'suppliers',
  'customers',
  'roles',
  'permissions',
  'profiles',
  'labour_attendance',
  'labour_ledger_entries',
  'vendor_ledger_entries',
  'customer_ledger_entries',
  'supplier_ledger_entries',
  'jobs',
  'inspections',
  'estimates',
  'estimate_items',
  'jobsheets',
  'jobsheet_items',
  'material_plans',
  'sell_challans',
  'challans',
  'challan_items',
  'invoices',
  'invoice_items',
  'inventory_items',
  'inventory_categories',
  'stock_movements',
  'cash_receipts',
  'vouchers',
  'purchases',
  'daily_tasks',
  'account_period_locks',
];

const LEDGER_STORES = new Set([
  'vendor_ledger_entries',
  'labour_ledger_entries',
  'supplier_ledger_entries',
  'customer_ledger_entries',
]);

function parseMoneyOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * debit and debit_amount are one figure. When both are set and they disagree,
 * debit/credit is the column the edit wrote; the *_amount column was often left
 * on the previous number and must not cover the last save.
 */
function pickLedgerSide(primary, alt) {
  const p = parseMoneyOrNull(primary);
  const a = parseMoneyOrNull(alt);
  if (p != null && a != null && p !== 0 && a !== 0 && Math.abs(p - a) > 0.009) return a;
  if (p != null && p !== 0) return p;
  if (a != null && a !== 0) return a;
  if (a != null) return a;
  if (p != null) return p;
  return 0;
}

function normalizeLedgerAmounts(row) {
  if (!row || typeof row !== 'object') return row;
  const debit = pickLedgerSide(row.debit_amount, row.debit);
  const credit = pickLedgerSide(row.credit_amount, row.credit);
  return { ...row, debit_amount: debit, credit_amount: credit, debit, credit };
}

function revisionTime(row) {
  if (!row || typeof row !== 'object') return 0;
  const raw = row.updated_at || row.updatedAt || row.created_at || row.createdAt || '';
  const t = Date.parse(raw);
  return Number.isFinite(t) ? t : 0;
}

const isBlank = (v) => v === null || v === undefined || v === '';
const isBlankMoney = (v) => {
  if (isBlank(v)) return true;
  const n = parseFloat(v);
  return !Number.isFinite(n) || n === 0;
};

/**
 * Last save wins by updated_at, including an explicit 0 or cleared name.
 * When times are equal (or missing), keep non-empty values so a SQL null/0
 * column does not wipe a real figure that only lived in the other copy.
 * A key the newer row does not carry at all is kept from the older row.
 */
export function mergePreferNonEmpty(local = {}, remote = {}) {
  const localAt = revisionTime(local);
  const remoteAt = revisionTime(remote);
  const remoteNewer = remoteAt > localAt;
  const localNewer = localAt > remoteAt;
  const newer = remoteNewer ? (remote || {}) : localNewer ? (local || {}) : (remote || {});
  const older = remoteNewer ? (local || {}) : localNewer ? (remote || {}) : (local || {});
  const out = { ...older, ...newer };
  for (const key of Object.keys(older)) {
    if (!Object.prototype.hasOwnProperty.call(newer, key) || newer[key] === undefined) {
      out[key] = older[key];
      continue;
    }
    if (remoteNewer || localNewer) continue;
    const n = newer[key];
    const o = older[key];
    if (isBlankMoney(n) && !isBlankMoney(o)) out[key] = o;
    else if (isBlank(n) && !isBlank(o)) out[key] = o;
  }
  const stamp = newer.updated_at || newer.updatedAt || older.updated_at || older.updatedAt;
  if (stamp) out.updated_at = stamp;
  return out;
}

function getPendingUpsertIds(storeName) {
  const resource = resolveSyncTable(resolveResource(storeName));
  const ids = new Set();
  try {
    for (const item of getPendingQueue()) {
      if (resolveSyncTable(item?.table) !== resource) continue;
      if ((item.operation || 'upsert') === 'delete') continue;
      if (item.record_id != null) ids.add(String(item.record_id));
    }
  } catch {
    /* ignore */
  }
  return ids;
}

/** Mirror API rows into Dexie. The newer updated_at wins, including a cleared field. */
export async function mirrorRowsToDexie(getDB, storeName, rows, { complete = rows?.complete === true, stillCurrent } = {}) {
  const list = Array.isArray(rows) ? rows.filter((r) => r?.id) : [];
  const database = await getDB();
  const table = database.table(storeName);
  // With the full server table in hand, a local row missing from it was deleted on the server
  // unless it is still waiting in the offline queue.
  const pendingIds = complete ? getPendingUpsertIds(storeName) : null;

  // Blank/duplicate `code` used to trip Dexie unique indexes and abort the whole mirror
  const sanitize = (row) => {
    let out = { ...row };
    if (out.code === '' || out.code == null) {
      delete out.code;
    }
    if (LEDGER_STORES.has(storeName)) {
      out = normalizeLedgerAmounts(out);
    }
    return out;
  };

  await database.transaction('rw', table, async () => {
    if (typeof stillCurrent === 'function' && !stillCurrent()) return;
    const existing = await table.toArray();
    const byId = new Map((existing || []).filter((r) => r?.id).map((r) => [String(r.id), r]));
    const merged = list.map((row) => {
      const prev = byId.get(String(row.id));
      return sanitize(prev ? mergePreferNonEmpty(prev, row) : row);
    });
    const remoteIds = new Set(merged.map((r) => String(r.id)));
    await table.clear();
    const CHUNK = 150;
    if (merged.length && typeof table.bulkPut === 'function') {
      for (let i = 0; i < merged.length; i += CHUNK) {
        await table.bulkPut(merged.slice(i, i + CHUNK));
      }
    } else {
      for (const row of merged) {
        await table.put(row);
      }
    }
    // Keep local-only rows not yet on server (pending sync)
    const localOnly = [];
    for (const [id, row] of byId.entries()) {
      if (remoteIds.has(id)) continue;
      if (pendingIds && !pendingIds.has(id)) continue;
      localOnly.push(sanitize(row));
    }
    if (localOnly.length && typeof table.bulkPut === 'function') {
      await table.bulkPut(localOnly);
    } else {
      for (const row of localOnly) {
        await table.put(row);
      }
    }
  });
  markCachePulled(storeName, list.length);
}

/**
 * Soft refresh while serving local cache — throttled so lists stay fresh across devices.
 */
export function scheduleSoftRefresh(storeName, getDB) {
  if (!shouldUseApiDb(storeName)) return;
  const last = lastSoftRefreshAt.get(storeName) || 0;
  if (Date.now() - last < SOFT_REFRESH_MIN_MS) return;
  lastSoftRefreshAt.set(storeName, Date.now());
  refreshStoreInBackground(storeName, { getDB }).catch(() => {});
}

/**
 * Background refresh one store. Deduped — won't run twice in parallel.
 * @returns {Promise<object[]|null>}
 */
export async function refreshStoreInBackground(storeName, { getDB, onDone, broadcast = false } = {}) {
  if (!shouldUseApiDb(storeName)) return null;
  if (refreshInFlight.has(storeName)) {
    return refreshInFlight.get(storeName);
  }

  const job = (async () => {
    try {
      const readToken = beginStoreRead(storeName);
      const rows = await apiListAll(storeName);
      if (!isStoreReadCurrent(storeName, readToken)) {
        console.warn(`[apiDb] skipped stale refresh for ${storeName}`);
        return null;
      }
      if (typeof getDB === 'function') {
        await mirrorRowsToDexie(getDB, storeName, rows, {
          stillCurrent: () => isStoreReadCurrent(storeName, readToken),
        });
      } else {
        markCachePulled(storeName, rows.length);
      }
      if (typeof onDone === 'function') {
        try {
          onDone(storeName, rows);
        } catch {
          /* ignore */
        }
      }
      // Soft refreshes must NOT broadcast — ledger pages used to re-getAll in a loop and freeze UI
      if (broadcast) {
        try {
          const { broadcastDataChange } = await import('@/utils/dataSync');
          broadcastDataChange(storeName, 'refresh', { count: rows.length });
        } catch {
          /* ignore */
        }
      }
      return rows;
    } catch (err) {
      console.warn(`[apiDb] background refresh ${storeName}:`, err?.message || err);
      return null;
    } finally {
      refreshInFlight.delete(storeName);
    }
  })();

  refreshInFlight.set(storeName, job);
  return job;
}

/**
 * Warm caches after login — force pull (ignore TTL) so MySQL is source of truth.
 * Masters are batched via /sync/hydrate to cut PHP-bridge round trips.
 */
export function startBackgroundHydrate(getDB, { force = true } = {}) {
  if (!isApiModeEnabled() || !getAccessToken()) return;
  (async () => {
    const masters = HYDRATE_TABLES.filter((s) => SUMMARY_HYDRATE_STORES.has(s));
    const rest = HYDRATE_TABLES.filter((s) => !SUMMARY_HYDRATE_STORES.has(s));

    // Batch first page of masters (summary) — then finish remaining pages per store
    try {
      if (masters.length && (force || masters.some((s) => !isCacheFresh(s)))) {
        const resources = masters.map((s) => resolveResource(s));
        const batch = await hydrateEntities({
          resources,
          limit: 500,
          fields: 'summary',
        });
        const tables = batch?.tables || {};
        for (const store of masters) {
          const resource = resolveResource(store);
          const records = tables[resource]?.records;
          if (Array.isArray(records) && records.length) {
            await mirrorRowsToDexie(getDB, store, records, { complete: records.length < 500 });
          }
          // If page was full, finish remaining pages via normal refresh
          if (Array.isArray(records) && records.length >= 500) {
            if (force) invalidateCache(store);
            await refreshStoreInBackground(store, { getDB });
          } else if (force) {
            // still mark pulled via mirror; soft-skip if short page
          }
        }
      }
    } catch (e) {
      console.warn('[apiDb] batch hydrate masters failed, falling back', e?.message || e);
      for (const store of masters) {
        if (!force && isCacheFresh(store)) continue;
        if (force) invalidateCache(store);
        await refreshStoreInBackground(store, { getDB });
        await new Promise((r) => setTimeout(r, 120));
      }
    }

    for (const store of rest) {
      if (!force && isCacheFresh(store)) continue;
      if (force) invalidateCache(store);
      await refreshStoreInBackground(store, { getDB });
      await new Promise((r) => setTimeout(r, 200));
    }
  })().catch((e) => console.warn('[apiDb] hydrate bg failed', e));
}

/**
 * Manual full pull for web sync button — waits for all tables.
 * onProgress(store, count, { index, total })
 */
export async function pullAllFromApiNow(getDB, onProgress) {
  if (!isApiModeEnabled() || !getAccessToken() || !isOnline()) {
    return { ok: false, reason: 'offline_or_no_token', results: {} };
  }
  const results = {};
  const tables = HYDRATE_TABLES;
  const total = tables.length;
  for (let index = 0; index < tables.length; index += 1) {
    const store = tables[index];
    try {
      invalidateCache(store);
      const rows = await refreshStoreInBackground(store, { getDB });
      results[store] = Array.isArray(rows) ? rows.length : -1;
      if (typeof onProgress === 'function') {
        onProgress(store, results[store], { index: index + 1, total });
      }
    } catch (err) {
      results[store] = -1;
      if (typeof onProgress === 'function') {
        onProgress(store, -1, { index: index + 1, total, err });
      }
    }
    // Yield so UI stays responsive (scroll / clicks) during big loads
    await new Promise((r) => setTimeout(r, 120));
  }
  const failed = Object.values(results).filter((n) => n < 0).length;
  if (failed === 0) {
    markFullLocalReady(true);
  }
  return { ok: failed === 0, results, failed };
}

/**
 * Pull tables from MySQL into Dexie (best-effort, sequential).
 */
export async function hydrateFromApi(putMany) {
  if (!shouldUseApiDb('inspections')) return { ok: false, reason: 'api_unavailable' };
  const results = {};
  for (const store of HYDRATE_TABLES) {
    try {
      const rows = await apiListAll(store);
      if (typeof putMany === 'function') {
        await putMany(store, rows);
      } else {
        // no-op if caller didn't pass putMany — still mark meta
      }
      markCachePulled(store, rows.length);
      results[store] = rows.length;
    } catch (err) {
      console.warn(`[apiDb] hydrate ${store} failed:`, err?.message || err);
      results[store] = -1;
    }
  }
  return { ok: true, results };
}
