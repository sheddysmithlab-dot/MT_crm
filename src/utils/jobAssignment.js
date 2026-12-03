const text = (value) => String(value ?? '').trim();

export const normalizeAssignedManager = (source) => {
  if (!source || typeof source !== 'object') return null;

  const nestedManager = source.assignedManager || source.assigned_manager;
  const columnName = text(source.assignedManagerName || source.assigned_manager_name);
  const columnPhone = text(source.assignedManagerPhone || source.assigned_manager_phone);
  const columnId = text(source.assignedManagerId || source.assigned_manager_id);

  // Saved columns are the latest edit. A nested assignedManager object is often
  // left behind when a record is merged, and would hide the new manager.
  if (columnName || columnPhone) {
    return {
      id: columnId || text(nestedManager?.id),
      name: columnName || text(nestedManager?.name),
      phone: columnPhone || text(nestedManager?.phone || nestedManager?.mobile || nestedManager?.contactNo),
      role: text(source.assignedManagerRole || source.assigned_manager_role || nestedManager?.role),
      email: text(source.assignedManagerEmail || source.assigned_manager_email || nestedManager?.email),
    };
  }

  const raw = nestedManager && typeof nestedManager === 'object' ? nestedManager : source;
  const hasExplicitAssignedPhone = Boolean(
    raw.assignedManagerPhone ||
    raw.assigned_manager_phone ||
    source.assigned_manager_phone
  );
  const hasManagerIdentity = Boolean(
    nestedManager ||
    raw.name ||
    raw.assignedManagerName ||
    raw.assigned_manager_name ||
    source.assigned_manager_name
  );

  const manager = {
    id: text(raw.id || raw.assigned_manager_id || source.assigned_manager_id),
    name: text(raw.name || raw.assignedManagerName || raw.assigned_manager_name || source.assigned_manager_name),
    phone: hasManagerIdentity || hasExplicitAssignedPhone
      ? text(raw.phone || raw.mobile || raw.contactNo || raw.assignedManagerPhone || raw.assigned_manager_phone || source.assigned_manager_phone)
      : "",
    role: text(raw.role || raw.assignedManagerRole || raw.assigned_manager_role || source.assigned_manager_role),
    email: text(raw.email || raw.assignedManagerEmail || raw.assigned_manager_email || source.assigned_manager_email),
  };

  if (!manager.name && !manager.phone) return null;
  return manager;
};

export const getAssignedManagerFields = (source) => {
  const manager = normalizeAssignedManager(source);

  return {
    // Overwrite a stale nested object left on the saved row.
    assignedManager: manager,
    assigned_manager: manager,
    assigned_manager_name: manager?.name || "",
    assigned_manager_phone: manager?.phone || "",
    // camelCase columns expected by the backend sync layer (syncTableDefs.cjs).
    // Without these the assigned manager never reaches MySQL.
    assignedManagerId: manager?.id || "",
    assignedManagerName: manager?.name || "",
    assignedManagerPhone: manager?.phone || "",
  };
};

const JOB_CHAIN_STORES = ['estimates', 'jobsheets', 'sell_challans', 'work_orders', 'om_recent_jobs'];

export const calendarDay = (value) => String(value || '').slice(0, 10);

/** Estimate row date. Labour-bill document date is not an estimate date. */
export const estimateRecordDay = (estimate) =>
  calendarDay(estimate?.date || estimate?.estimate_date || estimate?.estimateDate);

/**
 * The estimate that owns this job.
 * Exact estimate-date match wins. If that date was edited, the only estimate
 * for the same vehicle + party is still the owner (so the new date is used).
 * `recordDateIsEstimate` is for jobsheets, whose `date` is the estimate date.
 * Labour bills must not pass their document date.
 */
export function findLockedEstimate(estimates, record, { recordDateIsEstimate = false } = {}) {
  const vehicle = text(record?.vehicle_no || record?.vehicleNo).toLowerCase();
  const party = text(record?.party_name || record?.customer_name || record?.partyName).toLowerCase();
  const estimateId = text(record?.estimate_id || record?.estimateId);
  if (estimateId) {
    const byId = (estimates || []).find(
      (est) => String(est?.id) === estimateId && !isDeletedJobRecord(est)
    );
    if (byId) {
      const estVehicle = text(byId.vehicle_no || byId.vehicleNo).toLowerCase();
      if (!vehicle || !estVehicle || estVehicle === vehicle) return byId;
    }
  }
  if (!vehicle) return null;

  const stored = recordDateIsEstimate
    ? calendarDay(record?.estimate_date || record?.estimateDate || record?.date)
    : calendarDay(record?.estimate_date || record?.estimateDate);

  const pool = (estimates || []).filter((est) => {
    if (isDeletedJobRecord(est)) return false;
    if (text(est.vehicle_no || est.vehicleNo).toLowerCase() !== vehicle) return false;
    const estParty = text(est.party_name || est.customer_name || est.partyName).toLowerCase();
    if (party && estParty && party !== estParty) return false;
    return Boolean(estimateRecordDay(est));
  });
  if (!pool.length) return null;

  if (stored) {
    const exact = pool.filter((est) => estimateRecordDay(est) === stored);
    if (exact.length) return exact[0];
  }
  if (pool.length === 1) return pool[0];
  return null;
}

export const lockedEstimateDay = (estimates, record, options) => {
  const locked = findLockedEstimate(estimates, record, options);
  if (locked) return estimateRecordDay(locked);
  return options?.recordDateIsEstimate
    ? calendarDay(record?.estimate_date || record?.estimateDate || record?.date)
    : calendarDay(record?.estimate_date || record?.estimateDate);
};

