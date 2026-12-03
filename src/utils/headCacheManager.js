/**
 * Head Cache Manager — single frontend data orchestrator (web + desktop).
 *
 * Flow:
 *   UI / Job steps
 *     → headCache (drafts + soft/hard writes)
 *       → dbOperations (Dexie mirror)
 *         → FastAPI / MySQL when online (hard write)
 *         → webSyncQueue when offline (soft write already local)
 *
 * Rules:
 * - softWrite: Dexie first, never block UI; MySQL in background
 * - hardWrite: wait for MySQL (forms that must confirm save)
 * - Job draft keys live here so step advance never loses context
 */
import { dbOperations } from '@/lib/db';
import {
  shouldUseApiDb,
  apiInsert,
  apiUpdate,
  apiGetById,
  invalidateCache,
} from '@/utils/apiDbBridge';
import { isApiModeEnabled, getAccessToken } from '@/api/client';
import { isOnline } from '@/utils/networkStatus';
import { enqueueMutation, canWriteOffline } from '@/utils/webSyncQueue';
import { broadcastDataChange } from '@/utils/dataSync';

const JOB_DRAFT_KEYS = [
  'inspectionItems',
  'jobSheetEstimate',
  'extraWork',
  'jobsContext',
  'estimateContext',
  'estimateDiscount',
  'estimateAdvancePayment',
  'estimateRoundOff',
  'challanEditContext',
];

const RESUME_KEY = 'jobFlowResume';
/** Navigation state flag: set only by Next / Prev style moves that carry drafts forward. */
const JOB_FLOW_NAV_STATE = { jobFlow: true };

/** Page was loaded (refresh / browser reopen) directly on the Jobs route. */
let bootedOnJobs =
  typeof window !== 'undefined' &&
  /\/jobs(\/|\?|$)/.test(`${window.location.pathname}${window.location.hash}`);
/** Must be localStorage — sessionStorage dies when the browser is closed. */
const RESUME_STORAGE = () => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};

const LOCAL_SKIP = new Set([
  'syncQueue',
  'offline_operations',
  'meta',
  'conflicts',
]);

