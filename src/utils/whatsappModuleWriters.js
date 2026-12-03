/**
 * WhatsApp Review Submit → real CRM Dexie tables (same path as module pages).
 * No new features — only plan writers: Jobs / Accounts / Customer / Vendors / Supplier / Employee.
 */
import headCache from '@/utils/headCacheManager';
import { dbOperations } from '@/lib/db';
import { saveRateListMemory } from '@/utils/rateListMemory';
import useCustomerStore from '@/store/customerStore';
import { broadcastDataChange } from '@/utils/dataSync';
import { ensureJobUid, withJobUid } from '@/utils/jobUid';

function today() {
  return new Date().toISOString().slice(0, 10);
}

function mapLineItems(items = []) {
  return items
    .filter((it) => String(it.work || it.work_name || '').trim())
    .map((it) => {
      const qty = parseFloat(it.qty) || 1;
      const rate = parseFloat(it.rate) || 0;
      const name = String(it.work || it.work_name || '').trim();
      return {
        item: name,
        material_name: name,
        name,
        work: name,
        qty,
        quantity: qty,
        rate,
        cost: rate,
        unit: it.unit || 'pcs',
        category: it.category || '',
        total: qty * rate,
        amount: qty * rate,
        notes: it.notes || '',
      };
    });
}

function sumItems(lines) {
  return lines.reduce((s, it) => s + (parseFloat(it.total || it.amount) || 0), 0);
}

async function rememberRates(lines, source) {
  const rateItems = lines
    .filter((it) => it.item && parseFloat(it.cost || it.rate) > 0)
    .map((it) => ({
      material_name: it.item,
      category_id: it.category || '',
      actual_price: parseFloat(it.cost || it.rate) || 0,
      selling_price: parseFloat(it.rate || it.cost) || 0,
    }));
  if (rateItems.length) await saveRateListMemory(rateItems, source);
}

async function writeEstimate(form, items, { isUpdateId } = {}) {
  const lines = mapLineItems(items);
  const total = sumItems(lines);
  const payload = {
    vehicle_no: form.vehicleNo || '',
    party_name: form.senderName || '',
    phone: form.fromNumber || '',
    contact_no: form.fromNumber || '',
    gst_number: form.gstNumber || '',
    date: form.date || today(),
    status: 'draft',
    items: lines,
    subtotal: total,
    discount: 0,
    total,
    advance_payment: 0,
    balance_due: total,
    assigned_manager: form.assignedManager || '',
    notes: form.message || '',
    source: 'whatsapp',
  };
  const stamped = withJobUid(payload, ensureJobUid(form));
  if (isUpdateId) {
    const rec = await headCache.softWrite('estimates', { ...stamped, id: isUpdateId }, { isUpdate: true });
    await rememberRates(lines, 'estimate');
    broadcastDataChange?.('estimates', 'updated', { id: rec?.id || isUpdateId });
    return { store: 'estimates', id: rec?.id || isUpdateId, mode: 'addon' };
  }
  const rec = await headCache.softWrite('estimates', stamped, { isUpdate: false });
  await rememberRates(lines, 'estimate');
  broadcastDataChange?.('estimates', 'created', { id: rec?.id });
  return { store: 'estimates', id: rec?.id, mode: 'new' };
}

async function writeInspection(form, items) {
  const lines = mapLineItems(items).map((it) => ({
    ...it,
    description: it.item,
    assignedTo: form.assignedManager || '',
  }));
  const total = sumItems(lines);
  const payload = withJobUid({
    vehicle_no: form.vehicleNo || '',
    party_name: form.senderName || '',
    phone: form.fromNumber || '',
    date: form.date || today(),
    gst_number: form.gstNumber || '',
    status: 'pending',
    items: lines,
    total,
    total_amount: total,
    notes: form.message || '',
    source: 'whatsapp',
  }, ensureJobUid(form));
  const rec = await headCache.softWrite('inspections', payload, { isUpdate: false });
  broadcastDataChange?.('inspections', 'created', { id: rec?.id });
  return { store: 'inspections', id: rec?.id, mode: 'new' };
}

