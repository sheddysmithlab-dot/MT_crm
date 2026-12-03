/**
 * Electron (Malwa_crm_4.5) JobSheet → ledger flow — kept 1:1 with desktop.
 * Web CRM calls this on Save Job Sheet and Save Work Orders.
 */
import { dbOperations, generateUUID } from '@/lib/db';
import { broadcastDataChange } from '@/utils/dataSync';
import { vendorAccountBalance } from '@/utils/vendorLedgerBalance';
import { createdLocalDateOf, JOBSHEET_LEDGER_DATE_CUTOFF, localDateString } from '@/utils/jobSheetDate';
import { isPartyMonthLocked } from '@/utils/accountPeriodLock';

const dayOf = (v) => String(v || '').slice(0, 10);
const normVehicle = (v) => String(v || '').replace(/\s+/g, '').toUpperCase();
const isJobSheetLedgerRow = (entry) =>
  String(entry?.reference_type || entry?.entry_type || '').toLowerCase() === 'job_sheet';

/** Stable MySQL id for one job-sheet credit row (≤191 chars; survives parallel saves). */
export function jobSheetVendorLedgerId(jobsheetId, vendorId) {
  return `vle_js_${jobsheetId}_${vendorId}`;
}

export function jobSheetLabourLedgerId(jobsheetId, labourId) {
  return `lle_js_${jobsheetId}_${labourId}`;
}

/**
 * Match live rows that represent the same job-sheet credit.
 * Includes legacy Electron compound-id rows that often have no reference_id —
 * without this, every re-save inserted a fresh UUID and left the old row → doubles.
 */
export function matchesJobSheetLedgerParty(entry, { jobsheetId, partyKey, partyId, vehicleNo, entryDate }) {
  if (!entry || entry.deleted_at) return false;
  if (String(entry[partyKey] || '') !== String(partyId || '')) return false;

  if (jobsheetId && String(entry.reference_id || '') === String(jobsheetId)) return true;

  const entryRef = String(entry.reference_id || '').trim();
  // Tagged to a different job sheet → never steal
  if (entryRef && jobsheetId && entryRef !== String(jobsheetId)) return false;

  const sameDay = dayOf(entry.entry_date || entry.date) === dayOf(entryDate);
  const sameVeh =
    normVehicle(entry.vehicle_no || entry.vehicleNo || entry.reference_no) ===
    normVehicle(vehicleNo);
  if (!sameDay || !sameVeh) return false;

  const credit = parseFloat(entry.credit_amount ?? entry.credit ?? 0) || 0;
  const debit = parseFloat(entry.debit_amount ?? entry.debit ?? 0) || 0;
  // Restored Nov-7 compound credits often have empty reference_type. Same vehicle+date
  // untagged credit is the job-sheet twin — payments (debit) must never match.
  if (!entryRef && credit > 0 && debit === 0) return true;

  return isJobSheetLedgerRow(entry) && !entryRef;
}

/**
 * Rows that belong to one post-cutoff job sheet: tagged with its id, or untagged rows written
 * after the cutoff for the same vehicle on one of its job sheet dates. Rows tagged with another
 * job sheet, and untagged pre-cutoff (legacy) rows, never match.
 */
const belongsToScopedJobSheet = (entry, { jobsheetId, vehicleNo, dates }) => {
  if (entry.reference_type !== 'job_sheet') return false;
  if (jobsheetId && entry.reference_id === jobsheetId) return true;
  if (entry.reference_id) return false;
  return (
    Boolean(vehicleNo) &&
    entry.reference_no === vehicleNo &&
    dates.has(dayOf(entry.entry_date)) &&
    createdLocalDateOf(entry) >= JOBSHEET_LEDGER_DATE_CUTOFF
  );
};

export function getVendorPercentageByAmount(amount) {
  const total = parseFloat(amount) || 0;
  if (total >= 1000 && total <= 5999) return 25;
  if (total >= 6000 && total <= 10999) return 20;
  if (total >= 11000 && total <= 30999) return 15;
  if (total >= 31000 && total <= 50999) return 12;
  if (total >= 51000 && total <= 159999) return 10;
  if (total >= 160000 && total <= 500000) return 8;
  if (total < 1000) return 25;
  return 8;
}

