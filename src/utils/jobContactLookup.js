import { dbOperations } from '@/lib/db';

const norm = (v) => String(v || '').trim().toLowerCase();
const plate = (v) => norm(v).replace(/[^a-z0-9]/g, '');
const phoneOf = (r) => String(r?.contact_no || r?.contactNo || r?.phone || r?.customer_phone || '').replace(/\D/g, '').slice(-10);

/**
 * jobsContext often reaches Job Sheet / Labour Bill without a phone (Estimate never carries it),
 * so recover it from the saved job records, newest first, then from the customer master.
 */
export const lookupJobContactNo = async ({ vehicleNo, partyName } = {}) => {
  const vn = plate(vehicleNo);
  const pn = norm(partyName);
  if (!vn && !pn) return '';

  const sameJob = (r) => {
    const rv = plate(r.vehicle_no || r.vehicleNo);
    const rp = norm(r.party_name || r.partyName || r.customer_name);
    if (vn) return rv === vn && (!pn || !rp || rp === pn);
    return rp === pn;
  };
  const newestFirst = (a, b) => new Date(b.created_at || b.date || 0) - new Date(a.created_at || a.date || 0);

  for (const store of ['jobsheets', 'inspections', 'estimates', 'sell_challans']) {
    try {
      const rows = (await dbOperations.getAll(store)) || [];
      const hit = rows.filter(sameJob).sort(newestFirst).find((r) => phoneOf(r).length === 10);
      if (hit) return phoneOf(hit);
    } catch {
      /* try the next source */
    }
  }

  try {
    const customers = (await dbOperations.getAll('customers')) || [];
    const byName = pn ? customers.filter((c) => norm(c.name) === pn) : [];
    const byVehicle = vn
      ? customers.filter((c) => (Array.isArray(c.vehicles) ? c.vehicles : []).some((v) => plate(v) === vn))
      : [];
    const hit = [...byName, ...byVehicle].find((c) => phoneOf(c).length === 10);
    return hit ? phoneOf(hit) : '';
  } catch {
    return '';
  }
};
