import { apiRequest } from './client';

const BASE = '/integrations/etimeoffice';

export function getEtimeofficeStatus() {
  return apiRequest(`${BASE}/status`);
}

export function testEtimeofficeConnection(empCode = 'ALL') {
  const q = new URLSearchParams({ emp_code: empCode || 'ALL' });
  return apiRequest(`${BASE}/test?${q}`, { method: 'POST' });
}

/** Merge a machine-created placeholder employee (source) into the real one (target). */
export function mergeLabourAccounts({ targetId, sourceId, code, recalcZeroPayments = true, dryRun = false }) {
  return apiRequest(`${BASE}/merge-labour`, {
    method: 'POST',
    body: {
      target_id: targetId,
      source_id: sourceId,
      code: code || null,
      recalc_zero_payments: !!recalcZeroPayments,
      dry_run: !!dryRun,
    },
  });
}

/** Canonical Emp Code key (mirror of backend _norm_empcode): '0008' == '8'. */
export function normalizeEmpCode(code) {
  const s = String(code || '').trim();
  if (!s) return '';
  const digits = s.replace(/\D/g, '');
  if (digits && digits === s.replace(/\s/g, '')) return digits.replace(/^0+/, '') || '0';
  return s.toUpperCase();
}

export const EMP_CODE_CONFLICT_RE = /Emp Code .* already assigned to/i;

export function syncEtimeofficeAttendance({ fromDate, toDate, empCode = 'ALL' } = {}) {
  return apiRequest(`${BASE}/sync`, {
    method: 'POST',
    body: {
      from_date: fromDate || null,
      to_date: toDate || null,
      emp_code: empCode || 'ALL',
    },
  });
}