/** Electron JobSheetStep.calculateTotal — supports inspection qty + category multiplier */
export function calculateJobSheetLineTotal(item) {
  const cost = parseFloat(item?.cost) || 0;
  const hasExplicitQty =
    (item?.qty != null && item.qty !== '') ||
    (item?.quantity != null && item.quantity !== '');
  if (hasExplicitQty) {
    const qty = Math.max(1, parseFloat(item.qty ?? item.quantity) || 1);
    const mult = parseFloat(item?.multiplier) || 1;
    return cost * qty * mult;
  }
  return cost * (parseFloat(item?.multiplier) || 1);
}

function findByName(list, assignedTo) {
  if (!assignedTo) return null;
  // Electron: exact name match (dropdown stores v.name including trailing spaces)
  const exact = (list || []).find((x) => x.name === assignedTo);
  if (exact) return exact;
  const norm = String(assignedTo).trim().toLowerCase();
  return (list || []).find((x) => String(x.name || '').trim().toLowerCase() === norm) || null;
}

/**
 * Electron deleteOldLedgerEntries — match reference_type + vehicle + date.
 * Also clear rows tagged with this jobsheetId (web reference_id).
 *
 * scopeToJobSheet (post-cutoff job sheets): only this job sheet's rows, matched by id or by
 * vehicle + its previous/new job sheet date — see belongsToScopedJobSheet.
 */
export async function deleteOldJobSheetLedgerEntries({
  vehicleNo,
  date,
  jobsheetId = null,
  scopeToJobSheet = false,
  previousDates = [],
}) {
  const scope = {
    jobsheetId,
    vehicleNo,
    dates: new Set([date, ...previousDates].map(dayOf).filter(Boolean)),
  };
  const isOldEntry = scopeToJobSheet
    ? (entry) => belongsToScopedJobSheet(entry, scope)
    : (entry) =>
        entry.reference_type === 'job_sheet' &&
        ((entry.reference_no === vehicleNo && String(entry.entry_date || '').slice(0, 10) === String(date).slice(0, 10)) ||
          (jobsheetId && entry.reference_id === jobsheetId));

  // forceRefresh: Dexie stale-while-revalidate cache often misses rows just written by
  // a parallel Save Job Sheet / Save Work Orders sync — those missed rows become doubles.
  const vendorEntries = await dbOperations.getAll('vendor_ledger_entries', { forceRefresh: true });
  const oldVendorEntries = (vendorEntries || []).filter(isOldEntry);
  for (const entry of oldVendorEntries) {
    try {
      await dbOperations.delete('vendor_ledger_entries', entry.id);
      broadcastDataChange('vendor_ledger_entries', 'delete', { vendor_id: entry.vendor_id });
    } catch (err) {
      console.warn('[JobSheet] skip locked vendor ledger delete', entry.id, err?.message);
    }
  }

  const labourEntries = await dbOperations.getAll('labour_ledger_entries', { forceRefresh: true });
  const oldLabourEntries = (labourEntries || []).filter(isOldEntry);
  for (const entry of oldLabourEntries) {
    try {
      await dbOperations.delete('labour_ledger_entries', entry.id);
      broadcastDataChange('labour_ledger_entries', 'delete', { labour_id: entry.labour_id });
    } catch (err) {
      console.warn('[JobSheet] skip locked labour ledger delete', entry.id, err?.message);
    }
  }

  return { vendorDeleted: oldVendorEntries.length, labourDeleted: oldLabourEntries.length };
}

/**
 * Electron addLedgerEntries — group by assignee, vendor % credit, labour full credit.
 */
