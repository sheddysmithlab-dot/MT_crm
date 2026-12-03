/**
 * Per-party calendar-month account freeze.
 * One live row in account_period_locks = that vendor/labour/customer/supplier
 * month is read-only across every write flow (ledger, voucher, cash receipt, attendance).
 */
import { dbOperations } from '@/lib/db';
import useAuthManagementStore from '@/store/authManagementStore';

export class AccountPeriodLockedError extends Error {
  constructor(message, extra = {}) {
    super(message);
    this.name = 'AccountPeriodLockedError';
    this.status = 423;
    this.period = extra.period || '';
    this.partyType = extra.partyType || '';
  }
}

const WRITE_MAP = {
  vendor_ledger_entries: { type: 'vendor', id: ['vendor_id', 'vendorId'], date: ['entry_date', 'date'] },
  labour_ledger_entries: { type: 'labour', id: ['labour_id', 'labourId'], date: ['entry_date', 'date'] },
  labour_attendance: { type: 'labour', id: ['labour_id', 'labourId'], date: ['attendance_date', 'date'] },
  weekly_balances: { type: 'labour', id: ['labour_id', 'labourId'], date: ['week_start', 'start_date', 'weekStart'] },
  customer_ledger_entries: { type: 'customer', id: ['customer_id', 'customerId'], date: ['entry_date', 'date'] },
  cash_receipts: { type: 'customer', id: ['customer_id', 'customerId'], date: ['receipt_date', 'date'] },
  supplier_ledger_entries: { type: 'supplier', id: ['supplier_id', 'supplierId'], date: ['entry_date', 'date'] },
};

const VOUCHER_TYPES = new Set(['vendor', 'labour', 'supplier']);

let cache = null;
let cacheAt = 0;
const TTL_MS = 12_000;

export const periodOf = (value) => String(value || '').slice(0, 7);

export const monthLabel = (period) => {
  const p = periodOf(period);
  if (!/^\d{4}-\d{2}$/.test(p)) return p || 'this month';
  const [y, m] = p.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
};

export const lockRecordId = (partyType, partyId, period) =>
  `apl_${String(partyType || '').toLowerCase()}_${String(partyId || '')}_${periodOf(period)}`;

/** Normalize permissions that may arrive as array or JSON string. */
function normalizePermissionCodes(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (!s) return [];
    try {
      const parsed = JSON.parse(s);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      /* ignore */
    }
    return s.split(',').map((x) => x.trim()).filter(Boolean);
  }
  return [];
}

/** True if profile/user carries DATA_LOCK_LOCKUNLOCK (or god *). */
function hasDataLockPermissionCode(codes) {
  const list = normalizePermissionCodes(codes);
  if (list.length === 0) return false;
  if (list.includes('*')) return true;
  const normalized = list.map((c) => String(c || '').toUpperCase());
  return (
    normalized.includes('DATA_LOCK_LOCKUNLOCK') ||
    normalized.includes('DATA_LOCK_ACCESS') ||
    normalized.includes('DATA_LOCK_VIEW')
  );
}

/**
 * Who may lock/unlock party account months.
 * 1) Director / Super Admin — always
 * 2) Explicit Manage Permissions grant: Data Lock → Lock / Unlock
 * 3) Admin — backward-compatible fallback until roles are re-Applied
 */
export function canManageAccountLocks() {
  try {
    const state = useAuthManagementStore.getState();
    const profile = state.profile || {};
    const user = state.user || {};
    const role = String(profile.role || user.role || '').trim().toLowerCase();
    if (role === 'director' || role === 'super admin') return true;
    if (
      user.id === 'super-admin-sheddy-001' ||
      user.email === 'admin@malwatrolley.com' ||
      user.email === 'malwatrolley@gmail.com'
    ) {
      return true;
    }
    const codes = profile.permissions || user.permissions || [];
    if (hasDataLockPermissionCode(codes)) return true;
    // pageAccess from synced visibility
    const pa = profile.pageAccess || user.pageAccess;
    if (pa?.dataLock?.subPages?.lockUnlock || pa?.dataLock?.enabled) return true;
    // Legacy: Admin retained lock rights before dedicated permission existed
    if (role === 'admin') return true;
    return false;
  } catch {
    return false;
  }
}

export function invalidateAccountPeriodLockCache() {
  cache = null;
  cacheAt = 0;
}

