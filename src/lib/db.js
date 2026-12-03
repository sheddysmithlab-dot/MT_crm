import { vendorAccountBalance } from '../utils/vendorLedgerBalance.js';
import { 
  db as dexieDb, 
  initDB as dexieInit,
  checkDatabaseStatus as dexieCheckStatus,
  clearDatabase as dexieClear,
  ensureStore as dexieEnsureStore,
  generateUUID,
  nextSequence as dexieNextSequence,
  generateCode as dexieGenerateCode,
  liveQuery as dexieLiveQuery,
  bulkOperation as dexieBulkOperation,
  advancedQuery as dexieAdvancedQuery,
  paginate as dexiePaginate,
  search as dexieSearch,
  aggregate as dexieAggregate,
  exportAllData as dexieExportAllData,
  importAllData as dexieImportAllData
} from '../db/dexie.js';
import { getMemoryDatabase, wipeLegacyIndexedDb, resetMemoryDatabase } from '../db/memoryCache.js';
import {
  shouldUseApiDb,
  apiListAll,
  apiGetById,
  apiInsert,
  apiUpdate,
  apiDelete,
  markStoreMutated,
  beginStoreRead,
  isStoreReadCurrent,
  mergePreferNonEmpty,
  isCacheFresh,
  refreshStoreInBackground,
  scheduleSoftRefresh,
  mirrorRowsToDexie,
  invalidateCache,
  LOCAL_ONLY_STORES,
} from '@/utils/apiDbBridge';
import { isApiModeEnabled, getAccessToken, apiRequest } from '@/api/client';
import { isOnline } from '@/utils/networkStatus';
import { enqueueMutation, canWriteOffline } from '@/utils/webSyncQueue';

/** Live MySQL-first mode uses RAM cache, not IndexedDB. */
const useLiveMemoryCache = () => isApiModeEnabled();

// Dynamic import for cache manager (avoid circular dependencies)
let writeBehindCache = null;
const getCacheManager = async () => {
  if (!writeBehindCache) {
    try {
      const module = await import('../utils/writeBehindCacheManager.js');
      writeBehindCache = module.default;
    } catch (err) {
      console.warn('⚠️ Cache manager not available:', err.message);
    }
  }
  return writeBehindCache;
};

/** Fire-and-forget audit trail (never blocks CRUD). */
const auditDbChange = (action, storeName, record, entityId) => {
  import('@/utils/auditLogger')
    .then(({ recordDbChange, shouldAuditStore }) => {
      if (!shouldAuditStore(storeName)) return;
      return recordDbChange(action, storeName, record, entityId);
    })
    .catch(() => {});
};

const DB_NAME = 'malwa_crm_db';
// Legacy constant only — real schema version lives in src/db/dexie.js (currently v21)
const DB_VERSION = 21;

let db = null; // Legacy compatibility - now using dexieDb

// Quiet by default — enable: localStorage.setItem('malwa_debug','1')
const DEBUG_MODE =
  typeof window !== 'undefined' &&
  (() => {
    try {
      return localStorage.getItem('malwa_debug') === '1';
    } catch {
      return false;
    }
  })();

const log = (operation, storeName, data) => {
  if (DEBUG_MODE) {
    console.log(`[DB:${operation}] ${storeName}`, data);
  }
};

