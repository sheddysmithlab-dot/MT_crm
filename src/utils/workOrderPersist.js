/**
 * Persist Work Orders from Job Sheet → IndexedDB (+ syncQueue → MySQL).
 */
import { dbOperations } from '@/lib/db';
import { getAssignedManagerFields, normalizeAssignedManager } from '@/utils/jobAssignment';
import { getIsoWeekParts, newId } from '@/utils/omPeriod';

function lineAmount(item) {
  const rate = parseFloat(item.cost || item.rate || 0) || 0;
  const hasExplicitQty =
    (item?.qty != null && item.qty !== '') ||
    (item?.quantity != null && item.quantity !== '');
  if (hasExplicitQty) {
    const qty = Math.max(1, parseFloat(item.qty ?? item.quantity) || 1);
    const mult = parseFloat(item.multiplier) || 1;
    return rate * qty * mult;
  }
  return rate * (parseFloat(item.multiplier || 1) || 1);
}

/**
 * @param {object} opts
 * @param {object} opts.jobCtx
 * @param {Array} opts.estimateItems
 * @param {Array} opts.extraWork
 * @param {object} opts.timelines - { [personName]: { deadline, canComplete } }
 * @param {string} [opts.jobsheetId]
 * @returns {Promise<{ workOrders: object[], recentJobs: object[] }>}
 */
export async function persistWorkOrdersFromJobSheet({
  jobCtx,
  estimateItems = [],
  extraWork = [],
  timelines = {},
  jobsheetId = null,
}) {
  const allItems = [...estimateItems, ...extraWork];
  const grouped = {};

  allItems.forEach((item) => {
    if (!item?.assignedTo || !item?.workOrder) return;
    const key = item.assignedTo;
    if (!grouped[key]) {
      grouped[key] = { workOrder: item.workOrder, items: [] };
    }
    grouped[key].items.push(item);
  });

  if (Object.keys(grouped).length === 0) {
    throw new Error('No work orders assigned. Set Labour/Vendor on job sheet lines first.');
  }

  const dateStr = jobCtx?.date || new Date().toISOString().slice(0, 10);
  const period = getIsoWeekParts(dateStr);
  const mgr = getAssignedManagerFields(jobCtx);
  const now = new Date().toISOString();
  const workOrders = [];
  const recentJobs = [];

  for (const [personName, data] of Object.entries(grouped)) {
    const woId = newId();
    const tl = timelines[personName] || {};
    const woType = data.workOrder; // Labour | Vendor
    const assigneeType = String(woType || '').toLowerCase() === 'vendor' ? 'vendor' : 'labour';
    const lineTotal = data.items.reduce((s, it) => s + lineAmount(it), 0);
    const work_order_no = `WO-${(jobCtx?.vehicleNo || 'NA').replace(/\s+/g, '')}-${Date.now().toString(36).toUpperCase()}`;

    const lineRows = data.items.map((it, idx) => ({
      id: newId(),
      work_order_id: woId,
      description: it.item || it.description || '',
      qty: parseFloat(it.multiplier || it.qty || 1) || 1,
      quantity: parseFloat(it.multiplier || it.qty || 1) || 1,
      rate: parseFloat(it.cost || it.rate || 0) || 0,
      amount: lineAmount(it),
      total: lineAmount(it),
      workOrder: woType,
      work_order_type: woType,
      assignedTo: personName,
      assigned_to: personName,
      assigned_to_type: assigneeType,
      deadline: tl.deadline || null,
      can_complete: typeof tl.canComplete === 'boolean' ? (tl.canComplete ? 1 : 0) : null,
      sort_order: idx,
      created_at: now,
      updated_at: now,
    }));

    const header = {
      id: woId,
      work_order_no,
      jobId: jobCtx?.jobId || null,
      jobsheet_id: jobsheetId,
      vehicle_no: jobCtx?.vehicleNo || '',
      party_name: jobCtx?.partyName || '',
      customer_name: jobCtx?.partyName || '',
      contact_no: jobCtx?.contactNo || jobCtx?.phone || '',
      phone: jobCtx?.contactNo || jobCtx?.phone || '',
      wheeler: jobCtx?.wheeler || '',
      date: period.date,
      year: period.year,
      month: period.month,
      week_of_year: period.week_of_year,
      week_start: period.week_start,
      week_end: period.week_end,
      period_label: period.period_label,
      status: 'open',
      ...mgr,
      work_order_type: woType,
      assignee_name: personName,
      assignee_type: assigneeType,
      deadline: tl.deadline || null,
      can_complete: typeof tl.canComplete === 'boolean' ? (tl.canComplete ? 1 : 0) : null,
      items: lineRows,
      source: 'jobsheet',
      om_visible: 1,
      createdAt: now,
      created_at: now,
      updated_at: now,
    };

    await dbOperations.insert('work_orders', header);
    for (const line of lineRows) {
      await dbOperations.insert('work_order_items', line);
    }

    const recent = {
      id: newId(),
      work_order_id: woId,
      work_order_no,
      jobId: header.jobId,
      jobsheet_id: jobsheetId,
      stage: 'WorkOrder',
      status: 'in-progress',
      date: period.date,
      year: period.year,
      month: period.month,
      week_of_year: period.week_of_year,
      week_start: period.week_start,
      week_end: period.week_end,
      vehicle_no: header.vehicle_no,
      party_name: header.party_name,
      customer_name: header.customer_name,
      contact_no: header.contact_no,
      phone: header.phone,
      assignedManagerId: mgr.assignedManagerId,
      assignedManagerName: mgr.assignedManagerName,
      assignedManagerPhone: mgr.assignedManagerPhone,
      amount: lineTotal,
      final_settled_amount: 0,
      is_fault: 0,
      incentive_amount: 0,
      source_store: 'work_orders',
      source_id: woId,
      notes: `${woType}: ${personName}`,
      created_at: now,
      updated_at: now,
    };
    await dbOperations.insert('om_recent_jobs', recent);

    workOrders.push(header);
    recentJobs.push(recent);
  }

  // Mark jobsheet if we have an id
  if (jobsheetId) {
    try {
      await dbOperations.update('jobsheets', jobsheetId, {
        work_order_generated: 1,
        work_order_at: now,
        work_order_no: workOrders.map((w) => w.work_order_no).join(','),
        updated_at: now,
      });
    } catch {
      /* jobsheet may not exist yet */
    }
  }

  return { workOrders, recentJobs };
}