export async function addJobSheetLedgerEntries({
  estimateItems = [],
  extraWork = [],
  vendors = [],
  labourers = [],
  vehicleNo = '',
  date,
  jobCtx = {},
  jobsheetId = null,
}) {
  const allItems = [...(estimateItems || []), ...(extraWork || [])];
  const vendorGroups = {};
  const labourGroups = {};
  const unmatched = [];

  console.log('[JobSheet] Processing items for ledger entries:', allItems);

  for (const item of allItems) {
    if (item.workOrder && item.assignedTo && calculateJobSheetLineTotal(item) > 0) {
      const amount = calculateJobSheetLineTotal(item);
      const workDescription = item.item || 'Work';

      if (item.workOrder === 'Vendor') {
        const vendor = findByName(vendors, item.assignedTo);
        if (vendor) {
          if (!vendorGroups[vendor.id]) {
            vendorGroups[vendor.id] = { vendor, works: [], totalAmount: 0 };
          }
          vendorGroups[vendor.id].works.push(workDescription);
          vendorGroups[vendor.id].totalAmount += amount;
        } else {
          unmatched.push(`Vendor "${item.assignedTo}"`);
        }
      } else if (item.workOrder === 'Labour') {
        const labour = findByName(labourers, item.assignedTo);
        if (labour) {
          if (!labourGroups[labour.id]) {
            labourGroups[labour.id] = { labour, works: [], totalAmount: 0 };
          }
          labourGroups[labour.id].works.push(workDescription);
          labourGroups[labour.id].totalAmount += amount;
        } else {
          unmatched.push(`Labour "${item.assignedTo}"`);
        }
      }
    }
  }

  console.log('[JobSheet] Vendor groups:', vendorGroups);
  console.log('[JobSheet] Labour groups:', labourGroups);

  let vendorCount = 0;
  let labourCount = 0;

  // One credit row per (job sheet, vendor/labour). Re-saves must UPDATE that row,
  // never insert a second UUID — that was doubling entire vendor ledgers.
  // Pull MySQL once (forceRefresh) so Dexie SWR cache cannot hide the existing row.
  let vendorLedgerCache = null;
  let labourLedgerCache = null;
  const loadLedgerCache = async (storeName) => {
    if (storeName === 'vendor_ledger_entries') {
      if (!vendorLedgerCache) {
        vendorLedgerCache = await dbOperations.getAll(storeName, {
          forceRefresh: Boolean(jobsheetId),
        });
      }
      return vendorLedgerCache || [];
    }
    if (!labourLedgerCache) {
      labourLedgerCache = await dbOperations.getAll(storeName, {
        forceRefresh: Boolean(jobsheetId),
      });
    }
    return labourLedgerCache || [];
  };

  const upsertLedgerRow = async (storeName, partyKey, partyId, payload) => {
    const stableId =
      jobsheetId && partyKey === 'vendor_id'
        ? jobSheetVendorLedgerId(jobsheetId, partyId)
        : jobsheetId && partyKey === 'labour_id'
          ? jobSheetLabourLedgerId(jobsheetId, partyId)
          : payload.id || generateUUID();

    const all = await loadLedgerCache(storeName);
    const existing = (Array.isArray(all) ? all : []).filter(
      (entry) =>
        String(entry?.id || '') === String(stableId) ||
        matchesJobSheetLedgerParty(entry, {
          jobsheetId,
          partyKey,
          partyId,
          vehicleNo: payload.vehicle_no || vehicleNo,
          entryDate: payload.entry_date || date,
        })
    );
    if (existing.length) {
      existing.sort((a, b) => {
        // Prefer the deterministic id row when present
        if (String(a.id) === String(stableId)) return -1;
        if (String(b.id) === String(stableId)) return 1;
        // Prefer already-tagged rows over untagged legacy
        const aTag = String(a.reference_id || '') === String(jobsheetId || '') ? 1 : 0;
        const bTag = String(b.reference_id || '') === String(jobsheetId || '') ? 1 : 0;
        if (aTag !== bTag) return bTag - aTag;
        return String(a.created_at || '').localeCompare(String(b.created_at || ''));
      });
      const [keep, ...dupes] = existing;
      for (const dupe of dupes) {
        try {
          await dbOperations.delete(storeName, dupe.id);
          if (storeName === 'vendor_ledger_entries') {
            vendorLedgerCache = (vendorLedgerCache || []).filter((e) => e.id !== dupe.id);
          } else {
            labourLedgerCache = (labourLedgerCache || []).filter((e) => e.id !== dupe.id);
          }
        } catch (err) {
          console.warn(`[JobSheet] failed deleting dupe ${storeName}`, dupe.id, err);
        }
      }
      // Always stamp reference_id so the next save matches the tagged row, not legacy vehicle+date
      const updatePayload = {
        ...payload,
        id: keep.id,
        reference_type: 'job_sheet',
        reference_id: jobsheetId || payload.reference_id || keep.reference_id || null,
        entry_type: 'job_sheet',
      };
      await dbOperations.update(storeName, keep.id, updatePayload);
      const merged = { ...keep, ...updatePayload };
      if (storeName === 'vendor_ledger_entries') {
        vendorLedgerCache = (vendorLedgerCache || []).map((e) => (e.id === keep.id ? merged : e));
      } else {
        labourLedgerCache = (labourLedgerCache || []).map((e) => (e.id === keep.id ? merged : e));
      }
      return keep.id;
    }
    try {
      const created = await dbOperations.insert(storeName, {
        ...payload,
        id: stableId,
      });
      const saved = created && typeof created === 'object' ? created : { ...payload, id: stableId };
      // Server may have upserted onto a legacy twin and returned that row's id
      const savedId = saved?.id || stableId;
      if (storeName === 'vendor_ledger_entries') {
        vendorLedgerCache = [...(vendorLedgerCache || []).filter((e) => e.id !== savedId), saved];
      } else {
        labourLedgerCache = [...(labourLedgerCache || []).filter((e) => e.id !== savedId), saved];
      }
      return savedId;
    } catch (err) {
      // Parallel save already created the same deterministic id → update it
      const msg = String(err?.message || err || '');
      if (/409|already exists|Conflict/i.test(msg)) {
        try {
          await dbOperations.update(storeName, stableId, { ...payload, id: stableId });
          return stableId;
        } catch (updateErr) {
          // Soft-deleted deterministic id / race: re-load and match legacy twin
          const refreshed = await dbOperations.getAll(storeName, { forceRefresh: true });
          if (storeName === 'vendor_ledger_entries') vendorLedgerCache = refreshed;
          else labourLedgerCache = refreshed;
          const again = (refreshed || []).filter(
            (entry) =>
              String(entry?.id || '') === String(stableId) ||
              matchesJobSheetLedgerParty(entry, {
                jobsheetId,
                partyKey,
                partyId,
                vehicleNo: payload.vehicle_no || vehicleNo,
                entryDate: payload.entry_date || date,
              })
          );
          if (again.length) {
            const keep = again[0];
            await dbOperations.update(storeName, keep.id, {
              ...payload,
              id: keep.id,
              reference_type: 'job_sheet',
              reference_id: jobsheetId || keep.reference_id || null,
            });
            return keep.id;
          }
          throw updateErr;
        }
      }
      throw err;
    }
  };

  for (const vendorId of Object.keys(vendorGroups)) {
    const group = vendorGroups[vendorId];
    const combinedWork = group.works.join(', ');
    const vendorPercentage = getVendorPercentageByAmount(group.totalAmount);
    const vendorAmount = parseFloat(((group.totalAmount * vendorPercentage) / 100).toFixed(2));

    if (await isPartyMonthLocked('vendor', group.vendor.id, date)) {
      unmatched.push(`${group.vendor.name}: ${String(date).slice(0, 7)} locked — ledger skipped`);
      continue;
    }

    try {
      const jobUid = String(jobCtx?.job_uid || jobCtx?.jobUid || '').trim();
      await upsertLedgerRow('vendor_ledger_entries', 'vendor_id', group.vendor.id, {
        vendor_id: group.vendor.id,
        entry_date: date,
        particulars: combinedWork,
        category: 'Multiple Works',
        debit_amount: 0,
        credit_amount: vendorAmount,
        debit: 0,
        credit: vendorAmount,
        vehicle_no: vehicleNo,
        wheeler: jobCtx.wheeler || '',
        owner_name: jobCtx.partyName || '',
        work: combinedWork,
        reference_type: 'job_sheet',
        reference_id: jobsheetId || null,
        reference_no: vehicleNo,
        entry_type: 'job_sheet',
        ...(jobUid ? { job_uid: jobUid, jobUid } : {}),
      });

      console.log(
        `[JobSheet] Vendor ledger ${group.vendor.name} base=₹${group.totalAmount} %=${vendorPercentage} credit=₹${vendorAmount}`
      );
      broadcastDataChange('vendor_ledger_entries', 'add', { vendor_id: group.vendor.id });

      const entries = await dbOperations.getByIndex('vendor_ledger_entries', 'vendor_id', group.vendor.id);
      await dbOperations.update('vendors', group.vendor.id, {
        current_balance: vendorAccountBalance(group.vendor.opening_balance, entries || []),
      });
      vendorCount += 1;
    } catch (err) {
      console.error('Error adding vendor ledger entry:', err);
      unmatched.push(`${group.vendor.name}: ${err.message}`);
    }
  }

  for (const labourId of Object.keys(labourGroups)) {
    const group = labourGroups[labourId];
    const combinedWork = group.works.join(', ');

    if (await isPartyMonthLocked('labour', group.labour.id, date)) {
      unmatched.push(`${group.labour.name}: ${String(date).slice(0, 7)} locked — ledger skipped`);
      continue;
    }

    try {
      const labourJobUid = String(jobCtx?.job_uid || jobCtx?.jobUid || '').trim();
      await upsertLedgerRow('labour_ledger_entries', 'labour_id', group.labour.id, {
        labour_id: group.labour.id,
        entry_date: date,
        particulars: combinedWork,
        category: 'Multiple Works',
        debit_amount: 0,
        credit_amount: group.totalAmount,
        debit: 0,
        credit: group.totalAmount,
        vehicle_no: vehicleNo,
        owner_name: jobCtx.partyName || '',
        work: combinedWork,
        reference_type: 'job_sheet',
        reference_id: jobsheetId || null,
        reference_no: vehicleNo,
        entry_type: 'job_sheet',
        ...(labourJobUid ? { job_uid: labourJobUid, jobUid: labourJobUid } : {}),
      });

      broadcastDataChange('labour_ledger_entries', 'add', { labour_id: group.labour.id });

      const entries = await dbOperations.getByIndex('labour_ledger_entries', 'labour_id', group.labour.id);
      const balance = (entries || []).reduce(
        (sum, entry) =>
          sum +
          (Number(entry.credit_amount ?? entry.credit) || 0) -
          (Number(entry.debit_amount ?? entry.debit) || 0),
        0
      );
      await dbOperations.update('labour', group.labour.id, {
        current_balance: (group.labour.opening_balance || 0) + balance,
      });
      labourCount += 1;
    } catch (err) {
      console.error('Error adding labour ledger entry:', err);
      unmatched.push(`${group.labour.name}: ${err.message}`);
    }
  }

  return { vendorCount, labourCount, unmatched };
}

