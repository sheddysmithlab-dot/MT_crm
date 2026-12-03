import './utils/disableLegacyCDriveSync.js'
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import { BrowserRouter, HashRouter } from 'react-router-dom'
import { ThemeProvider } from './hooks/ThemeProvider.jsx'
import ErrorOverlay from './components/ErrorOverlay'
import { LEGACY_C_DRIVE_SYNC_ENABLED } from './utils/disableLegacyCDriveSync.js'
import { initializePermissionSystem } from './utils/permissionHelpers'
import './utils/globalErrorHandler'
import './utils/errorLogger'
import './utils/captureErrorPopups'
import './utils/headCacheManager' // Head cache — single frontend data orchestrator

const isElectron = typeof window !== 'undefined' && !!window.electron?.isElectron;
const useApi =
  import.meta.env.VITE_USE_API === 'true' ||
  (import.meta.env.VITE_USE_API !== 'false');

if (isElectron) {
  import('./utils/adminSetup').catch(() => {});
}
if (isElectron && LEGACY_C_DRIVE_SYNC_ENABLED) {
  import('./utils/pathConfig')
    .then((m) => m.initPathConfig?.().catch(console.error))
    .catch(() => {});
  import('./utils/writeBehindCacheManager').catch(() => {});
}

initializePermissionSystem().catch(console.error);

if (useApi) {
  console.log('🚀 Malwa CRM — Web API mode');
} else {
  console.log('🚀 Malwa CRM — Desktop / local mode');
}

window.addEventListener('error', (e) => {
  console.error('Global error captured:', e.error || e.message, e);
});

window.addEventListener('unhandledrejection', (e) => {
  console.warn('Promise rejection (handled):', e.reason);
});

// Use HashRouter when running from file:// (Electron packaged build)
const Router = window.location.protocol === 'file:' ? HashRouter : BrowserRouter;

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Router>
      <ThemeProvider>
        <ErrorOverlay>
          <App />
        </ErrorOverlay>
      </ThemeProvider>
    </Router>
  </React.StrictMode>,
)
