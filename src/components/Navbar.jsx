import { useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Info,
  Menu,
  CloudOff,
  WifiOff,
  RefreshCw,
  CheckCircle2,
  UserPlus,
  Inbox,
  Mail,
  Undo2,
  Redo2,
} from 'lucide-react';
import BugReportModal from './BugReportModal';
import { useUiStore } from '@/store/appStateStore';
import { useAuthStore } from '@/store/authManagementStore';
import useDeleteHistoryStore from '@/store/deleteHistoryStore';
import ThemeToggle from './ThemeToggle';
import { isApiModeEnabled } from '@/api/client';
import { getPendingCount, flushSyncQueue, startWebSyncListeners } from '@/utils/webSyncQueue';
import { isOnline, subscribeNetworkStatus } from '@/utils/networkStatus';
import { DATA_SYNC_EVENT } from '@/utils/dataSync';
import {
  loadNotificationFeed,
  markAllNotificationsSeen,
  markNotificationSeen,
} from '@/utils/notificationFeed';
import { motion } from 'framer-motion';
import { useState, useEffect, useRef, useCallback } from 'react';
import { toast } from 'sonner';

const Navbar = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { toggleSidebar } = useUiStore();
  const { user, profile } = useAuthStore();
  const logoSrc = '/api/public/branding/header';
  const undoDelete = useDeleteHistoryStore((s) => s.undo);
  const redoDelete = useDeleteHistoryStore((s) => s.redo);
  const deleteHistory = useDeleteHistoryStore((s) => s.deleteHistory);
  const currentPosition = useDeleteHistoryStore((s) => s.currentPosition);
  const canUndo =
    currentPosition >= 0 &&
    deleteHistory.length > 0 &&
    !deleteHistory[currentPosition]?.isUndone;
  const canRedo =
    currentPosition + 1 < deleteHistory.length &&
    Boolean(deleteHistory[currentPosition + 1]?.isUndone);
  const [undoBusy, setUndoBusy] = useState(false);
  const [cacheStatus, setCacheStatus] = useState({
    enabled: false,
    pendingChanges: 0,
    isUploading: false,
  });
  const [showBellPopup, setShowBellPopup] = useState(false);
  const [showBugReport, setShowBugReport] = useState(false);
  const [syncPending, setSyncPending] = useState(0);
  const [online, setOnline] = useState(isOnline());
  const [syncing, setSyncing] = useState(false);
  const [notifItems, setNotifItems] = useState([]);
  const [notifUnread, setNotifUnread] = useState(0);
  const [notifLoading, setNotifLoading] = useState(false);
  const bellRef = useRef(null);

  const handleUndo = async () => {
    if (!canUndo || undoBusy) return;
    setUndoBusy(true);
    try {
      await undoDelete();
    } finally {
      setUndoBusy(false);
    }
  };

  const handleRedo = async () => {
    if (!canRedo || undoBusy) return;
    setUndoBusy(true);
    try {
      await redoDelete();
    } finally {
      setUndoBusy(false);
    }
  };

  const PATH_TITLES = {
    om: 'Operation & Management',
    jobs: 'Jobs',
    dashboard: 'Dashboard',
    customer: 'Customer',
    vendors: 'Vendors',
    labour: 'Employee',
    supplier: 'Supplier',
    inventory: 'Inventory',
    accounts: 'Accounts',
    summary: 'Summary',
    'daily-tasks': 'Daily Tasks',
    approvals: 'Approvals',
    settings: 'Settings',
    attendance: 'Attendance',
  };
  const rawSegment = location.pathname.split('/').filter(Boolean).pop() || 'dashboard';
  const formattedTitle =
    PATH_TITLES[rawSegment] ||
    rawSegment.charAt(0).toUpperCase() + rawSegment.slice(1).replace(/-/g, ' ');

  const refreshNotifications = useCallback(async () => {
    setNotifLoading(true);
    try {
      const { items, unreadCount } = await loadNotificationFeed({ user, profile });
      setNotifItems(items);
      setNotifUnread(unreadCount);
    } catch (err) {
      console.warn(err);
    } finally {
      setNotifLoading(false);
    }
  }, [user, profile]);

  const badgeCount = notifUnread > 0 ? notifUnread : isApiModeEnabled() ? syncPending : cacheStatus.pendingChanges || 0;

  useEffect(() => {
    const updateCacheStatus = async () => {
      if (window.cacheManager && typeof window.cacheManager.status === 'function') {
        try {
          const status = await window.cacheManager.status();
          setCacheStatus(status);
        } catch (error) {
          console.error('Failed to get cache status:', error);
        }
      }
    };
    updateCacheStatus();
    const interval = setInterval(updateCacheStatus, 10000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!isApiModeEnabled()) return undefined;
    startWebSyncListeners();
    setSyncPending(getPendingCount());
    const unsub = subscribeNetworkStatus((on) => {
      setOnline(on);
      setSyncPending(getPendingCount());
    });
    const timer = setInterval(() => setSyncPending(getPendingCount()), 3000);
    return () => {
      unsub();
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    refreshNotifications();
    const timer = setInterval(refreshNotifications, 20000);
    const onSync = (e) => {
      const entity = e?.detail?.entity;
      if (
        !entity ||
        entity === 'customers' ||
        entity === 'approval_requests' ||
        entity === 'leads'
      ) {
        refreshNotifications();
      }
    };
    window.addEventListener(DATA_SYNC_EVENT, onSync);
    return () => {
      clearInterval(timer);
      window.removeEventListener(DATA_SYNC_EVENT, onSync);
    };
  }, [refreshNotifications]);

  useEffect(() => {
    if (!showBellPopup) return undefined;
    refreshNotifications();
    const onDoc = (e) => {
      if (bellRef.current && !bellRef.current.contains(e.target)) {
        setShowBellPopup(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [showBellPopup, refreshNotifications]);

  const handleSyncNow = async () => {
    if (!online) {
      toast.error('You are offline — sync when internet returns');
      return;
    }
    setSyncing(true);
    try {
      const result = await flushSyncQueue();
      setSyncPending(getPendingCount());
      if (result?.flushed > 0) {
        toast.success(`Synced ${result.flushed} change${result.flushed === 1 ? '' : 's'}`);
      } else if ((result?.remaining || 0) > 0) {
        toast.warning(`${result.remaining} change(s) still pending`);
      } else {
        toast.success('Everything is synced');
      }
    } catch (err) {
      toast.error(err?.message || 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const openItem = (item) => {
    markNotificationSeen(item.kind, item.id);
    setNotifItems((prev) =>
      prev.map((x) => (x.id === item.id && x.kind === item.kind ? { ...x, unread: false } : x))
    );
    setNotifUnread((n) => Math.max(0, n - (item.unread ? 1 : 0)));
    setShowBellPopup(false);
    if (item.href) navigate(item.href);
  };

  const clearAll = () => {
    markAllNotificationsSeen(notifItems);
    setNotifItems((prev) => prev.map((x) => ({ ...x, unread: false })));
    setNotifUnread(0);
  };

  return (
    <header className="sticky top-0 z-30 h-14 sm:h-16 bg-white/90 dark:bg-dark-card backdrop-blur-lg border-b border-gray-200 dark:border-dark-border flex items-center justify-between px-3 sm:px-6 shrink-0">
      <div className="flex items-center flex-1 min-w-0 relative z-10">
        <button
          type="button"
          onClick={toggleSidebar}
          className="p-2 min-h-[44px] min-w-[44px] rounded-full hover:bg-gray-100 dark:hover:bg-dark-surface touch-manipulation flex items-center justify-center"
        >
          <Menu className="h-6 w-6 text-gray-600 dark:text-dark-text" />
        </button>
        <motion.div
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          key={formattedTitle}
          className="ml-2 sm:ml-4 min-w-0"
        >
          <h1 className="text-base sm:text-xl font-bold text-brand-dark dark:text-dark-text truncate">
            {formattedTitle}
          </h1>
        </motion.div>
        {/* Undo — left of header image; restores via same soft-delete revive as Audit Log */}
        <button
          type="button"
          onClick={handleUndo}
          disabled={!canUndo || undoBusy}
          className="ml-1 sm:ml-2 p-2 min-h-[44px] min-w-[44px] rounded-full hover:bg-gray-100 dark:hover:bg-dark-surface touch-manipulation flex items-center justify-center disabled:opacity-40 disabled:pointer-events-none relative z-50"
          aria-label="Undo delete"
          title={canUndo ? 'Undo last delete (Audit restore)' : 'Nothing to undo'}
        >
          <Undo2 className={`h-5 w-5 text-gray-600 dark:text-dark-text ${undoBusy ? 'animate-pulse' : ''}`} />
        </button>
      </div>

      <div
        className="hidden sm:flex items-center justify-center absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 max-w-[min(280px,36vw)] z-0 pointer-events-none select-none"
        aria-hidden="true"
      >
        <img
          src={logoSrc}
          alt=""
          className="h-10 sm:h-12 max-w-full object-contain pointer-events-none"
          draggable={false}
          onError={(e) => {
            if (e.currentTarget.dataset.fallback === '1') {
              e.currentTarget.style.display = 'none';
              return;
            }
            e.currentTarget.dataset.fallback = '1';
            e.currentTarget.src = `${import.meta.env.BASE_URL}header.png`;
          }}
        />
      </div>

      <div className="flex items-center gap-1 sm:gap-3 flex-1 justify-end relative z-50 pointer-events-auto isolate">
        {/* Redo — right of header image */}
        <button
          type="button"
          onClick={handleRedo}
          disabled={!canRedo || undoBusy}
          className="p-2 min-h-[44px] min-w-[44px] rounded-full hover:bg-gray-100 dark:hover:bg-dark-surface touch-manipulation flex items-center justify-center disabled:opacity-40 disabled:pointer-events-none"
          aria-label="Redo delete"
          title={canRedo ? 'Redo last undo' : 'Nothing to redo'}
        >
          <Redo2 className={`h-5 w-5 text-gray-600 dark:text-dark-text ${undoBusy ? 'animate-pulse' : ''}`} />
        </button>
        <ThemeToggle />
        <button
          type="button"
          onClick={() => setShowBugReport(true)}
          className="p-2 min-h-[44px] min-w-[44px] rounded-full hover:bg-gray-100 dark:hover:bg-dark-surface touch-manipulation flex items-center justify-center"
          aria-label="Report a problem"
          title="Report a problem"
        >
          <Info className="h-5 w-5 text-gray-600 dark:text-dark-text" />
        </button>
        <BugReportModal isOpen={showBugReport} onClose={() => setShowBugReport(false)} />
        <div className="relative" ref={bellRef}>
          <button
            type="button"
            onClick={() => setShowBellPopup(!showBellPopup)}
            className="p-2 min-h-[44px] min-w-[44px] rounded-full hover:bg-gray-100 dark:hover:bg-dark-surface relative touch-manipulation flex items-center justify-center"
            aria-label="Notifications"
            title="Notifications"
          >
            <Bell className="h-6 w-6 text-gray-600 dark:text-dark-text" />
            {badgeCount > 0 && (
              <span className="absolute top-1 right-1 flex items-center justify-center h-5 w-5 text-xs font-bold text-white bg-brand-red rounded-full ring-2 ring-white dark:ring-dark-card">
                {badgeCount > 99 ? '99+' : badgeCount}
              </span>
            )}
            {!online && isApiModeEnabled() && badgeCount === 0 && (
              <span className="absolute top-1 right-1 block h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-white dark:ring-dark-card" />
            )}
            {cacheStatus.isUploading && (
              <span className="absolute top-0 right-0 block h-3 w-3 rounded-full bg-blue-500 animate-pulse ring-2 ring-white dark:ring-dark-card" />
            )}
          </button>

          {showBellPopup && (
            <div className="absolute right-0 mt-2 w-[22rem] max-w-[calc(100vw-1.5rem)] bg-white dark:bg-dark-card border border-gray-200 dark:border-dark-border rounded-xl shadow-lg z-50 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-gray-700">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-dark-text">
                  Notifications
                  {notifUnread > 0 ? (
                    <span className="ml-2 text-xs font-bold text-brand-red">{notifUnread} new</span>
                  ) : null}
                </h3>
                <div className="flex items-center gap-2">
                  {notifUnread > 0 && (
                    <button
                      type="button"
                      onClick={clearAll}
                      className="text-[11px] font-semibold text-gray-500 hover:text-brand-red"
                    >
                      Mark all read
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowBellPopup(false)}
                    className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 text-lg leading-none"
                  >
                    ×
                  </button>
                </div>
              </div>

              <div className="max-h-[24rem] overflow-y-auto">
                {/* Sync status strip */}
                {isApiModeEnabled() && (
                  <div className="px-3 pt-3">
                    <div
                      className={`flex items-start gap-2 p-2.5 rounded-lg border text-left ${
                        !online
                          ? 'bg-amber-50 border-amber-200 dark:bg-amber-950/40 dark:border-amber-800'
                          : syncPending > 0
                            ? 'bg-amber-50 border-amber-200 dark:bg-amber-950/40 dark:border-amber-800'
                            : 'bg-emerald-50 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-800'
                      }`}
                    >
                      {!online ? (
                        <WifiOff className="h-4 w-4 mt-0.5 text-amber-700 dark:text-amber-300 shrink-0" />
                      ) : syncPending > 0 ? (
                        <CloudOff className="h-4 w-4 mt-0.5 text-amber-700 dark:text-amber-300 shrink-0" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 mt-0.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-gray-900 dark:text-dark-text">
                          {!online
                            ? 'Offline'
                            : syncPending > 0
                              ? `${syncPending} change${syncPending === 1 ? '' : 's'} waiting to sync`
                              : 'All changes synced'}
                        </p>
                      </div>
                      {(syncPending > 0 || !online) && (
                        <button
                          type="button"
                          onClick={handleSyncNow}
                          disabled={syncing || !online}
                          className="shrink-0 text-[11px] font-bold text-amber-800 disabled:opacity-50"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 inline ${syncing ? 'animate-spin' : ''}`} />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="p-2 space-y-1">
                  {notifLoading && notifItems.length === 0 && (
                    <p className="p-4 text-center text-xs text-gray-500">Loading…</p>
                  )}
                  {!notifLoading && notifItems.length === 0 && (
                    <div className="p-6 text-center">
                      <Mail className="h-8 w-8 mx-auto text-gray-300 mb-2" />
                      <p className="text-sm text-gray-500">No new leads or inbox messages</p>
                    </div>
                  )}
                  {notifItems.map((item) => {
                    const Icon = item.kind === 'lead' ? UserPlus : Inbox;
                    return (
                      <button
                        key={`${item.kind}-${item.id}`}
                        type="button"
                        onClick={() => openItem(item)}
                        className={`w-full flex items-start gap-2.5 px-3 py-2.5 rounded-lg text-left transition-colors ${
                          item.unread
                            ? 'bg-red-50/80 dark:bg-red-950/20 hover:bg-red-50'
                            : 'hover:bg-gray-50 dark:hover:bg-gray-800/60'
                        }`}
                      >
                        <span
                          className={`mt-0.5 h-8 w-8 rounded-full flex items-center justify-center shrink-0 ${
                            item.kind === 'lead'
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            {item.unread && (
                              <span className="h-1.5 w-1.5 rounded-full bg-brand-red shrink-0" />
                            )}
                            <span
                              className={`text-sm truncate ${
                                item.unread
                                  ? 'font-bold text-gray-900 dark:text-white'
                                  : 'font-semibold text-gray-800 dark:text-gray-100'
                              }`}
                            >
                              {item.title}
                            </span>
                          </span>
                          <span className="text-[11px] text-gray-500 block truncate mt-0.5">
                            {item.kind === 'lead' ? 'New Lead' : 'Inbox'}
                            {item.subtitle ? ` · ${item.subtitle}` : ''}
                          </span>
                          {item.when && (
                            <span className="text-[10px] text-gray-400 mt-0.5 block">{item.when}</span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex border-t border-gray-100 dark:border-gray-700">
                <button
                  type="button"
                  className="flex-1 px-3 py-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                  onClick={() => {
                    setShowBellPopup(false);
                    navigate('/customer?tab=leads');
                  }}
                >
                  All Leads
                </button>
                <button
                  type="button"
                  className="flex-1 px-3 py-2.5 text-xs font-semibold text-amber-800 hover:bg-amber-50 dark:hover:bg-amber-950/30 border-l border-gray-100 dark:border-gray-700"
                  onClick={() => {
                    setShowBellPopup(false);
                    navigate('/approvals?tab=inbox');
                  }}
                >
                  Approvals Inbox
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default Navbar;
