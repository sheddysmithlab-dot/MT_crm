/**
 * Shared Developer Mode unlock (keyboard + Settings title click).
 * Ctrl+Alt+Shift+D × 3 within 3s.
 */
import { toast } from 'sonner';
import useAuthManagementStore from '@/store/authManagementStore';

export const DEV_UNLOCK_PRESSES = 3;
export const DEV_UNLOCK_WINDOW_MS = 3000;

let pressCount = 0;
let pressTimer = null;

/** Ctrl+Alt+Shift+D — prefer event.code for layout-safe matching. */
export function isDevUnlockKeyCombo(event) {
  if (!event || event.repeat) return false;
  if (event.metaKey) return false;
  const isD =
    event.code === 'KeyD' ||
    event.key === 'D' ||
    event.key === 'd' ||
    event.key === '∂'; // mac Option quirk safeguard
  if (!isD) return false;
  return Boolean(event.ctrlKey && event.altKey && event.shiftKey);
}

function clearPressTimer() {
  if (pressTimer) {
    clearTimeout(pressTimer);
    pressTimer = null;
  }
}

/**
 * One unlock attempt (key combo or title click).
 * @returns {Promise<boolean>} true when unlocked this call
 */
export async function registerDeveloperUnlockPress() {
  const state = useAuthManagementStore.getState();
  const user = state.user;
  const isOn = !!user?.preferences?.developerMode;

  if (isOn) {
    toast.message('Developer Mode already ON — Settings me toggle se band kar sakte ho');
    return false;
  }

  if (!user?.id) {
    toast.error('Pehle login karo, phir Developer Mode shortcut try karo');
    return false;
  }

  clearPressTimer();
  pressTimer = setTimeout(() => {
    pressCount = 0;
    pressTimer = null;
  }, DEV_UNLOCK_WINDOW_MS);

  pressCount += 1;
  const remaining = DEV_UNLOCK_PRESSES - pressCount;

  if (remaining > 0) {
    toast.message(
      `You are becoming a developer — ${remaining} time${remaining === 1 ? '' : 's'} left`
    );
    return false;
  }

  pressCount = 0;
  clearPressTimer();

  await state.unlockDeveloperMode();
  toast.success('You are now a developer!');
  return true;
}

export function resetDeveloperUnlockPresses() {
  pressCount = 0;
  clearPressTimer();
}