const STORES = {
  customers: 'id',
  customer_ledger_entries: 'id',
  customer_jobs: 'id',
  invoices: 'id',
  receipts: 'id',
  cash_receipts: 'id',
  supplier_products: 'id',
  vendor_services: 'id',
  service_orders: 'id',
  vendors: 'id',
  vendor_ledger_entries: 'id',
  labour: 'id',
  labour_ledger_entries: 'id',
  labour_attendance: 'id',
  weekly_balances: 'id',
  suppliers: 'id',
  supplier_ledger_entries: 'id',
  inventory_categories: 'id',
  inventory_items: 'id',
  stock_movements: 'id',
  vouchers: 'id',
  gst_ledger: 'id', // Keep old name for backward compatibility
  gstledger: 'id', // New name to match JSON file
  purchase_challans: 'id',
  purchase_challan_items: 'id',
  sell_challans: 'id', // Keep old name for backward compatibility
  sellchallan: 'id', // New name to match JSON file
  sell_challan_items: 'id',
  branches: 'id',
  profiles: 'id',
  users: 'id',
  // Job Module Stores
  jobs: 'id',
  inspections: 'id',
  estimates: 'id',
  estimate_items: 'id',
  jobsheets: 'id',
  jobsheet_items: 'id',
  work_orders: 'id',
  work_order_items: 'id',
  om_recent_jobs: 'id',
  incentive_reports: 'id',
  incentive_report_lines: 'id',
  incentive_report_updates: 'id',
  incentive_report_party_dues: 'id',
  challans: 'id', // Keep old name for backward compatibility
  challan: 'id', // New name to match JSON file
  challan_items: 'id',
  stock_transactions: 'id',
  invoice_items: 'id',
  journal_entries: 'id',
  journal_lines: 'id',
  products: 'id',
  payments: 'id',
  offline_operations: 'id',
  meta: 'id',
  conflicts: 'id',
  // Account Module Stores
  accounts: 'id',
  purchases: 'id',
  purchase_items: 'id',
  gst_accounts: 'id',
  ledger_views: 'id',
  // Customer Module Stores
  documents: 'id',
  // Vendor, Labour, Supplier Module Stores
  vendor_orders: 'id',
  vendor_invoices: 'id',
  vendor_invoice_items: 'id',
  // Settings Module Stores
  settings: 'id',
  templates: 'id',
  roles: 'id',
  permissions: 'id',
  taxes: 'id',
  hsn_codes: 'id',
  audit_logs: 'id',
  rate_history: 'id',
  rate_list_memory: 'id',
  sequences: 'key', // Key-value store for auto-numbering
  daily_tasks: 'id', // Daily tasks and reports
  approval_requests: 'id', // Approvals mailbox (Dexie v21)
  account_period_locks: 'id',
  // Missing stores found in code analysis  
  syncQueue: 'id',
  job_operations_queue: 'id',
  user_page_visibility: 'id',
  // Additional system stores
  system_logs: 'id',
  backup_history: 'id',
  sync_status: 'id'
};

/**
 * Initialize database — RAM cache in live API mode, Dexie only for legacy desktop.
 */
export const initDB = async () => {
  try {
    if (useLiveMemoryCache()) {
      await wipeLegacyIndexedDb('malwa_crm_db');
      db = getMemoryDatabase(STORES);
      console.log('✅ Database initialized with in-memory live cache (no IndexedDB)');
      return db;
    }
    await dexieInit();
    db = dexieDb;
    console.log(`✅ Database initialized with Dexie (version ${dexieDb.verno})`);
    return dexieDb;
  } catch (error) {
    console.error('❌ Database initialization failed:', error);
    throw error;
  }
};

/**
 * Check database status and version
 */
export const checkDatabaseStatus = async () => {
  if (useLiveMemoryCache()) {
    return { ok: true, mode: 'memory', stores: Object.keys(STORES).length };
  }
  return await dexieCheckStatus();
};

/**
 * Clear database utility function
 */
export const clearDatabase = async () => {
  try {
    if (useLiveMemoryCache()) {
      resetMemoryDatabase();
      db = getMemoryDatabase(STORES);
      return true;
    }
    await dexieClear();
    db = null;
    return true;
  } catch (error) {
    console.error('❌ Failed to clear database:', error);
    throw error;
  }
};

/**
 * Get database instance (MemoryTable or Dexie)
 */
export const getDB = async () => {
  if (useLiveMemoryCache()) {
    if (!db || typeof db.table !== 'function') {
      await initDB();
    }
    return db;
  }
  if (!db || !dexieDb.isOpen()) {
    await initDB();
  }
  return dexieDb;
};

/**
 * Ensure a store exists
 */
export const ensureStore = async (storeName) => {
  if (useLiveMemoryCache()) {
    const database = await getDB();
    database.table(storeName);
    return true;
  }
  return await dexieEnsureStore(storeName);
};

/**
 * Auto-numbering sequences — server atomic counter in live mode
 */
export const nextSequence = async (prefix) => {
  if (useLiveMemoryCache() && getAccessToken()) {
    const res = await apiRequest('/sequences/next', {
      method: 'POST',
      body: { key: String(prefix || 'seq'), prefix: '', pad: 0 },
    });
    return Number(res?.value) || 1;
  }
  return await dexieNextSequence(prefix);
};

/**
 * Generate code with prefix — server atomic in live mode
 */
export const generateCode = async (prefix, width = 3) => {
  if (useLiveMemoryCache() && getAccessToken()) {
    const res = await apiRequest('/sequences/next', {
      method: 'POST',
      body: { key: String(prefix || 'DOC'), prefix: String(prefix || ''), pad: width },
    });
    if (res?.code) return res.code;
  }
  return await dexieGenerateCode(prefix, width);
};

/**
 * Database operations using Dexie
 * Maintains backward compatibility with old IndexedDB API
 */
