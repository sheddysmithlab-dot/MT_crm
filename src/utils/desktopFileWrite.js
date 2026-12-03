import { LEGACY_C_DRIVE_SYNC_ENABLED } from '@/utils/disableLegacyCDriveSync';

/**
 * Legacy desktop JSON file writes. C:/malwa-crm pull/push is off.
 */
export async function writeDesktopJson() {
  if (!LEGACY_C_DRIVE_SYNC_ENABLED) {
    return { skipped: true, reason: 'legacy-c-drive-sync-disabled' };
  }
  return { skipped: true, reason: 'legacy-c-drive-sync-disabled' };
}
