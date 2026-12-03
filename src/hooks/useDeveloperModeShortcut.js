import { useEffect } from 'react';
import {
  isDevUnlockKeyCombo,
  registerDeveloperUnlockPress,
  resetDeveloperUnlockPresses,
} from '@/utils/developerModeUnlock';

/**
 * Global Developer Mode shortcut (works on any page after login).
 * Combo: Ctrl + Alt + Shift + D (press 3× within 3 seconds).
 */
export default function useDeveloperModeShortcut(enabled = true) {
  useEffect(() => {
    if (!enabled) return undefined;

    const onKeyDown = (event) => {
      if (!isDevUnlockKeyCombo(event)) return;

      event.preventDefault();
      event.stopPropagation();
      if (typeof event.stopImmediatePropagation === 'function') {
        event.stopImmediatePropagation();
      }

      void registerDeveloperUnlockPress();
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      resetDeveloperUnlockPresses();
    };
  }, [enabled]);
}
