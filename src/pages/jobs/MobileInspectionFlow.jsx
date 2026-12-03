import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowLeft,
  ArrowRight,
  Car,
  FileText,
  Users,
  Trash2,
  Plus,
  Minus,
  CheckCircle2,
  Home,
  ChevronRight,
  ClipboardList,
  Wrench,
  PackageCheck,
  ReceiptText,
} from 'lucide-react';
import ComboBox from '@/components/ui/ComboBox';
import { JOB_FLOW_NAV_STATE } from '@/utils/headCacheManager';

const MOBILE_STEPS = [
  { id: 1, label: 'Vehicle Details' },
  { id: 2, label: 'Assign' },
  { id: 3, label: 'Items' },
  { id: 4, label: 'Review' },
  { id: 5, label: 'Next' },
];

const WHEELER_OPTIONS = [
  '6 wheel',
  '10 wheel',
  '12 wheel',
  '4 wheel',
  '14 wheel',
  '16 wheel',
  '18 wheel',
  '22 wheel',
];

const fmtINR = (n) =>
  `₹ ${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

const lineTotal = (it, getCategoryMultiplier) => {
  const cost = parseFloat(it?.cost) || 0;
  const qty = Math.max(1, parseFloat(it?.qty) || 1);
  const mult =
    parseFloat(it?.multiplier ?? getCategoryMultiplier?.(String(it?.category || '').trim())) || 1;
  return cost * qty * mult;
};

/**
 * Mobile-only Vehicle Inspection wizard (mockup steps 1–5).
 * Desktop InspectionStep form stays unchanged.
 */
export default function MobileInspectionFlow({
  details,
  setDetails,
  handleDetailChange,
  items,
  setItems,
  assignedPerson,
  setAssignedPerson,
  customers,
  teamMembers,
  inventoryItems,
  getCategoryMultiplier,
  onSave,
  onNewRecord,
}) {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [addingItem, setAddingItem] = useState(false);
  const [draftItem, setDraftItem] = useState({
    item: '',
    category: '',
    cost: '',
    qty: 1,
    multiplier: 1,
  });
  const [itemSearch, setItemSearch] = useState('');
  const [saving, setSaving] = useState(false);

  const progressPct = (step / MOBILE_STEPS.length) * 100;

  const estimatedCost = useMemo(
    () => items.reduce((s, it) => s + lineTotal(it, getCategoryMultiplier), 0),
    [items, getCategoryMultiplier]
  );

  const filteredItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        String(it.item || '').toLowerCase().includes(q) ||
        String(it.category || '').toLowerCase().includes(q)
    );
  }, [items, itemSearch]);

  const validateStep1 = () => {
    if (!details.vehicleNo?.trim()) return 'Vehicle Number is required';
    if (!details.wheeler) return 'Vehicle Type (Wheeler) is required';
    if (!details.ownerName?.trim()) return 'Owner Name is required';
    if (!details.contactNo || String(details.contactNo).length !== 10) {
      return 'Valid 10-digit mobile number is required';
    }
    return null;
  };

  const validateStep2 = () => {
    if (!details.inspectionDate) return 'Inspection Date is required';
    if (!assignedPerson?.id) return 'Assign a person to inspection';
    return null;
  };

  const goNext = () => {
    if (step === 1) {
      const err = validateStep1();
      if (err) {
        toast.error(err);
        return;
      }
    }
    if (step === 2) {
      const err = validateStep2();
      if (err) {
        toast.error(err);
        return;
      }
    }
    if (step === 3 && items.length === 0) {
      toast.error('Add at least one inspection item');
      return;
    }
    setAddingItem(false);
    setStep((s) => Math.min(5, s + 1));
  };

  const goPrev = () => {
    if (addingItem) {
      setAddingItem(false);
      return;
    }
    setStep((s) => Math.max(1, s - 1));
  };

  const openAddItem = () => {
    setDraftItem({ item: '', category: '', cost: '', qty: 1, multiplier: 1 });
    setAddingItem(true);
  };

  const commitDraftItem = () => {
    if (!draftItem.item?.trim()) {
      toast.error('Work name is required');
      return;
    }
    const cost = parseFloat(draftItem.cost) || 0;
    if (cost < 0) {
      toast.error('Cost is required');
      return;
    }
    setItems([
      ...items,
      {
        item: draftItem.item.trim(),
        category: draftItem.category || '',
        cost,
        qty: Math.max(1, parseInt(draftItem.qty, 10) || 1),
        multiplier: draftItem.multiplier || 1,
        workOrder: '',
        assignedTo: '',
      },
    ]);
    setAddingItem(false);
  };

  const updateItemQty = (index, delta) => {
    setItems(
      items.map((it, i) => {
        if (i !== index) return it;
        const next = Math.max(1, (parseInt(it.qty, 10) || 1) + delta);
        return { ...it, qty: next };
      })
    );
  };

  const deleteItem = (index) => {
    setItems(items.filter((_, i) => i !== index));
  };

  const handleSaveAndNext = async () => {
    setSaving(true);
    try {
      const saved = await onSave?.();
      if (saved !== false && saved !== null) {
        setStep(5);
      }
    } finally {
      setSaving(false);
    }
  };

  const goJobStep = (stepId) => {
    navigate(`/jobs?step=${stepId}`, { state: JOB_FLOW_NAV_STATE });
  };

  const fieldClass =
    'w-full mt-1.5 px-3 py-3.5 text-base rounded-xl border border-gray-600 bg-gray-800/80 text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/60 min-h-[48px]';
  const labelClass = 'text-sm font-semibold text-gray-300';

  return (
    <div className="md:hidden -mx-3 space-y-3 pb-28">
      {/* Inner progress — Vehicle Inspection sub-steps */}
      <div className="px-3 pt-1">
        <div className="flex items-center justify-between mb-1.5">
          <p className="text-xs font-bold text-emerald-400">
            Step {step} of {MOBILE_STEPS.length}
          </p>
          <p className="text-[11px] text-gray-400">{MOBILE_STEPS[step - 1]?.label}</p>
        </div>
        <div className="h-1.5 rounded-full bg-gray-800 overflow-hidden">
          <div
            className="h-full bg-emerald-500 rounded-full transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      <div className="px-3 space-y-3">
        {/* ── Step 1: Vehicle Details ── */}
        {step === 1 && (
          <section className="rounded-2xl border border-gray-700 bg-gray-900/60 p-4 space-y-3">
            <div className="flex items-center gap-2 text-emerald-400 font-bold">
              <Car className="h-5 w-5" />
              Vehicle Details
            </div>
            <div>
              <label className={labelClass}>
                Vehicle Number <span className="text-red-400">*</span>
              </label>
              <input
                name="vehicleNo"
                value={details.vehicleNo || ''}
                onChange={handleDetailChange}
                placeholder="MP09XX1234"
                className={fieldClass}
                autoCapitalize="characters"
              />
            </div>
            <div>
              <label className={labelClass}>
                Wheeler <span className="text-red-400">*</span>
              </label>
              <select
                name="wheeler"
                value={details.wheeler || ''}
                onChange={handleDetailChange}
                className={fieldClass}
              >
                <option value="">Select Wheeler</option>
                {WHEELER_OPTIONS.map((w) => (
                  <option key={w} value={w}>
                    {w.replace(' wheel', ' Wheeler')}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>
                Owner Name <span className="text-red-400">*</span>
              </label>
              <ComboBox
                value={details.ownerName || ''}
                onChange={(value) => setDetails({ ...details, ownerName: value })}
                onSelect={(customer) => {
                  if (!customer) return;
                  setDetails({
                    ...details,
                    ownerName: customer.name,
                    contactNo: customer.phone || '',
                    address: customer.address || '',
                    gstNumber: customer.gst_number || customer.gstin || '',
                  });
                }}
                suggestions={customers}
                placeholder="Select or type name…"
                displayKey="name"
                className={fieldClass}
              />
            </div>
            <div>
              <label className={labelClass}>
                Contact Number <span className="text-red-400">*</span>
              </label>
              <input
                type="tel"
                name="contactNo"
                value={details.contactNo || ''}
                onChange={handleDetailChange}
                placeholder="9876543210"
                maxLength={10}
                className={fieldClass}
              />
            </div>
            <div>
              <label className={labelClass}>Address</label>
              <textarea
                name="address"
                value={details.address || ''}
                onChange={handleDetailChange}
                rows={2}
                placeholder="Area, City, State"
                className={`${fieldClass} resize-none`}
              />
            </div>
          </section>
        )}

        {/* ── Step 2: Other + Assign ── */}
        {step === 2 && (
          <>
            <section className="rounded-2xl border border-gray-700 bg-gray-900/60 p-4 space-y-3">
              <div className="flex items-center gap-2 text-emerald-400 font-bold">
                <FileText className="h-5 w-5" />
                Other Details
              </div>
              <div>
                <label className={labelClass}>GST Number (Optional)</label>
                <input
                  name="gstNumber"
                  value={details.gstNumber || ''}
                  onChange={handleDetailChange}
                  placeholder="23ABCDE1234F1Z5"
                  maxLength={15}
                  className={fieldClass}
                />
              </div>
              <div>
                <label className={labelClass}>
                  Inspection Date <span className="text-red-400">*</span>
                </label>
                <input
                  type="date"
                  name="inspectionDate"
                  value={details.inspectionDate || ''}
                  onChange={handleDetailChange}
                  className={fieldClass}
                />
              </div>
            </section>
            <section className="rounded-2xl border border-gray-700 bg-gray-900/60 p-4 space-y-3">
              <div className="flex items-center gap-2 text-emerald-400 font-bold">
                <Users className="h-5 w-5" />
                Assign To
              </div>
              <div>
                <label className={labelClass}>
                  Assign Person <span className="text-red-400">*</span>
                </label>
                <select
                  value={assignedPerson?.id || ''}
                  onChange={(e) => {
                    const selected = teamMembers.find((m) => m.id === e.target.value);
                    setAssignedPerson(selected || null);
                  }}
                  className={fieldClass}
                >
                  <option value="">-- Select team member --</option>
                  {teamMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} {m.role ? `(${m.role})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Inspection Status</label>
                <select
                  name="status"
                  value={details.status || 'in-progress'}
                  onChange={handleDetailChange}
                  className={fieldClass}
                >
                  <option value="in-progress">Work in Progress</option>
                  <option value="pending-confirmation">Waiting for Approval</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
              {teamMembers.length === 0 && (
                <p className="text-xs text-amber-400">
                  No team members in Company Master. Add them in Settings.
                </p>
              )}
            </section>
          </>
        )}

        {/* ── Step 3: Items list OR add form ── */}
        {step === 3 && !addingItem && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Inspection Items</h3>
              <span className="text-xs text-gray-400">{items.length} item(s)</span>
            </div>
            <input
              value={itemSearch}
              onChange={(e) => setItemSearch(e.target.value)}
              placeholder="Search work item…"
              className={fieldClass}
            />
            {filteredItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-gray-600 p-6 text-center text-gray-400 text-sm">
                No items yet. Tap + Add Item below.
              </div>
            ) : (
              filteredItems.map((it) => {
                const realIndex = items.indexOf(it);
                const total = lineTotal(it, getCategoryMultiplier);
                return (
                  <div
                    key={`${realIndex}-${it.item}`}
                    className="rounded-2xl border border-gray-700 bg-gray-900/70 p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-emerald-400 text-base leading-tight">
                          {it.item || 'Untitled'}
                        </p>
                        <p className="text-xs text-gray-400 mt-0.5">
                          Category: {it.category || '—'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteItem(realIndex)}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center text-red-400 touch-manipulation"
                        aria-label="Delete item"
                      >
                        <Trash2 className="h-5 w-5" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[10px] uppercase text-gray-500 font-bold">Cost</p>
                        <p className="text-sm text-white font-semibold">
                          {fmtINR(it.cost)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateItemQty(realIndex, -1)}
                          className="h-11 w-11 rounded-xl bg-gray-800 border border-gray-600 flex items-center justify-center touch-manipulation"
                        >
                          <Minus className="h-4 w-4 text-white" />
                        </button>
                        <span className="min-w-[2rem] text-center font-bold text-white text-lg">
                          {Math.max(1, parseInt(it.qty, 10) || 1)}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateItemQty(realIndex, 1)}
                          className="h-11 w-11 rounded-xl bg-emerald-600 flex items-center justify-center touch-manipulation"
                        >
                          <Plus className="h-4 w-4 text-white" />
                        </button>
                      </div>
                    </div>
                    <div className="flex justify-between items-center pt-1 border-t border-gray-700/80">
                      <span className="text-xs text-gray-400">Total</span>
                      <span className="text-base font-extrabold text-emerald-400">
                        {fmtINR(total)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}

            {items.length > 0 && (
              <div className="rounded-2xl border border-gray-700 bg-gray-900/60 px-4 py-3 flex justify-between items-center">
                <div>
                  <p className="text-[10px] uppercase text-gray-500 font-bold">Total Items</p>
                  <p className="text-lg font-bold text-white">{items.length}</p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] uppercase text-gray-500 font-bold">Estimated Cost</p>
                  <p className="text-xl font-extrabold text-emerald-400">{fmtINR(estimatedCost)}</p>
                </div>
              </div>
            )}
          </section>
        )}

        {step === 3 && addingItem && (
          <section className="rounded-2xl border border-gray-700 bg-gray-900/60 p-4 space-y-3">
            <button
              type="button"
              onClick={() => setAddingItem(false)}
              className="flex items-center gap-1 text-sm font-semibold text-gray-300 touch-manipulation"
            >
              <ArrowLeft className="h-4 w-4" /> Add Item
            </button>
            <div>
              <label className={labelClass}>
                Work <span className="text-red-400">*</span>
              </label>
              <ComboBox
                value={draftItem.item}
                onChange={(value) => setDraftItem((d) => ({ ...d, item: value }))}
                onSelect={(suggestion) => {
                  if (!suggestion) return;
                  const categoryName = suggestion.category_name || '';
                  const sellingPrice = parseFloat(suggestion.selling_price) || 0;
                  const mult = getCategoryMultiplier(categoryName.trim()) || 1;
                  setDraftItem({
                    item: suggestion.name,
                    category: categoryName,
                    cost: String(sellingPrice),
                    qty: 1,
                    multiplier: mult,
                  });
                }}
                suggestions={inventoryItems}
                placeholder="Search / select work…"
                displayKey="name"
                className={fieldClass}
              />
            </div>
            <div>
              <label className={labelClass}>Category</label>
              <input
                value={draftItem.category}
                readOnly
                className={`${fieldClass} opacity-80`}
                placeholder="Auto from work item"
              />
            </div>
            <div>
              <label className={labelClass}>
                Cost (₹) <span className="text-red-400">*</span>
              </label>
              <input
                type="number"
                inputMode="decimal"
                value={draftItem.cost}
                onChange={(e) => setDraftItem((d) => ({ ...d, cost: e.target.value }))}
                className={fieldClass}
              />
            </div>
            <div>
              <label className={labelClass}>Quantity</label>
              <div className="flex items-center gap-3 mt-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setDraftItem((d) => ({ ...d, qty: Math.max(1, (d.qty || 1) - 1) }))
                  }
                  className="h-12 w-12 rounded-xl bg-gray-800 border border-gray-600 flex items-center justify-center"
                >
                  <Minus className="h-5 w-5 text-white" />
                </button>
                <span className="text-2xl font-bold text-white min-w-[2.5rem] text-center">
                  {draftItem.qty || 1}
                </span>
                <button
                  type="button"
                  onClick={() => setDraftItem((d) => ({ ...d, qty: (d.qty || 1) + 1 }))}
                  className="h-12 w-12 rounded-xl bg-emerald-600 flex items-center justify-center"
                >
                  <Plus className="h-5 w-5 text-white" />
                </button>
              </div>
            </div>
            <div className="flex justify-between items-center pt-2">
              <span className="text-sm text-gray-400">Total</span>
              <span className="text-xl font-extrabold text-emerald-400">
                {fmtINR(lineTotal(draftItem, getCategoryMultiplier))}
              </span>
            </div>
            <button
              type="button"
              onClick={commitDraftItem}
              className="w-full min-h-[52px] rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold text-base touch-manipulation"
            >
              Add to List
            </button>
          </section>
        )}

        {/* ── Step 4: Review ── */}
        {step === 4 && (
          <section className="rounded-2xl border border-gray-700 bg-gray-900/60 p-4 space-y-3">
            <div className="flex items-center gap-2 text-emerald-400 font-bold">
              <FileText className="h-5 w-5" />
              Review
            </div>
            {[
              ['Vehicle No.', details.vehicleNo],
              ['Owner', details.ownerName],
              ['Mobile', details.contactNo],
              ['Wheeler', details.wheeler],
              ['Inspection Date', details.inspectionDate],
              ['Assigned To', assignedPerson?.name || '—'],
              ['Total Items', String(items.length)],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 text-sm border-b border-gray-800 pb-2">
                <span className="text-gray-400">{k}</span>
                <span className="text-white font-semibold text-right">{v || '—'}</span>
              </div>
            ))}
            <div className="flex justify-between items-center pt-1">
              <span className="text-gray-400 text-sm">Estimated Cost</span>
              <span className="text-2xl font-extrabold text-emerald-400">{fmtINR(estimatedCost)}</span>
            </div>
          </section>
        )}

        {/* ── Step 5: Next steps ── */}
        {step === 5 && (
          <section className="space-y-4 pt-2">
            <div className="flex flex-col items-center text-center py-4">
              <div className="h-20 w-20 rounded-full bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center mb-3">
                <CheckCircle2 className="h-10 w-10 text-emerald-400" />
              </div>
              <h3 className="text-xl font-extrabold text-white">Inspection Saved!</h3>
              <p className="text-sm text-gray-400 mt-1">What’s Next?</p>
            </div>
            {[
              { id: 'estimate', title: 'Estimate', desc: 'Create estimate for this inspection', icon: ClipboardList },
              { id: 'jobsheet', title: 'Job Sheet', desc: 'Create job sheet for work order', icon: Wrench },
              { id: 'chalan', title: 'Labour Bill', desc: 'Add labour & charges', icon: PackageCheck },
              { id: 'invoice', title: 'Invoice', desc: 'Generate final invoice', icon: ReceiptText },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => goJobStep(opt.id)}
                className="w-full flex items-center gap-3 rounded-2xl border border-gray-700 bg-gray-900/70 p-4 text-left touch-manipulation active:scale-[0.99]"
              >
                <div className="h-11 w-11 rounded-xl bg-emerald-500/15 flex items-center justify-center shrink-0">
                  <opt.icon className="h-5 w-5 text-emerald-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-white">{opt.title}</p>
                  <p className="text-xs text-gray-400 truncate">{opt.desc}</p>
                </div>
                <ChevronRight className="h-5 w-5 text-gray-500 shrink-0" />
              </button>
            ))}
          </section>
        )}
      </div>

      {/* Sticky bottom nav */}
      <div
        className="fixed left-0 right-0 z-[55] px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] bg-gradient-to-t from-gray-950 via-gray-950/95 to-transparent pointer-events-none"
        style={{ bottom: 'calc(3.85rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="pointer-events-auto flex gap-2 max-w-lg mx-auto">
          {step === 3 && !addingItem && (
            <button
              type="button"
              onClick={openAddItem}
              className="flex-1 min-h-[52px] rounded-2xl bg-emerald-500 text-black font-extrabold text-base flex items-center justify-center gap-1 touch-manipulation shadow-lg shadow-emerald-900/40"
            >
              <Plus className="h-5 w-5" /> Add Item
            </button>
          )}

          {step === 3 && addingItem && null}

          {step < 3 && (
            <>
              {step > 1 ? (
                <button
                  type="button"
                  onClick={goPrev}
                  className="min-h-[52px] px-4 rounded-2xl border border-gray-600 bg-gray-900 text-white font-bold flex items-center gap-1 touch-manipulation"
                >
                  <ArrowLeft className="h-4 w-4" /> Prev
                </button>
              ) : null}
              <button
                type="button"
                onClick={goNext}
                className="flex-1 min-h-[52px] rounded-2xl bg-emerald-500 text-black font-extrabold text-base flex items-center justify-center gap-1 touch-manipulation"
              >
                Next <ArrowRight className="h-4 w-4" />
              </button>
            </>
          )}

          {step === 3 && !addingItem && items.length > 0 && (
            <button
              type="button"
              onClick={goNext}
              className="min-h-[52px] px-5 rounded-2xl border border-emerald-500 text-emerald-400 font-bold flex items-center gap-1 touch-manipulation"
            >
              Next <ArrowRight className="h-4 w-4" />
            </button>
          )}

          {step === 4 && (
            <>
              <button
                type="button"
                onClick={goPrev}
                className="min-h-[52px] px-4 rounded-2xl border border-gray-600 bg-gray-900 text-white font-bold flex items-center gap-1 touch-manipulation"
              >
                <ArrowLeft className="h-4 w-4" /> Prev
              </button>
              <button
                type="button"
                onClick={handleSaveAndNext}
                disabled={saving}
                className="flex-1 min-h-[52px] rounded-2xl bg-emerald-500 text-black font-extrabold text-base flex items-center justify-center gap-1 touch-manipulation disabled:opacity-60"
              >
                {saving ? 'Saving…' : 'Save & Next'} <ArrowRight className="h-4 w-4" />
              </button>
            </>
          )}

          {step === 5 && (
            <button
              type="button"
              onClick={() => {
                onNewRecord?.();
                setStep(1);
                navigate('/dashboard');
              }}
              className="flex-1 min-h-[52px] rounded-2xl bg-emerald-500 text-black font-extrabold text-base flex items-center justify-center gap-2 touch-manipulation"
            >
              <Home className="h-5 w-5" /> Go to Dashboard
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
