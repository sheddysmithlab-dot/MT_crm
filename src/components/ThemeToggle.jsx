import { Sun, Moon, Monitor, Sparkles } from 'lucide-react';
import { useThemeStore } from '@/store/appStateStore';
import useSettingsStore from '@/store/settingsStore';
import { motion } from 'framer-motion';

const ThemeToggle = () => {
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);
  const updateGeneralSettings = useSettingsStore((s) => s.updateGeneralSettings);
  const generalSettings = useSettingsStore((s) => s.generalSettings);
  const selectedTheme = generalSettings?.selectedTheme || 'theme2';

  const applyTheme = (themeName) => {
    setTheme(themeName);
    updateGeneralSettings({
      ...(generalSettings || {}),
      themeMode: themeName,
      // Leaving Black Glass when switching light/system
      ...(themeName === 'light' || themeName === 'system'
        ? { selectedTheme: selectedTheme === 'theme5' ? 'theme2' : selectedTheme }
        : {}),
    });
  };

  const applyBlackGlass = () => {
    setTheme('dark');
    updateGeneralSettings({
      ...(generalSettings || {}),
      themeMode: 'dark',
      selectedTheme: 'theme5',
    });
  };

  const isBlackGlass = selectedTheme === 'theme5';

  return (
    <div
      className="relative z-50 flex items-center space-x-1 p-1 rounded-full bg-gray-200/50 dark:bg-dark-surface border dark:border-dark-border pointer-events-auto"
      data-theme-toggle
    >
      <ToggleButton themeName="light" currentTheme={theme} setTheme={applyTheme} Icon={Sun} />
      <ToggleButton themeName="dark" currentTheme={theme} setTheme={applyTheme} Icon={Moon} />
      <ToggleButton themeName="system" currentTheme={theme} setTheme={applyTheme} Icon={Monitor} />
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (isBlackGlass) {
            updateGeneralSettings({
              ...(generalSettings || {}),
              selectedTheme: 'theme2',
              themeMode: theme === 'dark' ? 'dark' : 'light',
            });
          } else {
            applyBlackGlass();
          }
        }}
        className="relative z-10 p-1.5 rounded-full touch-manipulation"
        aria-label={isBlackGlass ? 'Exit Black Glass theme' : 'Switch to Black Glass'}
        aria-pressed={isBlackGlass}
        title="Black Glass — Super Intelligence"
      >
        {isBlackGlass && (
          <span
            className="absolute inset-0 rounded-full pointer-events-none"
            style={{
              background: 'linear-gradient(135deg, rgba(250,204,21,0.35), rgba(56,189,248,0.28))',
              boxShadow: '0 0 14px rgba(250,204,21,0.45)',
            }}
          />
        )}
        <Sparkles
          className={`h-5 w-5 relative z-10 pointer-events-none transition-colors ${
            isBlackGlass ? 'text-yellow-300' : 'text-gray-700 dark:text-dark-text-secondary'
          }`}
        />
      </button>
    </div>
  );
};

const ToggleButton = ({ themeName, currentTheme, setTheme, Icon }) => {
  const isActive = themeName === currentTheme;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setTheme(themeName);
      }}
      className="relative z-10 p-1.5 rounded-full touch-manipulation"
      aria-label={`Switch to ${themeName} theme`}
      aria-pressed={isActive}
    >
      {isActive && (
        <motion.div
          layoutId="theme-active-indicator"
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.8, opacity: 0 }}
          className="absolute inset-0 bg-white dark:bg-dark-card rounded-full shadow-sm border dark:border-dark-border pointer-events-none"
          transition={{
            type: 'spring',
            stiffness: 300,
            damping: 25,
            duration: 0.3,
          }}
        />
      )}
      <Icon
        className={`h-5 w-5 relative z-10 pointer-events-none transition-colors ${
          isActive ? 'text-brand-red' : 'text-gray-700 dark:text-dark-text-secondary'
        }`}
      />
    </button>
  );
};

export default ThemeToggle;
