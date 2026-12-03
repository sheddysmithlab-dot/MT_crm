import { useLocation, useNavigate } from 'react-router-dom';
import { Home, FileSpreadsheet, Plus, Wrench, UserRound } from 'lucide-react';
import headCache from '@/utils/headCacheManager';

/**
 * Mobile shop-floor bottom nav (mockup):
 * Home | Estimate | + Inspection | Job Sheet | Profile
 */
const MobileBottomNav = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const goInspection = () => {
    // Explicit New Inspection — wipe drafts (browser-close resume uses localStorage)
    headCache.clearJobDrafts();
    navigate('/jobs?step=inspection');
  };

  const items = [
    { key: 'home', path: '/dashboard', icon: Home, label: 'Home', match: (p) => p.startsWith('/dashboard') },
    {
      key: 'estimate',
      path: '/jobs?step=estimate',
      icon: FileSpreadsheet,
      label: 'Estimate',
      match: (p, search) => p.startsWith('/jobs') && new URLSearchParams(search).get('step') === 'estimate',
    },
    { key: 'plus', center: true },
    {
      key: 'jobsheet',
      path: '/jobs?step=jobsheet',
      icon: Wrench,
      label: 'Job Sheet',
      match: (p, search) => p.startsWith('/jobs') && new URLSearchParams(search).get('step') === 'jobsheet',
    },
    {
      key: 'profile',
      path: '/settings?tab=myprofile',
      icon: UserRound,
      label: 'Profile',
      match: (p, search) =>
        p.startsWith('/settings') &&
        (!new URLSearchParams(search).get('tab') ||
          new URLSearchParams(search).get('tab') === 'myprofile'),
    },
  ];

  return (
    <nav
      className="md:hidden fixed bottom-0 left-0 right-0 z-50 border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-dark-card shadow-[0_-6px_24px_rgba(0,0,0,0.1)] isolate"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      aria-label="Mobile navigation"
    >
      <div className="flex items-end justify-around h-[3.85rem] px-1">
        {items.map((item) => {
          if (item.center) {
            const onJobsInspect =
              location.pathname.startsWith('/jobs') &&
              (new URLSearchParams(location.search).get('step') === 'inspection' ||
                !new URLSearchParams(location.search).get('step'));
            return (
              <div
                key="plus"
                className="relative flex flex-col items-center justify-center flex-1 -mt-6 min-h-[48px] pointer-events-none"
              >
                <button
                  type="button"
                  onClick={goInspection}
                  className={`pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full shadow-lg ring-4 transition-transform active:scale-95 touch-manipulation ${
                    onJobsInspect
                      ? 'bg-brand-red text-white ring-red-100 dark:ring-red-900/50'
                      : 'bg-brand-red text-white ring-red-50 dark:ring-red-950/40'
                  }`}
                  aria-label="New Inspection"
                >
                  <Plus className="h-8 w-8" strokeWidth={2.5} />
                </button>
                <span className="mt-0.5 text-[10px] font-bold text-brand-red pointer-events-none">Inspect</span>
              </div>
            );
          }

          const active = item.match(location.pathname, location.search);
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => navigate(item.path)}
              className={`flex flex-col items-center justify-center flex-1 h-full min-h-[44px] gap-0.5 touch-manipulation ${
                active ? 'text-brand-red' : 'text-gray-500 dark:text-gray-400'
              }`}
              aria-current={active ? 'page' : undefined}
            >
              <Icon className="h-5 w-5" />
              <span className="text-[10px] font-semibold">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default MobileBottomNav;