/**
 * Full Electron save path.
 * With jobsheetId: upsert in place (idempotent) then prune orphaned party rows.
 * Without jobsheetId (legacy): delete old → insert new.
 */
export async function syncJobSheetLedgers(opts) {
  const vehicleNo = opts.vehicleNo || opts.jobCtx?.vehicleNo || '';
  const date = opts.date || opts.jobCtx?.date || localDateString();
  const jobsheetId = opts.jobsheetId || null;

  let vendors = opts.vendors;
  let labourers = opts.labourers;
  if (!vendors?.length || !labourers?.length) {
    const [v, l] = await Promise.all([
      dbOperations.getAll('vendors'),
      dbOperations.getAll('labour'),
    ]);
    vendors = vendors?.length ? vendors : v || [];
    labourers = labourers?.length ? labourers : l || [];
  }

  // Tagged job sheets: never delete-then-reinsert. Parallel Save Job Sheet +
  // Save Work Orders both used to delete→insert with fresh UUIDs and leave doubles.
  if (jobsheetId) {
    const result = await addJobSheetLedgerEntries({
      estimateItems: opts.estimateItems,
      extraWork: opts.extraWork,
      vendors,
      labourers,
      vehicleNo,
      date,
      jobCtx: opts.jobCtx || {},
      jobsheetId,
    });

    const vendorKeep = new Set();
    const labourKeep = new Set();
    const allItems = [...(opts.estimateItems || []), ...(opts.extraWork || [])];
    for (const item of allItems) {
      if (!(item.workOrder && item.assignedTo && calculateJobSheetLineTotal(item) > 0)) continue;
      if (item.workOrder === 'Vendor') {
        const vendor = findByName(vendors, item.assignedTo);
        if (vendor?.id) vendorKeep.add(String(vendor.id));
      } else if (item.workOrder === 'Labour') {
        const labour = findByName(labourers, item.assignedTo);
        if (labour?.id) labourKeep.add(String(labour.id));
      }
    }

    const [vendorRows, labourRows] = await Promise.all([
      dbOperations.getAll('vendor_ledger_entries', { forceRefresh: true }),
      dbOperations.getAll('labour_ledger_entries', { forceRefresh: true }),
    ]);
    for (const entry of vendorRows || []) {
      if (
        entry?.reference_type === 'job_sheet' &&
        String(entry.reference_id || '') === String(jobsheetId) &&
        !vendorKeep.has(String(entry.vendor_id || ''))
      ) {
        try {
          await dbOperations.delete('vendor_ledger_entries', entry.id);
          broadcastDataChange('vendor_ledger_entries', 'delete', { vendor_id: entry.vendor_id });
        } catch (err) {
          console.warn('[JobSheet] skip locked vendor prune', entry.id, err?.message);
        }
      }
    }
    for (const entry of labourRows || []) {
      if (
        entry?.reference_type === 'job_sheet' &&
        String(entry.reference_id || '') === String(jobsheetId) &&
        !labourKeep.has(String(entry.labour_id || ''))
      ) {
        try {
          await dbOperations.delete('labour_ledger_entries', entry.id);
          broadcastDataChange('labour_ledger_entries', 'delete', { labour_id: entry.labour_id });
        } catch (err) {
          console.warn('[JobSheet] skip locked labour prune', entry.id, err?.message);
        }
      }
    }
    return result;
  }

  await deleteOldJobSheetLedgerEntries({
    vehicleNo,
    date,
    jobsheetId,
    scopeToJobSheet: Boolean(opts.scopeToJobSheet),
    previousDates: opts.previousDates || [],
  });
  return addJobSheetLedgerEntries({
    estimateItems: opts.estimateItems,
    extraWork: opts.extraWork,
    vendors,
    labourers,
    vehicleNo,
    date,
    jobCtx: opts.jobCtx || {},
    jobsheetId,
  });
}

