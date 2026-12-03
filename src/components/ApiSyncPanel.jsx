import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, DownloadCloud, UploadCloud } from 'lucide-react';
import { toast } from 'sonner';
import { isApiModeEnabled, getAccessToken } from '@/api/client';
import { isOnline, subscribeNetworkStatus } from '@/utils/networkStatus';
import { getPendingCount, flushSyncQueue, startWebSyncListeners } from '@/utils/webSyncQueue';
import {
  pullAllFromApiNow,
  isFullLocalReady,
  markFullLocalReady,
  HYDRATE_TABLES,
} from '@/utils/apiDbBridge';
import { getDB } from '@/lib/db';
import { pushAllLocalData } from '@/utils/syncService';

/**
 * Web (Hostinger) MySQL sync controls.
 * Upload (↑) = load ALL SQL tables into browser IndexedDB (local-first CRM).
 * Button stays disabled while loading; enabled only after a full successful load
 * (or when already ready — click again to reload).
 */
export default function ApiSyncPanel() {
  const [pending, setPending] = useState(0);
  const [online, setOnline] = useState(isOnline());
  const [syncing, setSyncing] = useState(false);
  const [loadingLocal, setLoadingLocal] = useState(false);
  const [localReady, setLocalReady] = useState(() => isFullLocalReady());
  const [progress, setProgress] = useState({ index: 0, total: HYDRATE_TABLES.length, store: '' });
  const [lastOk, setLastOk] = useState(null);

  const refresh = useCallback(() => {
    setPending(getPendingCount());
    setOnline(isOnline());
    setLocalReady(isFullLocalReady());
  }, []);

  useEffect(() => {
    if (!isApiModeEnabled()) return undefined;
    startWebSyncListeners();
    refresh();
    const unsub = subscribeNetworkStatus(() => refresh());
    const t = setInterval(refresh, 4000);
    return () => {
      unsub();
      clearInterval(t);
    };
  }, [refresh]);

  /** Full MySQL → browser IndexedDB load (Upload ↑ button) */
  const handleLoadAllLocal = useCallback(async (opts = {}) => {
    const { silentConfirm = false } = opts;
    if (syncing || loadingLocal) return;
    if (!getAccessToken()) {
      if (!silentConfirm) toast.error('Login required');
      return;
    }
    if (!isOnline()) {
      if (!silentConfirm) toast.error('Offline — connect to load SQL data');
      return;
    }

    // Reload when already ready: confirm (skip for auto first load)
    if (isFullLocalReady() && !silentConfirm) {
      const ok = window.confirm(
        'Reload ALL MySQL tables into this browser?\n\nCRM will use this local copy (smoother, less lag).'
      );
      if (!ok) return;
    }

    setLoadingLocal(true);
    setSyncing(true);
    markFullLocalReady(false);
    setLocalReady(false);
    setProgress({ index: 0, total: HYDRATE_TABLES.length, store: '' });
    if (!silentConfirm) {
      toast.info('Loading all SQL tables into browser…', { duration: 5000 });
    }

    try {
      await flushSyncQueue().catch(() => {});
      const pull = await pullAllFromApiNow(getDB, (store, count, meta) => {
        setProgress({
          index: meta?.index || 0,
          total: meta?.total || HYDRATE_TABLES.length,
          store,
        });
        if (count < 0) console.warn('[ApiSync] table load failed', store);
      });

      const failed = Object.entries(pull.results || {}).filter(([, n]) => n < 0);
      const total = Object.values(pull.results || {}).reduce((s, n) => s + (n > 0 ? n : 0), 0);
      setLastOk(new Date().toISOString());

      if (failed.length === 0 && pull.ok !== false) {
        markFullLocalReady(true);
        setLocalReady(true);
        toast.success(
          `Local ready — ${total} rows / ${HYDRATE_TABLES.length} tables (full history). CRM ab local data pe chalega.`,
          { duration: 10000 }
        );
      } else {
        markFullLocalReady(false);
        setLocalReady(false);
        toast.warning(
          `Load incomplete — ${total} rows, ${failed.length} table(s) failed. ↑ button stays off until full success.`,
          { duration: 12000 }
        );
      }
    } catch (err) {
      markFullLocalReady(false);
      setLocalReady(false);
      toast.error(err?.message || 'Full local load failed');
    } finally {
      setLoadingLocal(false);
      setSyncing(false);
      refresh();
    }
  }, [syncing, loadingLocal, refresh]);

  // Auto-load once after login if local cache not ready yet
  useEffect(() => {
    if (!isApiModeEnabled()) return undefined;
    if (!getAccessToken() || !isOnline()) return undefined;
    if (isFullLocalReady()) return undefined;
    if (loadingLocal || syncing) return undefined;
    const t = setTimeout(() => {
      handleLoadAllLocal({ silentConfirm: true });
    }, 800);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps — once on mount

  const handleFlush = useCallback(async () => {
    if (syncing || loadingLocal) return;
    if (!getAccessToken()) {
      toast.error('Login required for MySQL sync');
      return;
    }
    if (!isOnline()) {
      toast.error('Offline — connect to sync');
      return;
    }
    setSyncing(true);
    try {
      const result = await flushSyncQueue();
      refresh();
      if (result.flushed > 0 && result.remaining === 0) {
        toast.success(`Synced ${result.flushed} pending change(s) to MySQL`);
      } else if (result.flushed > 0 && result.remaining > 0) {
        toast.warning(`Synced ${result.flushed}; ${result.remaining} still pending`);
      } else if (result.remaining > 0) {
        const detail = (result.errors || []).slice(0, 2).join('; ');
        toast.error(
          detail
            ? `${result.remaining} change(s) still pending: ${detail}`
            : `${result.remaining} change(s) still pending — check API`
        );
      } else {
        toast.success('MySQL queue clear');
      }
      setLastOk(new Date().toISOString());
    } catch (err) {
      toast.error(err?.message || 'Sync failed');
    } finally {
      setSyncing(false);
      refresh();
    }
  }, [syncing, loadingLocal, refresh]);

  /** Electron / browser: push ALL local Dexie rows (incl. job-sheet credits) → MySQL */
  const handlePushAllLocal = useCallback(async () => {
    if (syncing || loadingLocal) return;
    if (!getAccessToken()) {
      toast.error('Login required to push local data');
      return;
    }
    if (!isOnline()) {
      toast.error('Offline — connect to push');
      return;
    }
    const ok = window.confirm(
      'Push ALL local IndexedDB data to MySQL?\n\n' +
        'Use this on Electron after job-sheet work so Web CRM sees credits.\n' +
        'Continue?'
    );
    if (!ok) return;

    setSyncing(true);
    try {
      toast.info('Pushing local data to MySQL…', { duration: 8000 });
      const result = await pushAllLocalData((p) => {
        console.log(`[Sync:pushAll] (${p.index}/${p.total}) ${p.table} — ${p.pushed}`);
      });
      if (result.skipped) {
        toast.warning(`Push skipped: ${result.reason || result.error || 'unknown'}`);
      } else {
        const msg = `Pushed ${result.totalPushed || 0} rows` +
          (result.totalFailed ? `, ${result.totalFailed} failed` : '');
        if (result.totalFailed > 0) {
          toast.warning(msg, { description: result.firstError || undefined, duration: 12000 });
        } else {
          toast.success(msg, { duration: 10000 });
        }
      }
      setLastOk(new Date().toISOString());
    } catch (err) {
      toast.error(err?.message || 'Full push failed');
    } finally {
      setSyncing(false);
      refresh();
    }
  }, [syncing, loadingLocal, refresh]);

  if (!isApiModeEnabled()) return null;

  const busy = syncing || loadingLocal;
  const state = !online
    ? 'offline'
    : busy
      ? 'syncing'
      : pending > 0
        ? 'pending'
        : localReady
          ? 'ok'
          : 'need_load';

  const dotColor = {
    offline: 'bg-gray-400',
    syncing: 'bg-blue-500',
    pending: 'bg-amber-400',
    ok: 'bg-green-500',
    need_load: 'bg-orange-400',
  }[state];

  const tooltip = !online
    ? 'Offline — changes queue until online'
    : loadingLocal
      ? `Loading SQL → local ${progress.index}/${progress.total}: ${progress.store}`
      : syncing
        ? 'Syncing with MySQL…'
        : pending > 0
          ? `MySQL: ${pending} pending — tap refresh to push queue`
          : localReady
            ? `Local SQL ready ${lastOk ? `(${new Date(lastOk).toLocaleTimeString()})` : ''} — CRM runs on browser cache`
            : 'Load ALL SQL tables into browser (↑) — required for smooth CRM';

  // ↑ starts / reloads full SQL→local. Disabled only while busy / offline.
  // After success shows green OK — CRM runs on that local cache.
  const canClickUpload = !!getAccessToken() && online && !busy;
  const canClickDownload = !!getAccessToken() && online && !busy;

  return (
    <div className="flex items-center relative z-50">
      <button
        type="button"
        onClick={handleFlush}
        title={tooltip}
        disabled={busy}
        className="flex items-center gap-1 px-1.5 py-1.5 min-h-[44px] min-w-[44px] justify-center rounded-full hover:bg-gray-100 dark:hover:bg-dark-surface transition-colors disabled:cursor-wait touch-manipulation"
      >
        <RefreshCw
          className={`h-4 w-4 ${busy ? 'animate-spin text-blue-500' : 'text-gray-500 dark:text-gray-400'}`}
        />
        <span className="relative flex h-2 w-2">
          {(state === 'syncing' || state === 'pending' || state === 'need_load') && (
            <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-60 ${dotColor}`} />
          )}
          <span className={`relative inline-flex h-2 w-2 rounded-full ${dotColor}`} />
        </span>
        {pending > 0 && (
          <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">{pending}</span>
        )}
      </button>

      <button
        type="button"
        onClick={handlePushAllLocal}
        title="Push ALL local Dexie data → MySQL (Electron job-sheet credits → Web)"
        disabled={!canClickUpload}
        className="hidden sm:flex items-center px-1.5 py-1.5 rounded-full hover:bg-indigo-50 dark:hover:bg-indigo-900/20 transition-colors disabled:opacity-40 touch-manipulation"
      >
        <UploadCloud className="h-3.5 w-3.5 text-indigo-500" />
      </button>

      <button
        type="button"
        onClick={() => handleLoadAllLocal()}
        title={
          localReady
            ? 'Local already ready — use ↑ to reload'
            : 'Load ALL MySQL tables into browser (first time / retry)'
        }
        disabled={!canClickDownload}
        className="hidden sm:flex items-center px-1.5 py-1.5 rounded-full hover:bg-gray-100 dark:hover:bg-dark-surface transition-colors disabled:opacity-40 touch-manipulation"
      >
        <DownloadCloud
          className={`h-3.5 w-3.5 ${localReady ? 'text-gray-400 dark:text-gray-500' : 'text-orange-500'}`}
        />
      </button>

      {/* ↑ Upload = load ALL SQL tables into browser local cache */}
      <button
        type="button"
        onClick={() => handleLoadAllLocal()}
        title={
          loadingLocal
            ? `Loading ${progress.index}/${progress.total}: ${progress.store} — wait until complete`
            : localReady
              ? 'Local SQL ready (OK) — click to reload all tables'
              : 'Load ALL MySQL tables into this browser — CRM will run on local data'
        }
        disabled={!canClickUpload}
        className={`hidden sm:flex items-center gap-0.5 px-1.5 py-1.5 rounded-full transition-colors touch-manipulation ${
          loadingLocal
            ? 'opacity-60 cursor-wait'
            : localReady
              ? 'hover:bg-green-50 dark:hover:bg-green-900/20'
              : 'hover:bg-orange-50 dark:hover:bg-orange-900/20'
        } disabled:opacity-40 disabled:cursor-not-allowed`}
      >
        <UploadCloud
          className={`h-3.5 w-3.5 ${
            loadingLocal
              ? 'text-blue-500 animate-bounce'
              : localReady
                ? 'text-green-500'
                : 'text-orange-500'
          }`}
        />
        {loadingLocal && (
          <span className="text-[9px] font-bold text-blue-600 dark:text-blue-400 tabular-nums min-w-[2.2rem]">
            {progress.index}/{progress.total}
          </span>
        )}
        {!loadingLocal && localReady && (
          <span className="text-[9px] font-bold text-green-600 dark:text-green-400">OK</span>
        )}
      </button>
    </div>
  );
}