export const dbOperations = {
  /**
   * Insert a new record
   * @param {string} storeName - Name of the object store
   * @param {object} data - Record data
   * @returns {Promise<object>} The inserted record
   */
  async insert(storeName, data) {
    try {
      const { assertAccountWritable } = await import('@/utils/accountPeriodLock');
      await assertAccountWritable('create', storeName, data);
      markStoreMutated(storeName);
      const database = await getDB();
      const table = database.table(storeName);

      const record = {
        ...data,
        id: data.id || generateUUID(),
        created_at: data.created_at || new Date().toISOString(),
        updated_at: data.updated_at || new Date().toISOString()
      };

      // Direct MySQL via FastAPI (web / Option B) — required when online
      if (shouldUseApiDb(storeName)) {
        try {
          const remote = await apiInsert(storeName, record);
          let saved = remote && typeof remote === 'object' ? { ...record, ...remote } : record;
          // Prefer client non-zero money over API DEFAULT 0 (invoice total_amount wipe).
          try {
            const { mergePreferNonEmpty } = await import('@/utils/apiDbBridge');
            if (remote && typeof remote === 'object') {
              saved = mergePreferNonEmpty(record, remote);
            }
          } catch {
            /* keep spread merge */
          }
          try {
            await table.put(saved);
          } catch {
            /* local mirror optional */
          }
          log('INSERT_API', storeName, { id: saved.id });
          auditDbChange('CREATE', storeName, saved, saved.id);
          return saved;
        } catch (apiErr) {
          if (apiErr?.status === 423) throw apiErr;
          console.error(`[DB] API insert failed for ${storeName}:`, apiErr);
          throw new Error(
            apiErr?.message ||
              `MySQL save failed for ${storeName}. Check API connection.`
          );
        }
      }

      // Live mode: no offline IndexedDB/queue writes for business tables
      if (isApiModeEnabled() && !LOCAL_ONLY_STORES.has(storeName)) {
        if (!getAccessToken()) {
          throw new Error('Session expired — login again to save to MySQL.');
        }
        if (!isOnline()) {
          throw new Error(`'${storeName}' requires internet. Connect and try again.`);
        }
        throw new Error(`MySQL not reachable for ${storeName}. Check API / login.`);
      }

      await table.add(record);
      log('INSERT', storeName, { id: record.id });

      // Capture in write-behind cache (desktop)
      const cache = await getCacheManager();
      if (cache && cache.isInitialized) {
        cache.captureChange('create', storeName, record, record.id).catch(err => {
          console.warn('⚠️ Cache capture failed (insert):', err.message);
        });
      }

      // Desktop Electron syncQueue only (web uses webSyncQueue above)
      if (!isApiModeEnabled()) {
        dexieDb.syncQueue.add({
          id: generateUUID(),
          store_name: storeName,
          operation: 'create',
          record_id: record.id,
          data: record,
          status: 'pending',
          created_at: new Date().toISOString(),
          retry_count: 0
        }).catch(() => {});
      }

      auditDbChange('CREATE', storeName, record, record.id);
      return record;
    } catch (error) {
      const errorDetails = {
        operation: 'INSERT',
        storeName,
        recordId: data.id,
        error: error.message || 'Unknown error',
        timestamp: new Date().toISOString()
      };
      console.error('🚨 Database INSERT Error:', errorDetails);
      log('INSERT_ERROR', storeName, errorDetails);
      if (error?.status === 423 || error?.name === 'AccountPeriodLockedError') throw error;
      throw new Error(`Failed to insert record in ${storeName}: ${error.message}`);
    }
  },

  /**
   * Update an existing record
   * @param {string} storeName - Name of the object store
   * @param {string} id - Record ID
   * @param {object} data - Updated data
   * @returns {Promise<object>} The updated record
   */
  async update(storeName, id, data) {
    try {
      markStoreMutated(storeName);
      const database = await getDB();
      const table = database.table(storeName);

      let record = await table.get(id);
      const { assertAccountWritable } = await import('@/utils/accountPeriodLock');
      await assertAccountWritable('update', storeName, { ...(record || {}), ...data, id }, record);

      // Direct MySQL via FastAPI
      if (shouldUseApiDb(storeName)) {
        try {
          if (!record) {
            try {
              record = (await apiGetById(storeName, id)) || { id };
            } catch {
              // Soft-deleted rows return 404 from GET — still allow revive via UPDATE.
              record = { id };
            }
          }
          const updatedRecord = {
            ...record,
            ...data,
            id,
            deleted_at: data.deleted_at === undefined ? null : data.deleted_at,
            deletedAt: data.deletedAt === undefined ? null : data.deletedAt,
            updated_at: new Date().toISOString()
          };
          const remote = await apiUpdate(storeName, id, updatedRecord);
          let saved = remote && typeof remote === 'object' ? { ...updatedRecord, ...remote } : updatedRecord;
          try {
            const { mergePreferNonEmpty } = await import('@/utils/apiDbBridge');
            saved = mergePreferNonEmpty(updatedRecord, remote && typeof remote === 'object' ? remote : {});
          } catch {
            /* ignore */
          }
          try {
            await table.put(saved);
          } catch {
            /* ignore */
          }
          log('UPDATE_API', storeName, { id });
          auditDbChange('UPDATE', storeName, saved, id);
          return saved;
        } catch (apiErr) {
          if (apiErr?.status === 423) throw apiErr;
          console.error(`[DB] API update failed for ${storeName}:`, apiErr);
          throw new Error(
            apiErr?.message ||
              `MySQL update failed for ${storeName}. Check API connection.`
          );
        }
      }

      if (isApiModeEnabled() && !LOCAL_ONLY_STORES.has(storeName)) {
        if (!getAccessToken()) {
          throw new Error('Session expired — login again to save to MySQL.');
        }
        if (!isOnline()) {
          throw new Error(`'${storeName}' requires internet. Connect and try again.`);
        }
        throw new Error(`MySQL not reachable for ${storeName}. Check API / login.`);
      }

      if (!record) {
        log('UPDATE_ERROR', storeName, `Record not found: ${id}`);
        throw new Error('Record not found');
      }

      const updatedRecord = {
        ...record,
        ...data,
        updated_at: new Date().toISOString()
      };

      await table.put(updatedRecord);
      log('UPDATE', storeName, { id });

      // Capture in write-behind cache
      const cache = await getCacheManager();
      if (cache && cache.isInitialized) {
        cache.captureChange('update', storeName, updatedRecord, id).catch(err => {
          console.warn('⚠️ Cache capture failed (update):', err.message);
        });
      }

      if (!isApiModeEnabled()) {
        dexieDb.syncQueue.add({
          id: generateUUID(),
          store_name: storeName,
          operation: 'update',
          record_id: id,
          data: updatedRecord,
          status: 'pending',
          created_at: new Date().toISOString(),
          retry_count: 0
        }).catch(() => {});
      }

      auditDbChange('UPDATE', storeName, updatedRecord, id);
      return updatedRecord;
    } catch (error) {
      console.error(`❌ Failed to update record in ${storeName}:`, error);
      log('UPDATE_ERROR', storeName, error);
      if (error?.status === 423 || error?.name === 'AccountPeriodLockedError') throw error;
      throw new Error(`Failed to update record in ${storeName}: ${error.message}`);
    }
  },

  /**
   * Delete a record
   * @param {string} storeName - Name of the object store
   * @param {string} id - Record ID
   * @returns {Promise<boolean>}
   */
  async delete(storeName, id, options = {}) {
    const skipUndoHistory = Boolean(options?.skipUndoHistory);
    const trackUndo = async (snapshot) => {
      if (skipUndoHistory) return;
      if (
        storeName === 'audit_logs' ||
        storeName === 'syncQueue' ||
        storeName === 'offline_operations'
      ) {
        return;
      }
      try {
        const { default: useDeleteHistoryStore } = await import(
          '@/store/deleteHistoryStore'
        );
        useDeleteHistoryStore.getState().addDeletedItem(storeName, snapshot);
      } catch {
        /* ignore */
      }
    };
    try {
      markStoreMutated(storeName);
      const database = await getDB();
      const table = database.table(storeName);

      // Snapshot before delete so audit keeps full JSON
      let snapshot = { id };
      try {
        const existing = await table.get(id);
        if (existing) snapshot = existing;
      } catch {
        /* ignore */
      }
      const { assertAccountWritable } = await import('@/utils/accountPeriodLock');
      await assertAccountWritable('delete', storeName, snapshot, snapshot);

      if (shouldUseApiDb(storeName)) {
        try {
          await apiDelete(storeName, id);
          try {
            await table.delete(id);
          } catch {
            /* ignore */
          }
          log('DELETE_API', storeName, { id });
          auditDbChange('DELETE', storeName, snapshot, id);
          await trackUndo(snapshot);
          return true;
        } catch (apiErr) {
          if (apiErr?.status === 404) {
            // Already gone on the server — drop the stale cached copy so it stops reappearing
            try {
              await table.delete(id);
            } catch {
              /* ignore */
            }
            log('DELETE_API_ALREADY_GONE', storeName, { id });
            auditDbChange('DELETE', storeName, snapshot, id);
            await trackUndo(snapshot);
            return true;
          }
          if (apiErr?.status === 423) throw apiErr;
          console.error(`[DB] API delete failed for ${storeName}:`, apiErr);
          throw new Error(
            apiErr?.message ||
              `MySQL delete failed for ${storeName}. Check API connection.`
          );
        }
      }

      if (isApiModeEnabled() && !LOCAL_ONLY_STORES.has(storeName)) {
        if (!getAccessToken()) {
          throw new Error('Session expired — login again to sync deletes to MySQL.');
        }
        if (!isOnline()) {
          throw new Error(`'${storeName}' requires internet. Connect and try again.`);
        }
        throw new Error(`MySQL not reachable for ${storeName}. Check API / login.`);
      }

      await table.delete(id);
      log('DELETE', storeName, { id });

      // Capture in write-behind cache
      const cache = await getCacheManager();
      if (cache && cache.isInitialized) {
        cache.captureChange('delete', storeName, snapshot, id).catch(err => {
          console.warn('⚠️ Cache capture failed (delete):', err.message);
        });
      }

      if (!isApiModeEnabled()) {
        dexieDb.syncQueue.add({
          id: generateUUID(),
          store_name: storeName,
          operation: 'delete',
          record_id: id,
          data: { id },
          status: 'pending',
          created_at: new Date().toISOString(),
          retry_count: 0
        }).catch(() => {});
      }

      auditDbChange('DELETE', storeName, snapshot, id);
      await trackUndo(snapshot);
      return true;
    } catch (error) {
      const errorDetails = {
        operation: 'DELETE',
        storeName,
        recordId: id,
        error: error.message || 'Unknown error',
        timestamp: new Date().toISOString()
      };
      console.error('🚨 Database DELETE Error:', errorDetails);
      log('DELETE_ERROR', storeName, errorDetails);
      if (error?.status === 423 || error?.name === 'AccountPeriodLockedError') throw error;
      throw new Error(`Failed to delete record from ${storeName}: ${error.message}`);
    }
  },

  /**
   * Get a record by ID
   * @param {string} storeName - Name of the object store
   * @param {string} id - Record ID
   * @returns {Promise<object|null>}
   */
  async getById(storeName, id) {
    let table = null;
    try {
      const database = await getDB();
      table = database.table(storeName);
    } catch (localErr) {
      if (!shouldUseApiDb(storeName)) {
        log('GET_BY_ID_ERROR', storeName, localErr.message);
        throw localErr;
      }
    }

    try {
      const local = table ? await table.get(id) : null;
      if (local) {
        log('GET_BY_ID_LOCAL', storeName, { id, found: true });
        if (shouldUseApiDb(storeName) && !isCacheFresh(storeName)) {
          const readToken = beginStoreRead(storeName);
          apiGetById(storeName, id)
            .then((remote) => {
              if (!remote?.id || !table || !isStoreReadCurrent(storeName, readToken)) return null;
              return table.get(id).then((current) => table.put(current ? mergePreferNonEmpty(current, remote) : remote));
            })
            .catch(() => {});
        }
        return local;
      }

      if (shouldUseApiDb(storeName)) {
        try {
          const remote = await apiGetById(storeName, id);
          if (remote) {
            try {
              if (table) await table.put(remote);
            } catch {
              /* ignore */
            }
            log('GET_BY_ID_API', storeName, { id, found: true });
            return remote;
          }
        } catch (apiErr) {
          console.warn(`[DB] API getById failed for ${storeName}:`, apiErr?.message);
        }
      }

      log('GET_BY_ID', storeName, { id, found: false });
      return null;
    } catch (error) {
      if (shouldUseApiDb(storeName)) {
        try {
          return await apiGetById(storeName, id);
        } catch (apiErr) {
          console.warn(`[DB] API getById failed for ${storeName}:`, apiErr?.message);
        }
      }
      log('GET_BY_ID_ERROR', storeName, error.message);
      throw error;
    }
  },

  /**
   * Get all records — local Dexie first (fast), API refresh in background.
   * Pass { forceRefresh: true } to wait for MySQL.
   */
  async getAll(storeName, options = {}) {
    const { forceRefresh = false, skipRefresh = false } = options || {};
    let local = [];
    let localOk = false;
    try {
      const database = await getDB();
      const table = database.table(storeName);
      local = await table.toArray();
      localOk = true;
    } catch (localErr) {
      console.warn(`[DB] local read failed for ${storeName}:`, localErr?.message);
      if (!shouldUseApiDb(storeName)) {
        log('GET_ALL_ERROR', storeName, localErr.message);
        throw localErr;
      }
    }

    try {
      const useApi = shouldUseApiDb(storeName);
      const fresh = isCacheFresh(storeName);
      const hasLocal = localOk && local.length > 0;

      // Fast path: serve temporary local cache immediately
      if (useApi && hasLocal && !forceRefresh) {
        log('GET_ALL_LOCAL', storeName, { count: local.length, fresh, skipRefresh });
        // After full SQL→local load, run CRM on Dexie — skip soft-refresh storms
        const localReady = (() => {
          try {
            // Must match apiDbBridge LOCAL_READY_KEY (v2 = full pagination)
            return localStorage.getItem('malwa_crm_full_local_ready_v2') === '1';
          } catch {
            return false;
          }
        })();
        if (!skipRefresh && !localReady) {
          if (!fresh) {
            refreshStoreInBackground(storeName, { getDB }).catch(() => {});
          } else {
            scheduleSoftRefresh(storeName, getDB);
          }
        } else if (!skipRefresh && localReady && !fresh) {
          // Rare background refresh only when TTL truly expired (30m)
          refreshStoreInBackground(storeName, { getDB }).catch(() => {});
        }
        return local;
      }

      // Cold start or forced: wait for API once, then cache
      if (useApi) {
        try {
          const readToken = beginStoreRead(storeName);
          const remote = await apiListAll(storeName);
          if (!isStoreReadCurrent(storeName, readToken)) {
            log('GET_ALL_STALE', storeName, { count: local.length });
            if (hasLocal) return local;
          } else {
            try {
              await mirrorRowsToDexie(getDB, storeName, remote, {
                stillCurrent: () => isStoreReadCurrent(storeName, readToken),
              });
            } catch (mirrorErr) {
              console.warn(`[DB] Dexie mirror skipped for ${storeName}:`, mirrorErr?.message);
            }
            if (!isStoreReadCurrent(storeName, readToken) && hasLocal) {
              log('GET_ALL_STALE', storeName, { count: local.length });
              return local;
            }
            log('GET_ALL_API', storeName, { count: remote.length });
            return remote;
          }
        } catch (apiErr) {
          console.warn(`[DB] API getAll failed for ${storeName}, using local:`, apiErr?.message);
          if (hasLocal) return local;
          if (forceRefresh) throw apiErr;
        }
      }

      log('GET_ALL', storeName, { count: local.length });
      return local;
    } catch (error) {
      log('GET_ALL_ERROR', storeName, error.message);
      throw error;
    }
  },

  /** Force pull one table from MySQL into local cache */
  async refreshFromApi(storeName) {
    invalidateCache(storeName);
    return this.getAll(storeName, { forceRefresh: true });
  },

  /**
   * Upsert into local Dexie only (mirror / cache).
   * Never hits MySQL — use insert/update for writes (single gateway).
   */
  async put(storeName, data) {
    if (!data?.id) {
      throw new Error(`put('${storeName}') requires data.id`);
    }
    const database = await getDB();
    const table = database.table(storeName);
    const record = {
      ...data,
      updated_at: data.updated_at || new Date().toISOString(),
    };
    await table.put(record);
    log('PUT_LOCAL', storeName, { id: record.id });
    return record;
  },

  /**
   * Query records with filters
   * @param {string} storeName - Name of the object store
   * @param {object} filters - Filter criteria
   * @returns {Promise<Array>}
   */
  async query(storeName, filters = {}) {
    const database = await getDB();
    const table = database.table(storeName);

    if (Object.keys(filters).length === 0) {
      return await table.toArray();
    }

    // Use Dexie's where() for efficient filtering when possible
    const filterKeys = Object.keys(filters);
    if (filterKeys.length === 1) {
      const key = filterKeys[0];
      const value = filters[key];
      
      if (value !== null && value !== undefined) {
        try {
          // Try to use index-based query
          return await table.where(key).equals(value).toArray();
        } catch (e) {
          // Index doesn't exist, fall back to filter
          return await table.filter(record => record[key] === value).toArray();
        }
      }
    }

    // Multiple filters or null values - use filter
    return await table.filter(record => {
      return Object.entries(filters).every(([key, value]) => {
        if (value === null || value === undefined) return true;
        return record[key] === value;
      });
    }).toArray();
  },

  /**
   * Get records by index
   * @param {string} storeName - Name of the object store
   * @param {string} indexName - Name of the index
   * @param {any} value - Value to search for
   * @returns {Promise<Array>}
   */
  async getByIndex(storeName, indexName, value) {
    try {
      const database = await getDB();
      const table = database.table(storeName);

      const result = await table.where(indexName).equals(value).toArray();
      log('GET_BY_INDEX', storeName, { indexName, value, count: result.length });
      return result;
    } catch (error) {
      log('INDEX_NOT_FOUND', storeName, { indexName, error: error.message });
      throw new Error(`Index '${indexName}' not found in store '${storeName}': ${error.message}`);
    }
  },

  /**
   * Count records in a store
   * @param {string} storeName - Name of the object store
   * @returns {Promise<number>}
   */
  async count(storeName) {
    const database = await getDB();
    const table = database.table(storeName);
    return await table.count();
  },

  /**
   * Clear all records from a store
   * @param {string} storeName - Name of the object store
   * @returns {Promise<boolean>}
   */
  async clear(storeName) {
    const database = await getDB();
    const table = database.table(storeName);
    await table.clear();
    return true;
  }
};

