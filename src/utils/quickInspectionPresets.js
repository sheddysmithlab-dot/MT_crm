import { dbOperations } from '@/lib/db';
import { broadcastDataChange } from '@/utils/dataSync';

/** Saved Quick Inspection templates in rate_list_memory (synced like tyre work). */
export const QUICK_INSPECTION_LIST_NAME = 'quick_inspection_preset';

function newId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `qi_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function isPreset(row) {
  return row && String(row.list_name || '') === QUICK_INSPECTION_LIST_NAME;
}

/** @returns {Promise<object[]>} */
export async function listQuickInspectionPresets() {
  const all = await dbOperations.getAll('rate_list_memory').catch(() => []);
  return (all || [])
    .filter(isPreset)
    .map((row) => {
      const items = typeof row.items === 'string' ? JSON.parse(row.items || '[]') : (row.items || []);
      return {
        id: row.id,
        name: row.material_name || row.name || 'Untitled',
        category: row.category || '',
        wheeler: row.wheeler || '',
        vehicleNo: row.vehicle_no || row.vehicleNo || '',
        ownerName: row.owner_name || row.party_name || '',
        contactNo: row.phone || row.contact_no || '',
        address: row.address || '',
        gstNumber: row.gstin || row.gst_number || '',
        items: Array.isArray(items) ? items : [],
        updated_at: row.updated_at || row.created_at || '',
      };
    })
    .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
}

/**
 * Create or update a Quick Inspection preset.
 * @param {object} data
 * @param {string} [data.id]
 */
export async function saveQuickInspectionPreset(data) {
  const id = data.id || newId();
  const payload = {
    id,
    list_name: QUICK_INSPECTION_LIST_NAME,
    material_name: String(data.name || 'Quick Inspection').trim() || 'Quick Inspection',
    category: data.category || '',
    wheeler: data.wheeler || '',
    vehicle_no: data.vehicleNo || '',
    owner_name: data.ownerName || '',
    party_name: data.ownerName || '',
    phone: data.contactNo || '',
    contact_no: data.contactNo || '',
    address: data.address || '',
    gstin: data.gstNumber || '',
    gst_number: data.gstNumber || '',
    items: Array.isArray(data.items) ? data.items : [],
    updated_at: new Date().toISOString(),
  };

  const existing = data.id
    ? await dbOperations.getById('rate_list_memory', data.id).catch(() => null)
    : null;

  if (existing) {
    await dbOperations.update('rate_list_memory', id, payload);
    broadcastDataChange('rate_list_memory', 'update', { id });
  } else {
    await dbOperations.insert('rate_list_memory', {
      ...payload,
      created_at: new Date().toISOString(),
    });
    broadcastDataChange('rate_list_memory', 'add', { id });
  }
  return id;
}

export async function deleteQuickInspectionPreset(id) {
  if (!id) return;
  await dbOperations.delete('rate_list_memory', id);
  broadcastDataChange('rate_list_memory', 'delete', { id });
}
