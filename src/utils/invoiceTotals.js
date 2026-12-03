export const GST_RATE = 18;

/** Sell invoice held out of the GST ledger until it is released. */
export const isInvoiceGstStopped = (inv) => {
  const value = inv?.gst_stopped;
  return value === true || value === 1 || value === '1' || value === 'true';
};

const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

const round2 = (v) => parseFloat(Number(v || 0).toFixed(2));

const parseItems = (raw) => {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

const itemLineTotal = (item) => {
  const direct = num(item?.total ?? item?.amount ?? item?.line_total);
  if (direct > 0) return direct;
  const qty = num(item?.qty ?? item?.quantity);
  const rate = num(item?.rate ?? item?.price);
  return qty > 0 && rate > 0 ? qty * rate : 0;
};

/** Sale invoice maths: discount comes off the subtotal first, GST is charged on what is left. */
export const computeInvoiceTotals = ({ subtotal, discount = 0, roundOff = 0, gstType = 'CGST+SGST' }) => {
  const sub = num(subtotal);
  const disc = num(discount);
  const ro = num(roundOff);
  const taxable = Math.max(0, sub - disc);
  const tax = (taxable * GST_RATE) / 100;
  const isIgst = String(gstType || '').toUpperCase() === 'IGST';
  return {
    subtotal: sub,
    discount: disc,
    taxable,
    tax,
    cgst: isIgst ? 0 : tax / 2,
    sgst: isIgst ? 0 : tax / 2,
    igst: isIgst ? tax : 0,
    roundOff: ro,
    total: round2(taxable + tax + ro),
  };
};

/** Sum of invoice line totals (qty×rate / amount / total). */
export const invoiceItemsSubtotal = (inv) =>
  parseItems(inv?.items).reduce((sum, item) => sum + itemLineTotal(item), 0);

/**
 * Full GST breakdown for list / ledger / print when stored tax columns are 0
 * but items (or bill total) still hold the real figure.
 */
export const resolveInvoiceGstBreakdown = (inv) => {
  const gstType = inv?.gst_type || inv?.gstType || 'CGST+SGST';
  const isIgst = String(gstType).toUpperCase() === 'IGST';
  const disc = num(inv?.discount);
  const ro = num(inv?.round_off);
  const itemsSub = invoiceItemsSubtotal(inv);
  const sub = num(inv?.subtotal) > 0 ? num(inv.subtotal) : itemsSub;

  let taxable = 0;
  if (inv?.taxable_amount != null && inv.taxable_amount !== '' && num(inv.taxable_amount) > 0) {
    taxable = num(inv.taxable_amount);
  } else if (sub > 0) {
    const taxStored =
      num(inv?.tax) || num(inv?.tax_amount) || num(inv?.cgst) + num(inv?.sgst) + num(inv?.igst);
    if (disc > 0 && taxStored > 0) {
      const afterDiscount = Math.max(0, sub - disc);
      const rate = GST_RATE / 100;
      taxable =
        Math.abs(taxStored - afterDiscount * rate) < Math.abs(taxStored - sub * rate)
          ? afterDiscount
          : sub;
    } else {
      taxable = Math.max(0, sub - disc);
    }
  }

  let tax = num(inv?.tax) || num(inv?.tax_amount);
  let cgst = num(inv?.cgst);
  let sgst = num(inv?.sgst);
  let igst = num(inv?.igst);
  if (tax <= 0 && (cgst > 0 || sgst > 0 || igst > 0)) {
    tax = cgst + sgst + igst;
  }

  // Recover from items when tax columns were wiped (common after sync / partial save).
  if (taxable > 0 && tax <= 0) {
    tax = (taxable * GST_RATE) / 100;
    cgst = isIgst ? 0 : tax / 2;
    sgst = isIgst ? 0 : tax / 2;
    igst = isIgst ? tax : 0;
    return {
      subtotal: round2(sub),
      taxable: round2(taxable),
      tax: round2(tax),
      cgst: round2(cgst),
      sgst: round2(sgst),
      igst: round2(igst),
      total: round2(taxable + tax + ro),
      gstType,
    };
  }

  // Last resort: bill total is taxable + 18% GST → back-solve.
  if (taxable <= 0 && tax <= 0) {
    const bill =
      num(inv?.final_settled_amount ?? inv?.finalSettledAmount) ||
      num(inv?.total) ||
      num(inv?.total_amount) ||
      num(inv?.totalAmount);
    if (bill > 0) {
      const rate = GST_RATE / 100;
      taxable = round2(bill / (1 + rate));
      tax = round2(bill - taxable);
      cgst = isIgst ? 0 : tax / 2;
      sgst = isIgst ? 0 : tax / 2;
      igst = isIgst ? tax : 0;
      return {
        subtotal: taxable,
        taxable,
        tax,
        cgst: round2(cgst),
        sgst: round2(sgst),
        igst: round2(igst),
        total: round2(bill),
        gstType,
      };
    }
  }

  if (tax > 0 && cgst <= 0 && sgst <= 0 && igst <= 0) {
    cgst = isIgst ? 0 : tax / 2;
    sgst = isIgst ? 0 : tax / 2;
    igst = isIgst ? tax : 0;
  }

  const totalStored =
    num(inv?.total) ||
    num(inv?.total_amount) ||
    num(inv?.totalAmount) ||
    num(inv?.final_settled_amount ?? inv?.finalSettledAmount);

  return {
    subtotal: round2(sub),
    taxable: round2(taxable),
    tax: round2(tax),
    cgst: round2(cgst),
    sgst: round2(sgst),
    igst: round2(igst),
    total: round2(totalStored > 0 ? totalStored : taxable + tax + ro),
    gstType,
  };
};

/**
 * Taxable value of a saved invoice. Falls back to line items / bill total when
 * subtotal was wiped to 0.
 */
export const invoiceTaxableAmount = (inv) => resolveInvoiceGstBreakdown(inv).taxable;

/**
 * Display / list total for an invoice when stored money columns were wiped to 0
 * but line items (and sometimes tax) still hold the real figure.
 */
export const resolveInvoiceBillTotal = (inv) => {
  const settled = num(inv?.final_settled_amount ?? inv?.finalSettledAmount);
  if (settled > 0) return settled;
  const stored =
    num(inv?.total) ||
    num(inv?.total_amount) ||
    num(inv?.totalAmount) ||
    num(inv?.grand_total) ||
    num(inv?.grandTotal);
  if (stored > 0) return stored;
  return resolveInvoiceGstBreakdown(inv).total;
};
