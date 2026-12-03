/**
 * One vendor payment = one voucher + one vendor-ledger debit, locked by reference_id.
 * Manual ledger debit and Accounts → Voucher both go through this so they cannot double-post.
 */
import { dbOperations, generateUUID } from '@/lib/db';
import { broadcastDataChange } from '@/utils/dataSync';

const dayOf = (v) => String(v || '').slice(0, 10);
const money = (v) => Math.round((parseFloat(v) || 0) * 100) / 100;
const normText = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');

const CHANNEL_ALIASES = {
  cash: ['cash', 'nagd', 'nagad', 'नकद'],
  upi: ['upi', 'phone pe', 'phonepe', 'gpay', 'google pe', 'googlepay', 'paytm'],
  bank: ['bank', 'online', 'neft', 'rtgs', 'imps', 'cheque', 'check'],
};

export const isVendorPaymentLedger = (entry) =>
  money(entry?.debit_amount ?? entry?.debit) > 0 && money(entry?.credit_amount ?? entry?.credit) === 0;

const paymentChannel = (text, mode) => {
  const t = normText(`${mode || ''} ${text || ''}`);
  for (const [channel, aliases] of Object.entries(CHANNEL_ALIASES)) {
    if (aliases.some((alias) => t.includes(alias))) return channel;
  }
  return '';
};

const distinctivePaymentText = (text) => {
  const t = normText(text);
  if (!t || t.startsWith('payment')) return '';
  return t;
};

/** Same-day nagad vs online / google-pe vs phone-pe stay two rows. Empty vs UPI locks. */
const samePaymentChannel = (aText, aMode, bText, bMode) => {
  const a = paymentChannel(aText, aMode);
  const b = paymentChannel(bText, bMode);
  if (a && b && a !== b) return false;
  const da = distinctivePaymentText(aText);
  const db = distinctivePaymentText(bText);
  if (da && db && da !== db && da.slice(0, 24) !== db.slice(0, 24) && !da.includes(db) && !db.includes(da)) {
    return false;
  }
  return true;
};

export async function nextVendorVoucherNo(voucherDate) {
  const all = (await dbOperations.getAll('vouchers')) || [];
  const d = voucherDate ? new Date(`${dayOf(voucherDate)}T00:00:00`) : new Date();
  const year = String(d.getFullYear()).slice(-2);
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const prefix = `V${year}${month}`;
  const existing = all.filter((v) => String(v.voucher_no || '').startsWith(prefix));
  return `${prefix}${String(existing.length + 1).padStart(4, '0')}`;
}

function paymentFingerprintMatch(row, { vendorId, date, amount, particulars, paymentMode }) {
  if (String(row.vendor_id || '') !== String(vendorId || '')) return false;
  if (dayOf(row.entry_date) !== dayOf(date)) return false;
  if (money(row.debit_amount ?? row.debit) !== money(amount)) return false;
  if (money(row.credit_amount ?? row.credit) > 0) return false;
  return samePaymentChannel(
    row.work || row.particulars,
    row.payment_mode,
    particulars,
    paymentMode
  );
}

function voucherFingerprintMatch(row, { vendorId, date, amount, particulars, paymentMode }) {
  if (String(row.payee_type || '').toLowerCase() !== 'vendor') return false;
  if (String(row.payee_id || '') !== String(vendorId || '')) return false;
  if (dayOf(row.voucher_date || row.date) !== dayOf(date)) return false;
  if (money(row.amount) !== money(amount)) return false;
  return samePaymentChannel(
    row.particulars,
    row.payment_mode,
    particulars,
    paymentMode
  );
}

/**
 * Create or reuse the locked pair. Never inserts a second ledger debit / voucher
 * for the same vendor + date + amount + similar text.
 */
