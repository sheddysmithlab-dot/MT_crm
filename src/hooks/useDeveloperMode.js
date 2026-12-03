import useAuthManagementStore from '@/store/authManagementStore';

/** True when user.preferences.developerMode is on (Settings / unlock shortcut). */
export default function useDeveloperMode() {
  return useAuthManagementStore((s) => !!s.user?.preferences?.developerMode);
}
