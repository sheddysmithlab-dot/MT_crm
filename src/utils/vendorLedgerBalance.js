import { ledgerCredit, ledgerDebit } from './ledgerAmounts.js';

/**
 * Calendar date used for month buckets.
 * A written YYYY-MM-DD is kept as-is (Date would treat it as UTC midnight).
 * A real timestamp is converted to local time so the row sits in the same
 * month the table shows.
 */
export function ledgerCalendarDate(entryOrRaw) {
  const raw =
    entryOrRaw && typeof entryOrRaw === 'object'
      ? entryOrRaw.entry_date || entryOrRaw.date || ''
      : entryOrRaw;
  if (raw == null || raw === '') return '';
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}[ T]00:00:00(\.0+)?$/.test(s)) return s.slice(0, 10);
  const parsed = new Date(s);
  if (Number.isNaN(parsed.getTime())) return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : '';
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatLedgerDate(raw, shortYear = false) {
  const iso = ledgerCalendarDate(raw);
  if (!iso) return '-';
  const [year, month, day] = iso.split('-');
  return `${day}/${month}/${shortYear ? year.slice(-2) : year}`;
}

/**
 * Vendor create used to insert a second "Opening Balance" row as a debit.
 * The vendor.opening_balance field is already the payable opening, and the
 * ledger formula is opening + credit - debit, so that debit row cancels the
 * opening. Once its date falls into a previous month, Previous Balance drops
 * by the whole opening. Those rows are not movements.
 */
export function isOpeningMirrorEntry(entry) {
  const ref = String(entry?.ref_type || entry?.reference_type || entry?.entry_type || '')
    .trim()
    .toLowerCase();
  if (ref === 'opening') return true;
  const text = String(entry?.particulars || entry?.work || '').trim().toLowerCase();
  return text === 'opening balance';
}

function mirrorPayable(entry) {
  const debit = ledgerDebit(entry);
  const credit = ledgerCredit(entry);
  if (debit > 0 && credit === 0) return debit;
  if (credit > 0 && debit === 0) return credit;
  return credit - debit;
}

/** Payable opening. Field wins. Mirror rows are used only when the field is 0. */
export function vendorBaseOpening(openingBalance, entries = []) {
  const field = parseFloat(openingBalance);
  if (Number.isFinite(field) && field !== 0) return field;
  return (entries || [])
    .filter(isOpeningMirrorEntry)
    .reduce((sum, entry) => sum + mirrorPayable(entry), 0);
}

function matchesCategory(entry, categorySearch) {
  const q = String(categorySearch || '').trim().toLowerCase();
  if (!q) return true;
  return String(entry?.category || '').toLowerCase().includes(q);
}

/**
 * Vendor payable:
 *   previous = opening + (credit - debit) of every real row before startDate
 *   net      = previous + (credit - debit) of rows inside the period
 * Next month's previous equals this month's net.
 */
export function computeVendorPeriodBalances({
  entries = [],
  openingBalance = 0,
  startDate = '',
  endDate = '',
  categorySearch = '',
} = {}) {
  const movements = (Array.isArray(entries) ? entries : []).filter(
    (entry) => !isOpeningMirrorEntry(entry) && matchesCategory(entry, categorySearch)
  );
  const baseOpening = vendorBaseOpening(openingBalance, entries);

  const before = [];
  const period = [];
  movements.forEach((entry) => {
    const day = ledgerCalendarDate(entry);
    if (startDate && (!day || day < startDate)) {
      before.push(entry);
      return;
    }
    if (endDate && day && day > endDate) return;
    period.push(entry);
  });

  const netOf = (rows) =>
    rows.reduce((sum, entry) => sum + ledgerCredit(entry) - ledgerDebit(entry), 0);

  const previousBalance = baseOpening + netOf(before);
  const periodNet = netOf(period);
  const netBalance = previousBalance + periodNet;

  const periodEntries = [...period].sort((a, b) => {
    const dateCompare = ledgerCalendarDate(b).localeCompare(ledgerCalendarDate(a));
    if (dateCompare !== 0) return dateCompare;
    const createdCompare = String(b.created_at || '').localeCompare(String(a.created_at || ''));
    if (createdCompare !== 0) return createdCompare;
    return String(b.id || '').localeCompare(String(a.id || ''));
  });

  return {
    previousBalance,
    netBalance,
    periodNet,
    periodEntries,
    hasPreviousHistory: before.length > 0,
  };
}

export function vendorAccountBalance(openingBalance, entries = []) {
  return computeVendorPeriodBalances({ entries, openingBalance }).netBalance;
}