async function writeJobsheet(form, items, { isUpdateId } = {}) {
  const lines = mapLineItems(items);
  const total = sumItems(lines);
  const payload = withJobUid({
    vehicle_no: form.vehicleNo || '',
    party_name: form.senderName || '',
    phone: form.fromNumber || '',
    date: form.date || today(),
    jobsheet_date: form.date || today(),
    status: 'in-progress',
    estimate_items: lines,
    items: lines,
    extra_work: [],
    total,
    notes: form.message || '',
    source: 'whatsapp',
  }, ensureJobUid(form));
  if (isUpdateId) {
    await dbOperations.update('jobsheets', isUpdateId, payload);
    await rememberRates(lines, 'estimate');
    broadcastDataChange?.('jobsheets', 'updated', { id: isUpdateId });
    return { store: 'jobsheets', id: isUpdateId, mode: 'addon' };
  }
  const rec = await dbOperations.insert('jobsheets', payload);
  await rememberRates(lines, 'estimate');
  broadcastDataChange?.('jobsheets', 'created', { id: rec?.id });
  return { store: 'jobsheets', id: rec?.id, mode: 'new' };
}

async function writeInvoiceLike(store, form, items) {
  const lines = mapLineItems(items);
  const total = sumItems(lines) || parseFloat(form.amount) || 0;
  const payload = withJobUid({
    vehicle_no: form.vehicleNo || '',
    party_name: form.senderName || '',
    phone: form.fromNumber || '',
    date: form.date || today(),
    items: lines,
    subtotal: total,
    total,
    amount: total,
    status: 'draft',
    notes: form.message || '',
    source: 'whatsapp',
  }, ensureJobUid(form));
  const rec = await headCache.softWrite(store, payload, { isUpdate: false });
  if (lines.length) await rememberRates(lines, store === 'purchases' ? 'purchase' : 'sale');
  broadcastDataChange?.(store, 'created', { id: rec?.id });
  return { store, id: rec?.id, mode: 'new' };
}

async function writeLead(form) {
  const addLead = useCustomerStore.getState().addLead;
  const data = await addLead({
    name: form.senderName || '',
    phone: String(form.fromNumber || '').replace(/\D/g, '').slice(-10),
    company: form.company || '',
    source: 'whatsapp',
    status: form.leadStatus || 'hot',
    notes: `[WhatsApp Lead]\n${form.message || ''}`,
    vehicles: form.vehicleNo ? [form.vehicleNo] : [],
    fromWaCaptureApprove: true,
  });
  return { store: 'customers', id: data?.id, mode: 'new' };
}

async function writeCustomerDetails(form) {
  const phone = String(form.fromNumber || '').replace(/\D/g, '').slice(-10);
  const existing = phone
    ? (await dbOperations.getAll('customers')).find(
        (c) => String(c.phone || '').replace(/\D/g, '').endsWith(phone) && c.type !== 'lead'
      )
    : null;
  const payload = {
    name: form.senderName || '',
    phone,
    gst_number: form.gstNumber || '',
    type: 'customer',
    notes: form.message || '',
    source: 'whatsapp',
    updated_at: new Date().toISOString(),
  };
  if (existing) {
    await headCache.softWrite('customers', { ...payload, id: existing.id }, { isUpdate: true });
    return { store: 'customers', id: existing.id, mode: 'addon' };
  }
  const rec = await headCache.softWrite(
    'customers',
    { ...payload, created_at: new Date().toISOString() },
    { isUpdate: false }
  );
  return { store: 'customers', id: rec?.id, mode: 'new' };
}

async function writeParty(store, form, type) {
  const phone = String(form.fromNumber || '').replace(/\D/g, '').slice(-10);
  const all = await dbOperations.getAll(store);
  const existing = phone
    ? all.find((r) => String(r.phone || '').replace(/\D/g, '').endsWith(phone))
    : null;
  const payload = {
    name: form.senderName || '',
    phone,
    type,
    notes: form.message || '',
    source: 'whatsapp',
    updated_at: new Date().toISOString(),
  };
  if (existing) {
    await dbOperations.update(store, existing.id, payload);
    return { store, id: existing.id, mode: 'addon' };
  }
  const rec = await dbOperations.insert(store, {
    ...payload,
    created_at: new Date().toISOString(),
  });
  return { store, id: rec?.id, mode: 'new' };
}

