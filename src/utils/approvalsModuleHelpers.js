/**
 * Soft-mailbox approvals — personal inbox by recipient user_id / branch_id.
 * Save/Print stay free; this only writes approval_requests.
 */
import { toast } from 'sonner';
import { dbOperations, ensureStore, getDB } from '@/lib/db';
import { broadcastDataChange } from '@/utils/dataSync';
import { useAuthStore } from '@/store/authManagementStore';

export const APPROVAL_STORE = 'approval_requests';

/** Canonical request types (single source of truth) */
export const REQUEST_TYPES = [
  { id: 'estimate_discount', label: 'Estimate Discount' },
  { id: 'invoice_making', label: 'Invoice Making' },
  { id: 'labour_bill', label: 'Labour Bill' },
  { id: 'job_sheet', label: 'Job Sheet' },
  { id: 'inspection_final', label: 'Inspection Final Check' },
  { id: 'gst_report', label: 'GST Report Approvals' },
  { id: 'vendor_ledger', label: 'Vendor Ledger' },
  { id: 'leave_request', label: 'Leave Request' },
  { id: 'purchase', label: 'Purchase / Challan' },
  { id: 'sell_challan', label: 'Sell Challan' },
  { id: 'om_incentive', label: 'O&M Incentive Report' },
  { id: 'om_parking', label: 'Parking / Deal Not Done' },
  { id: 'expense', label: 'Expense / Payment' },
  { id: 'general', label: 'General / Other' },
];

export const APPROVAL_PRIORITIES = [
  { id: 'low', label: 'Low' },
  { id: 'normal', label: 'Normal' },
  { id: 'high', label: 'High' },
  { id: 'urgent', label: 'Urgent' },
];

export function typeLabel(id) {
  return REQUEST_TYPES.find((t) => t.id === id)?.label || id || 'General';
}

