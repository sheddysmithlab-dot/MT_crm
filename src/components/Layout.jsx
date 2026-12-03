import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import Navbar from './Navbar';
import MobileBottomNav from './MobileBottomNav';
import { useUiStore } from '@/store/appStateStore';
import useSettingsStore from '@/store/settingsStore';
import useDeveloperModeShortcut from '@/hooks/useDeveloperModeShortcut';
import { useAuthStore } from '@/store/authManagementStore';

/**
 * App chrome layout:
 * - Header (Navbar) + Footer (MobileBottomNav) always 1× — never CSS-zoomed
 * - Only page body may use FitZoomPane for wide docs (estimate/bill tables)
 */
const Layout = () => {
  const location = useLocation();
  const { isSidebarOpen, setSidebarOpen } = useUiStore();
  const selectedTheme = useSettingsStore((s) => s.generalSettings?.selectedTheme || 'theme2');
  const isBlackGlass = selectedTheme === 'theme5';
  const isJobs = location.pathname.startsWith('/jobs');
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  // Global: Ctrl+Alt+Shift+D × 3 — works on any page (not only Settings)
  useDeveloperModeShortcut(!!isAuthenticated);

  useEffect(() => {
    document.querySelector('main')?.scrollTo(0, 0);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const apply = () => {
      if (mq.matches) setSidebarOpen(false);
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [setSidebarOpen]);

  return (
    <div className="flex h-screen bg-gray-50 dark:bg-dark-background font-sans overflow-hidden">
      <Sidebar />
      {isSidebarOpen && (
        <button
          type="button"
          aria-label="Close menu"
          className="md:hidden fixed inset-0 z-30 bg-black/40 backdrop-blur-[1px]"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div
        className={`flex-1 flex flex-col min-h-0 min-w-0 overflow-hidden transition-all duration-300 ${
          isSidebarOpen ? (isBlackGlass ? 'md:ml-[17rem]' : 'md:ml-64') : 'ml-0'
        }`}
      >
        <Navbar />

        <main
          className={`mobile-page-body flex-1 overflow-x-hidden overflow-y-auto bg-gray-50 dark:bg-dark-background
            px-3 py-3 sm:p-6 lg:p-8
            pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] md:pb-8
            ${isJobs ? 'jobs-mobile-shell' : ''}`}
        >
          <Outlet />
        </main>
      </div>

      <MobileBottomNav />
    </div>
  );
};

export default Layout;