async function writeCashOrVoucher(store, form) {
  const amount = parseFloat(form.amount) || 0;
  const payload = {
    date: form.date || today(),
    party_name: form.senderName || '',
    payee_name: form.senderName || '',
    phone: form.fromNumber || '',
    amount,
    payment_mode: form.paymentMode || form.payment_mode || 'cash',
    payee_type: form.payeeType || 'other',
    vehicle_no: form.vehicleNo || '',
    notes: form.message || '',
    source: 'whatsapp',
  };
  const rec = await headCache.softWrite(store, payload, { isUpdate: false });
  return { store, id: rec?.id, mode: 'new' };
}

/**
 * @param {{ module, targetPage, form, items, mode, addonTargets }} payload
 */
export async function writeWhatsAppSubmit(payload) {
  const { module, targetPage, form, items = [], mode = 'new', addonTargets = [] } = payload || {};
  const pickAddon = (page) => {
    if (mode !== 'addon' || !addonTargets?.length) return null;
    const same = addonTargets.find((t) => t.page === page) || addonTargets.find((t) => t.store);
    return same?.id || null;
  };

  if (module === 'Jobs') {
    if (targetPage === 'inspection') return writeInspection(form, items);
    if (targetPage === 'jobsheet') {
      return writeJobsheet(form, items, { isUpdateId: pickAddon('jobsheet') });
    }
    if (targetPage === 'invoice') return writeInvoiceLike('invoices', form, items);
    if (targetPage === 'chalan') return writeInvoiceLike('invoices', form, items);
    return writeEstimate(form, items, { isUpdateId: pickAddon('estimate') });
  }

  if (module === 'Accounts') {
    if (targetPage === 'purchase' || targetPage === 'challan') {
      return writeInvoiceLike(targetPage === 'challan' ? 'purchase_challans' : 'purchases', form, items);
    }
    if (targetPage === 'sellchallan') return writeInvoiceLike('purchase_challans', form, items);
    if (targetPage === 'cashreceipt') return writeCashOrVoucher('cash_receipts', form);
    if (targetPage === 'voucher') return writeCashOrVoucher('vouchers', form);
    if (targetPage === 'expenses') return writeCashOrVoucher('vouchers', { ...form, payeeType: 'expense' });
    return writeInvoiceLike('purchases', form, items);
  }

  if (module === 'Customer') {
    if (targetPage === 'leads') return writeLead(form);
    return writeCustomerDetails(form);
  }

  if (module === 'Vendors') return writeParty('vendors', form, 'vendor');
  if (module === 'Supplier') return writeParty('vendors', form, 'supplier');
  if (module === 'Employee') return writeParty('labour', form, 'labour');

  // Inventory / O&M / Others — store note on customers as lead-style note is wrong;
  // keep a soft estimate-like inbox write into estimates only if vehicle present, else customers note.
  if (form.vehicleNo) return writeEstimate(form, items);
  return writeCustomerDetails(form);
}

/** Real Dexie vehicle matches for Jobs New / Add-on (replaces mock list). */
export async function findJobVehicleMatches(vehicleNo) {
  const key = String(vehicleNo || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!key) return [];
  const norm = (v) =>
    String(v || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
  const out = [];
  const push = (store, page, pageLabel, rows) => {
    (rows || []).forEach((r) => {
      if (norm(r.vehicle_no) !== key) return;
      out.push({
        id: r.id,
        vehicleNo: r.vehicle_no,
        date: r.date || r.jobsheet_date || '',
        page,
        pageLabel,
        partyName: r.party_name || '',
        summary: `${pageLabel} · ${r.status || 'record'}`,
        store,
      });
    });
  };
  const [estimates, jobsheets, inspections] = await Promise.all([
    dbOperations.getAll('estimates').catch(() => []),
    dbOperations.getAll('jobsheets').catch(() => []),
    dbOperations.getAll('inspections').catch(() => []),
  ]);
  push('estimates', 'estimate', 'Estimate', estimates);
  push('jobsheets', 'jobsheet', 'Job Sheet', jobsheets);
  push('inspections', 'inspection', 'Vehicle Inspection', inspections);
  return out.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