export async function upsertLinkedVendorPayment({
  vendorId,
  vendorName = '',
  date,
  amount,
  paymentMode = 'cash',
  particulars = '',
  notes = '',
  voucherId = null,
  ledgerId = null,
  voucherNo = '',
} = {}) {
  const amt = money(amount);
  if (!vendorId) throw new Error('Vendor is required');
  if (amt <= 0) throw new Error('Payment amount must be greater than 0');
  const entryDate = dayOf(date);
  const text = particulars || 'Payment Voucher';

  const [ledgers, vouchers] = await Promise.all([
    dbOperations.getAll('vendor_ledger_entries', { forceRefresh: true }),
    dbOperations.getAll('vouchers', { forceRefresh: true }),
  ]);
  const liveLedgers = (ledgers || []).filter((r) => !r?.deleted_at);
  const liveVouchers = (vouchers || []).filter((r) => !r?.deleted_at);

  let voucher =
    (voucherId && liveVouchers.find((v) => String(v.id) === String(voucherId))) ||
    liveVouchers.find((v) =>
      voucherFingerprintMatch(v, {
        vendorId,
        date: entryDate,
        amount: amt,
        particulars: text,
        paymentMode,
      })
    ) ||
    null;

  let ledger =
    (ledgerId && liveLedgers.find((r) => String(r.id) === String(ledgerId))) ||
    (voucher &&
      liveLedgers.find(
        (r) => r.reference_type === 'voucher' && String(r.reference_id) === String(voucher.id)
      )) ||
    liveLedgers.find((r) =>
      paymentFingerprintMatch(r, {
        vendorId,
        date: entryDate,
        amount: amt,
        particulars: text,
        paymentMode,
      })
    ) ||
    null;

  if (ledger?.reference_id && !voucher) {
    voucher = liveVouchers.find((v) => String(v.id) === String(ledger.reference_id)) || null;
  }

  const now = new Date().toISOString();
  const vid = voucher?.id || voucherId || `v_${Date.now()}`;
  const lid = ledger?.id || ledgerId || `vle_${Date.now()}_${generateUUID().slice(0, 8)}`;
  const vno = voucher?.voucher_no || voucherNo || (await nextVendorVoucherNo(entryDate));

  const voucherPayload = {
    ...(voucher || {}),
    id: vid,
    voucher_date: entryDate,
    voucher_no: vno,
    payee_type: 'vendor',
    payee_id: vendorId,
    payee_name: vendorName || voucher?.payee_name || '',
    amount: amt,
    payment_mode: paymentMode || voucher?.payment_mode || 'cash',
    particulars: text,
    notes: notes || voucher?.notes || '',
    updated_at: now,
  };

  const ledgerPayload = {
    ...(ledger || {}),
    id: lid,
    vendor_id: vendorId,
    entry_date: entryDate,
    vehicle_no: ledger?.vehicle_no || '',
    owner_name: ledger?.owner_name || '',
    work: text,
    particulars: text,
    category: 'Payment',
    debit_amount: amt,
    credit_amount: 0,
    debit: amt,
    credit: 0,
    payment_mode: paymentMode || ledger?.payment_mode || voucherPayload.payment_mode,
    reference_type: 'voucher',
    reference_id: vid,
    reference_no: vno,
    entry_type: 'voucher',
    notes: notes || ledger?.notes || '',
    updated_at: now,
  };

  if (voucher) {
    await dbOperations.update('vouchers', vid, voucherPayload);
  } else {
    await dbOperations.insert('vouchers', { ...voucherPayload, created_at: voucherPayload.created_at || now });
  }

  if (ledger) {
    await dbOperations.update('vendor_ledger_entries', lid, ledgerPayload);
  } else {
    await dbOperations.insert('vendor_ledger_entries', {
      ...ledgerPayload,
      created_at: ledgerPayload.created_at || now,
    });
  }

  broadcastDataChange('voucher', voucher ? 'update' : 'created', {
    voucher: voucherPayload,
    payee_type: 'vendor',
    payee_id: vendorId,
  });
  broadcastDataChange('vendor_ledger_entries', ledger ? 'update' : 'add', {
    ...ledgerPayload,
    vendor_id: vendorId,
  });

  return { voucher: voucherPayload, ledger: ledgerPayload };
}

export async function updateLinkedVendorPayment(voucherId, voucherData) {
  const amt = money(voucherData.amount);
  await dbOperations.update('vouchers', voucherId, {
    ...voucherData,
    amount: amt,
    id: voucherId,
  });
  const ledgers = (await dbOperations.getAll('vendor_ledger_entries')) || [];
  const matching = ledgers.find(
    (e) => !e?.deleted_at && e.reference_type === 'voucher' && String(e.reference_id) === String(voucherId)
  );
  if (matching) {
    await dbOperations.update('vendor_ledger_entries', matching.id, {
      entry_date: voucherData.voucher_date,
      debit_amount: amt,
      credit_amount: 0,
      debit: amt,
      credit: 0,
      payment_mode: voucherData.payment_mode || matching.payment_mode || '',
      particulars: voucherData.particulars || matching.particulars,
      work: voucherData.particulars || matching.work || 'Payment Voucher',
      notes: voucherData.notes || matching.notes || '',
      reference_type: 'voucher',
      reference_id: voucherId,
      entry_type: 'voucher',
    });
  } else if (voucherData.payee_type === 'vendor' && voucherData.payee_id) {
    await upsertLinkedVendorPayment({
      vendorId: voucherData.payee_id,
      vendorName: voucherData.payee_name,
      date: voucherData.voucher_date,
      amount: amt,
      paymentMode: voucherData.payment_mode,
      particulars: voucherData.particulars,
      notes: voucherData.notes,
      voucherId,
    });
  }
}

export async function deleteLinkedVendorPayment({ ledgerId, voucherId } = {}) {
  let vid = voucherId;
  let lid = ledgerId;
  if (lid && !vid) {
    const row = await dbOperations.getById('vendor_ledger_entries', lid).catch(() => null);
    vid = row?.reference_id || null;
  }
  if (vid && !lid) {
    const ledgers = (await dbOperations.getAll('vendor_ledger_entries')) || [];
    const row = ledgers.find(
      (e) => e.reference_type === 'voucher' && String(e.reference_id) === String(vid)
    );
    lid = row?.id || null;
  }
  if (lid) {
    await dbOperations.delete('vendor_ledger_entries', lid);
    broadcastDataChange('vendor_ledger_entries', 'delete', { id: lid });
  }
  if (vid) {
    await dbOperations.delete('vouchers', vid);
    broadcastDataChange('voucher', 'deleted', { id: vid, payee_type: 'vendor' });
  }
}

export async function findVoucherForLedgerEntry(entry) {
  if (!entry) return null;
  const all = (await dbOperations.getAll('vouchers')) || [];
  if (entry.reference_id) {
    const hit = all.find((v) => String(v.id) === String(entry.reference_id));
    if (hit) return hit;
  }
  return (
    all.find((v) =>
      voucherFingerprintMatch(v, {
        vendorId: entry.vendor_id,
        date: entry.entry_date,
        amount: entry.debit_amount ?? entry.debit,
        particulars: entry.work || entry.particulars,
        paymentMode: entry.payment_mode,
      })
    ) || null
  );
}
