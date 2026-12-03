import { getFinalSettledAmount, parseMoney } from '@/utils/settledAmount';

/** Both columns must move together. The API keeps debit_amount when only debit changes. */
export const ledgerDebit = (amount) => {
  const n = parseMoney(amount);
  return { debit: n, debit_amount: n, credit: 0, credit_amount: 0 };
};

export const ledgerCredit = (amount) => {
  const n = parseMoney(amount);
  return { debit: 0, debit_amount: 0, credit: n, credit_amount: n };
};

export const isInvoiceLedgerRow = (entry) =>
  entry?.type === 'invoice' || entry?.reference_type === 'invoice';

const norm = (value) => String(value || '').trim().toLowerCase();

/** Invoice number must match as its own token, not as a prefix of a longer number. */
export const textHasInvoiceNo = (text, invoiceNo) => {
  const hay = norm(text);
  const needle = norm(invoiceNo);
  if (!needle || !hay.includes(needle)) return false;
  let from = 0;
  while (from < hay.length) {
    const idx = hay.indexOf(needle, from);
    if (idx === -1) return false;
    const after = hay[idx + needle.length];
    if (!after || !/[a-z0-9]/.test(after)) return true;
    from = idx + needle.length;
  }
  return false;
};

export const invoiceNumberOf = (invoice) =>
  String(invoice?.invoice_no || invoice?.invoice_number || '').trim();

/**
 * The sell-invoice total the list shows. One invoice debit row per invoice is
 * aligned to this figure when the ledger is opened or the invoice is edited.
 */
export const findInvoiceForLedgerEntry = (entry, invoices) => {
  if (!isInvoiceLedgerRow(entry) || !(parseMoney(entry?.debit) > 0)) return null;
  const list = Array.isArray(invoices) ? invoices : [];
  const ref = String(entry?.reference_id || '');
  if (ref) {
    const byId = list.find((inv) => inv?.id && String(inv.id) === ref);
    if (byId) return byId;
  }
  const entryNo = norm(entry?.invoice_no);
  if (entryNo) {
    const byNo = list.filter((inv) => norm(invoiceNumberOf(inv)) === entryNo);
    if (byNo.length === 1) return byNo[0];
  }
  const described = list.filter((inv) => textHasInvoiceNo(entry?.description, invoiceNumberOf(inv)));
  return described.length === 1 ? described[0] : null;
};

export const invoiceLedgerAmount = (invoice) => {
  const amount = getFinalSettledAmount(invoice);
  return amount > 0 ? amount : 0;
};
