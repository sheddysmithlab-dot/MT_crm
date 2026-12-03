import { dbOperations } from '@/lib/db';

const INVOICE_PREFIX = 'Mlw';

/** Indian financial year (Apr–Mar) prefix, e.g. "Mlw/26-27/" for any date between 1 Apr 2026 and 31 Mar 2027. */
export const getInvoicePrefix = (date = new Date()) => {
  const d = date instanceof Date ? date : new Date(date);
  const ref = Number.isNaN(d.getTime()) ? new Date() : d;
  const month = ref.getMonth();
  const year = ref.getFullYear();
  const fyStart = month < 3 ? year - 1 : year;
  const fyEnd = fyStart + 1;
  return `${INVOICE_PREFIX}/${String(fyStart).slice(-2)}-${String(fyEnd).slice(-2)}/`;
};

const invoiceNoOf = (inv) => String(inv?.invoice_no || inv?.invoice_number || '').trim();

/** Next number in the FY series after the highest existing sequence (gaps are not re-used). */
export const computeNextInvoiceNumber = (invoices, date = new Date()) => {
  const prefix = getInvoicePrefix(date);
  const prefixLower = prefix.toLowerCase();
  const maxSeq = (invoices || []).reduce((max, inv) => {
    const no = invoiceNoOf(inv);
    if (!no.toLowerCase().startsWith(prefixLower)) return max;
    const seq = parseInt(no.slice(prefix.length), 10);
    return Number.isFinite(seq) && seq > max ? seq : max;
  }, 0);
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
};

export const generateNextInvoiceNumber = async ({ date = new Date(), forceRefresh = false } = {}) => {
  const invoices = await dbOperations.getAll('invoices', forceRefresh ? { forceRefresh: true } : undefined);
  return computeNextInvoiceNumber(invoices, date);
};

export const isDuplicateInvoiceNoError = (err) => {
  const msg = String(err?.message || err || '');
  return /duplicate entry/i.test(msg) && /invoice_no/i.test(msg);
};

const bumpInvoiceNumber = (invoiceNo) => {
  const m = String(invoiceNo || '').match(/^(.*?)(\d+)$/);
  if (!m) return null;
  return `${m[1]}${String(parseInt(m[2], 10) + 1).padStart(m[2].length, '0')}`;
};

/**
 * Soft-deleted invoices are hidden from the list API but still hold their number in the
 * UNIQUE invoice_no index, so the "next" number can already be taken. On that duplicate
 * error, step to the following number and retry.
 */
export const insertInvoiceWithUniqueNumber = async (payload, { autoBump = true, maxAttempts = 50 } = {}) => {
  let invoiceNo = String(payload.invoice_no || '').trim();
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const invoice = await dbOperations.insert('invoices', { ...payload, invoice_no: invoiceNo });
      return { invoice, invoiceNo };
    } catch (err) {
      if (!isDuplicateInvoiceNoError(err)) throw err;
      if (!autoBump) {
        throw new Error(`Invoice No ${invoiceNo} pehle use ho chuka hai (delete kiye gaye invoice ka bhi ho sakta hai). Doosra number daalein.`);
      }
      const next = bumpInvoiceNumber(invoiceNo);
      if (!next) throw err;
      invoiceNo = next;
    }
  }
  throw new Error(`Invoice number free nahi mila (${maxAttempts} try ke baad). Last tried: ${invoiceNo}`);
};

export const isInvoiceNumberTaken = (invoices, invoiceNo) => {
  const target = String(invoiceNo || '').trim().toLowerCase();
  if (!target) return false;
  return (invoices || []).some((inv) => !inv?.deleted_at && invoiceNoOf(inv).toLowerCase() === target);
};