const sameVehicleParty = (record, vehicle, party) => {
  if (text(record?.vehicle_no || record?.vehicleNo).toLowerCase() !== vehicle) return false;
  const rowParty = text(record?.party_name || record?.customer_name).toLowerCase();
  if (party && rowParty && party !== rowParty) return false;
  return true;
};

/**
 * Keep jobsheet identity date and labour-bill estimate_date equal to the estimate date.
 * Labour-bill document `date` is left unchanged.
 */
export async function lockEstimateDateOnJob(dbOperations, { vehicle_no, party_name, oldDate, newDate, estimateId } = {}) {
  const oldDay = calendarDay(oldDate);
  const newDay = calendarDay(newDate);
  const linkedId = text(estimateId);
  if (!oldDay || !newDay || oldDay === newDay) return;
  const vehicle = text(vehicle_no).toLowerCase();
  const party = text(party_name).toLowerCase();
  if (!vehicle || !dbOperations?.getAll || !dbOperations?.update) return;

  const sheets = await dbOperations.getAll('jobsheets').catch(() => []);
  const relatedSheets = (sheets || []).filter(
    (row) => row?.id && !isDeletedJobRecord(row) && sameVehicleParty(row, vehicle, party)
  );
  for (const row of relatedSheets) {
    const rowDay = calendarDay(row.estimate_date || row.estimateDate || row.date);
    const linked = linkedId && text(row.estimate_id || row.estimateId) === linkedId;
    if (!(linked || rowDay === oldDay) || calendarDay(row.date) === newDay) continue;
    try {
      await dbOperations.update('jobsheets', row.id, {
        date: newDay,
        ...(linkedId ? { estimate_id: linkedId } : {}),
      });
    } catch (error) {
      console.warn('Jobsheet estimate date lock failed', error);
    }
  }

  const estimates = await dbOperations.getAll('estimates').catch(() => []);
  const onlyEstimate = (estimates || []).filter(
    (row) => row?.id && !isDeletedJobRecord(row) && sameVehicleParty(row, vehicle, party)
  ).length === 1;

  const challans = await dbOperations.getAll('sell_challans').catch(() => []);
  const relatedBills = (challans || []).filter(
    (row) => row?.id && !isDeletedJobRecord(row) && sameVehicleParty(row, vehicle, party)
  );
  const onlyBill = relatedBills.length === 1 && onlyEstimate;
  for (const row of relatedBills) {
    const stored = calendarDay(row.estimate_date || row.estimateDate);
    const linked = linkedId && text(row.estimate_id || row.estimateId) === linkedId;
    const matches =
      linked ||
      stored === oldDay ||
      (!stored && (calendarDay(row.date) === oldDay || onlyBill));
    const idMissing = linkedId && text(row.estimate_id || row.estimateId) !== linkedId;
    if (!matches || (stored === newDay && !idMissing)) continue;
    try {
      await dbOperations.update('sell_challans', row.id, {
        estimate_date: newDay,
        ...(linkedId ? { estimate_id: linkedId } : {}),
      });
    } catch (error) {
      console.warn('Labour bill estimate date lock failed', error);
    }
  }
}

export const jobIdentity = (record) => ({
  vehicle: text(record?.vehicle_no || record?.vehicleNo).toLowerCase(),
  party: text(record?.party_name || record?.customer_name || record?.partyName).toLowerCase(),
  day: String(record?.estimate_date || record?.estimateDate || record?.date || '').slice(0, 10),
});

export const sameJobIdentity = (left, right) => {
  const a = jobIdentity(left);
  const b = jobIdentity(right);
  if (!a.vehicle || !a.day || !b.vehicle || !b.day) return false;
  if (a.vehicle !== b.vehicle || a.day !== b.day) return false;
  if (a.party && b.party && a.party !== b.party) return false;
  return true;
};

export const isDeletedJobRecord = (record) => {
  if (!record || record.deleted_at) return true;
  const status = text(record.status).toLowerCase();
  return status === 'deleted' || status === 'delete';
};

/** Write the latest assigned manager onto every step of the same job. */
export async function syncAssignedManagerToJob(dbOperations, manager, record) {
  if (!record || !dbOperations?.getAll || !dbOperations?.update) return;
  if (!jobIdentity(record).vehicle || !jobIdentity(record).day) return;
  const fields = getAssignedManagerFields(manager);
  const next = normalizeAssignedManager(manager);
  for (const store of JOB_CHAIN_STORES) {
    const rows = await dbOperations.getAll(store).catch(() => []);
    for (const row of rows || []) {
      if (!row?.id || isDeletedJobRecord(row) || !sameJobIdentity(record, row)) continue;
      const current = normalizeAssignedManager(row);
      if ((current?.id || '') === (next?.id || '') && (current?.name || '') === (next?.name || '')) continue;
      await dbOperations.update(store, row.id, fields);
    }
  }
}

/** Remove the other steps so a deleted job cannot be rebuilt in the incentive report. */
export async function deleteLinkedJobRecords(dbOperations, record) {
  if (!record || !dbOperations?.getAll || !dbOperations?.delete) return;
  if (!jobIdentity(record).vehicle || !jobIdentity(record).day) return;
  for (const store of JOB_CHAIN_STORES) {
    const rows = await dbOperations.getAll(store).catch(() => []);
    for (const row of rows || []) {
      if (!row?.id || String(row.id) === String(record.id) || !sameJobIdentity(record, row)) continue;
      await dbOperations.delete(store, row.id);
    }
  }
}

export const getAssignedManagerLabel = (source) => {
  const manager = normalizeAssignedManager(source);
  if (!manager) return "";

  const parts = [];
  if (manager.name) parts.push(manager.name);
  if (manager.phone) parts.push(`Number: ${manager.phone}`);
  return parts.join(" | ");
};