export const recalculateCustomerBalance = async (customerId) => {
  const customer = await dbOperations.getById('customers', customerId);
  if (!customer) return;

  const entries = await dbOperations.getByIndex('customer_ledger_entries', 'customer_id', customerId);
  const balance = entries.reduce((sum, entry) => sum + (entry.debit || 0) - (entry.credit || 0), 0);

  await dbOperations.update('customers', customerId, {
    current_balance: customer.opening_balance + balance
  });
};

export const recalculateVendorBalance = async (vendorId) => {
  const vendor = await dbOperations.getById('vendors', vendorId);
  if (!vendor) return;

  const entries = await dbOperations.getByIndex('vendor_ledger_entries', 'vendor_id', vendorId);
  // Same sign as the ledger screen: payable = opening + credit - debit.
  const balance = vendorAccountBalance(vendor.opening_balance, entries);

  await dbOperations.update('vendors', vendorId, {
    current_balance: balance
  });
};

export const recalculateLabourBalance = async (labourId) => {
  const labour = await dbOperations.getById('labour', labourId);
  if (!labour) return;

  const entries = await dbOperations.getByIndex('labour_ledger_entries', 'labour_id', labourId);
  const balance = entries.reduce((sum, entry) => sum + (entry.debit || 0) - (entry.credit || 0), 0);

  await dbOperations.update('labour', labourId, {
    current_balance: labour.opening_balance + balance
  });
};