function newId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `id_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function withTimestamps(data = {}) {
  const now = new Date().toISOString();
  return {
    ...data,
    id: data.id || newId(),
    created_at: data.created_at || now,
    updated_at: now,
  };
}

function draftHasContent(raw) {
  if (raw == null || raw === '' || raw === 'null' || raw === '[]' || raw === '{}') return false;
  try {
    const v = JSON.parse(raw);
    if (Array.isArray(v)) return v.length > 0;
    if (v && typeof v === 'object') {
      return Object.values(v).some(
        (x) => x != null && x !== '' && !(Array.isArray(x) && x.length === 0)
      );
    }
    return Boolean(v);
  } catch {
    return String(raw).trim().length > 0;
  }
}

class HeadCacheManager {
  constructor() {
    this.name = 'HeadCacheManager';
    this._bg = new Map();
  }

  getDraftKeys() {
    return [...JOB_DRAFT_KEYS];
  }

  /** True when any job-flow draft still has filled data. */
  hasDraftContent() {
    try {
      return JOB_DRAFT_KEYS.some((k) => draftHasContent(localStorage.getItem(k)));
    } catch {
      return false;
    }
  }

  markJobFlowResume() {
    try {
      const store = RESUME_STORAGE();
      if (!store) return;
      store.setItem(RESUME_KEY, '1');
      // Clear legacy session flag so it can't confuse older builds
      try {
        sessionStorage.removeItem(RESUME_KEY);
      } catch {
        /* ignore */
      }
    } catch {
      /* ignore */
    }
  }

  /** Explicit New Job / New Inspection — wipe drafts + resume flag. */
  clearJobDrafts() {
    try {
      JOB_DRAFT_KEYS.forEach((k) => localStorage.removeItem(k));
      RESUME_STORAGE()?.removeItem(RESUME_KEY);
      try {
        sessionStorage.removeItem(RESUME_KEY);
      } catch {
        /* ignore */
      }
    } catch {
      /* ignore */
    }
  }

  beginJobFlowSession({ clearIfFresh = true } = {}) {
    try {
      // StrictMode remounts once — only evaluate clear/resume on the first call
      // per full page load, otherwise a resume edit loses jobsContext.
      if (typeof window !== 'undefined') {
        if (window.__malwaJobSessionStarted) {
          return { cleared: false, resumed: true, skipped: true };
        }
        window.__malwaJobSessionStarted = true;
      }

      const store = RESUME_STORAGE();
      // Migrate old sessionStorage resume → localStorage (one-time)
      try {
        if (sessionStorage.getItem(RESUME_KEY)) {
          store?.setItem(RESUME_KEY, '1');
          sessionStorage.removeItem(RESUME_KEY);
        }
      } catch {
        /* ignore */
      }

      const resume = store?.getItem(RESUME_KEY);
      if (resume) {
        // Keep flag so a later accidental close still restores drafts
        return { cleared: false, resumed: true };
      }

      // Browser closed mid-fill: drafts in localStorage but resume flag was lost
      // (old sessionStorage bug). Never wipe filled drafts on reopen.
      if (this.hasDraftContent()) {
        this.markJobFlowResume();
        return { cleared: false, resumed: true, autoResumed: true };
      }

      if (clearIfFresh) {
        this.clearJobDrafts();
        return { cleared: true, resumed: false };
      }
    } catch {
      /* ignore */
    }
    return { cleared: false, resumed: false };
  }

  /**
   * Called once per entry into the Jobs page (keyed by router location.key).
   * - carry: arrived via Next / Prev → keep drafts.
   * - first entry after a page load on /jobs → refresh/crash recovery (resume rules).
   * - anything else (sidebar, dashboard, bottom nav) → blank form.
   */
  openJobFlow({ entryKey, carry = false } = {}) {
    if (typeof window !== 'undefined') {
      if (entryKey && window.__malwaJobOpenKey === entryKey) {
        return { cleared: false, resumed: false, skipped: true };
      }
      window.__malwaJobOpenKey = entryKey;
    }
    if (carry) {
      bootedOnJobs = false;
      this.markJobFlowResume();
      return { cleared: false, resumed: true };
    }
    if (bootedOnJobs) {
      bootedOnJobs = false;
      return this.beginJobFlowSession({ clearIfFresh: true });
    }
    if (typeof window !== 'undefined') window.__malwaJobSessionStarted = true;
    this.clearJobDrafts();
    return { cleared: true, resumed: false };
  }

  /** Allow the next Jobs mount to re-evaluate even if it reuses a history entry key (Back button). */
  closeJobFlow() {
    if (typeof window !== 'undefined') window.__malwaJobOpenKey = null;
  }

  setDraft(key, value) {
    try {
      const raw = typeof value === 'string' ? value : JSON.stringify(value);
      localStorage.setItem(key, raw);
      this.markJobFlowResume();
    } catch (e) {
      console.warn('[HeadCache] setDraft failed', key, e);
    }
  }

  getDraft(key, fallback = null) {
    try {
      const raw = localStorage.getItem(key);
      if (raw == null) return fallback;
      try {
        return JSON.parse(raw);
      } catch {
        return raw;
      }
    } catch {
      return fallback;
    }
  }

  setJobsContext(patch = {}) {
    const prev = this.getDraft('jobsContext', {}) || {};
    const next = { ...(typeof prev === 'object' && prev ? prev : {}), ...patch };
    this.setDraft('jobsContext', next);
    return next;
  }

  setInspectionItems(items) {
    this.setDraft('inspectionItems', Array.isArray(items) ? items : []);
  }

  async getAll(store, options) {
    return dbOperations.getAll(store, options);
  }

  async getById(store, id) {
    return dbOperations.getById(store, id);
  }

  async query(store, filters) {
    return dbOperations.query(store, filters);
  }

  /**
   * Soft write — live mode waits for MySQL (hardWrite) so other PCs get WS events.
   * Legacy desktop without API still uses local insert/update.
   */
  async softWrite(store, data, { isUpdate = false } = {}) {
    if (isApiModeEnabled()) {
      const saved = await this.hardWrite(store, data, { isUpdate });
      try {
        broadcastDataChange(store, isUpdate ? 'updated' : 'created', { id: saved?.id });
      } catch {
        /* ignore */
      }
      return saved;
    }
    const record = withTimestamps(data);
    if (isUpdate && record.id) {
      try {
        return await dbOperations.update(store, record.id, record);
      } catch {
        return dbOperations.insert(store, record);
      }
    }
    return dbOperations.insert(store, record);
  }

  async _pushRemote(store, record, { isUpdate }) {
    if (LOCAL_SKIP.has(store)) return record;
    if (!getAccessToken()) return record;

    // Always enqueue first so a sudden browser close cannot lose the write.
    // Online flush runs immediately; offline stays in localStorage until reconnect.
    if (canWriteOffline(store)) {
      try {
        await enqueueMutation({
          table: store,
          recordId: record.id,
          operation: 'upsert',
          data: record,
        });
      } catch (err) {
        if (err?.code === 'ONLINE_ONLY') throw err;
        console.warn(`[HeadCache] enqueue ${store} failed:`, err?.message || err);
      }
    }

    if (!isOnline()) return record;

    try {
      if (!shouldUseApiDb(store)) return record;
      const existing = await apiGetById(store, record.id).catch(() => null);
      const remote =
        existing || isUpdate
          ? await apiUpdate(store, record.id, record)
          : await apiInsert(store, record);
      const saved = remote && typeof remote === 'object' ? { ...record, ...remote } : record;
      await dbOperations.put(store, saved);
      return saved;
    } catch (err) {
      console.warn(`[HeadCache] bg sync ${store} failed:`, err?.message || err);
      // Already enqueued above — keep Dexie record
      return record;
    }
  }

  async hardWrite(store, data, { isUpdate = false } = {}) {
    const record = withTimestamps(data);
    if (isUpdate && record.id) {
      return dbOperations.update(store, record.id, record);
    }
    return dbOperations.insert(store, record);
  }

  async hardDelete(store, id) {
    return dbOperations.delete(store, id);
  }

  async runStepSave(fn, { timeoutMs = 8000 } = {}) {
    if (typeof fn !== 'function') return { ok: true, timedOut: false };
    try {
      const result = await Promise.race([
        Promise.resolve().then(() => fn()),
        new Promise((resolve) =>
          setTimeout(() => resolve({ __headCacheTimeout: true }), timeoutMs)
        ),
      ]);
      if (result && result.__headCacheTimeout) {
        console.warn('[HeadCache] step save timed out — continuing');
        return { ok: true, timedOut: true };
      }
      return { ok: true, timedOut: false, result };
    } catch (error) {
      if (error?.code === 'STEP_VALIDATION') throw error;
      console.warn('[HeadCache] step save error (soft):', error?.message || error);
      return { ok: false, timedOut: false, error };
    }
  }

  /** Best-effort wait for in-flight MySQL soft writes (call on pagehide). */
  async flushBackgroundWrites({ timeoutMs = 2500 } = {}) {
    const jobs = [...this._bg.values()];
    if (!jobs.length) return { flushed: 0 };
    try {
      await Promise.race([
        Promise.allSettled(jobs),
        new Promise((r) => setTimeout(r, timeoutMs)),
      ]);
    } catch {
      /* ignore */
    }
    return { flushed: jobs.length };
  }
}

const headCache = new HeadCacheManager();

export { JOB_DRAFT_KEYS, RESUME_KEY, JOB_FLOW_NAV_STATE };
export default headCache;

if (typeof window !== 'undefined') {
  window.__malwaHeadCache = headCache;
}