/**
 * Move one post-cutoff job sheet's vendor/labour rows to its new job sheet date.
 * Amounts are untouched, so vendor/labour balances do not change.
 */
export async function retimeJobSheetLedgerEntries({ jobsheetId, vehicleNo, fromDates = [], toDate }) {
  const target = dayOf(toDate);
  if (!target || !jobsheetId) return { vendorUpdated: 0, labourUpdated: 0 };
  const scope = {
    jobsheetId,
    vehicleNo,
    dates: new Set(fromDates.map(dayOf).filter(Boolean)),
  };
  const needsMove = (entry) => belongsToScopedJobSheet(entry, scope) && dayOf(entry.entry_date) !== target;

  const vendorEntries = (await dbOperations.getAll('vendor_ledger_entries')).filter(needsMove);
  for (const entry of vendorEntries) {
    await dbOperations.update('vendor_ledger_entries', entry.id, { entry_date: target });
    broadcastDataChange('vendor_ledger_entries', 'update', { vendor_id: entry.vendor_id });
  }

  const labourEntries = (await dbOperations.getAll('labour_ledger_entries')).filter(needsMove);
  for (const entry of labourEntries) {
    await dbOperations.update('labour_ledger_entries', entry.id, { entry_date: target });
    broadcastDataChange('labour_ledger_entries', 'update', { labour_id: entry.labour_id });
  }

  return { vendorUpdated: vendorEntries.length, labourUpdated: labourEntries.length };
}
