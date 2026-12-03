/**
 * Final Settled Amount is the money source of truth for jobs / challans /
 * invoices / incentive (NOT labour or vendor modules / NOT customer ledger).
 */

export const parseMoney = (value) => {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : 0;
};

/** Prefer final settled; fall back to billed total when settled was never set. */
export const getFinalSettledAmount = (record, fallbacks = {}) => {
  if (!record || typeof record !== 'object') {
    return parseMoney(fallbacks.default ?? 0);
  }
  const settled = parseMoney(
    record.final_settled_amount ?? record.finalSettledAmount
  );
  if (settled > 0) return settled;

  return parseMoney(
    fallbacks.explicit ??
      record.total ??
      record.total_amount ??
      record.totalAmount ??
      record.grand_total ??
      record.grandTotal ??
      fallbacks.default ??
      0
  );
};

const normKey = (v) => String(v || '').trim().toLowerCase();
const normPlate = (v) => String(v || '').replace(/[\s-]/g, '').toLowerCase();

export const revisionTime = (row) => {
  const raw = row?.updated_at || row?.updatedAt || row?.created_at || row?.createdAt || row?.date || '';
  const t = Date.parse(raw);
  return Number.isFinite(t) ? t : 0;
};

/** Newer settled figure wins. Without timestamps, the larger stored figure stays. */
export const pickSettled = (prevSettled, prevAt, nextSettled, nextAt) => {
  if (prevAt && nextAt && prevAt !== nextAt) {
    return nextAt > prevAt ? nextSettled : prevSettled;
  }
  return Math.max(prevSettled || 0, nextSettled || 0);
};

const paidFromReceiptUpdates = (record) => {
  const updates = record?.payment_receipt_updates;
  if (!Array.isArray(updates) || updates.length === 0) return 0;
  return updates.reduce((sum, row) => sum + parseMoney(row?.amount ?? row?.payment_amount), 0);
};

/**
 * Build settlement index from cash_receipts + sell_challans.
 * Keys: challan_no and normalized vehicle plate.
 */
export const buildSettlementIndex = (cashReceipts = [], challans = []) => {
  const byChallan = {};
  const byVehicle = {};

  const merge = (bucket, key, patch) => {
    if (!key) return;
    const prev = bucket[key] || { settled: 0, paid: 0, due: null, hasSettlement: false, settledAt: 0 };
    const nextAt = patch.at || 0;
    const settledWins = nextAt && prev.settledAt && nextAt !== prev.settledAt
      ? nextAt > prev.settledAt
      : (patch.settled || 0) >= (prev.settled || 0);
    const nextDue = settledWins && patch.due != null
      ? patch.due
      : patch.due != null
        ? (prev.due == null ? patch.due : Math.min(prev.due, patch.due))
        : prev.due;
    bucket[key] = {
      settled: pickSettled(prev.settled, prev.settledAt, patch.settled || 0, nextAt),
      settledAt: Math.max(prev.settledAt || 0, nextAt),
      // Each receipt is its own payment and is added. A challan total is one figure:
      // the newer challan replaces it, it is not stacked on the old total.
      paid: patch.sumPaid
        ? (prev.paid || 0) + (patch.paid || 0)
        : (nextAt && prev.settledAt && nextAt !== prev.settledAt
          ? (nextAt > prev.settledAt ? (patch.paid || 0) : (prev.paid || 0))
          : Math.max(prev.paid || 0, patch.paid || 0)),
      due: nextDue,
      hasSettlement: prev.hasSettlement || !!patch.hasSettlement || (patch.settled || 0) > 0.009,
    };
  };

  (cashReceipts || []).forEach((rc) => {
    if (!rc || rc.source === 'estimate') return;
    const settled = parseMoney(rc.final_settled_amount ?? rc.finalSettledAmount);
    const paid = parseMoney(rc.amount ?? rc.payment_received);
    const hasDue = rc.due_amount != null || rc.dueAmount != null;
    const due = hasDue ? parseMoney(rc.due_amount ?? rc.dueAmount) : null;
    const cn = normKey(rc.challan_no || rc.challanNo);
    const vn = normPlate(rc.vehicle_no || rc.vehicleNo);
    const patch = {
      settled,
      paid,
      due,
      at: revisionTime(rc),
      sumPaid: true,
      hasSettlement: settled > 0.009 || paid > 0.009,
    };
    merge(byChallan, cn, patch);
    merge(byVehicle, vn, patch);
  });

  (challans || []).forEach((ch) => {
    if (!ch) return;
    const settled = parseMoney(ch.final_settled_amount ?? ch.finalSettledAmount);
    const paid = Math.max(
      parseMoney(ch.payment_received ?? ch.paymentReceived),
      paidFromReceiptUpdates(ch)
    );
    const hasDue =
      ch.due_amount != null ||
      ch.dueAmount != null ||
      ch.balance_due != null ||
      ch.balanceDue != null;
    const due = hasDue
      ? parseMoney(ch.due_amount ?? ch.dueAmount ?? ch.balance_due ?? ch.balanceDue)
      : settled > 0
        ? Math.max(0, settled - paid)
        : null;
    const cn = normKey(ch.challan_no || ch.challanNo);
    const vn = normPlate(ch.vehicle_no || ch.vehicleNo);
    const patch = {
      settled,
      paid,
      due,
      at: revisionTime(ch),
      sumPaid: false,
      hasSettlement: settled > 0.009 || paid > 0.009,
    };
    merge(byChallan, cn, patch);
    merge(byVehicle, vn, patch);
  });

  return { byChallan, byVehicle };
};

