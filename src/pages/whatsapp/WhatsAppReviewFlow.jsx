import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Ban,
  Layers,
  FilePlus2,
  MessageCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { ModuleFormBody, fieldCls, labelCls } from './WhatsAppModuleForms';
import {
  getInboxItem,
  analyzeCapture,
  submitInboxCapture,
  isNotReady,
  combinedCaptureText,
} from '@/api/whatsappCapture';
import { enrichItemsWithRateMemory } from '@/utils/whatsappRateMatch';
import { writeWhatsAppSubmit, findJobVehicleMatches } from '@/utils/whatsappModuleWriters';

const JOB_TARGET_PAGES = [
  { id: 'inspection', label: 'Vehicle Inspection' },
  { id: 'estimate', label: 'Estimate' },
  { id: 'jobsheet', label: 'Job Sheet' },
  { id: 'chalan', label: 'Labour Bill' },
  { id: 'invoice', label: 'Invoice' },
];

const MODULE_TARGETS = {
  Jobs: JOB_TARGET_PAGES,
  Accounts: [
    { id: 'purchase', label: 'Purchase Invoice' },
    { id: 'voucher', label: 'Voucher' },
    { id: 'challan', label: 'Purchase Challan' },
    { id: 'sellchallan', label: 'Sell Challan' },
    { id: 'cashreceipt', label: 'Cash Receipt' },
    { id: 'expenses', label: 'Other Expenses' },
  ],
  Customer: [
    { id: 'leads', label: 'Leads' },
    { id: 'details', label: 'Customer Details' },
    { id: 'ledger', label: 'Customer Ledger' },
  ],
  Vendors: [
    { id: 'details', label: 'Vendor Details' },
    { id: 'ledger', label: 'Vendor Ledger' },
  ],
  Supplier: [
    { id: 'details', label: 'Supplier Details' },
    { id: 'ledger', label: 'Supplier Ledger' },
  ],
  Employee: [
    { id: 'details', label: 'Employee Details' },
    { id: 'attendance', label: 'Weekly Attendance' },
  ],
  Inventory: [
    { id: 'stock', label: 'Stock List' },
    { id: 'movements', label: 'Stock Movements' },
  ],
  'O&M': [
    { id: 'overall', label: 'Overall' },
    { id: 'wip', label: 'Work in Progress' },
    { id: 'completed', label: 'Completed' },
  ],
  Others: [
    { id: 'notes', label: 'General Notes' },
  ],
};