export const recalculateSupplierBalance = async (supplierId) => {
  const supplier = await dbOperations.getById('suppliers', supplierId);
  if (!supplier) return;

  const entries = await dbOperations.getByIndex('supplier_ledger_entries', 'supplier_id', supplierId);
  const balance = entries.reduce((sum, entry) => sum + (entry.debit || 0) - (entry.credit || 0), 0);

  await dbOperations.update('suppliers', supplierId, {
    current_balance: supplier.opening_balance + balance
  });
};

export const updateInventoryStock = async (itemId, movementType, quantity) => {
  const item = await dbOperations.getById('inventory_items', itemId);
  if (!item) return;

  let newStock = item.current_stock;

  if (movementType === 'in') {
    newStock += quantity;
  } else if (movementType === 'out') {
    newStock -= quantity;
  } else if (movementType === 'adjustment') {
    newStock = quantity;
  }

  await dbOperations.update('inventory_items', itemId, {
    current_stock: newStock
  });
};

// System / local-only stores that must NOT be enqueued for MySQL sync.
const NON_SYNC_STORES = new Set([
  'offline_operations', 'syncQueue', 'sync_status', 'meta', 'conflicts',
  'job_operations_queue', 'system_logs', 'backup_history', 'sequences',
  'user_page_visibility',
]);

