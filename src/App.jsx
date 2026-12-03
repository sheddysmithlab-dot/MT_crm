import { Routes, Route, Navigate } from 'react-router-dom';
import { useEffect, useState, lazy, Suspense } from 'react';
import { Toaster, toast } from 'sonner';

// Expose toast to window for Electron IPC
if (typeof window !== 'undefined') {
  window.toast = toast;
}

// Eager: shell + auth (needed on every visit)
import Login from '@/pages/Login';
import Layout from '@/components/Layout';
import AppInitializer from '@/components/AppInitializer';
import ErrorOverlay from '@/components/ErrorOverlay';
import ProtectedRoute from '@/components/ProtectedRoute';
import PageAccessGuard from '@/components/PageAccessGuard';
import { useAuthStore, usePermissionStore } from '@/store/authManagementStore';
import { initDB, dbOperations } from '@/lib/db';
import { healNumericFields } from '@/utils/healNumericFields';
import { initPathConfig } from '@/utils/pathConfig';
import debugUserPermissions from '@/utils/debugPermissions';
import { isApiModeEnabled } from '@/api/client';
import { LEGACY_C_DRIVE_SYNC_ENABLED } from '@/utils/disableLegacyCDriveSync';
import { startWebSyncListeners, flushSyncQueue } from '@/utils/webSyncQueue';
import { authService } from '@/lib/auth';
import useMultiplierStore from '@/store/multiplierStore';
import unifiedSyncManager from '@/utils/unifiedSyncManager';
import { desktopSyncHandler } from '@/utils/desktopSyncHandler';
import { backendMigrationManager } from '@/utils/backendMigrationManager';
import headCache from '@/utils/headCacheManager';

/** StrictMode-safe: only one DB boot per page load */
let appDbBootStarted = false;

function RouteFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center p-8">
      <div className="text-center">
        <div className="mx-auto mb-3 h-10 w-10 animate-spin rounded-full border-b-2 border-brand-red" />
        <p className="text-sm text-gray-500 dark:text-gray-400">Loading…</p>
      </div>
    </div>
  );
}

function LazyPage({ children }) {
  return <Suspense fallback={<RouteFallback />}>{children}</Suspense>;
}

/** After deploy, stale tabs can request old/missing hashed chunks — reload once. */
function lazyWithRetry(factory) {
  return lazy(async () => {
    try {
      return await factory();
    } catch (err) {
      const msg = String(err?.message || err || '');
      const isChunkFail =
        /Failed to fetch dynamically imported module|Loading chunk|Importing a module script failed|error loading dynamically imported module/i.test(
          msg
        );
      if (isChunkFail && typeof sessionStorage !== 'undefined') {
        const key = 'malwa_chunk_reload_v1';
        if (!sessionStorage.getItem(key)) {
          sessionStorage.setItem(key, '1');
          window.location.reload();
          return { default: () => null };
        }
        sessionStorage.removeItem(key);
      }
      throw err;
    }
  });
}

// Lazy: heavy CRM pages — loaded on navigation only
const Dashboard = lazyWithRetry(() => import('@/pages/Dashboard'));
const Jobs = lazyWithRetry(() => import('@/pages/Jobs'));
const OperationManagement = lazyWithRetry(() => import('@/pages/OperationManagement'));
const Customer = lazyWithRetry(() => import('@/pages/Customer'));
const Vendors = lazyWithRetry(() => import('@/pages/Vendors'));
const Labour = lazyWithRetry(() => import('@/pages/Labour'));
const Supplier = lazyWithRetry(() => import('@/pages/Supplier'));
const Inventory = lazyWithRetry(() => import('@/pages/Inventory'));
const Accounts = lazyWithRetry(() => import('@/pages/Accounts'));
const Summary = lazyWithRetry(() => import('@/pages/Summary'));
const DailyTasks = lazyWithRetry(() => import('@/pages/DailyTasks'));
const Approvals = lazyWithRetry(() => import('@/pages/Approvals'));
const Settings = lazyWithRetry(() => import('@/pages/Settings'));
const MobileAttendance = lazyWithRetry(() => import('@/pages/mobile/MobileAttendance'));
const CashReceipt = lazyWithRetry(() => import('./pages/accounts/CashReceipt'));