export function normalizeVehicleNo(value) {
  return String(value || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function toDateInputValue(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function parseItemsFromMessage(row) {
  const msg = String(row?.message || '');
  const vehicle = row?.vehicleNo || '';
  const lines = [
    {
      id: `item-${row?.id || 'x'}-1`,
      work: msg.slice(0, 120) || 'WhatsApp work item',
      qty: 1,
      rate: '',
      unit: 'pcs',
      category: '',
      notes: vehicle ? `Vehicle ${vehicle}` : '',
    },
  ];
  if (row?.module === 'Jobs' && /dumper|trolley|hydraulic|leaf|jack/i.test(msg)) {
    lines.push({
      id: `item-${row?.id || 'x'}-2`,
      work: /trolley/i.test(msg)
        ? '18 feet trolley body'
        : /hydraulic|jack/i.test(msg)
          ? 'Hydraulic jack repair'
          : /leaf|spring|patta/i.test(msg)
            ? 'Leaf spring / patta'
            : 'Fabrication labour',
      qty: 1,
      rate: /trolley/i.test(msg) ? '185000' : /hydraulic|jack/i.test(msg) ? '12500' : '8500',
      unit: 'job',
      category: 'Body work',
      notes: 'Suggested from sample / rate memory',
    });
  }
  if (row?.module === 'Accounts' && /challan|purchase|voucher|amount|₹|rs/i.test(msg)) {
    lines[0].rate = '125000';
    lines[0].work = msg.slice(0, 80) || 'Account line';
    lines[0].category = 'Purchase';
  }
  return lines;
}

function amountOf(item) {
  return (parseFloat(item.qty) || 0) * (parseFloat(item.rate) || 0);
}

function defaultTargetPage(moduleName) {
  if (moduleName === 'Jobs') return 'estimate';
  if (moduleName === 'Accounts') return 'purchase';
  if (moduleName === 'Customer') return 'leads';
  return (MODULE_TARGETS[moduleName] || [])[0]?.id || '';
}

function pickAmount(text) {
  const raw = String(text || '');
  const labeled = raw.match(
    /(?:total|grand\s*total|net\s*amount|amount|amt|bill)\s*[:\-]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i
  );
  if (labeled) return labeled[1].replace(/,/g, '');
  const currency = raw.match(/(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (currency) return currency[1].replace(/,/g, '');
  return '';
}

function pickDocNo(text) {
  const m = String(text || '').match(
    /(?:invoice|bill|challan|estimate|doc|voucher|ref|no\.?|number)\s*[#:\-]?\s*([A-Z0-9][\w\-/]{2,24})/i
  );
  return m ? m[1] : '';
}

function pickParty(text) {
  const m = String(text || '').match(
    /(?:party|customer|vendor|supplier|from|m\/?s\.?|name)\s*[:\-]\s*([^\n,]{3,80})/i
  );
  return m ? m[1].trim() : '';
}

function buildInitialForm(row, moduleName) {
  const msg = combinedCaptureText(row) || String(row?.message || '');
  const header = row?.extracted?.header || row?.extracted_json?.header || {};
  return {
    date: toDateInputValue(row?.capturedAt),
    vehicleNo: row?.vehicleNo || '',
    fromNumber: row?.sender_phone || row?.fromNumber || '',
    senderName: row?.sender_name || row?.senderName || '',
    message: msg,
    targetPage: defaultTargetPage(moduleName),
    gstNumber: '',
    assignedManager: '',
    docNo: header.doc_no || pickDocNo(msg),
    company: header.party || pickParty(msg),
    source: moduleName === 'Customer' ? 'whatsapp' : '',
    leadStatus: 'hot',
    payeeType: 'other',
    paymentMode: moduleName === 'Accounts' ? 'cash' : 'Cash',
    amount: header.amount || pickAmount(msg),
    aadhaar: '',
  };
}

function applyDetailToForm(detail, prev) {
  const combined = combinedCaptureText(detail) || prev.message;
  const header = detail?.extracted_json?.header || {};
  return {
    ...prev,
    message: combined || prev.message,
    vehicleNo: detail?.vehicle_no || prev.vehicleNo,
    targetPage: detail?.suggested_page || prev.targetPage,
    amount: header.amount || pickAmount(combined) || prev.amount,
    docNo: header.doc_no || pickDocNo(combined) || prev.docNo,
    company: header.party || pickParty(combined) || prev.company,
  };
}

async function loadAnalyzedDetail(id) {
  try {
    await analyzeCapture(id);
  } catch {
    /* may already be analyzing / permission soft-fail */
  }
  let detail = await getInboxItem(id);
  const status = String(detail?.analysis_status || '');
  if (status === 'queued' || status === 'analyzing') {
    for (let i = 0; i < 8; i += 1) {
      await new Promise((r) => setTimeout(r, 900));
      try {
        await analyzeCapture(id);
      } catch {
        /* keep polling */
      }
      detail = await getInboxItem(id);
      const s = String(detail?.analysis_status || '');
      if (s === 'ready' || s === 'error' || s === 'none') break;
    }
  }
  return detail;
}

function needsLineItems(moduleName, targetPage) {
  if (moduleName === 'Jobs') return true;
  if (moduleName === 'Accounts') {
    return ['purchase', 'challan', 'sellchallan'].includes(targetPage);
  }
  return false;
}

/**
 * Editable review popup — form body matches each module's tabbed-page design.
 * Jobs keeps vehicle match → New / Add-on flow.
 */
export default function WhatsAppReviewFlow({
  row,
  moduleName,
  open,
  onClose,
  onRejected,
  onSubmitted,
}) {
  const targets = MODULE_TARGETS[moduleName] || MODULE_TARGETS.Jobs;
  const isJobs = moduleName === 'Jobs';

  const [form, setForm] = useState(() => buildInitialForm(row, moduleName));
  const [items, setItems] = useState(() => (row ? parseItemsFromMessage(row) : []));
  const [matchOpen, setMatchOpen] = useState(false);
  const [matches, setMatches] = useState([]);
  const [matchMode, setMatchMode] = useState('new');
  const [selectedMatchIds, setSelectedMatchIds] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!row || !open) return;
    let cancelled = false;
    setForm(buildInitialForm(row, moduleName));
    setMatchOpen(false);
    setMatches([]);
    setMatchMode('new');
    setSelectedMatchIds([]);

    (async () => {
      let baseItems = parseItemsFromMessage({
        ...row,
        message: combinedCaptureText(row) || row.message,
      });
      // Prefer AI + OCR/STT + rate-memory extracted lines from inbox API
      try {
        if (row.id && !String(row.id).startsWith('wa-') && !String(row.id).startsWith('hub-')) {
          const detail = await loadAnalyzedDetail(row.id);
          if (!cancelled) {
            setForm((f) => applyDetailToForm(detail, f));
          }
          const extracted = detail?.extracted_json?.items || detail?.items || [];
          if (extracted.length) {
            baseItems = extracted.map((it, i) => ({
              id: `ai-${row.id}-${i}`,
              work: it.work_name || it.work || '',
              qty: it.qty || 1,
              rate: it.rate != null ? String(it.rate) : '',
              unit: it.unit || 'pcs',
              category: it.category || '',
              notes: it.notes || (it.match_score ? `rate match ${Math.round(it.match_score * 100)}%` : ''),
              rate_memory_id: it.rate_memory_id,
            }));
          } else {
            const combined = combinedCaptureText(detail);
            if (combined) {
              baseItems = parseItemsFromMessage({ ...row, message: combined });
            }
          }
        }
      } catch {
        /* sample / offline */
      }
      const enriched = await enrichItemsWithRateMemory(baseItems);
      if (!cancelled) setItems(enriched);
    })();

    return () => {
      cancelled = true;
    };
  }, [row?.id, open, moduleName]); // eslint-disable-line react-hooks/exhaustive-deps

  const totalAmount = useMemo(
    () => items.reduce((sum, it) => sum + amountOf(it), 0),
    [items]
  );

  const targetLabel =
    targets.find((t) => t.id === form.targetPage)?.label || form.targetPage;

  const updateItem = (id, key, value) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, [key]: value } : it)));
  };

  const addItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: `item-new-${Date.now()}`,
        work: '',
        qty: 1,
        rate: '',
        unit: 'pcs',
        category: '',
        notes: '',
      },
    ]);
  };

  const removeItem = (id) => {
    setItems((prev) => (prev.length <= 1 ? prev : prev.filter((it) => it.id !== id)));
  };

  const buildPayload = (mode, targetRecords = []) => ({
    sourceId: row?.id,
    module: moduleName,
    targetPage: form.targetPage,
    targetPageLabel: targetLabel,
    form: { ...form },
    items: items.map((it) => ({
      ...it,
      qty: parseFloat(it.qty) || 0,
      rate: parseFloat(it.rate) || 0,
      amount: amountOf(it),
    })),
    totalAmount: needsLineItems(moduleName, form.targetPage)
      ? totalAmount
      : parseFloat(form.amount) || totalAmount,
    mode,
    addonTargets: targetRecords,
  });

  const finishSubmit = async (mode, targetRecords = []) => {
    if (submitting) return;
    const payload = buildPayload(mode, targetRecords);
    setSubmitting(true);
    try {
      const written = await writeWhatsAppSubmit(payload);
      // Mark capture approved on backend when live id
      if (row?.id && !String(row.id).startsWith('wa-') && !String(row.id).startsWith('hub-')) {
        try {
          await submitInboxCapture(row.id, {
            mode: mode === 'addon' ? 'addon' : 'new',
            target_module:
              moduleName === 'Jobs'
                ? 'jobs'
                : moduleName === 'Accounts'
                  ? 'accounts'
                  : moduleName === 'Customer'
                    ? 'customer'
                    : moduleName === 'Vendors'
                      ? 'vendors'
                      : moduleName === 'Supplier'
                        ? 'supplier'
                        : moduleName === 'Employee'
                          ? 'labour'
                          : 'other',
            target_page: form.targetPage,
            vehicle_no: form.vehicleNo || undefined,
            addon_record_ids: targetRecords.map((t) => t.id).filter(Boolean),
            payload: {
              ...payload,
              written,
            },
          });
        } catch (err) {
          if (!isNotReady(err)) {
            console.warn('Inbox submit mark failed', err);
          }
        }
      }
      toast.success(
        mode === 'addon'
          ? `Add-on saved → ${targetLabel}`
          : `Saved → ${targetLabel}`
      );
      onSubmitted?.({ ...payload, written });
      setMatchOpen(false);
      onClose?.();
    } catch (err) {
      console.error(err);
      toast.error(err?.message || 'Submit failed');
    } finally {
      setSubmitting(false);
    }
  };

  const validateForm = () => {
    if (!form.targetPage) {
      toast.error('Target page select karein.');
      return false;
    }
    if (isJobs && !normalizeVehicleNo(form.vehicleNo)) {
      toast.error('Vehicle No (Unique ID) required — pehle gadi number add/edit karein.');
      return false;
    }
    if (moduleName === 'Customer' && form.targetPage === 'leads') {
      if (!String(form.senderName || '').trim() || !String(form.fromNumber || '').trim()) {
        toast.error('Lead name and phone required.');
        return false;
      }
    }
    if (moduleName === 'Accounts' && form.targetPage === 'voucher') {
      if (!form.senderName || !parseFloat(form.amount)) {
        toast.error('Payee name and amount required.');
        return false;
      }
    }
    if (moduleName === 'Accounts' && form.targetPage === 'cashreceipt') {
      if (!form.senderName || !parseFloat(form.amount)) {
        toast.error('Customer name and amount required.');
        return false;
      }
    }
    if (needsLineItems(moduleName, form.targetPage)) {
      if (!items.some((it) => String(it.work || '').trim())) {
        toast.error('Kam se kam ek line item chahiye.');
        return false;
      }
    }
    if (['Vendors', 'Supplier', 'Employee'].includes(moduleName) && form.targetPage === 'details') {
      if (!form.senderName || !form.fromNumber) {
        toast.error('Name and phone required.');
        return false;
      }
    }
    return true;
  };

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    if (!validateForm()) return;

    if (!isJobs) {
      await finishSubmit('new', []);
      return;
    }

    let found = [];
    try {
      found = await findJobVehicleMatches(form.vehicleNo);
    } catch {
      found = [];
    }
    if (found.length === 0) {
      await finishSubmit('new', []);
      return;
    }

    setMatches(found);
    setMatchMode('addon');
    setSelectedMatchIds(found.length === 1 ? [found[0].id] : []);
    setMatchOpen(true);
  };

  const toggleMatchId = (id) => {
    setSelectedMatchIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const confirmMatch = async () => {
    if (matchMode === 'new') {
      await finishSubmit('new', []);
      return;
    }
    const selected = matches.filter((m) => selectedMatchIds.includes(m.id));
    if (!selected.length) {
      toast.error('Add-on ke liye kam se kam ek existing entry select karein.');
      return;
    }
    await finishSubmit('addon', selected);
  };

  if (!row) return null;

  return (
    <>
      <Modal
        isOpen={open && !matchOpen}
        onClose={onClose}
        title={`${moduleName} — ${targetLabel}`}
        size="2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-sm max-h-[75vh] overflow-y-auto pr-1">
          {/* Chrome: WhatsApp source + target page (same on every module) */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-lg border border-emerald-200 bg-emerald-50/80 dark:bg-emerald-950/30 dark:border-emerald-800">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <MessageCircle className="h-5 w-5 text-emerald-600 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-emerald-800 dark:text-emerald-200">
                  From WhatsApp · {row.group || moduleName}
                </p>
                <p className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80 truncate">
                  {row.fromNumber || row.sender_phone} · {row.senderName || row.sender_name}
                </p>
              </div>
            </div>
            <div className="sm:w-56 shrink-0">
              <label className={labelCls}>Submit to page</label>
              <select
                value={form.targetPage}
                onChange={(e) => setForm((f) => ({ ...f, targetPage: e.target.value }))}
                className={fieldCls}
                required
              >
                {targets.map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Module-specific form — copied from tabbed page designs */}
          <ModuleFormBody
            moduleName={moduleName}
            targetPage={form.targetPage}
            form={form}
            setForm={setForm}
            items={items}
            onItemChange={updateItem}
            onAddItem={addItem}
            onRemoveItem={removeItem}
          />

          <div className="flex flex-wrap justify-between gap-2 pt-2 border-t dark:border-gray-700 sticky bottom-0 bg-white dark:bg-dark-card pb-1">
            <Button
              type="button"
              variant="danger"
              onClick={() => {
                onRejected?.(row);
                onClose?.();
              }}
            >
              <Ban className="h-4 w-4 mr-1" /> Reject
            </Button>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" className="bg-brand-red hover:bg-red-700 text-white" disabled={submitting}>
                <Check className="h-4 w-4 mr-1" /> {submitting ? 'Saving…' : `Submit → ${targetLabel}`}
              </Button>
            </div>
          </div>
          <p className="text-[11px] text-gray-400 text-right">
            Saves into {moduleName} CRM tables · rate memory updated when rates present
          </p>
        </form>
      </Modal>

      {/* Jobs vehicle match confirm */}
      <Modal
        isOpen={matchOpen}
        onClose={() => setMatchOpen(false)}
        title="Vehicle No already exists"
        size="xl"
      >
        <div className="space-y-4 text-sm">
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-amber-900 dark:text-amber-200">
                {normalizeVehicleNo(form.vehicleNo)} — {matches.length} matching entr
                {matches.length === 1 ? 'y' : 'ies'} found
              </p>
              <p className="text-xs text-amber-800/80 dark:text-amber-300/80 mt-0.5">
                Target: <b>{targetLabel}</b> · Date: <b>{form.date || '—'}</b>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMatchMode('new')}
              className={`flex items-start gap-2 p-3 rounded-xl border text-left transition-colors ${
                matchMode === 'new'
                  ? 'border-brand-red bg-red-50 dark:bg-red-950/30'
                  : 'border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800/50'
              }`}
            >
              <FilePlus2 className="h-5 w-5 text-brand-red shrink-0" />
              <div>
                <p className="font-bold">New Entry</p>
                <p className="text-xs text-gray-500">Same vehicle pe naya record banao</p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setMatchMode('addon')}
              className={`flex items-start gap-2 p-3 rounded-xl border text-left transition-colors ${
                matchMode === 'addon'
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30'
                  : 'border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800/50'
              }`}
            >
              <Layers className="h-5 w-5 text-emerald-600 shrink-0" />
              <div>
                <p className="font-bold">Add-on in existing</p>
                <p className="text-xs text-gray-500">
                  Select entry (vehicle + date) — items usme append
                </p>
              </div>
            </button>
          </div>

          {matchMode === 'addon' && (
            <div className="rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
              <div className="px-3 py-2 bg-gray-50 dark:bg-gray-800/60 text-xs font-bold uppercase text-gray-500">
                Matching records — select &amp; add
              </div>
              <ul className="divide-y divide-gray-100 dark:divide-gray-800 max-h-64 overflow-y-auto">
                {matches.map((m) => {
                  const checked = selectedMatchIds.includes(m.id);
                  return (
                    <li key={m.id}>
                      <label className="flex items-start gap-3 px-3 py-2.5 cursor-pointer hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20">
                        <input
                          type="checkbox"
                          className="mt-1 h-4 w-4 rounded border-gray-300 text-brand-red focus:ring-brand-red"
                          checked={checked}
                          onChange={() => toggleMatchId(m.id)}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-gray-800 dark:text-gray-100">
                              {m.vehicleNo}
                            </span>
                            <span className="text-xs text-gray-500">{m.date}</span>
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold">
                              {m.pageLabel}
                            </span>
                            {m.page === form.targetPage && (
                              <span className="text-[10px] font-semibold text-brand-red">
                                same page
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-gray-600 dark:text-gray-300 mt-0.5 truncate">
                            {m.partyName} — {m.summary}
                          </p>
                        </div>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t dark:border-gray-700">
            <Button type="button" variant="secondary" onClick={() => setMatchOpen(false)}>
              Back
            </Button>
            <Button
              type="button"
              className="bg-brand-red hover:bg-red-700 text-white"
              onClick={confirmMatch}
              disabled={submitting}
            >
              {submitting
                ? 'Saving…'
                : matchMode === 'new'
                  ? (
                    <>
                      <FilePlus2 className="h-4 w-4 mr-1" /> Create New Entry
                    </>
                    )
                  : (
                    <>
                      <Layers className="h-4 w-4 mr-1" /> Select &amp; Add-on
                    </>
                    )}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
