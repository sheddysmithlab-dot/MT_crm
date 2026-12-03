import { useEffect, useMemo, useRef, useState } from 'react';
import { PlusCircle, Trash2, Save, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import Modal from '@/components/ui/Modal';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import ComboBox from '@/components/ui/ComboBox';
import { dbOperations, recalculateCustomerBalance } from '@/lib/db';
import headCache from '@/utils/headCacheManager';
import useMultiplierStore from '@/store/multiplierStore';
import useCompanyStore from '@/store/companyStore';
import useCustomerStore from '@/store/customerStore';
import { broadcastDataChange, SYNC_TYPES } from '@/utils/dataSync';
import { buildCustomerIdentityPatch, findCustomerByIdentity } from '@/utils/customerIdentity';
import {
  computeNextInvoiceNumber,
  insertInvoiceWithUniqueNumber,
  isDuplicateInvoiceNoError,
  isInvoiceNumberTaken,
} from '@/utils/invoiceNumber';
import { toItemsArray } from '@/utils/jsonField';
import { computeInvoiceTotals } from '@/utils/invoiceTotals';
import { textHasInvoiceNo } from '@/utils/invoiceLedgerSync';

const WHEELER_OPTIONS = ['4 wheel', '6 wheel', '10 wheel', '12 wheel', '14 wheel', '16 wheel', '18 wheel', '22 wheel'];

const PAYMENT_TYPES = ['Full Payment', 'Advance Payment', 'Partial Payment', 'Payment Due'];

const today = () => new Date().toISOString().split('T')[0];

const emptyDetails = () => ({
  invoiceNo: '',
  date: today(),
  vehicleNo: '',
  wheeler: '',
  partyName: '',
  contactNo: '',
  address: '',
  gstNumber: '',
});

const emptyItem = () => ({ item: '', category: '', cost: '', qty: 1, multiplier: 1 });

const money = (v) => (Number.isFinite(v) ? v : 0).toFixed(2);

/**
 * Saved invoices come in several item shapes (this form, Jobs > Invoice with cost × multiplier
 * and no qty, older challan-style productName/rate). The multiplier is derived from the stored
 * line total so an untouched edit keeps every amount unchanged.
 */
const toFormItem = (it) => {
  const cost = parseFloat(it?.cost ?? it?.rate) || 0;
  const qty = Math.max(1, parseFloat(it?.quantity ?? it?.qty) || 1);
  const storedTotal = parseFloat(it?.total) || 0;
  const multiplier =
    it?.multiplier != null && it.multiplier !== ''
      ? parseFloat(it.multiplier) || 1
      : cost > 0 && storedTotal > 0
        ? parseFloat((storedTotal / (cost * qty)).toFixed(4))
        : 1;
  return {
    item: it?.item || it?.item_name || it?.name || it?.productName || '',
    category: it?.category || '',
    condition: it?.condition || '',
    cost: cost ? String(cost) : '',
    qty,
    multiplier,
  };
};

const digitsOnly = (v) => String(v || '').replace(/\D/g, '').slice(-10);

const ledgerAmountChanged = (a, b) => Math.abs((parseFloat(a) || 0) - (parseFloat(b) || 0)) > 0.009;

const normKey = (v) => String(v || '').trim().toLowerCase();
const normPlate = (v) => normKey(v).replace(/[\s-]/g, '');

const loadStore = (store) =>
  dbOperations.getAll(store, { forceRefresh: true }).catch(() => dbOperations.getAll(store));

/** Job invoices keep the customer debit on the challan id, not the invoice id. */
const findLinkedChallans = (challans, original, fields, invoiceId) => {
  const invoiceNos = new Set([normKey(original?.invoice_no), normKey(fields?.invoice_no)].filter(Boolean));
  const challanNos = new Set([normKey(original?.challan_no), normKey(fields?.challan_no)].filter(Boolean));
  const direct = (challans || []).filter(
    (c) =>
      (c?.invoice_id && c.invoice_id === invoiceId) ||
      invoiceNos.has(normKey(c?.invoice_no)) ||
      challanNos.has(normKey(c?.challan_no))
  );
  if (direct.length > 0) return direct;
  // A direct sell invoice must not latch onto a job challan just because the vehicle matches.
  if (original?.source === 'Direct' && !original?.challan_no && !original?.jobId) return [];

  const vehicle = normPlate(original?.vehicle_no || fields?.vehicle_no);
  const party = normKey(original?.party_name || original?.customer_name || fields?.party_name);
  const date = String(original?.date || original?.invoice_date || fields?.date || '').slice(0, 10);
  if (!vehicle || !party) return [];
  const byJob = (challans || []).filter(
    (c) =>
      normPlate(c?.vehicle_no) === vehicle &&
      normKey(c?.party_name || c?.customer_name) === party &&
      (!date || String(c?.date || '').slice(0, 10) === date)
  );
  return byJob.length === 1 ? byJob : [];
};

const inputClass =
  'w-full mt-1 p-2 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white';

const NewSellInvoiceModal = ({ isOpen, onClose, onSaved, invoice: editingInvoice = null }) => {
  const isEdit = Boolean(editingInvoice?.id);
  const { getCategoryMultiplier } = useMultiplierStore();
  const companyGstin = useCompanyStore((s) => s.companyDetails?.gstin || '');
  const { fetchCustomers } = useCustomerStore();

  const [details, setDetails] = useState(emptyDetails);
  const [items, setItems] = useState([emptyItem()]);
  const [gstType, setGstType] = useState('CGST+SGST');
  const [discount, setDiscount] = useState('');
  const [roundOff, setRoundOff] = useState('');
  const [paymentType, setPaymentType] = useState('Payment Due');
  const [paymentReceived, setPaymentReceived] = useState('');
  const [customers, setCustomers] = useState([]);
  const [inventoryItems, setInventoryItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [existingInvoices, setExistingInvoices] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);
  const [saving, setSaving] = useState(false);
  const invoiceNoTouched = useRef(false);
  const gstTypeTouched = useRef(false);
  const initialSnapshot = useRef('');

  const resetForm = () => {
    setDetails(emptyDetails());
    setItems([emptyItem()]);
    setGstType('CGST+SGST');
    setDiscount('');
    setRoundOff('');
    setPaymentType('Payment Due');
    setPaymentReceived('');
    setSelectedCustomerId(null);
    invoiceNoTouched.current = false;
    gstTypeTouched.current = false;
    initialSnapshot.current = '';
  };

  const snapshotOf = (s) =>
    JSON.stringify([s.details, s.items, s.gstType, s.discount, s.roundOff, s.paymentType, s.paymentReceived]);

  const prefillFromInvoice = (inv, custs) => {
    const customer = (custs || []).find((c) => c.id === inv.customer_id) || null;
    const formItems = toItemsArray(inv.items).map(toFormItem);
    const state = {
      details: {
        invoiceNo: String(inv.invoice_no || inv.invoice_number || ''),
        date: String(inv.date || '').slice(0, 10) || today(),
        vehicleNo: inv.vehicle_no || '',
        wheeler: inv.wheeler || '',
        partyName: inv.party_name || inv.customer_name || customer?.name || '',
        contactNo: digitsOnly(inv.contact_no || inv.contact || customer?.phone),
        address: inv.address || customer?.address || '',
        gstNumber: String(inv.gst_number || customer?.gstin || '').toUpperCase(),
      },
      items: formItems.length ? formItems : [emptyItem()],
      gstType: inv.gst_type === 'IGST' ? 'IGST' : 'CGST+SGST',
      discount: parseFloat(inv.discount) ? String(parseFloat(inv.discount)) : '',
      roundOff: parseFloat(inv.round_off) ? String(parseFloat(inv.round_off)) : '',
      paymentType: PAYMENT_TYPES.includes(inv.payment_type) ? inv.payment_type : 'Payment Due',
      paymentReceived: parseFloat(inv.payment_received) ? String(parseFloat(inv.payment_received)) : '',
    };
    setDetails(state.details);
    setItems(state.items);
    setGstType(state.gstType);
    setDiscount(state.discount);
    setRoundOff(state.roundOff);
    setPaymentType(state.paymentType);
    setPaymentReceived(state.paymentReceived);
    setSelectedCustomerId(customer?.id || inv.customer_id || null);
    // Keep the saved number and GST type; a date change must not renumber an existing invoice
    invoiceNoTouched.current = true;
    gstTypeTouched.current = true;
    initialSnapshot.current = snapshotOf(state);
  };

  useEffect(() => {
    if (!isOpen) return;
    resetForm();
    let cancelled = false;
    (async () => {
      try {
        const [invoices, custs, invItems, cats, rateMemory] = await Promise.all([
          dbOperations.getAll('invoices', { forceRefresh: true }).catch(() => dbOperations.getAll('invoices')),
          dbOperations.getAll('customers'),
          dbOperations.getAll('inventory_items').catch(() => []),
          dbOperations.getAll('inventory_categories').catch(() => []),
          dbOperations.getAll('rate_list_memory').catch(() => []),
        ]);
        if (cancelled) return;

        const catList = (cats || []).sort((a, b) => String(a.name).localeCompare(String(b.name)));
        const enriched = (invItems || []).map((it) => ({
          ...it,
          category_name: catList.find((c) => c.id === it.category_id)?.name || 'Uncategorized',
        }));
        const invNames = new Set(enriched.map((i) => String(i.name || '').toLowerCase()));
        const memoryItems = (rateMemory || [])
          .filter((r) => r.material_name && !invNames.has(String(r.material_name).toLowerCase()))
          .map((r) => ({
            id: `rate_${r.id}`,
            name: r.material_name,
            category_id: r.category_id,
            category_name: catList.find((c) => c.id === r.category_id)?.name || 'Uncategorized',
            selling_price: r.selling_price || r.rate || 0,
          }));

        setExistingInvoices(invoices || []);
        setCustomers(custs || []);
        setCategories(catList);
        setInventoryItems([...enriched, ...memoryItems]);
        if (editingInvoice?.id) {
          const fresh = (invoices || []).find((i) => i.id === editingInvoice.id) || editingInvoice;
          prefillFromInvoice(fresh, custs);
        } else {
          setDetails((d) => ({ ...d, invoiceNo: computeNextInvoiceNumber(invoices || [], d.date) }));
        }
      } catch (err) {
        console.error('[NewSellInvoice] load failed', err);
        toast.error('Form data load nahi hua');
        if (editingInvoice?.id && !cancelled) prefillFromInvoice(editingInvoice, []);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editingInvoice?.id]);

  const companyStateCode = String(companyGstin || '23').slice(0, 2);

  const applyGstAutoType = (gst) => {
    if (gstTypeTouched.current) return;
    const code = String(gst || '').trim().slice(0, 2);
    if (String(gst || '').trim().length === 15 && /^\d{2}$/.test(code)) {
      setGstType(code === companyStateCode ? 'CGST+SGST' : 'IGST');
    }
  };

  const handleDetailChange = (e) => {
    const { name, value } = e.target;
    if (name === 'gstNumber') {
      const gst = value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15);
      setDetails((d) => ({ ...d, gstNumber: gst }));
      applyGstAutoType(gst);
      return;
    }
    if (name === 'contactNo') {
      setDetails((d) => ({ ...d, contactNo: value.replace(/\D/g, '').slice(0, 10) }));
      return;
    }
    if (name === 'invoiceNo') {
      invoiceNoTouched.current = true;
      setDetails((d) => ({ ...d, invoiceNo: value }));
      return;
    }
    if (name === 'date') {
      setDetails((d) => ({
        ...d,
        date: value,
        invoiceNo: invoiceNoTouched.current ? d.invoiceNo : computeNextInvoiceNumber(existingInvoices, value),
      }));
      return;
    }
    setDetails((d) => ({ ...d, [name]: value }));
  };

  const regenerateInvoiceNo = () => {
    invoiceNoTouched.current = false;
    setDetails((d) => ({ ...d, invoiceNo: computeNextInvoiceNumber(existingInvoices, d.date) }));
  };

  const multiplierOf = (it) =>
    parseFloat(it?.multiplier ?? getCategoryMultiplier(String(it?.category || '').trim())) || 1;

  const lineTotal = (it) => {
    const cost = parseFloat(it?.cost) || 0;
    const qty = Math.max(1, parseFloat(it?.qty) || 1);
    return parseFloat((cost * qty * multiplierOf(it)).toFixed(2));
  };

  const updateItem = (index, updates) =>
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...updates } : it)));

  const totals = useMemo(() => {
    const t = computeInvoiceTotals({
      subtotal: items.reduce((s, it) => s + lineTotal(it), 0),
      discount,
      roundOff,
      gstType,
    });
    const received = parseFloat(paymentReceived) || 0;
    return { ...t, disc: t.discount, ro: t.roundOff, received, balance: t.total - received };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, gstType, discount, roundOff, paymentReceived]);

  const isDirty = isEdit
    ? Boolean(initialSnapshot.current) &&
      snapshotOf({ details, items, gstType, discount, roundOff, paymentType, paymentReceived }) !== initialSnapshot.current
    : !!(details.partyName || details.vehicleNo || details.contactNo) ||
      items.some((it) => it.item || parseFloat(it.cost) > 0);

  const handleClose = () => {
    if (saving) return;
    if (isDirty && !window.confirm('Form band karein? Bhara hua data save nahi hoga.')) return;
    onClose();
  };

  /** Same upsert rules as Jobs > Inspection: match by phone (then name), else create a new customer. */
  const upsertCustomer = async () => {
    const name = details.partyName.trim();
    const phone = details.contactNo.trim();
    const freshCustomers = await dbOperations.getAll('customers', { forceRefresh: true }).catch(() => customers);
    const { customer: existing, matchType } = findCustomerByIdentity(freshCustomers || [], {
      customerId: selectedCustomerId,
      name,
      phone,
    });
    const vehicleNo = details.vehicleNo.trim();

    if (existing) {
      const vehicles = Array.isArray(existing.vehicles) ? [...existing.vehicles] : [];
      if (vehicleNo && !vehicles.some((v) => String(v).toUpperCase() === vehicleNo.toUpperCase())) {
        vehicles.push(vehicleNo);
      }
      const patch = {
        ...buildCustomerIdentityPatch(existing, { name, phone, matchType }),
        address: details.address.trim() || existing.address || '',
        gstin: details.gstNumber || existing.gstin || '',
        type: existing.type || 'customer',
        vehicles,
      };
      const saved = await headCache.hardWrite('customers', { ...existing, ...patch, id: existing.id }, { isUpdate: true });
      return { customer: saved || { ...existing, ...patch }, isNew: false };
    }

    const created = await headCache.hardWrite('customers', {
      name,
      phone,
      address: details.address.trim(),
      gstin: details.gstNumber,
      company: '',
      type: 'customer',
      credit_limit: 0,
      credit_days: 30,
      opening_balance: 0,
      vehicles: vehicleNo ? [vehicleNo] : [],
    });
    return { customer: created, isNew: true };
  };

  const buildInvoiceItems = (validItems) =>
    validItems.map((it) => ({
      item: String(it.item).trim(),
      category: String(it.category || '').trim(),
      ...(it.condition ? { condition: it.condition } : {}),
      cost: parseFloat(it.cost) || 0,
      qty: Math.max(1, parseFloat(it.qty) || 1),
      multiplier: multiplierOf(it),
      total: lineTotal(it),
    }));

  const buildInvoiceFields = ({ invoiceNo, partyName, customer, invoiceItems }) => {
    const { subtotal, taxable, tax, cgst, sgst, igst, disc, ro, total, received } = totals;
    const status = received >= total - 0.009 ? 'paid' : 'pending';
    // On edit a cleared field must be written as '' (undefined would keep the old value on merge)
    const blank = isEdit ? '' : undefined;
    return {
      date: details.date,
      invoice_no: invoiceNo,
      vehicle_no: details.vehicleNo.trim() || blank,
      wheeler: details.wheeler || blank,
      party_name: partyName,
      customer_id: customer?.id,
      customer_name: customer?.name || partyName,
      contact_no: details.contactNo || blank,
      address: details.address.trim() || blank,
      gst_number: details.gstNumber || blank,
      payment_type: paymentType,
      payment_received: received,
      balance_due: parseFloat((total - received).toFixed(2)),
      items: invoiceItems,
      subtotal: parseFloat(subtotal.toFixed(2)),
      taxable_amount: parseFloat(taxable.toFixed(2)),
      gst_type: gstType,
      cgst: parseFloat(cgst.toFixed(2)),
      sgst: parseFloat(sgst.toFixed(2)),
      igst: parseFloat(igst.toFixed(2)),
      tax: parseFloat(tax.toFixed(2)),
      discount: disc,
      round_off: ro,
      total,
      total_amount: total,
      tax_amount: parseFloat(tax.toFixed(2)),
      final_settled_amount: total,
      paidAmount: received,
      due_amount: parseFloat((total - received).toFixed(2)),
      invoice_number: invoiceNo,
      invoice_date: details.date,
      customerId: customer?.id,
      status,
      payment_status: status,
    };
  };

  /**
   * Job ledger rows point at the challan (reference_id = challan id, type sale).
   * Accounts edit used to look only for the invoice id, so the ledger, settled
   * amount and cash receipt kept the old figures after refresh.
   */
  const syncLedgerAfterEdit = async ({ original, invoiceId, fields, linkedChallans = [] }) => {
    const warnings = [];
    const touchedCustomers = new Set();
    const customerId = fields.customer_id;
    if (!customerId) {
      warnings.push('customer nahi mila — ledger update nahi hua');
      return { warnings, touchedCustomers };
    }
    const all = await loadStore('customer_ledger_entries');
    const oldNo = String(original.invoice_no || '').trim();
    const newNo = fields.invoice_no;
    const invoiceNos = new Set([normKey(oldNo), normKey(newNo)].filter(Boolean));
    const challanIds = new Set((linkedChallans || []).map((c) => c.id).filter(Boolean));
    const challanNos = new Set(
      [normKey(original.challan_no), ...(linkedChallans || []).map((c) => normKey(c.challan_no))].filter(Boolean)
    );
    const sameCustomer = (entry) => {
      const id = entry?.customer_id;
      if (!id) return true;
      return id === original.customer_id || id === customerId;
    };
    const linked = (all || []).filter((entry) => {
      const byRef = Boolean(entry.reference_id && (entry.reference_id === invoiceId || challanIds.has(entry.reference_id)));
      const byNo = invoiceNos.has(normKey(entry.invoice_no));
      const challanNo = normKey(entry.challan_no);
      const byChallan = Boolean(challanNo && (challanNos.has(challanNo) || invoiceNos.has(challanNo)));
      const byDesc = [...invoiceNos].some((no) => textHasInvoiceNo(entry.description, no));
      // Invoice number / id is enough. Customer id used to hide the row when the
      // ledger was opened under a duplicate party, so the debit never changed.
      if (byRef || byNo || byDesc) return true;
      return sameCustomer(entry) && byChallan;
    });
    const vehicleNo = fields.vehicle_no || '';
    const suffix = vehicleNo ? ` | ${vehicleNo}` : '';
    const isDirect = original.source === 'Direct';
    const renamed = (text, fallback) =>
      isDirect || !text ? fallback : oldNo && newNo !== oldNo ? String(text).split(oldNo).join(newNo) : text;
    const keptChallanNo =
      original.challan_no || linkedChallans.find((c) => c.challan_no)?.challan_no || undefined;
    const base = {
      customer_id: customerId,
      reference_type: 'invoice',
      reference_id: invoiceId,
      invoice_no: newNo,
      challan_no: keptChallanNo,
      vehicle_no: vehicleNo || undefined,
    };

    const write = async (entry, patch) => {
      await dbOperations.update('customer_ledger_entries', entry.id, patch);
      touchedCustomers.add(entry.customer_id);
      touchedCustomers.add(customerId);
    };

    const debits = linked.filter(
      (e) => (e.type === 'invoice' || e.type === 'sale' || e.type === 'challan') && (parseFloat(e.debit) || 0) > 0
    );
    const debit = debits.find((e) => e.reference_id === invoiceId) || debits[0];
    let ledgerManaged = Boolean(debit);
    if (debit) {
      await write(debit, {
        ...base,
        entry_date: fields.date,
        type: 'invoice',
        debit: fields.total,
        debit_amount: fields.total,
        credit: 0,
        credit_amount: 0,
        description: renamed(debit.description, `Invoice - ${newNo}${suffix}`),
      });
      for (const extra of debits) {
        if (extra.id === debit.id) continue;
        await dbOperations.delete('customer_ledger_entries', extra.id);
        touchedCustomers.add(extra.customer_id);
        broadcastDataChange('customer_ledger_entries', 'delete', { id: extra.id, customer_id: extra.customer_id });
      }
    } else if (isDirect || linkedChallans.length > 0) {
      await dbOperations.insert('customer_ledger_entries', {
        ...base,
        entry_date: fields.date,
        type: 'invoice',
        description: `Invoice - ${newNo}${suffix}`,
        debit: fields.total,
        debit_amount: fields.total,
        credit: 0,
        credit_amount: 0,
      });
      touchedCustomers.add(customerId);
      ledgerManaged = true;
    } else {
      warnings.push('invoice ki debit entry ledger mein nahi mili — ledger amount manually check karein');
    }

    const payments = linked.filter((e) => e.type === 'payment');
    const received = parseFloat(fields.payment_received) || 0;
    const receivedChanged = ledgerAmountChanged(received, original.payment_received);

    if (receivedChanged && payments.length === 1) {
      const [payment] = payments;
      if (received > 0) {
        await write(payment, {
          ...base,
          type: 'payment',
          credit: received,
          credit_amount: received,
          debit: 0,
          debit_amount: 0,
          payment_type: fields.payment_type,
          description: renamed(payment.description, `Payment - ${newNo}${suffix}`),
        });
      } else {
        await dbOperations.delete('customer_ledger_entries', payment.id);
        touchedCustomers.add(payment.customer_id);
        broadcastDataChange('customer_ledger_entries', 'delete', { id: payment.id, customer_id: payment.customer_id });
      }
    } else if (receivedChanged && payments.length === 0 && received > 0 && ledgerManaged) {
      await dbOperations.insert('customer_ledger_entries', {
        ...base,
        entry_date: fields.date,
        type: 'payment',
        description: `Payment - ${newNo}${suffix}`,
        payment_type: fields.payment_type,
        debit: 0,
        debit_amount: 0,
        credit: received,
        credit_amount: received,
      });
      touchedCustomers.add(customerId);
    } else {
      if (receivedChanged && payments.length > 1) {
        warnings.push(`${payments.length} payment entries hain — received amount ledger mein manually adjust karein`);
      }
      for (const payment of payments) {
        if (payment.customer_id !== customerId || payment.invoice_no !== newNo || payment.vehicle_no !== vehicleNo) {
          await write(payment, {
            ...base,
            type: 'payment',
            reference_id: payment.reference_id || invoiceId,
            description: renamed(payment.description, `Payment - ${newNo}${suffix}`),
          });
        }
      }
    }

    touchedCustomers.forEach((id) => {
      if (id) broadcastDataChange('customer_ledger_entries', 'update', { customer_id: id });
    });
    return { warnings, touchedCustomers };
  };

  /** Keep the job challan, its settled amount, and cash receipts on the edited invoice. */
  const syncChallanMirror = async (invoiceId, original, fields) => {
    const challans = await loadStore('sell_challans');
    const linked = findLinkedChallans(challans, original, fields, invoiceId);
    const due = fields.balance_due;
    for (const challan of linked) {
      await dbOperations.update('sell_challans', challan.id, {
        date: fields.date,
        vehicle_no: fields.vehicle_no,
        party_name: fields.party_name,
        customer_name: fields.customer_name,
        customer_id: fields.customer_id,
        items: fields.items,
        subtotal: fields.subtotal,
        gst_type: fields.gst_type,
        cgst: fields.cgst,
        sgst: fields.sgst,
        igst: fields.igst,
        tax: fields.tax,
        discount: fields.discount,
        total: fields.total,
        total_amount: fields.total,
        invoice_no: fields.invoice_no,
        invoice_id: invoiceId,
        final_settled_amount: fields.total,
        payment_received: fields.payment_received,
        balance_due: due,
        due_amount: due,
      });
      broadcastDataChange('sell_challans', 'update', { id: challan.id });
    }

    const invoiceNos = new Set([normKey(original?.invoice_no), normKey(fields.invoice_no)].filter(Boolean));
    const challanNos = new Set(
      [normKey(original?.challan_no), ...linked.map((c) => normKey(c.challan_no))].filter(Boolean)
    );
    if (invoiceNos.size === 0 && challanNos.size === 0) return linked;

    const receipts = await loadStore('cash_receipts');
    const related = (receipts || []).filter(
      (receipt) =>
        (receipt?.invoice_id && receipt.invoice_id === invoiceId) ||
        invoiceNos.has(normKey(receipt?.invoice_no)) ||
        challanNos.has(normKey(receipt?.challan_no))
    );
    const received = parseFloat(fields.payment_received) || 0;
    const receivedChanged = ledgerAmountChanged(received, original?.payment_received);
    for (const receipt of related) {
      const patch = {
        final_settled_amount: fields.total,
        due_amount: due,
        customer_id: fields.customer_id || receipt.customer_id,
        vehicle_no: fields.vehicle_no || receipt.vehicle_no,
        received_from: fields.party_name || receipt.received_from,
        invoice_no: fields.invoice_no,
      };
      if (related.length === 1 && receivedChanged) patch.amount = received;
      await dbOperations.update('cash_receipts', receipt.id, patch);
      broadcastDataChange('cash_receipts', 'update', { id: receipt.id, customer_id: fields.customer_id });
    }
    return linked;
  };

  const handleUpdate = async (partyName, validItems) => {
    const original = editingInvoice;
    setSaving(true);
    try {
      const invoiceNo = details.invoiceNo.trim();
      const oldNo = String(original.invoice_no || '').trim();
      if (invoiceNo.toLowerCase() !== oldNo.toLowerCase()) {
        const latest = await dbOperations.getAll('invoices', { forceRefresh: true }).catch(() => existingInvoices);
        if (isInvoiceNumberTaken((latest || []).filter((i) => i.id !== original.id), invoiceNo)) {
          toast.error(`Invoice No ${invoiceNo} pehle se maujood hai`);
          return;
        }
      }

      const { customer, isNew } = await upsertCustomer();
      const fields = buildInvoiceFields({
        invoiceNo,
        partyName,
        customer,
        invoiceItems: buildInvoiceItems(validItems),
      });

      let updated;
      try {
        updated = await dbOperations.update('invoices', original.id, fields);
      } catch (err) {
        if (isDuplicateInvoiceNoError(err)) {
          throw new Error(`Invoice No ${invoiceNo} pehle use ho chuka hai (delete kiye gaye invoice ka bhi ho sakta hai). Doosra number daalein.`);
        }
        throw err;
      }

      let warnings = [];
      let linkedChallans = [];
      try {
        linkedChallans = await syncChallanMirror(original.id, original, fields);
      } catch (mirrorErr) {
        console.warn('[EditSellInvoice] challan copy update failed', mirrorErr);
        warnings.push('Challan / cash receipt update nahi hua');
      }
      try {
        const ledgerResult = await syncLedgerAfterEdit({
          original,
          invoiceId: original.id,
          fields,
          linkedChallans,
        });
        warnings = warnings.concat(ledgerResult.warnings || []);
      } catch (ledgerErr) {
        console.error('[EditSellInvoice] ledger update failed', ledgerErr);
        warnings.push('Customer Ledger update nahi hua — ledger mein manually check karein');
      }
      for (const customerId of [original.customer_id, customer?.id]) {
        if (!customerId) continue;
        try {
          await recalculateCustomerBalance(customerId);
        } catch (balanceErr) {
          console.warn('[EditSellInvoice] customer balance update failed', balanceErr);
        }
      }

      Promise.resolve(fetchCustomers?.()).catch(() => {});
      broadcastDataChange(SYNC_TYPES.CUSTOMER, isNew ? 'created' : 'updated', { id: customer?.id });
      broadcastDataChange('invoices', 'updated', { id: original.id });

      toast.success(
        `Invoice ${invoiceNo} update ho gaya${isNew ? ` — naya customer "${customer?.name || partyName}" add hua` : ''}`
      );
      warnings.forEach((w) => toast.error(`Ledger: ${w}`));
      onSaved?.(updated);
      onClose();
    } catch (err) {
      console.error('[EditSellInvoice] update failed', err);
      const msg = String(err?.message || err).split('[SQL:')[0].trim();
      toast.error(`Invoice update nahi hua: ${msg.length > 220 ? `${msg.slice(0, 220)}…` : msg}`);
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    const partyName = details.partyName.trim();
    const validItems = items.filter((it) => String(it.item || '').trim() && lineTotal(it) > 0);

    if (!partyName) return toast.error('Party Name zaroori hai');
    if (!details.invoiceNo.trim()) return toast.error('Invoice No zaroori hai');
    if (!details.date) return toast.error('Invoice Date zaroori hai');
    if (details.contactNo && details.contactNo.length !== 10) return toast.error('Contact number 10 digit ka hona chahiye');
    if (details.gstNumber && details.gstNumber.length !== 15) return toast.error('GST number 15 characters ka hona chahiye');
    if (validItems.length === 0) return toast.error('Kam se kam ek item (naam + cost) daalein');

    if (isEdit) return handleUpdate(partyName, validItems);

    setSaving(true);
    try {
      // Re-check against the server so two users can't take the same number
      const latestInvoices = await dbOperations.getAll('invoices', { forceRefresh: true }).catch(() => existingInvoices);
      let invoiceNo = details.invoiceNo.trim();
      if (isInvoiceNumberTaken(latestInvoices, invoiceNo)) {
        if (invoiceNoTouched.current) {
          toast.error(`Invoice No ${invoiceNo} pehle se maujood hai`);
          setSaving(false);
          return;
        }
        invoiceNo = computeNextInvoiceNumber(latestInvoices, details.date);
        setDetails((d) => ({ ...d, invoiceNo }));
        toast.message(`Invoice No badal kar ${invoiceNo} kiya gaya (pichhla number abhi kisi aur ne le liya)`);
      }

      const { customer, isNew } = await upsertCustomer();

      const { total, received } = totals;

      const requestedNo = invoiceNo;
      const { invoice, invoiceNo: savedNo } = await insertInvoiceWithUniqueNumber({
        ...buildInvoiceFields({
          invoiceNo,
          partyName,
          customer,
          invoiceItems: buildInvoiceItems(validItems),
        }),
        source: 'Direct',
      }, { autoBump: !invoiceNoTouched.current });
      invoiceNo = savedNo;
      if (savedNo !== requestedNo) {
        setDetails((d) => ({ ...d, invoiceNo: savedNo }));
        toast.message(`${requestedNo} pehle delete hue invoice ka number tha — invoice ${savedNo} se save hua`);
      }

      // Customer ledger: invoice debit + payment credit (same shape as Jobs > Invoice)
      let ledgerOk = true;
      if (customer?.id && invoice?.id) {
        const vehicleNo = details.vehicleNo.trim();
        const suffix = vehicleNo ? ` | ${vehicleNo}` : '';
        const base = {
          customer_id: customer.id,
          entry_date: details.date,
          reference_type: 'invoice',
          reference_id: invoice.id,
          invoice_no: invoiceNo,
          vehicle_no: vehicleNo || undefined,
        };
        try {
          const debitEntry = await dbOperations.insert('customer_ledger_entries', {
            ...base,
            type: 'invoice',
            description: `Invoice - ${invoiceNo}${suffix}`,
            debit: total,
            debit_amount: total,
            credit: 0,
            credit_amount: 0,
          });
          broadcastDataChange('customer_ledger_entries', 'add', { ...debitEntry, customer_id: customer.id });

          if (received > 0) {
            const creditEntry = await dbOperations.insert('customer_ledger_entries', {
              ...base,
              type: 'payment',
              description: `Payment - ${invoiceNo}${suffix}`,
              payment_type: paymentType,
              debit: 0,
              debit_amount: 0,
              credit: received,
              credit_amount: received,
            });
            broadcastDataChange('customer_ledger_entries', 'add', { ...creditEntry, customer_id: customer.id });
          }
        } catch (ledgerErr) {
          ledgerOk = false;
          console.error('[NewSellInvoice] ledger entry failed', ledgerErr);
        }
        try {
          await recalculateCustomerBalance(customer.id);
        } catch (balanceErr) {
          console.warn('[NewSellInvoice] customer balance update failed', balanceErr);
        }
      } else {
        ledgerOk = false;
      }

      Promise.resolve(fetchCustomers?.()).catch(() => {});
      broadcastDataChange(SYNC_TYPES.CUSTOMER, isNew ? 'created' : 'updated', { id: customer?.id });
      broadcastDataChange('invoices', 'created', { id: invoice?.id });

      toast.success(
        `Invoice ${invoiceNo} save ho gaya${isNew ? ` — naya customer "${customer?.name || partyName}" add hua` : ''}`
      );
      if (!ledgerOk) {
        toast.error('Invoice save hua, par Customer Ledger entry nahi bani — ledger mein manually check karein');
      }
      onSaved?.(invoice);
      onClose();
    } catch (err) {
      console.error('[NewSellInvoice] save failed', err);
      const msg = String(err?.message || err).split('[SQL:')[0].trim();
      toast.error(`Invoice save nahi hua: ${msg.length > 220 ? `${msg.slice(0, 220)}…` : msg}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={isEdit ? `Edit Sell Invoice — ${editingInvoice.invoice_no || ''}` : 'New Sell Invoice'}
      size="3xl"
    >
      <div className="space-y-4">
        <Card>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-x-4 gap-y-3 text-sm">
            <div>
              <label className="font-medium text-sm">Invoice No: *</label>
              <div className="flex gap-1">
                <input
                  type="text"
                  name="invoiceNo"
                  value={details.invoiceNo}
                  onChange={handleDetailChange}
                  className={`${inputClass} font-semibold`}
                />
                {!isEdit && (
                  <button
                    type="button"
                    onClick={regenerateInvoiceNo}
                    title="Last invoice ke hisaab se agla number"
                    className="mt-1 px-2 border rounded hover:bg-gray-100 dark:border-gray-600 dark:hover:bg-gray-700"
                  >
                    <RefreshCw className="h-4 w-4 text-gray-500" />
                  </button>
                )}
              </div>
            </div>
            <div>
              <label className="font-medium text-sm">Invoice Date: *</label>
              <input type="date" name="date" value={details.date} onChange={handleDetailChange} className={inputClass} />
            </div>
            <div>
              <label className="font-medium text-sm">Vehicle No:</label>
              <input
                type="text"
                name="vehicleNo"
                value={details.vehicleNo}
                onChange={handleDetailChange}
                className={inputClass}
              />
            </div>
            <div>
              <label className="font-medium text-sm">Wheeler:</label>
              <select name="wheeler" value={details.wheeler} onChange={handleDetailChange} className={inputClass}>
                <option value="">Select Wheeler</option>
                {WHEELER_OPTIONS.map((w) => (
                  <option key={w} value={w}>{w.replace('wheel', 'Wheel')}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-medium text-sm">Party Name: *</label>
              <ComboBox
                value={details.partyName}
                onChange={(value) => {
                  setSelectedCustomerId(null);
                  setDetails((d) => ({ ...d, partyName: value }));
                }}
                onSelect={(customer) => {
                  if (!customer) {
                    setSelectedCustomerId(null);
                    return;
                  }
                  const gst = String(customer.gstin || customer.gst_number || '').toUpperCase();
                  setSelectedCustomerId(customer.id);
                  setDetails((d) => ({
                    ...d,
                    partyName: customer.name || '',
                    contactNo: String(customer.phone || '').replace(/\D/g, '').slice(-10),
                    address: customer.address || '',
                    gstNumber: gst,
                  }));
                  applyGstAutoType(gst);
                }}
                suggestions={customers}
                placeholder="Select or type customer name..."
                displayKey="name"
                className="w-full mt-1 p-2 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              />
            </div>
            <div>
              <label className="font-medium text-sm">Contact Number:</label>
              <input
                type="tel"
                name="contactNo"
                value={details.contactNo}
                onChange={handleDetailChange}
                placeholder="10 digit mobile number"
                className={inputClass}
              />
            </div>
            <div>
              <label className="font-medium text-sm">GST Number (Optional):</label>
              <input
                type="text"
                name="gstNumber"
                value={details.gstNumber}
                onChange={handleDetailChange}
                placeholder="15 characters"
                className={`${inputClass} uppercase`}
              />
            </div>
            <div>
              <label className="font-medium text-sm">Address:</label>
              <input type="text" name="address" value={details.address} onChange={handleDetailChange} className={inputClass} />
            </div>
          </div>
          {details.contactNo && details.contactNo.length !== 10 && (
            <p className="text-xs text-red-500 mt-1">Phone must be 10 digits</p>
          )}
          {details.gstNumber && details.gstNumber.length !== 15 && (
            <p className="text-xs text-red-500 mt-1">GST must be 15 characters</p>
          )}
          {details.partyName && !selectedCustomerId && (
            <p className="text-xs text-blue-600 dark:text-blue-400 mt-1">
              Ye party list mein select nahi hui — save karne par phone/naam se match hoga, na mile to naya customer ban jayega.
            </p>
          )}
        </Card>

        <Card title="Invoice Items">
          <div className="overflow-visible">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-gray-800 text-left">
                <tr>
                  <th className="p-2" style={{ width: '36%' }}>Work</th>
                  <th className="p-2" style={{ width: '18%' }}>Category</th>
                  <th className="p-2" style={{ width: '14%' }}>Cost</th>
                  <th className="p-2" style={{ width: '10%' }}>Qty</th>
                  <th className="p-2 text-right" style={{ width: '14%' }}>Total</th>
                  <th className="p-2 text-center" style={{ width: '8%' }}></th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-2 text-gray-500">No items added.</td>
                  </tr>
                ) : (
                  items.map((it, index) => (
                    <tr key={index} className="border-b dark:border-gray-700">
                      <td className="p-2 relative">
                        <ComboBox
                          value={it.item}
                          onChange={(value) => updateItem(index, { item: value })}
                          onSelect={(suggestion) => {
                            if (!suggestion) return;
                            const categoryName = suggestion.category_name || '';
                            updateItem(index, {
                              item: suggestion.name,
                              category: categoryName,
                              cost: (parseFloat(suggestion.selling_price) || 0).toFixed(2),
                              qty: 1,
                              multiplier: getCategoryMultiplier(categoryName.trim()),
                            });
                          }}
                          suggestions={inventoryItems}
                          placeholder="Select or type work item..."
                          displayKey="name"
                          className="w-full p-1 text-sm border rounded-lg dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          value={it.category}
                          onChange={(e) => {
                            const cat = e.target.value;
                            updateItem(index, { category: cat, multiplier: getCategoryMultiplier(cat.trim()) });
                          }}
                          list="sell-invoice-categories"
                          placeholder="Select category"
                          className="w-full p-1 border rounded-lg dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="0"
                          value={it.cost}
                          onChange={(e) => updateItem(index, { cost: e.target.value })}
                          className="w-full p-1 border rounded-lg dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="1"
                          value={it.qty ?? 1}
                          onChange={(e) => updateItem(index, { qty: Math.max(1, parseInt(e.target.value, 10) || 1) })}
                          className="w-full p-1 border rounded-lg dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                        />
                      </td>
                      <td className="p-2 text-right font-medium">
                        {money(lineTotal(it))}
                        {multiplierOf(it) !== 1 && (
                          <span className="block text-[10px] text-gray-400">×{multiplierOf(it)}</span>
                        )}
                      </td>
                      <td className="p-2 text-center">
                        <Button variant="ghost" onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}>
                          <Trash2 className="h-4 w-4 text-red-500" />
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="mt-3">
            <Button variant="secondary" onClick={() => setItems((prev) => [...prev, emptyItem()])}>
              <PlusCircle className="h-4 w-4 mr-2" /> Add Item
            </Button>
          </div>
        </Card>

        <Card>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
            <div className="grid grid-cols-2 gap-x-4 gap-y-3">
              <div>
                <label className="font-medium text-sm">GST Type:</label>
                <select
                  value={gstType}
                  onChange={(e) => {
                    gstTypeTouched.current = true;
                    setGstType(e.target.value);
                  }}
                  className={inputClass}
                >
                  <option value="CGST+SGST">CGST 9% + SGST 9%</option>
                  <option value="IGST">IGST 18%</option>
                </select>
              </div>
              <div>
                <label className="font-medium text-sm">Discount (₹):</label>
                <input type="number" min="0" value={discount} onChange={(e) => setDiscount(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className="font-medium text-sm">Round Off (₹):</label>
                <input type="number" step="0.01" value={roundOff} onChange={(e) => setRoundOff(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className="font-medium text-sm">Payment Type:</label>
                <select value={paymentType} onChange={(e) => setPaymentType(e.target.value)} className={inputClass}>
                  {PAYMENT_TYPES.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
              <div className="col-span-2">
                <label className="font-medium text-sm">Payment Received (₹):</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min="0"
                    value={paymentReceived}
                    onChange={(e) => setPaymentReceived(e.target.value)}
                    className={inputClass}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentReceived(money(totals.total));
                      setPaymentType('Full Payment');
                    }}
                    className="mt-1 px-3 text-xs font-semibold border rounded whitespace-nowrap hover:bg-gray-100 dark:border-gray-600 dark:hover:bg-gray-700"
                  >
                    Full
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-lg border dark:border-gray-700 p-3 space-y-1.5">
              <div className="flex justify-between"><span>Subtotal:</span><span>₹{money(totals.subtotal)}</span></div>
              <div className="flex justify-between"><span>Discount:</span><span>− ₹{money(totals.disc)}</span></div>
              <div className="flex justify-between font-semibold"><span>Taxable Amount:</span><span>₹{money(totals.taxable)}</span></div>
              {gstType === 'IGST' ? (
                <div className="flex justify-between"><span>IGST (18%):</span><span>₹{money(totals.igst)}</span></div>
              ) : (
                <>
                  <div className="flex justify-between"><span>CGST (9%):</span><span>₹{money(totals.cgst)}</span></div>
                  <div className="flex justify-between"><span>SGST (9%):</span><span>₹{money(totals.sgst)}</span></div>
                </>
              )}
              <div className="flex justify-between"><span>Round Off:</span><span>₹{money(totals.ro)}</span></div>
              <div className="flex justify-between border-t pt-2 text-base font-bold text-gray-900 dark:text-white dark:border-gray-700">
                <span>Grand Total:</span><span>₹{money(totals.total)}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span>Received:</span><span>₹{money(totals.received)}</span>
              </div>
              <div className={`flex justify-between text-xs font-semibold ${totals.balance > 0.009 ? 'text-red-600' : 'text-green-600'}`}>
                <span>Balance Due:</span><span>₹{money(totals.balance)}</span>
              </div>
            </div>
          </div>
        </Card>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={handleClose} disabled={saving}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving} className="bg-green-600 hover:bg-green-700 text-white">
            <Save className="h-4 w-4 mr-2" />
            {saving ? 'Saving...' : isEdit ? 'Update Invoice' : 'Save Invoice'}
          </Button>
        </div>
      </div>

      <datalist id="sell-invoice-categories">
        {categories.map((cat) => <option key={cat.id} value={cat.name} />)}
      </datalist>
    </Modal>
  );
};

export default NewSellInvoiceModal;
