import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sun,
  Moon,
  ChevronRight,
  ClipboardList,
  Package,
  IndianRupee,
  UserCheck,
} from 'lucide-react';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { dbOperations } from '@/lib/db';
import { useAuthStore } from '@/store/authManagementStore';
import { useThemeStore, useUiStore } from '@/store/appStateStore';
import useSettingsStore from '@/store/settingsStore';
import headCache, { JOB_FLOW_NAV_STATE } from '@/utils/headCacheManager';

const todayStr = () => new Date().toISOString().slice(0, 10);

const vehicleOf = (r) =>
  r?.vehicleNo || r?.vehicle_no || r?.vehicleNumber || r?.vehicle_number || '—';
const partyOf = (r) =>
  r?.partyName || r?.party_name || r?.ownerName || r?.owner_name || r?.customer_name || '—';

/**
 * Mobile Quick Home — mockup layout (phone only).
 * Desktop keeps existing Dashboard.
 */
const MobileHome = () => {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { toggleSidebar } = useUiStore();
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);
  const updateGeneralSettings = useSettingsStore((s) => s.updateGeneralSettings);
  const generalSettings = useSettingsStore((s) => s.generalSettings);
  const today = todayStr();

  const isDark =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const toggleDayNight = () => {
    const next = isDark ? 'light' : 'dark';
    setTheme(next);
    updateGeneralSettings({
      ...(generalSettings || {}),
      themeMode: next,
    });
  };

  const { data: inspections = [] } = useLiveQuery(() => dbOperations.getAll('inspections'), []);
  const { data: estimates = [] } = useLiveQuery(() => dbOperations.getAll('estimates'), []);
  const { data: jobsheets = [] } = useLiveQuery(() => dbOperations.getAll('jobsheets'), []);
  const { data: inventory = [] } = useLiveQuery(() => dbOperations.getAll('inventory_items'), []);
  const { data: labour = [] } = useLiveQuery(() => dbOperations.getAll('labour'), []);
  const { data: attendance = [] } = useLiveQuery(() => dbOperations.getAll('labour_attendance'), []);

  const stats = useMemo(() => {
    const openStatuses = new Set([
      'in-progress',
      'pending-confirmation',
      'approve-next-step',
      'hold',
      '',
      null,
      undefined,
    ]);
    const allJobs = [...inspections, ...estimates, ...jobsheets];
    const running = allJobs.filter((j) => openStatuses.has(j.status) && j.status !== 'complete' && j.status !== 'deal-not-done').length;
    const completed = allJobs.filter((j) => j.status === 'complete' || j.status === 'completed').length;
    const lowStock = inventory.filter((i) => {
      const cur = parseFloat(i.current_stock ?? i.stock_quantity ?? 0) || 0;
      const min = parseFloat(i.min_stock ?? 0) || 0;
      return min > 0 ? cur <= min : cur <= 0;
    }).length;

    const todayAtt = attendance.filter(
      (a) => String(a.attendance_date || a.date || '').slice(0, 10) === today
    );
    const present = todayAtt.filter((a) => a.status === 'present' || a.status === 'Present').length;
    const absent = todayAtt.filter((a) => a.status === 'absent' || a.status === 'Absent').length;
    const late = todayAtt.filter((a) => a.status === 'late' || a.status === 'Late' || a.status === 'half_day').length;

    const recent = [...inspections, ...estimates, ...jobsheets]
      .map((r) => ({
        ...r,
        _sort: new Date(r.updated_at || r.date || r.created_at || 0).getTime(),
      }))
      .sort((a, b) => b._sort - a._sort)
      .slice(0, 5);

    return { running, completed, lowStock, present, absent, late, recent, labourCount: labour.length };
  }, [inspections, estimates, jobsheets, inventory, attendance, labour, today]);

  const displayName = user?.name || user?.email || 'Team';
  const role = user?.role || 'Staff';

  const startInspection = () => {
    headCache.clearJobDrafts();
    navigate('/jobs?step=inspection');
  };

  return (
    <div className="md:hidden -mx-3 -mt-1 space-y-4 pb-4">
      {/* Sticky top strip — day/night permanently in upper-right corner */}
      <div className="sticky top-0 z-20 -mx-3 px-3 py-2 mb-1 flex items-center justify-between bg-gray-50/95 dark:bg-dark-background/95 backdrop-blur-md border-b border-gray-200/60 dark:border-dark-border/60">
        <button
          type="button"
          onClick={toggleSidebar}
          className="min-h-[44px] min-w-[44px] px-2 text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-dark-text-secondary touch-manipulation"
        >
          Menu
        </button>
        <p className="text-sm font-extrabold text-brand-dark dark:text-white">Malwa CRM</p>
        <button
          type="button"
          onClick={toggleDayNight}
          className="min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center bg-white dark:bg-dark-card border border-gray-200 dark:border-dark-border shadow-sm text-amber-500 dark:text-sky-300 active:scale-95 transition-transform touch-manipulation"
          aria-label={isDark ? 'Switch to day mode' : 'Switch to night mode'}
          title={isDark ? 'Day mode' : 'Night mode'}
        >
          {isDark ? <Sun className="h-5 w-5" strokeWidth={2.25} /> : <Moon className="h-5 w-5" strokeWidth={2.25} />}
        </button>
      </div>

      {/* Welcome card */}
      <div className="mx-1 rounded-2xl bg-gradient-to-br from-slate-800 to-slate-950 text-white p-4 flex items-center gap-3 shadow-lg">
        <div className="h-12 w-12 rounded-full bg-brand-red/90 flex items-center justify-center text-lg font-black">
          {String(displayName).charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0">
          <p className="text-xs text-slate-300">Welcome Back</p>
          <p className="font-bold truncate text-base">{displayName}</p>
          <p className="text-xs text-slate-400 truncate">{role}</p>
        </div>
      </div>

      {/* Big + New Inspection */}
      <div className="flex flex-col items-center py-2">
        <button
          type="button"
          onClick={startInspection}
          className="h-28 w-28 rounded-full bg-white dark:bg-dark-card border-4 border-red-100 dark:border-red-900 shadow-xl flex items-center justify-center active:scale-95 transition-transform touch-manipulation"
          aria-label="New Inspection"
        >
          <span className="h-16 w-16 rounded-full bg-brand-red text-white text-5xl font-light leading-none flex items-center justify-center pb-1">
            +
          </span>
        </button>
        <p className="mt-3 text-base font-extrabold text-gray-900 dark:text-white">New Inspection</p>
        <p className="text-xs text-gray-500">Start New Job</p>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 gap-2 px-1">
        <div className="rounded-2xl border border-blue-100 bg-blue-50 dark:bg-blue-950/30 dark:border-blue-900 p-3 text-center">
          <p className="text-2xl font-black text-blue-600">{stats.running}</p>
          <p className="text-[11px] font-semibold text-blue-800/80 dark:text-blue-200">Running Jobs</p>
        </div>
        <div className="rounded-2xl border border-green-100 bg-green-50 dark:bg-green-950/30 dark:border-green-900 p-3 text-center">
          <p className="text-2xl font-black text-green-600">{stats.completed}</p>
          <p className="text-[11px] font-semibold text-green-800/80 dark:text-green-200">Completed</p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/inventory')}
          className="rounded-2xl border border-orange-100 bg-orange-50 dark:bg-orange-950/30 dark:border-orange-900 p-3 text-left"
        >
          <div className="flex items-center gap-2 text-orange-700 dark:text-orange-300">
            <Package className="h-4 w-4" />
            <span className="text-[11px] font-bold uppercase">Low Stock</span>
          </div>
          <p className="mt-1 text-xl font-black text-orange-600">{stats.lowStock} Items</p>
        </button>
        <button
          type="button"
          onClick={() => navigate('/accounts')}
          className="rounded-2xl border border-red-100 bg-red-50 dark:bg-red-950/30 dark:border-red-900 p-3 text-left"
        >
          <div className="flex items-center gap-2 text-red-700 dark:text-red-300">
            <IndianRupee className="h-4 w-4" />
            <span className="text-[11px] font-bold uppercase">Payments</span>
          </div>
          <p className="mt-1 text-sm font-black text-red-600">Accounts →</p>
        </button>
      </div>

      {/* Labour attendance card */}
      <button
        type="button"
        onClick={() => navigate('/attendance')}
        className="relative z-10 mx-1 w-[calc(100%-0.5rem)] text-left rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark-card p-4 shadow-sm touch-manipulation active:scale-[0.99] transition-transform"
      >
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-brand-red" />
            <span className="font-bold text-gray-900 dark:text-white">Labour Attendance Today</span>
          </div>
          <span className="text-xs font-semibold text-brand-blue flex items-center">
            View <ChevronRight className="h-4 w-4" />
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-green-50 dark:bg-green-950/40 py-2 text-center">
            <p className="text-lg font-black text-green-600">{stats.present}</p>
            <p className="text-[10px] font-semibold text-green-700">Present</p>
          </div>
          <div className="rounded-xl bg-red-50 dark:bg-red-950/40 py-2 text-center">
            <p className="text-lg font-black text-red-600">{stats.absent}</p>
            <p className="text-[10px] font-semibold text-red-700">Absent</p>
          </div>
          <div className="rounded-xl bg-orange-50 dark:bg-orange-950/40 py-2 text-center">
            <p className="text-lg font-black text-orange-600">{stats.late}</p>
            <p className="text-[10px] font-semibold text-orange-700">Late / Half</p>
          </div>
        </div>
        {stats.labourCount === 0 && (
          <p className="mt-2 text-xs text-gray-500">No employees yet — add from Labour module.</p>
        )}
      </button>

      {/* Recent jobs */}
      <div className="mx-1">
        <div className="flex items-center justify-between mb-2 px-1">
          <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-brand-red" /> Recent Jobs
          </h3>
          <button
            type="button"
            onClick={() => navigate('/jobs?step=inspection')}
            className="text-xs font-semibold text-brand-blue"
          >
            See all
          </button>
        </div>
        <div className="space-y-2">
          {stats.recent.length === 0 && (
            <p className="text-sm text-gray-500 text-center py-6 rounded-2xl border border-dashed border-gray-300 dark:border-gray-600">
              No jobs yet — tap + to start inspection
            </p>
          )}
          {stats.recent.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                headCache.markJobFlowResume();
                navigate('/jobs?step=inspection', { state: JOB_FLOW_NAV_STATE });
              }}
              className="w-full rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark-card p-3 flex items-center justify-between text-left active:scale-[0.99]"
            >
              <div className="min-w-0">
                <p className="font-extrabold tracking-wide text-gray-900 dark:text-white truncate">
                  {vehicleOf(r)}
                </p>
                <p className="text-xs text-gray-500 truncate">{partyOf(r)}</p>
              </div>
              <span className="shrink-0 text-[10px] font-bold px-2 py-1 rounded-full bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-200">
                {r.status || 'open'}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default MobileHome;