/**
 * Execute a transaction with Dexie
 *
 * IMPORTANT — sync capture:
 * Composite "flow" writes (estimates, jobsheets, challans, invoices, journals,
 * vendor/supplier/labour/account/customer composites) run inside this
 * transaction whose scope does NOT include syncQueue. Dexie's automatic sync
 * hooks therefore cannot enqueue outgoing changes (syncQueue is out of scope)
 * and the data never reaches MySQL. To fix this for EVERY caller in one place,
 * we wrap the transaction's table handles, record every put/add/delete to a
 * sync-critical store, and enqueue them into syncQueue AFTER the transaction
 * commits (a separate write, so it always succeeds).
 *
 * @param {Array<string>} storeNames - Store names
 * @param {string} mode - Transaction mode ('r' or 'rw')
 * @param {Function} callback - Transaction callback
 * @returns {Promise<any>}
 */
export const dbTransaction = async (storeNames, mode, callback) => {
  const database = await getDB();
  const dexieMode = mode === 'readwrite' || mode === 'rw' ? 'rw' : 'r';

  // Get table references
  const tables = storeNames.map(name => database.table(name));

  // Writes captured during the transaction, enqueued for sync after commit.
  const syncCaptures = [];

  const result = await database.transaction(dexieMode, tables, async () => {
    // Create a transaction-like object for backward compatibility. For
    // read-write transactions, wrap sync-critical tables so we capture writes.
    const txn = {
      objectStore: (name) => {
        const table = database.table(name);
        if (dexieMode !== 'rw' || NON_SYNC_STORES.has(name)) return table;

        return new Proxy(table, {
          get(target, prop, receiver) {
            if (prop === 'put' || prop === 'add') {
              return (record, ...rest) => {
                if (record && typeof record === 'object' && record.id != null) {
                  syncCaptures.push({
                    store_name: name,
                    operation:  prop === 'add' ? 'create' : 'update',
                    record,
                  });
                }
                return target[prop](record, ...rest);
              };
            }
            if (prop === 'delete') {
              return (key, ...rest) => {
                if (key != null) {
                  syncCaptures.push({ store_name: name, operation: 'delete', record: { id: key } });
                }
                return target[prop](key, ...rest);
              };
            }
            const val = Reflect.get(target, prop, receiver);
            return typeof val === 'function' ? val.bind(target) : val;
          },
        });
      },
    };
    return await callback(txn);
  });

  // Enqueue captured writes for MySQL sync (outside the transaction so the
  // write to syncQueue can't fail due to transaction scope).
  if (syncCaptures.length) {
    try {
      const now = new Date().toISOString();
      await dexieDb.syncQueue.bulkAdd(syncCaptures.map(c => ({
        id: generateUUID(),
        store_name: c.store_name,
        operation:  c.operation,
        record_id:  c.record?.id,
        data:       c.record,
        status:     'pending',
        created_at: now,
        retry_count: 0,
      })));
    } catch (err) {
      console.warn('⚠️ [DB] dbTransaction sync enqueue failed:', err?.message || err);
    }
  }

  return result;
};

