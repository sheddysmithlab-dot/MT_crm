import { useState, useEffect, useMemo } from "react";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import ComboBox from "@/components/ui/ComboBox";
import TYRE_WORK_RATES_SEED from "@/data/tyreWorkRates";
import { loadTyreWorkRates } from "@/utils/tyreWorkMemory";
import {
  listQuickInspectionPresets,
  saveQuickInspectionPreset,
  deleteQuickInspectionPreset,
} from "@/utils/quickInspectionPresets";
import { toast } from "sonner";
import {
  User, Truck, ListChecks, ChevronLeft, ChevronRight, Check,
  Search, Languages, CheckCircle2, PlusCircle, Pencil, Trash2, Save, X,
} from "lucide-react";

const CATEGORIES = [
  { key: "6", label: "6 TYRE WORK" },
  { key: "10", label: "10 TYRE WORK" },
  { key: "12", label: "12 TYRE WORK" },
  { key: "16", label: "16 TYRE WORK" },
];
const CONDITIONS = [
  { key: "accidental", label: "Accidental" },
  { key: "new", label: "New" },
  { key: "old", label: "Old" },
];

const WHEELER_OPTIONS = [
  "4 wheel", "6 wheel", "10 wheel", "12 wheel",
  "14 wheel", "16 wheel", "18 wheel", "22 wheel",
];

const wheelerToCategory = (wheeler) => {
  const n = parseInt(String(wheeler).replace(/\D/g, ""), 10);
  if (!n) return "6";
  if (n <= 6) return "6";
  if (n <= 10) return "10";
  if (n <= 12) return "12";
  return "16";
};

const clone = (o) => JSON.parse(JSON.stringify(o));

/** Reversed flow: Rate List → Vehicle → Customer */
const STEPS = [
  { id: 1, label: "Rate List", icon: ListChecks },
  { id: 2, label: "Vehicle", icon: Truck },
  { id: 3, label: "Customer", icon: User },
];

const emptyPresetForm = () => ({
  id: null,
  name: "",
  category: "6",
  wheeler: "",
  vehicleNo: "",
  ownerName: "",
  contactNo: "",
  address: "",
  gstNumber: "",
  itemName: "",
  itemCost: "",
  items: [],
});