/** Apply settlement index onto report rows (challan / cash receipt truth). */
export const applySettlementIndex = (rows, index) => {
  if (!index) return rows || [];
  return (rows || []).map((r) => {
    const cn = normKey(r.challan_no || r.challanNo);
    const vn = normPlate(r.vehicle_no || r.vehicleNo);
    const hit =
      (cn && index.byChallan[cn]) ||
      (vn && index.byVehicle[vn]) ||
      null;

    const ownSettled = parseMoney(r.final_settled_amount ?? r.finalSettledAmount);
    const ownPaid = Math.max(
      parseMoney(r.payment_received ?? r.paymentReceived),
      paidFromReceiptUpdates(r)
    );
    const ownHasDue =
      r.due_amount != null ||
      r.dueAmount != null ||
      r.balance_due != null ||
      r.balanceDue != null;
    const ownDue = ownHasDue
      ? parseMoney(r.due_amount ?? r.dueAmount ?? r.balance_due ?? r.balanceDue)
      : null;

    const ownAt = revisionTime(r);
    const hitAt = hit?.settledAt || 0;
    const settled = pickSettled(ownSettled, ownAt, hit?.settled || 0, hitAt);
    const paid = Math.max(ownPaid, hit?.paid || 0);
    let due = ownDue;
    if (hit?.due != null) {
      if (ownAt && hitAt && ownAt !== hitAt) {
        due = ownAt >= hitAt ? (ownDue != null ? ownDue : hit.due) : hit.due;
      } else {
        due = due == null ? hit.due : Math.min(due, hit.due);
      }
    }
    if (due == null && settled > 0.009) {
      due = Math.max(0, settled - paid);
    }

    if (!(settled > 0.009) && !(paid > 0.009) && due == null) return r;

    return {
      ...r,
      final_settled_amount: settled > 0.009 ? settled : (r.final_settled_amount ?? null),
      payment_received: paid,
      due_amount: due == null ? r.due_amount : due,
      balance_due: due == null ? r.balance_due : due,
      _settlementFromChallan: true,
    };
  });
};

/** Enrich challan/invoice rows from cash_receipts settled amounts (legacy helper). */
export const enrichWithReceiptSettled = (rows, cashReceipts = []) => {
  const index = buildSettlementIndex(cashReceipts, []);
  return applySettlementIndex(rows, index);
};

/**
 * Incentive clear check — challan settlement only (no customer ledger).
 * Clear when settlement amount exists AND balance is ~0 (or paid covers settled).
 */
export const getChallanSettlementClear = (r) => {
  const explicitSettled = parseMoney(r.final_settled_amount ?? r.finalSettledAmount);
  const paid = Math.max(
    parseMoney(r.payment_received ?? r.paymentReceived),
    paidFromReceiptUpdates(r)
  );
  const dueRaw = r.due_amount ?? r.dueAmount ?? r.balance_due ?? r.balanceDue;
  const hasDueField = dueRaw != null && dueRaw !== '';
  const fieldDue = parseMoney(dueRaw);
  const calcDue = explicitSettled > 0 ? Math.max(0, explicitSettled - paid) : null;
  const balanceDue = hasDueField ? fieldDue : (calcDue != null ? calcDue : 0);
  const hasSettlement = explicitSettled > 0.009;
  const paidCovers = hasSettlement && paid + 0.009 >= explicitSettled;
  const clear = hasSettlement && (balanceDue <= 0.009 || paidCovers);
  // Prefer calculated clear balance when paid covers but due field is stale
  const effectiveDue = clear ? 0 : (paidCovers ? 0 : balanceDue);
  return {
    settled: explicitSettled,
    paid,
    balanceDue: effectiveDue,
    clear,
    hasSettlement,
  };
};