/**
 * Bulk put records (insert or update) using Dexie transaction
 * @param {string} storeName - Name of the object store
 * @param {Array<object>} records - Records to insert/update
 * @returns {Promise<Array>}
 */
export const bulkPut = async (storeName, records) => {
  const database = await getDB();
  const table = database.table(storeName);
  
  const recordsWithTimestamps = records.map(record => ({
    ...record,
    updated_at: record.updated_at || new Date().toISOString()
  }));

  // Dexie's bulkPut is atomic - all or nothing
  await table.bulkPut(recordsWithTimestamps);
  return recordsWithTimestamps;
};

/**
 * Bulk get records by IDs using Dexie
 * @param {string} storeName - Name of the object store
 * @param {Array<string>} ids - Record IDs
 * @returns {Promise<Array>}
 */
export const bulkGet = async (storeName, ids) => {
  const database = await getDB();
  const table = database.table(storeName);
  
  // Dexie's bulkGet returns results in the same order as ids
  const results = await table.bulkGet(ids);
  // Filter out undefined values (records not found)
  return results.filter(r => r !== undefined);
};

/**
 * Advanced query operations using Dexie utilities
 */
export const advancedQuery = dexieAdvancedQuery;

/**
 * Pagination helper
 */
export const paginate = dexiePaginate;

