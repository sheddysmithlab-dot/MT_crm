import { useEffect } from 'react';
import useAppStateStore, { useThemeStore } from '@/store/appStateStore';
import useSettingsStore from '@/store/settingsStore';
import { beginDefaultPrintTheme } from '@/utils/printHelpers';

const DEFAULT_MODE = 'light';
const DEFAULT_SELECTED = 'theme2'; // Classic Default (blue sidebar + white content)
const MIGRATION_KEY = 'malwa_classic_default_theme_v1';
const REMOVED_THEMES = new Set(['theme1', 'theme4']); // Metallic + Evergreen

function resolveSelectedTheme(selectedTheme) {
  if (!selectedTheme || REMOVED_THEMES.has(selectedTheme)) return DEFAULT_SELECTED;
  return selectedTheme;
}

function applyDomTheme(theme, selectedTheme) {
  const root = window.document.documentElement;
  // Don't fight an active print/PDF capture session
  if (root.getAttribute('data-print-theme') === 'default') return;

  root.classList.remove('light', 'dark', 'theme-1', 'theme-2', 'theme-3', 'theme-4', 'theme-5');

  const safeTheme = theme && typeof theme === 'string' ? theme : DEFAULT_MODE;
  const resolvedSelected = resolveSelectedTheme(selectedTheme);
  let mode = safeTheme;
  // Black Glass is dark-only (glass + neon accents)
  if (resolvedSelected === 'theme5') {
    mode = 'dark';
  } else if (safeTheme === 'system') {
    mode = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  if (mode === 'dark' || mode === 'light') {
    root.classList.add(mode);
  } else {
    root.classList.add(DEFAULT_MODE);
  }

  const map = {
    theme2: 'theme-2',
    theme3: 'theme-3',
    theme5: 'theme-5',
  };
  root.classList.add(map[resolvedSelected] || 'theme-2');
}

/** One-time: apply classic Default Theme (theme2 + light) for existing users */
function migrateDefaultThemeOnce() {
  try {
    if (typeof window === 'undefined') return;
    if (localStorage.getItem(MIGRATION_KEY)) return;
    useAppStateStore.getState().setTheme(DEFAULT_MODE);
    useSettingsStore.getState().updateGeneralSettings({
      themeMode: DEFAULT_MODE,
      selectedTheme: DEFAULT_SELECTED,
    });
    localStorage.setItem(MIGRATION_KEY, '1');
  } catch {
    /* ignore quota / private mode */
  }
}

/** Remap removed Metallic / Evergreen → Default */
function migrateRemovedThemesOnce() {
  try {
    if (typeof window === 'undefined') return;
    const key = 'malwa_removed_themes_v1';
    const current = useSettingsStore.getState().generalSettings?.selectedTheme;
    if (REMOVED_THEMES.has(current)) {
      useSettingsStore.getState().updateGeneralSettings({ selectedTheme: DEFAULT_SELECTED });
    }
    localStorage.setItem(key, '1');
  } catch {
    /* ignore */
  }
}

export function ThemeProvider({ children }) {
  const theme = useThemeStore((state) => state.theme);
  const selectedTheme = useSettingsStore(
    (state) => state.generalSettings?.selectedTheme || DEFAULT_SELECTED
  );

  useEffect(() => {
    migrateDefaultThemeOnce();
    migrateRemovedThemesOnce();
  }, []);

  useEffect(() => {
    applyDomTheme(theme, selectedTheme);

    if (theme !== 'system') return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyDomTheme('system', selectedTheme);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme, selectedTheme]);

  // Any browser print (Ctrl+P / window.print) → white default theme, then restore
  useEffect(() => {
    let restore = null;
    const onBeforePrint = () => {
      if (restore) return;
      restore = beginDefaultPrintTheme();
    };
    const onAfterPrint = () => {
      if (typeof restore === 'function') {
        restore();
        restore = null;
      }
      applyDomTheme(theme, selectedTheme);
    };
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
      if (typeof restore === 'function') restore();
    };
  }, [theme, selectedTheme]);

  return <>{children}</>;
}