const InspectionWizardModal = ({ isOpen, onClose, onFinish, customers = [], teamMembers = [] }) => {
  const [step, setStep] = useState(1);

  const [customer, setCustomer] = useState({ ownerName: "", contactNo: "", address: "", gstNumber: "" });
  const [vehicle, setVehicle] = useState({
    vehicleNo: "",
    wheeler: "",
    inspectionDate: new Date().toISOString().split("T")[0],
    assignedId: "",
  });

  const [rateData, setRateData] = useState(() => clone(TYRE_WORK_RATES_SEED));
  const [activeCategory, setActiveCategory] = useState("6");
  const [activeCondition, setActiveCondition] = useState("accidental");
  const [lang, setLang] = useState("en");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState({});

  // Quick Inspection preset CRUD
  const [showPresetForm, setShowPresetForm] = useState(false);
  const [presetForm, setPresetForm] = useState(emptyPresetForm);
  const [presets, setPresets] = useState([]);
  const [presetBusy, setPresetBusy] = useState(false);

  const refreshPresets = async () => {
    try {
      setPresets(await listQuickInspectionPresets());
    } catch {
      setPresets([]);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setCustomer({ ownerName: "", contactNo: "", address: "", gstNumber: "" });
    setVehicle({
      vehicleNo: "",
      wheeler: "",
      inspectionDate: new Date().toISOString().split("T")[0],
      assignedId: "",
    });
    setSelected({});
    setSearch("");
    setLang("en");
    setShowPresetForm(false);
    setPresetForm(emptyPresetForm());
    (async () => {
      try {
        setRateData(await loadTyreWorkRates());
      } catch {
        setRateData(clone(TYRE_WORK_RATES_SEED));
      }
      await refreshPresets();
    })();
  }, [isOpen]);

  // When vehicle step gets a wheeler, suggest matching rate category (do not wipe picks)
  useEffect(() => {
    if (step === 2 && vehicle.wheeler) {
      setActiveCategory(wheelerToCategory(vehicle.wheeler));
    }
  }, [step, vehicle.wheeler]);

  const phoneError = customer.contactNo.length > 0 && customer.contactNo.length !== 10;

  const currentRows = useMemo(
    () => rateData?.[activeCategory]?.[activeCondition] || [],
    [rateData, activeCategory, activeCondition]
  );

  const filteredRows = useMemo(() => {
    return currentRows
      .map((r, idx) => ({ r, idx }))
      .filter(({ r }) => {
        if (!search) return true;
        const q = search.toLowerCase();
        return (
          (r.description || "").toLowerCase().includes(q) ||
          (r.description_hi || "").toLowerCase().includes(q)
        );
      });
  }, [currentRows, search]);

  const keyFor = (cat, cond, idx) => `${cat}|${cond}|${idx}`;

  const toggleRow = (idx) => {
    const row = currentRows[idx];
    if (!row) return;
    const k = keyFor(activeCategory, activeCondition, idx);
    setSelected((prev) => {
      const next = { ...prev };
      if (next[k]) {
        delete next[k];
      } else {
        const desc = lang === "hi"
          ? (row.description_hi || row.description)
          : (row.description || row.description_hi);
        next[k] = {
          description: desc,
          category: `${activeCategory} Tyre - ${CONDITIONS.find((c) => c.key === activeCondition)?.label}`,
          cost: parseFloat(row.rate) || 0,
        };
      }
      return next;
    });
  };

  const selectedCount = Object.keys(selected).length;
  const selectedTotal = Object.values(selected).reduce((s, it) => s + (it.cost || 0), 0);

  // Step 1 Rate List always nextable; Step 2 needs assign person; Step 3 needs owner
  const canNext = step === 1
    ? true
    : step === 2
      ? !!vehicle.assignedId
      : (!!customer.ownerName && !phoneError);

  const buildWizardItems = () =>
    Object.values(selected).map((it) => ({
      item: it.description,
      category: it.category,
      condition: "OK",
      cost: it.cost,
      qty: 1,
      multiplier: 1,
      workOrder: "",
      assignedTo: "",
    }));

  const handleFinish = () => {
    if (!customer.ownerName) {
      toast.error("Owner Name is required");
      setStep(3);
      return;
    }
    if (!vehicle.assignedId) {
      toast.error("Assign Person is required");
      setStep(2);
      return;
    }
    const assigned = teamMembers.find((m) => m.id === vehicle.assignedId) || null;
    const details = {
      vehicleNo: vehicle.vehicleNo,
      ownerName: customer.ownerName,
      contactNo: customer.contactNo,
      address: customer.address,
      gstNumber: customer.gstNumber,
      wheeler: vehicle.wheeler,
      inspectionDate: vehicle.inspectionDate,
    };
    onFinish({ details, items: buildWizardItems(), assignedPerson: assigned });
  };

  const openAddPreset = () => {
    const fromSelection = buildWizardItems();
    setPresetForm({
      ...emptyPresetForm(),
      category: activeCategory,
      wheeler: vehicle.wheeler || "",
      vehicleNo: vehicle.vehicleNo || "",
      ownerName: customer.ownerName || "",
      contactNo: customer.contactNo || "",
      address: customer.address || "",
      gstNumber: customer.gstNumber || "",
      items: fromSelection,
      name: vehicle.wheeler
        ? `${vehicle.wheeler} quick pack`
        : `${activeCategory} Tyre quick pack`,
    });
    setShowPresetForm(true);
  };

  const openEditPreset = (preset) => {
    setPresetForm({
      id: preset.id,
      name: preset.name || "",
      category: String(preset.category || "6").replace(/\D/g, "") || "6",
      wheeler: preset.wheeler || "",
      vehicleNo: preset.vehicleNo || "",
      ownerName: preset.ownerName || "",
      contactNo: preset.contactNo || "",
      address: preset.address || "",
      gstNumber: preset.gstNumber || "",
      itemName: "",
      itemCost: "",
      items: Array.isArray(preset.items) ? [...preset.items] : [],
    });
    setShowPresetForm(true);
  };

  const addPresetLine = () => {
    const name = String(presetForm.itemName || "").trim();
    if (!name) {
      toast.error("Item name required");
      return;
    }
    const cost = parseFloat(presetForm.itemCost) || 0;
    setPresetForm((f) => ({
      ...f,
      itemName: "",
      itemCost: "",
      items: [
        ...f.items,
        {
          item: name,
          category: `${f.category} Tyre Work`,
          condition: "OK",
          cost,
          qty: 1,
          multiplier: 1,
          workOrder: "",
          assignedTo: "",
        },
      ],
    }));
  };

  const removePresetLine = (idx) => {
    setPresetForm((f) => ({
      ...f,
      items: f.items.filter((_, i) => i !== idx),
    }));
  };

  const handleSavePreset = async () => {
    if (!String(presetForm.name || "").trim()) {
      toast.error("Preset name required");
      return;
    }
    setPresetBusy(true);
    try {
      await saveQuickInspectionPreset(presetForm);
      toast.success(presetForm.id ? "Quick Inspection updated" : "Quick Inspection saved");
      setShowPresetForm(false);
      setPresetForm(emptyPresetForm());
      await refreshPresets();
    } catch (err) {
      console.error(err);
      toast.error(err?.message || "Failed to save Quick Inspection");
    } finally {
      setPresetBusy(false);
    }
  };

  const handleDeletePreset = async (id) => {
    if (!id) return;
    if (!window.confirm("Delete this Quick Inspection preset?")) return;
    setPresetBusy(true);
    try {
      await deleteQuickInspectionPreset(id);
      toast.success("Quick Inspection deleted");
      if (presetForm.id === id) {
        setShowPresetForm(false);
        setPresetForm(emptyPresetForm());
      }
      await refreshPresets();
    } catch (err) {
      toast.error(err?.message || "Delete failed");
    } finally {
      setPresetBusy(false);
    }
  };

  const applyPreset = (preset) => {
    if (!preset) return;
    if (preset.category) setActiveCategory(String(preset.category).replace(/\D/g, "") || "6");
    setVehicle((v) => ({
      ...v,
      vehicleNo: preset.vehicleNo || v.vehicleNo,
      wheeler: preset.wheeler || v.wheeler,
    }));
    setCustomer((c) => ({
      ownerName: preset.ownerName || c.ownerName,
      contactNo: preset.contactNo || c.contactNo,
      address: preset.address || c.address,
      gstNumber: preset.gstNumber || c.gstNumber,
    }));
    const next = {};
    (preset.items || []).forEach((it, idx) => {
      next[`preset|${preset.id}|${idx}`] = {
        description: it.item || it.description || it.name || "",
        category: it.category || `${preset.category || "6"} Tyre Work`,
        cost: parseFloat(it.cost) || 0,
      };
    });
    setSelected(next);
    toast.success(`Applied: ${preset.name}`);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Quick Inspection Setup" size="3xl">
      {/* Step indicator */}
      <div className="mb-4 flex items-center justify-center gap-2">
        {STEPS.map((s, i) => {
          const Icon = s.icon;
          const done = step > s.id;
          const active = step === s.id;
          return (
            <div key={s.id} className="flex items-center">
              <div className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold transition-all
                ${active ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow"
                  : done ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
                  : "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400"}`}>
                {done ? <Check size={16} /> : <Icon size={16} />}
                {s.label}
              </div>
              {i < STEPS.length - 1 && (
                <div className={`mx-1 h-0.5 w-8 ${step > s.id ? "bg-emerald-400" : "bg-gray-200 dark:bg-gray-700"}`} />
              )}
            </div>
          );
        })}
      </div>

      {/* Add Quick Inspection — always visible */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-blue-300 bg-blue-50/60 px-3 py-2 dark:border-blue-800 dark:bg-blue-950/30">
        <p className="text-xs text-blue-800 dark:text-blue-200">
          Save category + vehicle + items as a reusable Quick Inspection (edit / delete anytime).
        </p>
        <Button
          type="button"
          size="sm"
          onClick={openAddPreset}
          className="bg-blue-600 hover:bg-blue-700 text-white"
        >
          <PlusCircle className="h-4 w-4 mr-1" /> Add Quick Inspection
        </Button>
      </div>

      {showPresetForm && (
        <div className="mb-4 space-y-3 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-900">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-gray-800 dark:text-gray-100">
              {presetForm.id ? "Edit Quick Inspection" : "New Quick Inspection"}
            </h4>
            <button
              type="button"
              onClick={() => { setShowPresetForm(false); setPresetForm(emptyPresetForm()); }}
              className="rounded p-1 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              <X size={16} />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="text-xs font-medium">Preset Name *</label>
              <input
                type="text"
                value={presetForm.name}
                onChange={(e) => setPresetForm((f) => ({ ...f, name: e.target.value }))}
                className="mt-1 w-full rounded border p-2 text-sm dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                placeholder="e.g. 10 Wheel Accidental Pack"
              />
            </div>
            <div>
              <label className="text-xs font-medium">Category *</label>
              <select
                value={presetForm.category}
                onChange={(e) => setPresetForm((f) => ({ ...f, category: e.target.value }))}
                className="mt-1 w-full rounded border p-2 text-sm dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              >
                {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium">Vehicle / Wheeler</label>
              <select
                value={presetForm.wheeler}
                onChange={(e) => setPresetForm((f) => ({ ...f, wheeler: e.target.value }))}
                className="mt-1 w-full rounded border p-2 text-sm dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              >
                <option value="">Select Wheeler</option>
                {WHEELER_OPTIONS.map((w) => (
                  <option key={w} value={w}>{w.replace("wheel", "Wheel")}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium">Vehicle No</label>
              <input
                type="text"
                value={presetForm.vehicleNo}
                onChange={(e) => setPresetForm((f) => ({ ...f, vehicleNo: e.target.value }))}
                className="mt-1 w-full rounded border p-2 text-sm dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              />
            </div>
            <div>
              <label className="text-xs font-medium">Owner Name</label>
              <input
                type="text"
                value={presetForm.ownerName}
                onChange={(e) => setPresetForm((f) => ({ ...f, ownerName: e.target.value }))}
                className="mt-1 w-full rounded border p-2 text-sm dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              />
            </div>
            <div>
              <label className="text-xs font-medium">Contact</label>
              <input
                type="tel"
                value={presetForm.contactNo}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, "");
                  if (v.length <= 10) setPresetForm((f) => ({ ...f, contactNo: v }));
                }}
                className="mt-1 w-full rounded border p-2 text-sm dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              />
            </div>
            <div>
              <label className="text-xs font-medium">GST</label>
              <input
                type="text"
                value={presetForm.gstNumber}
                onChange={(e) => setPresetForm((f) => ({ ...f, gstNumber: e.target.value.toUpperCase() }))}
                className="mt-1 w-full rounded border p-2 text-sm dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-medium">Address</label>
              <input
                type="text"
                value={presetForm.address}
                onChange={(e) => setPresetForm((f) => ({ ...f, address: e.target.value }))}
                className="mt-1 w-full rounded border p-2 text-sm dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              />
            </div>
          </div>

          <div className="rounded border border-gray-200 p-2 dark:border-gray-700">
            <p className="mb-2 text-xs font-semibold text-gray-700 dark:text-gray-300">Work items</p>
            <div className="mb-2 flex flex-wrap gap-2">
              <input
                type="text"
                value={presetForm.itemName}
                onChange={(e) => setPresetForm((f) => ({ ...f, itemName: e.target.value }))}
                placeholder="Item / work name"
                className="min-w-[160px] flex-1 rounded border p-2 text-sm dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              />
              <input
                type="number"
                value={presetForm.itemCost}
                onChange={(e) => setPresetForm((f) => ({ ...f, itemCost: e.target.value }))}
                placeholder="Rate ₹"
                className="w-28 rounded border p-2 text-sm dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              />
              <Button type="button" size="sm" variant="secondary" onClick={addPresetLine}>
                <PlusCircle className="h-4 w-4 mr-1" /> Add Item
              </Button>
            </div>
            {presetForm.items.length === 0 ? (
              <p className="text-xs text-gray-500">No items yet — add lines or open with rate-list picks selected.</p>
            ) : (
              <ul className="max-h-32 space-y-1 overflow-y-auto text-sm">
                {presetForm.items.map((it, idx) => (
                  <li key={`${it.item}-${idx}`} className="flex items-center justify-between gap-2 rounded bg-gray-50 px-2 py-1 dark:bg-gray-800">
                    <span className="truncate">{it.item} — ₹{parseFloat(it.cost) || 0}</span>
                    <button type="button" onClick={() => removePresetLine(idx)} className="text-red-500 hover:text-red-700">
                      <Trash2 size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => { setShowPresetForm(false); setPresetForm(emptyPresetForm()); }}>
              Cancel
            </Button>
            <Button type="button" disabled={presetBusy} onClick={handleSavePreset} className="bg-emerald-600 hover:bg-emerald-700 text-white">
              <Save className="h-4 w-4 mr-1" /> {presetForm.id ? "Update" : "Save"} to Database
            </Button>
          </div>
        </div>
      )}

      {presets.length > 0 && (
        <div className="mb-4 max-h-36 overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-gray-100 dark:bg-gray-800">
              <tr>
                <th className="px-2 py-1.5 text-left">Saved Quick Inspections</th>
                <th className="px-2 py-1.5 text-left">Category</th>
                <th className="px-2 py-1.5 text-left">Vehicle</th>
                <th className="px-2 py-1.5 text-right">Items</th>
                <th className="px-2 py-1.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {presets.map((p) => (
                <tr key={p.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
                  <td className="px-2 py-1.5 font-medium">{p.name}</td>
                  <td className="px-2 py-1.5">{p.category ? `${p.category} Tyre` : "—"}</td>
                  <td className="px-2 py-1.5">{p.wheeler || p.vehicleNo || "—"}</td>
                  <td className="px-2 py-1.5 text-right">{(p.items || []).length}</td>
                  <td className="px-2 py-1.5">
                    <div className="flex justify-end gap-1">
                      <Button type="button" size="sm" variant="secondary" onClick={() => applyPreset(p)}>
                        Use
                      </Button>
                      <button type="button" className="rounded p-1 text-blue-600 hover:bg-blue-50" onClick={() => openEditPreset(p)} title="Edit">
                        <Pencil size={14} />
                      </button>
                      <button type="button" className="rounded p-1 text-red-600 hover:bg-red-50" onClick={() => handleDeletePreset(p.id)} title="Delete">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Step 1 — Rate list selection */}
      {step === 1 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={activeCategory}
              onChange={(e) => setActiveCategory(e.target.value)}
              className="p-2 text-sm border rounded font-semibold dark:bg-gray-700 dark:border-gray-600 dark:text-white"
            >
              {CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
            <div className="flex gap-1">
              {CONDITIONS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setActiveCondition(c.key)}
                  className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition-all
                    ${activeCondition === c.key
                      ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow"
                      : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300"}`}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setLang((l) => (l === "en" ? "hi" : "en"))}
              className="flex items-center gap-1 rounded-lg bg-gray-100 px-2.5 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300"
            >
              <Languages size={14} />
              {lang === "en" ? "English" : "हिंदी"}
            </button>
            <div className="relative ml-auto">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" size={14} />
              <input
                type="text"
                placeholder="Search items..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-48 pl-7 pr-2 py-1.5 text-sm border rounded-lg dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg bg-emerald-50 dark:bg-emerald-900/20 px-3 py-1.5 text-sm">
            <span className="flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 size={15} /> {selectedCount} item(s) selected
            </span>
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
              Total ₹{selectedTotal.toLocaleString("en-IN")}
            </span>
          </div>

          <div className="max-h-[40vh] overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-gradient-to-r from-blue-600 to-indigo-600 text-white">
                <tr>
                  <th className="px-2 py-2 text-center w-12">Pick</th>
                  <th className="px-2 py-2 text-left w-12">#</th>
                  <th className="px-2 py-2 text-left">Description {lang === "hi" ? "(हिंदी)" : ""}</th>
                  <th className="px-2 py-2 text-right w-28">Rate (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {filteredRows.length === 0 ? (
                  <tr><td colSpan={4} className="py-6 text-center text-gray-500">No items found.</td></tr>
                ) : (
                  filteredRows.map(({ r, idx }, displayIdx) => {
                    const k = keyFor(activeCategory, activeCondition, idx);
                    const checked = !!selected[k];
                    const desc = lang === "hi" ? (r.description_hi || r.description) : (r.description || r.description_hi);
                    return (
                      <tr
                        key={k}
                        onClick={() => toggleRow(idx)}
                        className={`cursor-pointer transition-colors ${checked
                          ? "bg-blue-50 dark:bg-blue-900/20"
                          : "hover:bg-gray-50 dark:hover:bg-gray-800/50"}`}
                      >
                        <td className="px-2 py-1.5 text-center">
                          <span
                            className={`inline-flex h-5 w-5 items-center justify-center rounded border-2 transition-colors
                              ${checked
                                ? "border-blue-600 bg-blue-600 text-white"
                                : "border-gray-300 dark:border-gray-600"}`}
                          >
                            {checked && <Check size={14} strokeWidth={3} />}
                          </span>
                        </td>
                        <td className="px-2 py-1.5 text-gray-500">{displayIdx + 1}</td>
                        <td className="px-2 py-1.5 text-gray-900 dark:text-gray-100">{desc}</td>
                        <td className="px-2 py-1.5 text-right font-semibold text-blue-600 dark:text-blue-400">
                          ₹{(parseFloat(r.rate) || 0).toLocaleString("en-IN")}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Step 2 — Vehicle details */}
      {step === 2 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="font-medium text-sm text-gray-700 dark:text-gray-300">Vehicle No:</label>
            <input
              type="text"
              value={vehicle.vehicleNo}
              onChange={(e) => setVehicle((v) => ({ ...v, vehicleNo: e.target.value }))}
              className="w-full mt-1 p-2 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
            />
          </div>
          <div>
            <label className="font-medium text-sm text-gray-700 dark:text-gray-300">Wheeler:</label>
            <select
              value={vehicle.wheeler}
              onChange={(e) => setVehicle((v) => ({ ...v, wheeler: e.target.value }))}
              className="w-full mt-1 p-2 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
            >
              <option value="">Select Wheeler</option>
              {WHEELER_OPTIONS.map((w) => (
                <option key={w} value={w}>{w.replace("wheel", "Wheel")}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="font-medium text-sm text-gray-700 dark:text-gray-300">Inspection Date:</label>
            <input
              type="date"
              value={vehicle.inspectionDate}
              onChange={(e) => setVehicle((v) => ({ ...v, inspectionDate: e.target.value }))}
              className="w-full mt-1 p-2 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
            />
          </div>
          <div>
            <label className="font-medium text-sm text-gray-700 dark:text-gray-300">
              Assign Person to Inspection: <span className="text-red-500">*</span>
            </label>
            <select
              required
              value={vehicle.assignedId}
              onChange={(e) => setVehicle((v) => ({ ...v, assignedId: e.target.value }))}
              className="w-full mt-1 p-2 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
            >
              <option value="">-- Select a team member --</option>
              {teamMembers.map((m) => (
                <option key={m.id} value={m.id}>{m.name} - {m.phone}</option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Step 3 — Customer details */}
      {step === 3 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="font-medium text-sm text-gray-700 dark:text-gray-300">Owner Name: *</label>
            <ComboBox
              value={customer.ownerName}
              onChange={(value) => setCustomer((c) => ({ ...c, ownerName: value }))}
              onSelect={(cust) => {
                if (cust) {
                  setCustomer({
                    ownerName: cust.name || "",
                    contactNo: cust.phone || "",
                    address: cust.address || "",
                    gstNumber: cust.gstin || cust.gst_number || "",
                  });
                }
              }}
              suggestions={customers}
              placeholder="Select or type customer name..."
              displayKey="name"
              className="w-full mt-1 p-2 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
            />
          </div>
          <div>
            <label className="font-medium text-sm text-gray-700 dark:text-gray-300">Contact Number:</label>
            <input
              type="tel"
              value={customer.contactNo}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, "");
                if (v.length <= 10) setCustomer((c) => ({ ...c, contactNo: v }));
              }}
              placeholder="10 digit mobile number"
              maxLength="10"
              className="w-full mt-1 p-2 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
            />
            {phoneError && <p className="text-xs text-red-500 mt-1">Phone must be 10 digits</p>}
          </div>
          <div>
            <label className="font-medium text-sm text-gray-700 dark:text-gray-300">GST Number (Optional):</label>
            <input
              type="text"
              value={customer.gstNumber}
              onChange={(e) => {
                const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
                if (v.length <= 15) setCustomer((c) => ({ ...c, gstNumber: v }));
              }}
              placeholder="15 characters"
              maxLength="15"
              className="w-full mt-1 p-2 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="font-medium text-sm text-gray-700 dark:text-gray-300">Address:</label>
            <input
              type="text"
              value={customer.address}
              onChange={(e) => setCustomer((c) => ({ ...c, address: e.target.value }))}
              className="w-full mt-1 p-2 text-sm border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
            />
          </div>
        </div>
      )}

      {/* Footer navigation */}
      <div className="mt-6 flex items-center justify-between border-t pt-4 dark:border-gray-700">
        <Button variant="secondary" onClick={onClose}>Close</Button>
        <div className="flex gap-2">
          {step > 1 && (
            <Button variant="secondary" onClick={() => setStep((s) => s - 1)}>
              <ChevronLeft className="h-4 w-4 mr-1" /> Back
            </Button>
          )}
          {step < 3 ? (
            <Button
              onClick={() => canNext && setStep((s) => s + 1)}
              disabled={!canNext}
              className="bg-blue-600 hover:bg-blue-700 text-white"
            >
              Next <ChevronRight className="h-4 w-4 ml-1" />
            </Button>
          ) : (
            <Button onClick={handleFinish} disabled={!canNext} className="bg-green-600 hover:bg-green-700 text-white">
              <Check className="h-4 w-4 mr-1" /> Finish &amp; Fill Form
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
};

export default InspectionWizardModal;