function newId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `apr_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function normalizeIdList(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((x) => String(x)).filter(Boolean);
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map((x) => String(x)).filter(Boolean);
    } catch {
      return raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return [];
}

/** Extract recipient user ids from a request record */
export function getRecipientIds(record) {
  if (!record) return [];
  const fromField = normalizeIdList(record.recipient_ids);
  if (fromField.length) return fromField;
  const fromJson = normalizeIdList(record.data_json?.recipient_ids);
  if (fromJson.length) return fromJson;
  // single recipient fields
  if (record.recipient_id) return [String(record.recipient_id)];
  return [];
}

export function getToBranchIds(record) {
  if (!record) return [];
  const fromField = normalizeIdList(record.to_branch_ids);
  if (fromField.length) return fromField;
  return normalizeIdList(record.data_json?.to_branch_ids);
}

export function getReadByIds(record) {
  return normalizeIdList(record?.read_by_ids || record?.data_json?.read_by_ids);
}

/**
 * Personal inbox: addressed to this user_id, or to their branch_id.
 * Legacy (no recipients): Master Admin only.
 */
export function isAddressedToMe(record, userId, branchId, { masterAdmin = false } = {}) {
  const uid = String(userId || '');
  const bid = String(branchId || '');
  const recipients = getRecipientIds(record);
  const toBranches = getToBranchIds(record);

  if (recipients.length || toBranches.length) {
    if (uid && recipients.includes(uid)) return true;
    if (bid && toBranches.includes(bid)) return true;
    return false;
  }

  // Legacy rows without recipients → Master Admin inbox
  return !!masterAdmin;
}

export function isUnreadForMe(record, userId) {
  if ((record?.status || 'pending') !== 'pending') return false;
  const reads = getReadByIds(record);
  if (reads.includes(String(userId || ''))) return false;
  // legacy
  if (!getRecipientIds(record).length && record.read_by_admin) return false;
  return true;
}

function requesterContext() {
  const state = useAuthStore.getState?.() || {};
  // useAuthStore wrapper may not expose branches — try raw store fields if present
  const user = state.user;
  const profile = state.profile;
  const userId = user?.id || profile?.user_id || '';
  const branchId = profile?.branch_id || user?.branch_id || '';
  return {
    requester_id: userId,
    requester_name: profile?.name || user?.name || user?.email || 'User',
    requester_email: profile?.email || user?.email || '',
    requester_role: profile?.role || user?.role || '',
    branch_id: branchId || null,
    branch_name: profile?.branch_name || null,
  };
}

/**
 * Build a draft payload for the confirm modal (caller may override fields).
 * @param {object} partial
 */
export function buildApprovalPayload(partial = {}) {
  const ctx = requesterContext();
  const type = partial.request_type || 'general';
  const vehicle = String(partial.vehicle_no || '').trim();
  const party = String(partial.party_name || '').trim();
  const amount = partial.amount != null && partial.amount !== '' ? Number(partial.amount) : null;
  const defaultSubject =
    partial.subject ||
    `${typeLabel(type)}${vehicle ? ` · ${vehicle}` : ''}${party ? ` · ${party}` : ''}`;

  const recipients = Array.isArray(partial.recipients) ? partial.recipients : [];
  const recipient_ids = recipients.length
    ? recipients.map((r) => String(r.id))
    : normalizeIdList(partial.recipient_ids);
  const recipient_names = recipients.length
    ? recipients.map((r) => r.name || r.id)
    : partial.recipient_names || [];
  const to_branch_ids = recipients.length
    ? [...new Set(recipients.map((r) => r.branch_id).filter(Boolean).map(String))]
    : normalizeIdList(partial.to_branch_ids);

  return {
    request_type: type,
    subject: defaultSubject,
    message: partial.message || '',
    amount: Number.isFinite(amount) ? amount : null,
    priority: partial.priority || 'normal',
    vehicle_no: vehicle || null,
    party_name: party || null,
    branch_name: partial.branch_name || ctx.branch_name || '—',
    branch_id: partial.branch_id ?? ctx.branch_id,
    reference_type: partial.reference_type || null,
    reference_id: partial.reference_id || null,
    data_json: partial.data_json || null,
    recipients,
    recipient_ids,
    recipient_names,
    to_branch_ids,
    ...ctx,
    ...(partial.requester_name ? { requester_name: partial.requester_name } : {}),
  };
}

/**
 * Persist pending approval request (soft mailbox — no locks).
 * @param {object} payload from buildApprovalPayload / modal
 * @returns {Promise<object|null>} saved record
 */
export async function sendForApproval(payload) {
  const subject = String(payload?.subject || '').trim();
  const message = String(payload?.message || '').trim();
  if (!subject) {
    toast.error('Subject is required');
    return null;
  }
  if (!message) {
    toast.error('Message / reason is required');
    return null;
  }

  const recipient_ids = normalizeIdList(payload.recipient_ids);
  const recipients = Array.isArray(payload.recipients) ? payload.recipients : [];
  const ids =
    recipient_ids.length > 0
      ? recipient_ids
      : recipients.map((r) => String(r.id)).filter(Boolean);

  if (!ids.length) {
    toast.error('Select at least one person to send to');
    return null;
  }

  const recipient_names =
    (Array.isArray(payload.recipient_names) && payload.recipient_names.length
      ? payload.recipient_names
      : recipients.map((r) => r.name || r.id)) || [];
  const to_branch_ids = normalizeIdList(payload.to_branch_ids).length
    ? normalizeIdList(payload.to_branch_ids)
    : [...new Set(recipients.map((r) => r.branch_id).filter(Boolean).map(String))];

  const ctx = requesterContext();
  const now = new Date().toISOString();
  const record = {
    id: newId(),
    status: 'pending',
    request_type: payload.request_type || 'general',
    subject,
    message,
    amount: payload.amount != null && payload.amount !== '' ? parseFloat(payload.amount) || 0 : null,
    priority: payload.priority || 'normal',
    requester_id: payload.requester_id || ctx.requester_id,
    requester_name: payload.requester_name || ctx.requester_name,
    requester_email: payload.requester_email || ctx.requester_email,
    requester_role: payload.requester_role || ctx.requester_role,
    branch_id: payload.branch_id ?? ctx.branch_id,
    branch_name: String(payload.branch_name || ctx.branch_name || '—').trim() || '—',
    vehicle_no: payload.vehicle_no || null,
    party_name: payload.party_name || null,
    reference_type: payload.reference_type || null,
    reference_id: payload.reference_id || null,
    recipient_ids: ids,
    recipient_names,
    to_branch_ids,
    read_by_ids: [],
    admin_note: null,
    reviewed_by_id: null,
    reviewed_by_name: null,
    reviewed_at: null,
    read_by_admin: 0,
    notify_requester: 0,
    data_json: {
      ...(payload.data_json && typeof payload.data_json === 'object' ? payload.data_json : {}),
      recipient_ids: ids,
      recipient_names,
      to_branch_ids,
      read_by_ids: [],
    },
    created_at: now,
    updated_at: now,
  };

  await ensureStore(APPROVAL_STORE);
  try {
    await dbOperations.insert(APPROVAL_STORE, record);
  } catch (apiErr) {
    // Live API often 404s until the approvals table is on the server.
    // Keep the mailbox usable on this browser either way.
    console.warn('[approvals] server save failed, saving locally', apiErr);
    try {
      const database = await getDB();
      await database.table(APPROVAL_STORE).put(record);
    } catch (localErr) {
      console.error(localErr);
      toast.error(apiErr?.message || 'Approval send failed');
      return null;
    }
  }
  try {
    broadcastDataChange(APPROVAL_STORE, 'created', { id: record.id });
  } catch {
    /* ignore */
  }
  const who = recipient_names.filter(Boolean).slice(0, 3).join(', ');
  toast.success(
    who
      ? `Sent to ${who}${recipient_names.length > 3 ? ` +${recipient_names.length - 3}` : ''}`
      : 'Sent for Approvals'
  );
  return record;
}