export function buildJobSheetDbPayload({
  vehicleNo,
  partyName,
  wheeler,
  contactNo,
  date,
  estimateItems,
  extraWork,
  estimateSubTotal,
  extraWorkSubTotal,
  discount,
  finalTotal,
  jobCtx,
  jobStatus,
  jobId,
}) {
  const mgr = getAssignedManagerFields(jobCtx);
  const now = new Date().toISOString();
  const jobUid = String(jobCtx?.job_uid || jobCtx?.jobUid || '').trim();
  return {
    jobId: jobId || null,
    vehicle_no: vehicleNo || '',
    party_name: partyName || '',
    contact_no: contactNo || jobCtx?.contactNo || '',
    phone: contactNo || jobCtx?.contactNo || jobCtx?.phone || '',
    wheeler: wheeler || '',
    date: date || now.slice(0, 10),
    ...(jobCtx?.jobSheetDate ? { jobsheet_date: jobCtx.jobSheetDate } : {}),
    ...(jobUid ? { job_uid: jobUid, jobUid } : {}),
    status: jobStatus,
    // Local UI shape (IndexedDB keeps full object)
    inspection_items: estimateItems,
    extra_work: extraWork,
    // MySQL-safe packing (resource_service only keeps SQL columns)
    items: {
      inspection_items: estimateItems,
      extra_work: extraWork,
    },
    subtotal_inspection: estimateSubTotal,
    subtotal_extra: extraWorkSubTotal,
    discount: Number(discount) || 0,
    total: finalTotal,
    total_amount: finalTotal,
    grand_total: finalTotal,
    ...mgr,
    assignedManager: normalizeAssignedManager(jobCtx),
    created_at: now,
    updated_at: now,
  };
}