// Expose debugging utilities globally
if (typeof window !== 'undefined') {
  window.debugUserPermissions = debugUserPermissions;
  window.dbOperations = dbOperations;
}

function App() {
  const { isAuthenticated, user, initialize: initializeAuth } = useAuthStore();
  const { loadPermissions, initialized: permissionsInitialized } = usePermissionStore();
  const [dbReady, setDbReady] = useState(false);
  const [dbInitialized, setDbInitialized] = useState(false);

  // Validate persisted API session (token + /auth/me) after DB is ready
  useEffect(() => {
    if (!dbReady) return;
    initializeAuth?.().catch((e) => console.warn('[AUTH] initialize failed', e));
  }, [dbReady, initializeAuth]);

  // Load permissions when user is authenticated (except Super Admin who has god-mode access)
  useEffect(() => {
    if (isAuthenticated && user?.id && dbReady && !permissionsInitialized) {
      // Skip permission loading for Super Admin - they have god-mode access
      if (
        user.id === 'super-admin-sheddy-smith' ||
        user.id === 'local-dev-bypass-admin' ||
        user.email === 'Shahidmultaniii' ||
        user.email === 'admin@malwatrolley.com' ||
        user.role === 'Super Admin'
      ) {
        console.log('👑 Super Admin detected - God mode access granted');
        return;
      }
      
      console.log('🔐 Loading user permissions...');
      loadPermissions(user.id);
    }
  }, [isAuthenticated, user, dbReady, permissionsInitialized, loadPermissions]);

  // Initialize database on app startup (before authentication)
  useEffect(() => {
    if (dbInitialized || appDbBootStarted) return;
    appDbBootStarted = true;
    
    const initializeDatabase = async () => {
      try {
        console.log('🔄 Initializing Database System...');
        
        // Initialize path configuration first (desktop only)
        if (LEGACY_C_DRIVE_SYNC_ENABLED && !isApiModeEnabled()) {
          await initPathConfig();
          console.log('✅ Path configuration initialized');
        }
        
        // Log database configuration if available
        if (LEGACY_C_DRIVE_SYNC_ENABLED && !isApiModeEnabled() && window.electron?.getDbConfig) {
          const config = await window.electron.getDbConfig();
          console.log('📁 Database Configuration:', config);
          
          // Initialize directory structure based on IndexedDB mapping
          if (window.electron?.initDbStructure) {
            console.log('🏗️ Initializing directory structure...');
            const structResult = await window.electron.initDbStructure();
            if (structResult.success) {
              console.log('✅ Directory structure initialized:', structResult.message);
            } else {
              console.error('❌ Failed to initialize directory structure:', structResult.error);
            }
          }
        }
        
        setDbInitialized(true);
        
        await initDB();
        console.log('✅ IndexedDB initialized successfully');

        // One-time repair: coerce any string-typed numeric columns (legacy data
        // pulled from MySQL as strings) back to numbers, so `value.toFixed()`
        // across the UI never crashes. Runs before routes render (during the
        // loading screen) and is a no-op after the first successful pass.
        await healNumericFields();

        const apiMode = isApiModeEnabled();
        if (apiMode) {
          console.log('🌐 Web API mode (Option B) — MySQL via FastAPI; browser queue for offline');
          startWebSyncListeners();
        }
        
        // Desktop-only: file sync + Windows install (skipped in web API mode)
        if (LEGACY_C_DRIVE_SYNC_ENABLED && !apiMode && window.electron && window.electron.fs) {
          console.log('🔄 Initializing Enhanced Database Sync Manager with Windows Installation...');
          
          const initResult = await unifiedSyncManager.initialize();
          
          if (initResult.success) {
            console.log('✅ Enhanced Database Sync Manager initialized');
            if (initResult.warnings && initResult.warnings.length > 0) {
              console.log('⚠️ Initialization warnings:', initResult.warnings);
            }
          } else {
            console.error('❌ Database Sync Manager initialization failed:', initResult.error);
          }
          
          console.log('📁 Using standardized file structure: C:/malwa-crm/data-base');
          
          // Initialize backend migration and desktop features
          console.log('🔄 Initializing backend migration...');
          const migrationResult = await backendMigrationManager.initialize();
          
          if (migrationResult.success) {
            console.log('✅ Backend migration completed successfully');
          } else {
            console.warn('⚠️ Backend migration completed with warnings:', migrationResult.error);
          }
        }
        
        // Admin setup is handled by adminSetup.js auto-initialization
        // Check existing users for logging purposes
        try {
          const users = await dbOperations.getAll('users');
          if (!users || users.length === 0) {
            console.log('🔄 Admin auto-initialization will handle user creation...');
          } else {
            console.log(`✅ Found ${users.length} existing user(s) in database`);
          }
        } catch (userErr) {
          console.warn('User count check skipped:', userErr);
        }
        
        setDbReady(true);
      } catch (error) {
        appDbBootStarted = false; // allow retry
        console.error('❌ Failed to initialize database:', error);
        setDbInitialized(false); // Allow retry
        
        // Enhanced error reporting
        const errorDetails = {
          message: error.message,
          stack: error.stack,
          timestamp: new Date().toISOString(),
          userAgent: navigator.userAgent
        };
        
        console.error('📊 Database Error Details:', errorDetails);
        
        toast.error(`Database initialization failed: ${error.message}`, {
          description: 'Please refresh the page or clear browser data',
          duration: 10000,
          action: {
            label: 'Clear Data & Retry',
            onClick: () => {
              localStorage.clear();
              sessionStorage.clear();
              location.reload();
            }
          }
        });
      }
    };

    initializeDatabase();
  }, [dbInitialized]);

  // Handle session persistence - prevent logout on page reload
  useEffect(() => {
    // Mark that the app was properly loaded (not refreshed)
    const appLoadTime = Date.now();
    window.appLoadTime = appLoadTime;
    
    // Set a flag in sessionStorage to track if this is a reload
    const isReload = sessionStorage.getItem('malwa_app_reload');
    if (!isReload) {
      sessionStorage.setItem('malwa_app_reload', 'true');
    }

    // Flush pending MySQL queue + soft writes before tab close / crash-ish hide
    const flushPersist = () => {
      try {
        headCache.markJobFlowResume();
      } catch {
        /* ignore */
      }
      try {
        // keepalive-friendly: fire and forget; queue already in localStorage
        flushSyncQueue().catch(() => {});
        headCache.flushBackgroundWrites({ timeoutMs: 2000 }).catch(() => {});
      } catch {
        /* ignore */
      }
    };

    const handlePageHide = () => {
      flushPersist();
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') flushPersist();
    };

    const handleBeforeUnload = () => {
      flushPersist();
      // Persist middleware / drafts already in localStorage — no logout here
      void (Date.now() - appLoadTime);
    };

    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('beforeunload', handleBeforeUnload);
    
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  useEffect(() => {
    const initLocalDatabase = async () => {
      if (!dbReady) return;
      
      try {        
        // Enhanced unified sync manager already initialized in main database setup
        console.log('✅ Database system ready (web API / IndexedDB cache)');
        
      } catch (error) {
        console.error('Failed to initialize enhanced database:', error);
      }
    };

    if (isAuthenticated && dbReady) {
      initLocalDatabase();
    }

    return () => {
      // Cleanup unified sync manager on unmount
      try {
        if (isAuthenticated && unifiedSyncManager && typeof unifiedSyncManager.cleanup === 'function') {
          unifiedSyncManager.cleanup();
        }
        
        // Additional cleanup for database sync manager
        if (window.electron && window.electron.fs && unifiedSyncManager && typeof unifiedSyncManager.cleanup === 'function') {
          unifiedSyncManager.cleanup();
        }
      } catch (error) {
        console.warn('⚠️ Cleanup error (non-critical):', error);
      }
    };
  }, [isAuthenticated, dbReady]);

  // Show loading while database initializes
  if (!dbReady) {
    return (
      <div className="min-h-screen bg-gray-100 dark:bg-dark-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand-red mx-auto mb-4"></div>
          <p className="text-gray-600 dark:text-gray-400">
            Initializing application...
          </p>
        </div>
      </div>
    );
  }

  return (
    <ErrorOverlay>
      <AppInitializer>
        <Toaster position="top-right" richColors closeButton />
        <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          path="/*"
          element={
            <ProtectedRoute>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route path="dashboard" element={
            <LazyPage>
              <PageAccessGuard pageKey="dashboard">
                <Dashboard />
              </PageAccessGuard>
            </LazyPage>
          } />
          <Route path="jobs" element={
            <LazyPage>
              <PageAccessGuard pageKey="jobs">
                <Jobs />
              </PageAccessGuard>
            </LazyPage>
          } />
          <Route path="om" element={
            <LazyPage>
              <PageAccessGuard pageKey="om">
                <OperationManagement />
              </PageAccessGuard>
            </LazyPage>
          } />
          <Route path="customer" element={
            <LazyPage>
              <PageAccessGuard pageKey="customer">
                <Customer />
              </PageAccessGuard>
            </LazyPage>
          } />
          <Route path="vendors" element={
            <LazyPage>
              <PageAccessGuard pageKey="vendors">
                <Vendors />
              </PageAccessGuard>
            </LazyPage>
          } />
          <Route path="labour" element={
            <LazyPage>
              <PageAccessGuard pageKey="labour">
                <Labour />
              </PageAccessGuard>
            </LazyPage>
          } />
          <Route path="attendance" element={
            <LazyPage>
              <MobileAttendance />
            </LazyPage>
          } />
          <Route path="supplier" element={
            <LazyPage>
              <PageAccessGuard pageKey="supplier">
                <Supplier />
              </PageAccessGuard>
            </LazyPage>
          } />
          <Route path="inventory" element={
            <LazyPage>
              <PageAccessGuard pageKey="inventory">
                <Inventory />
              </PageAccessGuard>
            </LazyPage>
          } />
          <Route path="accounts" element={
            <LazyPage>
              <PageAccessGuard pageKey="accounts">
                <Accounts />
              </PageAccessGuard>
            </LazyPage>
          } />
          <Route path="summary" element={
            <LazyPage>
              <PageAccessGuard pageKey="summary">
                <Summary />
              </PageAccessGuard>
            </LazyPage>
          } />
          <Route path="daily-tasks" element={
            <LazyPage>
              <PageAccessGuard pageKey="dailyTasks">
                <DailyTasks />
              </PageAccessGuard>
            </LazyPage>
          } />
          <Route path="approvals" element={
            <LazyPage>
              <PageAccessGuard pageKey="approvals">
                <Approvals />
              </PageAccessGuard>
            </LazyPage>
          } />
          <Route path="CashReceipt" element={
            <LazyPage>
              <PageAccessGuard pageKey="accounts" subPageKey="cashReceipt">
                <CashReceipt />
              </PageAccessGuard>
            </LazyPage>
          } />

          <Route path="settings" element={
            <LazyPage>
              <PageAccessGuard pageKey="settings">
                <Settings />
              </PageAccessGuard>
            </LazyPage>
          } />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Route>
         <Route path="/" element={<Navigate to={isAuthenticated ? "/dashboard" : "/login"} />} />
        </Routes>
      </AppInitializer>
      
      {/* Sync pending moved to Navbar bell icon */}

      {/* Direct MySQL via FastAPI — old Shift+Alt+D BackendSettingsModal removed */}
    </ErrorOverlay>
  );
}

export default App;