/**
 * Search utility
 */
export const search = dexieSearch;

/**
 * Aggregate operations (sum, avg, count, groupBy)
 */
export const aggregate = dexieAggregate;

/**
 * Bulk operations with transaction support
 */
export const bulkOperation = dexieBulkOperation;

/**
 * Live query for reactive data (use with React hooks)
 */
/** Dexie liveQuery shim — polls + dataSync; used only if something still imports it. */
export const liveQuery = (querier) => {
  if (!useLiveMemoryCache() && typeof dexieLiveQuery === 'function') {
    return dexieLiveQuery(querier);
  }
  const listeners = new Set();
  let closed = false;
  const emit = async () => {
    try {
      const value = await querier();
      listeners.forEach((fn) => fn(value));
    } catch (err) {
      listeners.forEach((fn) => {
        if (fn.onError) fn.onError(err);
      });
    }
  };
  const onSync = () => {
    if (!closed) emit();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('data-sync-update', onSync);
  }
  emit();
  return {
    subscribe(next, err) {
      const wrapped = (v) => next(v);
      wrapped.onError = err;
      listeners.add(wrapped);
      return {
        unsubscribe() {
          listeners.delete(wrapped);
          if (listeners.size === 0 && typeof window !== 'undefined') {
            window.removeEventListener('data-sync-update', onSync);
            closed = true;
          }
        },
      };
    },
  };
};

/**
 * Export all data for backup
 */
export const exportAllData = dexieExportAllData;

/**
 * Import data from backup
 */
export const importAllData = dexieImportAllData;

// Export Dexie instance for advanced usage
export { dexieDb as db };

// Export generateUUID for external usage
export { generateUUID };

// Default export for backward compatibility
export default {
  initDB,
  checkDatabaseStatus,
  clearDatabase,
  ensureStore,
  dbOperations,
  nextSequence,
  generateCode,
  recalculateCustomerBalance,
  recalculateVendorBalance,
  recalculateLabourBalance,
  recalculateSupplierBalance,
  updateInventoryStock,
  dbTransaction,
  bulkPut,
  bulkGet,
  advancedQuery,
  paginate,
  search,
  aggregate,
  bulkOperation,
  liveQuery,
  exportAllData,
  importAllData,
  generateUUID,
  db: dexieDb
};