export async function loadAccountPeriodLocks({ forceRefresh = false } = {}) {
  if (!forceRefresh && cache && Date.now() - cacheAt < TTL_MS) return cache;
  const rows = await dbOperations.getAll('account_period_locks', { forceRefresh });
  cache = (rows || []).filter((row) => {
    if (row?.deleted_at) return false;
    if (row?.locked === 0 || row?.locked === '0' || row?.locked === false) return false;
    const status = String(row?.status || '').toLowerCase();
    return status !== 'unlocked' && status !== 'open';
  });
  cacheAt = Date.now();
  return cache;
}

export async function listLockedPeriods(partyType, partyId) {
  const type = String(partyType || '').toLowerCase();
  const id = String(partyId || '');
  if (!type || !id) return [];
  const rows = await loadAccountPeriodLocks();
  return rows
    .filter(
      (row) =>
        String(row.party_type || '').toLowerCase() === type &&
        String(row.party_id || '') === id
    )
    .map((row) => periodOf(row.period))
    .filter(Boolean);
}

export async function isPartyMonthLocked(partyType, partyId, dateOrPeriod) {
  const period = periodOf(dateOrPeriod);
  if (!period) return false;
  const periods = await listLockedPeriods(partyType, partyId);
  return periods.includes(period);
}

function firstField(record, keys) {
  for (const key of keys) {
    if (record?.[key] != null && record[key] !== '') return record[key];
  }
  return '';
}

function partiesFromRecord(storeName, record) {
  if (!record) return [];
  if (storeName === 'vouchers') {
    const type = String(record.payee_type || '').toLowerCase();
    if (!VOUCHER_TYPES.has(type)) return [];
    const id = String(record.payee_id || '');
    const period = periodOf(record.voucher_date || record.date);
    return id && period ? [{ type, id, period }] : [];
  }
  const spec = WRITE_MAP[storeName];
  if (!spec) return [];
  const id = String(firstField(record, spec.id) || '');
  const period = periodOf(firstField(record, spec.date));
  return id && period ? [{ type: spec.type, id, period }] : [];
}

export function lockMessage(period, partyType) {
  const label = { vendor: 'Vendor', labour: 'Employee', customer: 'Customer', supplier: 'Supplier' }[
    String(partyType || '').toLowerCase()
  ] || 'Account';
  return `${label} account is locked for ${monthLabel(period)}. Unlock the month to add or change entries.`;
}

export async function assertAccountWritable(operation, storeName, record, existing) {
  if (storeName === 'account_period_locks') return;
  const hits = [
    ...partiesFromRecord(storeName, existing),
    ...partiesFromRecord(storeName, record),
  ];
  const seen = new Set();
  for (const hit of hits) {
    const key = `${hit.type}|${hit.id}|${hit.period}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (await isPartyMonthLocked(hit.type, hit.id, hit.period)) {
      throw new AccountPeriodLockedError(lockMessage(hit.period, hit.type), hit);
    }
  }
}

export async function lockPartyMonth({ partyType, partyId, period, partyName = '', userId = '' }) {
  const p = periodOf(period);
  if (!partyType || !partyId || !p) throw new Error('Select an account and month first');
  const now = new Date().toISOString();
  const id = lockRecordId(partyType, partyId, p);
  const payload = {
    id,
    party_type: String(partyType).toLowerCase(),
    party_id: String(partyId),
    period: p,
    locked: 1,
    status: 'locked',
    locked_by: userId || '',
    locked_at: now,
    notes: partyName ? `Locked ${partyName} ${p}` : `Locked ${p}`,
    updated_at: now,
  };
  try {
    await dbOperations.insert('account_period_locks', { ...payload, created_at: now });
  } catch (err) {
    const msg = String(err?.message || '');
    if (/409|already exists|Conflict/i.test(msg)) {
      await dbOperations.update('account_period_locks', id, payload);
    } else {
      throw err;
    }
  }
  invalidateAccountPeriodLockCache();
  return payload;
}

export async function unlockPartyMonth({ partyType, partyId, period }) {
  const p = periodOf(period);
  const id = lockRecordId(partyType, partyId, p);
  const rows = await loadAccountPeriodLocks({ forceRefresh: true });
  const match = rows.find(
    (row) =>
      String(row.id) === id ||
      (String(row.party_type || '').toLowerCase() === String(partyType || '').toLowerCase() &&
        String(row.party_id || '') === String(partyId || '') &&
        periodOf(row.period) === p)
  );
  if (match?.id) {
    await dbOperations.delete('account_period_locks', match.id);
  }
  invalidateAccountPeriodLockCache();
}
