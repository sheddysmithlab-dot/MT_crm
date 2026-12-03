import { dbOperations } from '@/lib/db';

const norm = (v) => String(v || '').trim().toLowerCase();

/** Job sheets created on/after this local date post their vendor/labour ledger entries on the Job Sheet Date. */
export const JOBSHEET_LEDGER_DATE_CUTOFF = '2026-10-09';

/** YYYY-MM-DD in the browser's local timezone (toISOString() would give the UTC day). */
export const localDateString = (value = new Date()) => {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const todayDateString = () => localDateString();

/** API timestamps are naive UTC ("2026-10-06T14:05:59"); without a zone JS would read them as local time. */
const parseServerTimestamp = (value) => {
  const s = String(value || '').trim();
  if (!s) return null;
  const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(s);
  const d = new Date(/T\d{2}:\d{2}/.test(s) && !hasZone ? `${s}Z` : s);
  return Number.isNaN(d.getTime()) ? null : d;
};

export const createdLocalDateOf = (record) => {
  const d = parseServerTimestamp(record?.created_at);
  return d ? localDateString(d) : '';
};

/** No record yet = being created now. An existing record without created_at is treated as old. */
export const isNewJobSheet = (record) => {
  if (!record) return true;
  const created = createdLocalDateOf(record);
  return Boolean(created) && created >= JOBSHEET_LEDGER_DATE_CUTOFF;
};

/** `date` on a jobsheet is the estimate date (record identity); the job sheet's own date is `jobsheet_date`. */
export const jobSheetDateOf = (jobsheet) =>
  String(jobsheet?.jobsheet_date || '').slice(0, 10) || createdLocalDateOf(jobsheet);

/** jobsContext is merged across jobs, so a carried jobSheetDate is only trusted for the job it was set on. */
export const jobSheetKeyOf = (ctx) => `${norm(ctx?.vehicleNo)}|${ctx?.date || ctx?.estimateDate || ''}`;

export const ctxJobSheetDate = (ctx) =>
  ctx?.jobSheetDate && ctx.jobSheetKey === jobSheetKeyOf(ctx) ? ctx.jobSheetDate : '';

export const withJobSheetDate = (ctx, jobSheetDate) => ({
  ...ctx,
  jobSheetDate: jobSheetDate || '',
  jobSheetKey: jobSheetKeyOf(ctx),
});

export const findJobSheetRecord = (jobsheets, { vehicleNo, partyName, date } = {}) => {
  const vn = norm(vehicleNo);
  if (!vn) return null;
  const pn = norm(partyName);
  const sameVehicle = (jobsheets || []).filter((js) => norm(js.vehicle_no) === vn);
  const sameParty = pn
    ? sameVehicle.filter((js) => !norm(js.party_name) || norm(js.party_name) === pn)
    : sameVehicle;
  const pool = sameParty.length ? sameParty : sameVehicle;
  return (
    (date && pool.find((js) => js.date === date)) ||
    [...pool].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))[0] ||
    null
  );
};

export const lookupJobSheetDate = async (ctx) => {
  const jobsheets = await dbOperations.getAll('jobsheets');
  const record = findJobSheetRecord(jobsheets, ctx);
  return { record, jobSheetDate: record ? jobSheetDateOf(record) : '' };
};

/**
 * Keep the jobsheet record in step when the date is edited from the Labour Bill.
 * Returns the matched record and the date it had before, so callers can follow up on ledgers.
 */
export const syncJobSheetDate = async (ctx, jobSheetDate) => {
  if (!jobSheetDate) return { record: null, previousDate: '', changed: false };
  const { record, jobSheetDate: previousDate } = await lookupJobSheetDate(ctx);
  if (!record || record.jobsheet_date === jobSheetDate) {
    return { record, previousDate, changed: false };
  }
  await dbOperations.update('jobsheets', record.id, { jobsheet_date: jobSheetDate });
  return { record, previousDate, changed: true };
};
