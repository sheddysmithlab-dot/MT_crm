import { useEffect, useRef, useState } from "react";
import { jsPDF } from "jspdf";
import { toItemsArray } from "@/utils/jsonField";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Modal from "@/components/ui/Modal";
import JobSearchBar from "@/components/jobs/JobSearchBar";
import JobReportList from "@/components/jobs/JobReportList";
import ConfirmModal from "@/components/ui/ConfirmModal";
import AssignedManagerLine, { AssignedManagerTableRow } from "@/components/jobs/AssignedManagerLine";
import { PlusCircle, Save, Printer } from "lucide-react";
import SendForApprovalButton from "@/components/approvals/SendForApprovalButton";
import { useAuthStore } from '@/store/authManagementStore';
import { dbOperations } from "@/lib/db";
import { DATA_SYNC_EVENT } from '@/utils/dataSync';
import { toast } from "sonner";
import { openPrintPreview, PRINT_PRESETS } from '@/utils/printHelpers';
import useMultiplierStore from "@/store/multiplierStore";
import useCompanyStore from "@/store/companyStore";
import useDeleteHistoryStore from '@/store/deleteHistoryStore';
import { getAssignedManagerFields, getAssignedManagerLabel, normalizeAssignedManager, deleteLinkedJobRecords, lockEstimateDateOnJob } from "@/utils/jobAssignment";
import headCache from "@/utils/headCacheManager";
import { ensureJobUid, getJobUid, withJobUid } from "@/utils/jobUid";
import DevJobUidChip from "@/components/DevJobUidChip";
import FitZoomPane from "@/components/FitZoomPane";
import { lookupCustomerLastDue, formatDueDateDdMmYyyy } from "@/utils/customerLastDue";
import { findCustomerByIdentity, getCustomerPhoneCandidates } from "@/utils/customerIdentity";
import {
  blobToBase64,
  sendEstimateViaExtension,
  toWaPhone,
  toWhatsAppLink,
} from "@/utils/whatsapp";
import { uploadEstimatePdf } from "@/api/estimatePdfs";

// Cash Receipt Modal Component
const CashReceiptModal = ({ isOpen, onClose, onSubmit, customerName }) => {
  const [formData, setFormData] = useState({
    name: customerName || "",
    purpose: "Advance Payment for Estimate",
    paymentType: "Cash",
    amount: "",
    status: "Received",
    date: new Date().toISOString().split('T')[0],
  });

  useEffect(() => {
    if (customerName) {
      setFormData(prev => ({ ...prev, name: customerName }));
    }
  }, [customerName]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.amount || parseFloat(formData.amount) === 0) {
      toast.error("Please enter a valid amount (cannot be 0)");
      return;
    }
    onSubmit(formData);
    setFormData({
      name: customerName || "",
      purpose: "Advance Payment for Estimate",
      paymentType: "Cash",
      amount: "",
      status: "Received",
      date: new Date().toISOString().split('T')[0],
    });
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Cash Receipt - Advance Payment">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium mb-1 dark:text-gray-300">Customer Name *</label>
          <input
            type="text"
            value={formData.name}
            readOnly
            className="w-full p-2 border rounded bg-gray-100 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-300"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1 dark:text-gray-300">Purpose</label>
          <input
            type="text"
            value={formData.purpose}
            onChange={(e) => setFormData({ ...formData, purpose: e.target.value })}
            className="w-full p-2 border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1 dark:text-gray-300">Payment Type</label>
            <select
              value={formData.paymentType}
              onChange={(e) => setFormData({ ...formData, paymentType: e.target.value })}
              className="w-full p-2 border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
            >
              <option value="Cash">Cash</option>
              <option value="Online">Online</option>
              <option value="Cheque">Cheque</option>
              <option value="UPI">UPI</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1 dark:text-gray-300">Amount (₹) *</label>
            <input
              type="number"
              value={formData.amount}
              onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
              className="w-full p-2 border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              placeholder="Enter amount"
              step="0.01"
              min="0"
              required
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1 dark:text-gray-300">Date</label>
          <input
            type="date"
            value={formData.date}
            onChange={(e) => setFormData({ ...formData, date: e.target.value })}
            className="w-full p-2 border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
          />
        </div>

        <div className="flex gap-2 justify-end pt-4">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">
            Submit Receipt
          </Button>
        </div>
      </form>
    </Modal>
  );
};

// Number to words conversion
const numberToWords = (num) => {
  const single = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
  const double = ['Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const formatTenth = (digit, prev) => {
    return 0 == digit ? '' : ' ' + (1 == digit ? double[prev] : tens[digit]);
  };
  const formatOther = (digit, next, denom) => {
    return (0 != digit && 1 != next ? ' ' + single[digit] : '') + (0 != next || digit > 0 ? ' ' + denom : '');
  };
  let res = '';
  let index = 0;
  let digit = 0;
  let next = 0;
  let words = [];
  if (num += '', isNaN(parseInt(num))) {
    res = '';
  } else if (parseInt(num) > 0 && num.length <= 10) {
    for (index = num.length - 1; index >= 0; index--) switch (digit = num[index] - 0, next = index > 0 ? num[index - 1] - 0 : 0, num.length - index - 1) {
      case 0:
        words.push(formatOther(digit, next, ''));
        break;
      case 1:
        words.push(formatTenth(digit, num[index + 1]));
        break;
      case 2:
        words.push(0 != digit ? ' ' + single[digit] + ' Hundred' + (0 != num[index + 1] && 0 != num[index + 2] ? ' and' : '') : '');
        break;
      case 3:
        words.push(formatOther(digit, next, 'Thousand'));
        break;
      case 4:
        words.push(formatTenth(digit, num[index + 1]));
        break;
      case 5:
        words.push(formatOther(digit, next, 'Lakh'));
        break;
      case 6:
        words.push(formatTenth(digit, num[index + 1]));
        break;
      case 7:
        words.push(formatOther(digit, next, 'Crore'));
        break;
      case 8:
        words.push(formatTenth(digit, num[index + 1]));
        break;
      case 9:
        words.push(0 != digit ? ' ' + single[digit] + ' Hundred' + (0 != num[index + 1] || 0 != num[index + 2] ? ' and' : ' Crore') : '');
    }
    res = words.reverse().join('');
  } else res = '';
  return res + ' Rupees Only';
};

/** Line qty from inspection carry-forward (or legacy multiplier-as-qty rows). */
const getLineQty = (item) => {
  if (item?.qty != null && item.qty !== '') return Math.max(1, parseFloat(item.qty) || 1);
  if (item?.quantity != null && item.quantity !== '') return Math.max(1, parseFloat(item.quantity) || 1);
  return Math.max(1, parseFloat(item?.multiplier) || 1);
};

/** Category rate factor — only when an explicit qty was carried; else multiplier was the qty. */
const getLineCategoryMult = (item, getCategoryMultiplier, getMultiplierByWorkType) => {
  const hasExplicitQty =
    (item?.qty != null && item.qty !== '') ||
    (item?.quantity != null && item.quantity !== '');
  if (!hasExplicitQty) return 1;

  if (item.multiplier !== undefined && item.multiplier !== null && item.multiplier !== '') {
    return parseFloat(item.multiplier) || 1;
  }
  if (item.category) return getCategoryMultiplier(item.category.trim()) || 1;
  if (item.workBy) return getMultiplierByWorkType(item.workBy) || 1;
  return 1;
};

const normalizeCarryItems = (items, getCategoryMultiplier) =>
  (items || []).map((it) => {
    const hasExplicitQty =
      (it?.qty != null && it.qty !== '') ||
      (it?.quantity != null && it.quantity !== '');
    const qty = hasExplicitQty
      ? Math.max(1, parseFloat(it.qty ?? it.quantity) || 1)
      : Math.max(1, parseFloat(it?.multiplier) || 1);
    const multiplier = hasExplicitQty
      ? parseFloat(it.multiplier ?? getCategoryMultiplier((it.category || '').trim())) || 1
      : 1;
    return {
      item: it.item || '',
      category: (it.category || '').trim(),
      condition: it.condition || 'OK',
      cost: parseFloat(it.cost) || 0,
      qty,
      multiplier,
      workBy: it.workBy || 'Labour',
      notes: it.notes || '',
    };
  });

const ESTIMATE_STATUS_LABELS = {
  'in-progress': 'Work in Progress',
  'pending-confirmation': 'Pending for Customer Confirmation',
  'approve-next-step': 'Approve for Next Step',
  'deal-not-done': 'Deal Not Done',
  'hold': 'Hold for Material',
  'on-hold': 'Hold for Material',
  'complete': 'Complete',
  'completed': 'Completed',
};

const getRecordGst = (rec) => rec?.gst_number || rec?.gstNumber || rec?.gstin || '';

const round2 = (n) => parseFloat((Number(n) || 0).toFixed(2));
const pctFromAmount = (amount, subtotal) => {
  const sub = Number(subtotal) || 0;
  if (sub <= 0) return 0;
  return round2(((Number(amount) || 0) / sub) * 100);
};
const amountFromPct = (pct, subtotal) => round2((Number(subtotal) || 0) * (Number(pct) || 0) / 100);

const EstimateStep = ({ registerOnNext }) => {
  const { user } = useAuthStore();
  const [items, setItems] = useState([]);
  const [discount, setDiscount] = useState(0);
  const [discountPct, setDiscountPct] = useState(0);
  const discountSourceRef = useRef('amount');
  const [advancePayment, setAdvancePayment] = useState(0);
  const [records, setRecords] = useState([]);
  const [filteredRecords, setFilteredRecords] = useState([]);
  const [currentRecordId, setCurrentRecordId] = useState(null);
  const [jobUid, setJobUid] = useState(() => {
    try {
      return getJobUid(JSON.parse(localStorage.getItem('jobsContext') || '{}'))
        || getJobUid(JSON.parse(localStorage.getItem('estimateContext') || '{}'))
        || '';
    } catch {
      return '';
    }
  });
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);
  const [isCashReceiptModalOpen, setIsCashReceiptModalOpen] = useState(false);
  const [assignedManager, setAssignedManager] = useState(null);
  const [lastDue, setLastDue] = useState({ amount: 0, since: null });

  const [details, setDetails] = useState({
    vehicleNo: "",
    partyName: "",
    contactNo: "",
    gstNumber: "",
    date: new Date().toISOString().split('T')[0],
    branch: "",
    status: "pending-confirmation",
  });

  const { getCategoryMultiplier, getMultiplierByWorkType } = useMultiplierStore();
  const { companyDetails } = useCompanyStore();

  useEffect(() => {
    let cancelled = false;

    const draftHasExplicitQty = (list) =>
      Array.isArray(list) &&
      list.length > 0 &&
      list.every(
        (it) =>
          (it?.qty != null && it.qty !== '') ||
          (it?.quantity != null && it.quantity !== '')
      );

    const findLatestInspection = async (vehicleNo, partyName) => {
      const vNo = String(vehicleNo || '').trim().toLowerCase();
      if (!vNo) return null;
      const pName = String(partyName || '').trim().toLowerCase();
      try {
        const all = await dbOperations.getAll('inspections');
        const matches = (all || []).filter((rec) => {
          const rv = String(rec.vehicle_no || '').trim().toLowerCase();
          if (rv !== vNo) return false;
          if (!pName) return true;
          return String(rec.party_name || '').trim().toLowerCase() === pName;
        });
        if (!matches.length) return null;
        matches.sort((a, b) => {
          const ta = new Date(a.updated_at || a.date || 0).getTime();
          const tb = new Date(b.updated_at || b.date || 0).getTime();
          return tb - ta;
        });
        return matches[0];
      } catch {
        return null;
      }
    };

    const init = async () => {
      let localItems = [];
      try {
        const saved = localStorage.getItem('inspectionItems');
        localItems = saved ? JSON.parse(saved) : [];
        if (!Array.isArray(localItems)) localItems = [];
      } catch {
        localItems = [];
      }

      let ctxVehicle = '';
      let ctxParty = '';
      try {
        const ctxRaw = localStorage.getItem('jobsContext');
        if (ctxRaw) {
          const ctx = JSON.parse(ctxRaw);
          ctxVehicle = ctx?.vehicleNo || '';
          ctxParty = ctx?.partyName || '';
        }
      } catch {}

      const latestInspection = await findLatestInspection(ctxVehicle, ctxParty);
      if (cancelled) return;

      // Draft empty or missing explicit qty → hydrate from saved inspection (DB)
      if (!draftHasExplicitQty(localItems)) {
        const dbItems = latestInspection ? toItemsArray(latestInspection.items) : [];
        if (dbItems.length) {
          localItems = normalizeCarryItems(dbItems, getCategoryMultiplier);
          try {
            headCache.setInspectionItems(localItems);
          } catch {}
        } else if (localItems.length) {
          localItems = normalizeCarryItems(localItems, getCategoryMultiplier);
        }
      } else {
        localItems = normalizeCarryItems(localItems, getCategoryMultiplier);
      }

      if (!cancelled) setItems(localItems);

      // Try to load from saved estimate context first
      const savedEstimateContext = localStorage.getItem('estimateContext');
      if (savedEstimateContext) {
        try {
          const ctx = JSON.parse(savedEstimateContext);
          const ctxAssignedManager = normalizeAssignedManager(ctx);
          if (ctxAssignedManager && !cancelled) {
            setAssignedManager(ctxAssignedManager);
          }
          if (getJobUid(ctx) && !cancelled) {
            setJobUid(getJobUid(ctx));
          }
          if (ctx.currentRecordId && !cancelled) {
            setCurrentRecordId(ctx.currentRecordId);
            setDiscount(ctx.discount || 0);
            setDiscountPct(ctx.discountPct != null ? ctx.discountPct : pctFromAmount(ctx.discount, 0));
            setAdvancePayment(ctx.advancePayment !== undefined ? ctx.advancePayment : 0);
            setDetails((prev) => ({
              ...prev,
              vehicleNo: ctx.vehicleNo || prev.vehicleNo,
              partyName: ctx.partyName || prev.partyName,
              contactNo: ctx.contactNo || prev.contactNo,
              gstNumber: ctx.gstNumber || prev.gstNumber,
              date: ctx.date || prev.date,
              branch: ctx.branch || prev.branch,
              status: ctx.status || prev.status,
            }));
          }
        } catch (e) {
          console.error('Failed to load estimate context:', e);
        }
      } else {
        const savedDiscount = localStorage.getItem('estimateDiscount');
        if (!cancelled) {
          setDiscount(savedDiscount ? parseFloat(savedDiscount) : 0);
          setAdvancePayment(0);
        }
      }

      // Prefill vehicle/party/GST/manager from Inspection context, falling back to the saved inspection
      try {
        const ctxRaw = localStorage.getItem('jobsContext');
        if (ctxRaw && !cancelled) {
          const ctx = JSON.parse(ctxRaw);
          if (getJobUid(ctx)) setJobUid(getJobUid(ctx));
          const ctxAssignedManager = normalizeAssignedManager(ctx);
          const inspectionManager = normalizeAssignedManager(latestInspection);
          if (ctxAssignedManager) {
            setAssignedManager(ctxAssignedManager);
          } else if (inspectionManager) {
            setAssignedManager((prev) => prev || inspectionManager);
          }
          const inspectionGst = getRecordGst(latestInspection);
          setDetails((d) => ({
            ...d,
            vehicleNo: ctx?.vehicleNo || d.vehicleNo || '',
            partyName: ctx?.partyName || d.partyName || '',
            contactNo: ctx?.contactNo || ctx?.phone || d.contactNo || '',
            gstNumber: ctx?.gstNumber || d.gstNumber || inspectionGst || '',
            date: ctx?.date || d.date,
          }));
        }
      } catch {}

      if (!cancelled) loadRecords();
    };

    init();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handler = (e) => {
      if (e.detail?.entity === 'estimates') loadRecords();
    };
    window.addEventListener(DATA_SYNC_EVENT, handler);
    return () => window.removeEventListener(DATA_SYNC_EVENT, handler);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const name = details.partyName;
    if (!String(name || '').trim()) {
      setLastDue({ amount: 0, since: null });
      return undefined;
    }
    lookupCustomerLastDue(name)
      .then((due) => {
        if (!cancelled) setLastDue(due);
      })
      .catch((err) => {
        console.warn('Customer last due lookup failed:', err);
        if (!cancelled) setLastDue({ amount: 0, since: null });
      });
    return () => { cancelled = true; };
  }, [details.partyName]);

  useEffect(() => {
    if (String(details.contactNo || '').trim()) return undefined;
    const name = String(details.partyName || '').trim();
    if (!name) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const customers = await dbOperations.getAll('customers');
        const { customer } = findCustomerByIdentity(customers || [], { name });
        const phone = customer ? (getCustomerPhoneCandidates(customer)[0] || '') : '';
        if (!cancelled && phone) {
          setDetails((d) => (String(d.contactNo || '').trim() ? d : { ...d, contactNo: phone }));
        }
      } catch (err) {
        console.warn('Customer phone lookup failed:', err);
      }
    })();
    return () => { cancelled = true; };
  }, [details.partyName, details.contactNo]);

  useEffect(() => {
    localStorage.setItem("estimateDiscount", discount.toString());
    saveEstimateContext();
  }, [discount, discountPct]);

  useEffect(() => {
    localStorage.setItem("estimateAdvancePayment", advancePayment.toString());
    saveEstimateContext();
  }, [advancePayment]);

  // Update localStorage when items change (e.g., when editing a record)
  useEffect(() => {
    if (items && items.length > 0) {
      localStorage.setItem('inspectionItems', JSON.stringify(normalizeCarryItems(items, getCategoryMultiplier)));
    }
  }, [items, getCategoryMultiplier]);

  // Register auto-save for global Next — do NOT open advance-confirm modal here
  // (that modal was blocking mobile Next forever until Yes/No).
  useEffect(() => {
    if (typeof registerOnNext !== 'function') return;
    registerOnNext(async () => {
      try {
        await saveEstimate();
      } catch (err) {
        console.error('Estimate save on Next failed:', err);
      }
      headCache.markJobFlowResume();
      const normalized = normalizeCarryItems(items, getCategoryMultiplier);
      localStorage.setItem('inspectionItems', JSON.stringify(normalized));
      headCache.setInspectionItems(normalized);
      saveEstimateContext();
      persistJobsContext();
    });
  }, [registerOnNext, items, discount, discountPct, advancePayment, details.vehicleNo, details.partyName, details.contactNo, details.gstNumber, details.date, details.branch, details.status, assignedManager]);

  // Save complete estimate context for persistence across steps
  const saveEstimateContext = (uidOverride) => {
    const uid = ensureJobUid({ job_uid: uidOverride || jobUid });
    const normalizedAssignedManager = normalizeAssignedManager(assignedManager);
    const estimateContext = {
      currentRecordId,
      vehicleNo: details.vehicleNo,
      partyName: details.partyName,
      contactNo: details.contactNo || '',
      gstNumber: details.gstNumber,
      date: details.date,
      branch: details.branch,
      status: details.status,
      discount,
      discountPct,
      advancePayment,
      items,
      assignedManager: normalizedAssignedManager,
      job_uid: uid,
      jobUid: uid,
    };
    localStorage.setItem("estimateContext", JSON.stringify(estimateContext));
  };

  const persistJobsContext = (managerOverride = assignedManager, uidOverride) => {
    const uid = ensureJobUid({ job_uid: uidOverride || jobUid });
    const normalizedAssignedManager = normalizeAssignedManager(managerOverride);
    try {
      const current = JSON.parse(localStorage.getItem('jobsContext') || '{}');
      localStorage.setItem('jobsContext', JSON.stringify({
        ...current,
        vehicleNo: details.vehicleNo || current.vehicleNo || '',
        partyName: details.partyName || current.partyName || '',
        contactNo: details.contactNo || current.contactNo || current.phone || '',
        gstNumber: details.gstNumber || current.gstNumber || '',
        date: details.date || current.date || '',
        estimateDate: details.date || current.estimateDate || current.date || '',
        assignedManager: normalizedAssignedManager,
        job_uid: uid,
        jobUid: uid,
      }));
    } catch {}
  };

  const loadRecords = async () => {
    try {
      const [data, challans, jobsheets] = await Promise.all([
        dbOperations.getAll('estimates'),
        dbOperations.getAll('sell_challans'),
        dbOperations.getAll('jobsheets'),
      ]);

      const jsStatusToEstimate = {
        'in-progress': 'pending-confirmation',
        'on-hold':     'deal-not-done',
        'completed':   'completed',
      };

      const dbUpdates = [];
      const reconciled = (data || []).map(est => {
        const vNo   = (est.vehicle_no  || '').trim().toLowerCase();
        const pName = (est.party_name  || '').trim().toLowerCase();
        if (!vNo && !pName) return est;

        // Priority 1: challan exists → completed
        const hasChallan = (challans || []).some(c =>
          (c.vehicle_no  || '').trim().toLowerCase() === vNo &&
          (c.party_name  || '').trim().toLowerCase() === pName
        );
        if (hasChallan) {
          if (est.status !== 'completed') {
            dbUpdates.push(dbOperations.update('estimates', est.id, { status: 'completed' }));
            return { ...est, status: 'completed' };
          }
          return est;
        }

        // Priority 2: jobsheet status maps to estimate status
        const jsMatch = (jobsheets || []).find(j =>
          (j.vehicle_no  || '').trim().toLowerCase() === vNo &&
          (j.party_name  || '').trim().toLowerCase() === pName
        );
        if (jsMatch) {
          const mapped = jsStatusToEstimate[jsMatch.status] || est.status;
          if (mapped !== est.status) {
            dbUpdates.push(dbOperations.update('estimates', est.id, { status: mapped }));
            return { ...est, status: mapped };
          }
        }

        return est;
      });
      if (dbUpdates.length) Promise.all(dbUpdates).catch(console.error);

      const sorted = reconciled.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      setRecords(sorted);
      setFilteredRecords(sorted);
    } catch (e) {
      console.error(e);
      toast.error('Failed to load estimate records');
    }
  };

  // 🔧 Backend Save Function - Saves estimates to JSON file
  const saveEstimatesToBackend = async () => {
    if (!(window.__MALWA_LEGACY_CDRIVE_SYNC__ && window.electron?.fs?.writeFile)) {
      console.log('⚠️ Electron not available - skipping backend save');
      return;
    }
    
    try {
      const allEstimates = await dbOperations.getAll('estimates');
      const filePath = 'C:/malwa-crm/Data_base/jobs/EstimateStep.json';
      await window.electron.fs.writeFile(
        filePath,
        JSON.stringify(allEstimates, null, 2)
      );
      console.log('✅ Estimates saved to backend:', filePath);
    } catch (error) {
      console.error('❌ Failed to save estimates to backend:', error);
    }
  };

  const handleSearch = (filters) => {
    let filtered = [...records];
    if (filters.vehicleNo) {
      filtered = filtered.filter(r => r.vehicle_no && r.vehicle_no.toLowerCase().includes(filters.vehicleNo.toLowerCase()));
    }
    if (filters.partyName) {
      filtered = filtered.filter(r => r.party_name && r.party_name.toLowerCase().includes(filters.partyName.toLowerCase()));
    }
    if (filters.dateFrom) {
      filtered = filtered.filter(r => r.date && r.date >= filters.dateFrom);
    }
    if (filters.dateTo) {
      filtered = filtered.filter(r => r.date && r.date <= filters.dateTo);
    }
    setFilteredRecords(filtered);
  };

  const handleReset = () => {
    setFilteredRecords(records);
  };

  const calculateTotal = (item) => {
    const cost = parseFloat(item.cost) || 0;
    const qty = getLineQty(item);
    const mult = getLineCategoryMult(item, getCategoryMultiplier, getMultiplierByWorkType);
    return cost * qty * mult;
  };

  const subTotal = items.reduce((sum, item) => sum + calculateTotal(item), 0);
  const totalAfterDiscount = Math.max(0, subTotal - discount);
  const totalWithRoundOff = totalAfterDiscount;
  const balanceDue = totalWithRoundOff - advancePayment;

  useEffect(() => {
    if (discountSourceRef.current === 'percent') {
      const amt = amountFromPct(discountPct, subTotal);
      setDiscount((prev) => (prev === amt ? prev : amt));
    } else {
      const pct = pctFromAmount(discount, subTotal);
      setDiscountPct((prev) => (prev === pct ? prev : pct));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTotal]);

  const handleDiscountAmountChange = (raw) => {
    discountSourceRef.current = 'amount';
    if (raw === '' || raw === '.') {
      setDiscount(0);
      setDiscountPct(subTotal > 0 ? 0 : 0);
      return;
    }
    const amt = Math.max(0, parseFloat(raw) || 0);
    const capped = subTotal > 0 ? Math.min(amt, subTotal) : amt;
    setDiscount(capped);
    setDiscountPct(pctFromAmount(capped, subTotal));
  };

  const handleDiscountPctChange = (raw) => {
    discountSourceRef.current = 'percent';
    if (raw === '' || raw === '.') {
      setDiscountPct(0);
      setDiscount(0);
      return;
    }
    const pct = Math.min(100, Math.max(0, parseFloat(raw) || 0));
    setDiscountPct(pct);
    setDiscount(amountFromPct(pct, subTotal));
  };

  const saveEstimate = async () => {
    if (!details.vehicleNo || !details.partyName) {
      toast.error('Vehicle No and Party Name are required');
      return;
    }

    const visitUid = ensureJobUid({ job_uid: jobUid });
    if (visitUid !== jobUid) setJobUid(visitUid);

    const payload = withJobUid({
      vehicle_no: details.vehicleNo,
      party_name: details.partyName,
      phone: details.contactNo || '',
      contact_no: details.contactNo || '',
      gst_number: details.gstNumber || '',
      date: details.date,
      branch: details.branch,
      status: details.status,
      items: items,
      subtotal: subTotal,
      discount: discount || 0,
      discount_percent: discountPct || 0,
      round_off: 0,
      total: totalWithRoundOff,
      advance_payment: parseFloat(advancePayment) || 0,
      balance_due: balanceDue,
      ...getAssignedManagerFields(assignedManager),
      user_id: user?.id,
    }, visitUid);

    try {
      let previousEstimate = null;
      if (currentRecordId) {
        try {
          previousEstimate = await dbOperations.getById('estimates', currentRecordId);
        } catch (lookupErr) {
          console.warn('Previous estimate lookup failed', lookupErr);
        }
      }

      // Update only when editing a known row id — never merge by vehicle+date
      if (currentRecordId) {
        await headCache.softWrite('estimates', { ...payload, id: currentRecordId }, { isUpdate: true });
        await saveEstimatesToBackend();
        toast.success('Estimate saved');
      } else {
        const rec = await headCache.softWrite('estimates', payload, { isUpdate: false });
        await saveEstimatesToBackend();
        setCurrentRecordId(rec.id);
        toast.success('Estimate saved');
        setAdvancePayment(0);
        localStorage.removeItem("estimateAdvancePayment");
      }
      await loadRecords();

      if (previousEstimate) {
        try {
          await lockEstimateDateOnJob(dbOperations, {
            vehicle_no: previousEstimate.vehicle_no || details.vehicleNo,
            party_name: previousEstimate.party_name || details.partyName,
            oldDate: previousEstimate.date,
            newDate: details.date,
            estimateId: currentRecordId || previousEstimate.id,
          });
        } catch (lockErr) {
          console.warn('Estimate date lock failed', lockErr);
        }
      }

      // Save estimate context for next steps
      saveEstimateContext(visitUid);
      persistJobsContext(assignedManager, visitUid);
    } catch (e) {
      console.error(e);
      toast.error('Failed to save estimate');
    }
  };

  const handleEditRecord = (record) => {
    const recordAssignedManager = normalizeAssignedManager(record);
    const recordGst = getRecordGst(record);
    const uid = ensureJobUid(record);
    setJobUid(uid);
    setCurrentRecordId(record.id);
    setDetails({
      vehicleNo: record.vehicle_no,
      partyName: record.party_name,
      contactNo: record.phone || record.contact_no || record.contactNo || '',
      gstNumber: recordGst,
      date: record.date,
      branch: record.branch,
      status: record.status,
    });
    setItems(toItemsArray(record.items));
    {
      const amt = parseFloat(record.discount) || 0;
      const recItems = toItemsArray(record.items);
      const recSub = recItems.reduce((sum, item) => sum + calculateTotal(item), 0);
      const savedPct = parseFloat(record.discount_percent);
      const pct = Number.isFinite(savedPct) ? savedPct : pctFromAmount(amt, recSub);
      discountSourceRef.current = Number.isFinite(savedPct) ? 'percent' : 'amount';
      setDiscount(amt);
      setDiscountPct(pct);
    }
    setAdvancePayment(record.advance_payment || 0);
    setAssignedManager(recordAssignedManager);
    
    // Save to context for persistence
    const estimateContext = {
      currentRecordId: record.id,
      vehicleNo: record.vehicle_no,
      partyName: record.party_name,
      contactNo: record.phone || record.contact_no || record.contactNo || '',
      gstNumber: recordGst,
      date: record.date,
      branch: record.branch,
      status: record.status,
      discount: record.discount || 0,
      discountPct: parseFloat(record.discount_percent) || 0,
      advancePayment: record.advance_payment || 0,
      items: toItemsArray(record.items),
      assignedManager: recordAssignedManager,
      job_uid: uid,
      jobUid: uid,
    };
    localStorage.setItem("estimateContext", JSON.stringify(estimateContext));
    // Merge with the existing context so contact/address/wheeler are not lost.
    let currentJobsCtx = {};
    try { currentJobsCtx = JSON.parse(localStorage.getItem('jobsContext') || '{}'); } catch {}
    localStorage.setItem('jobsContext', JSON.stringify({
      ...currentJobsCtx,
      vehicleNo: record.vehicle_no,
      partyName: record.party_name,
      contactNo: record.phone || record.contact_no || record.contactNo || currentJobsCtx.contactNo || '',
      gstNumber: recordGst || currentJobsCtx.gstNumber || '',
      date: record.date,
      assignedManager: recordAssignedManager,
      job_uid: uid,
      jobUid: uid,
    }));
    
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast.info('Record loaded for editing');
  };

  const handleCashReceiptSubmit = async (receiptData) => {
    try {
      if (!details.partyName) {
        toast.error('Please enter party name first');
        return;
      }

      const amount = parseFloat(receiptData.amount) || 0;

      // Find customer by name
      const customers = await dbOperations.getAll('customers');
      const customer = customers.find(c => 
        c.name.trim().toLowerCase() === details.partyName.trim().toLowerCase()
      );

      // Create customer ledger entry for advance payment (credit - they paid in advance)
      if (customer) {
        const ledgerEntryId = `cle_adv_${Date.now()}`;
        await dbOperations.insert('customer_ledger_entries', {
          id: ledgerEntryId,
          customer_id: customer.id,
          entry_date: receiptData.date,
          type: 'payment',
          description: `Advance Payment - ${details.vehicleNo || 'Estimate'}`,
          debit: 0,
          credit: amount,
          reference_type: 'estimate',
          reference_id: currentRecordId || Date.now(),
          vehicle_no: details.vehicleNo || '',
          created_at: new Date().toISOString()
        });
        console.log('✅ Created advance payment ledger entry for customer:', customer.id);
      } else {
        console.warn('⚠️ Customer not found for advance payment ledger:', details.partyName);
      }

      // Save to cash receipts IndexedDB (for Accounts/Cash Receipt page)
      const receiptNo = `CR${Date.now()}`;
      const cashReceiptEntry = {
        id: `cr_${Date.now()}`,
        receipt_no: receiptNo,
        receipt_date: receiptData.date,
        customer_id: customer?.id || '',
        received_from: details.partyName,
        amount: amount,
        payment_mode: receiptData.paymentType?.toLowerCase() || 'cash',
        particulars: `Advance Payment for Estimate`,
        notes: `Vehicle: ${details.vehicleNo || 'N/A'}`,
        source: 'estimate',
        vehicle_no: details.vehicleNo || '',
        created_at: new Date().toISOString(),
      };
      await dbOperations.insert('cash_receipts', cashReceiptEntry);
      
      // Also save to localStorage for backward compatibility
      const cashReceipts = JSON.parse(localStorage.getItem('cashReceipts') || '[]');
      const newReceipt = {
        id: cashReceiptEntry.id,
        name: details.partyName,
        customer_id: customer?.id || '',
        vehicleNo: details.vehicleNo || 'N/A',
        purpose: receiptData.purpose,
        paymentType: receiptData.paymentType,
        amount: amount,
        status: 'Received',
        date: receiptData.date,
        source: 'estimate'
      };
      cashReceipts.push(newReceipt);
      localStorage.setItem('cashReceipts', JSON.stringify(cashReceipts));
      
      // Save cash receipts to backend
      if ((window.__MALWA_LEGACY_CDRIVE_SYNC__ && window.electron?.fs?.writeFile)) {
        try {
          const allReceipts = await dbOperations.getAll('cash_receipts');
          await window.electron.fs.writeFile(
            'C:/malwa-crm/Data_base/Accounts_Module/cash-receipts.json',
            JSON.stringify(allReceipts, null, 2)
          );
          console.log('✅ Cash receipts saved to backend');
        } catch (err) {
          console.error('❌ Failed to save cash receipts to backend:', err);
        }
      }
      
      // Update advance payment
      setAdvancePayment(prev => prev + amount);
      
      // Save context to persist the advance payment
      setTimeout(() => saveEstimateContext(), 100);
      
      toast.success('Advance payment recorded successfully');
      setIsCashReceiptModalOpen(false);
    } catch (error) {
      console.error('Error recording advance payment:', error);
      toast.error('Failed to record advance payment');
    }
  };

  /** Run Save / Print / WhatsApp directly (no advance-confirm popup). */
  const handleActionWithAdvanceConfirm = (action) => {
    try {
      return Promise.resolve(typeof action === 'function' ? action() : undefined);
    } catch (err) {
      return Promise.reject(err);
    }
  };

  const handleDeleteRecord = async (id) => {
    try {
      const { addDeletedItem } = useDeleteHistoryStore.getState();
      
      // Get the estimate before deleting
      const estimate = await dbOperations.getById('estimates', id);
      if (estimate) {
        addDeletedItem('estimates', estimate);
      }
      
      await dbOperations.delete('estimates', id);
      if (estimate) {
        try {
          await deleteLinkedJobRecords(dbOperations, estimate);
        } catch (linkError) {
          console.error('Linked job delete failed:', linkError);
        }
      }
      await saveEstimatesToBackend();
      toast.success('Estimate deleted successfully');
      await loadRecords();
      setDeleteConfirmId(null);

      if (currentRecordId === id) {
        setCurrentRecordId(null);
        setDetails({
          vehicleNo: "",
          partyName: "",
          contactNo: "",
          gstNumber: "",
          date: new Date().toISOString().split('T')[0],
          branch: "",
          status: "pending-confirmation",
        });
        setItems([]);
        setDiscount(0);
        setDiscountPct(0);
        setAdvancePayment(0);
      }
    } catch (e) {
      console.error(e);
      toast.error('Failed to delete estimate');
    }
  };

  const handleNewRecord = () => {
    setCurrentRecordId(null);
    setDetails({
      vehicleNo: "",
      partyName: "",
      contactNo: "",
      gstNumber: "",
      date: new Date().toISOString().split('T')[0],
      branch: "",
      status: "in-progress",
    });
    const saved = localStorage.getItem("inspectionItems");
    setItems(saved ? JSON.parse(saved) : []);
    setDiscount(0);
    setDiscountPct(0);
    setAdvancePayment(0);
    setAssignedManager(null);
    
    // Clear estimate context and localStorage
    localStorage.removeItem("estimateContext");
    localStorage.removeItem("estimateAdvancePayment");
    localStorage.removeItem("estimateDiscount");
    localStorage.removeItem("estimateRoundOff");
    
    toast.info('Ready for new estimate');
  };

  const handlePrint = () => {
    handleActionWithAdvanceConfirm(() => {
      const input = document.getElementById('estimate-body');
      if (!input) {
        toast.error('Estimate not found. Please try again.');
        return;
      }

      const success = openPrintPreview({
        elementId: 'estimate-body',
        title: `Estimate - ${details.vehicleNo || 'N/A'}`,
        ...PRINT_PRESETS.estimate
      });

      if (!success) {
        toast.error('Failed to open print preview');
      }
    });
  };

  const buildEstimatePdf = async () => {
    const input = document.getElementById("estimate-body");
    if (!input) {
      toast.error('Estimate not found. Please try again.');
      return null;
    }

    const { html2canvasExport } = await import('@/utils/printHelpers');

    // Clone at fixed A4 width (794px) to prevent layout issues
    const clone = input.cloneNode(true);
    clone.style.position = 'fixed';
    clone.style.top = '-9999px';
    clone.style.left = '-9999px';
    clone.style.width = '794px';
    clone.style.background = '#fff';
    clone.style.padding = '0';
    clone.style.margin = '0';
    clone.style.overflow = 'visible';
    clone.style.fontFamily = "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif";
    clone.style.fontSize = '13px';
    clone.style.color = '#000';

    // Fix negative margins (from -mx-4 etc.) so they don't overflow in PDF
    clone.querySelectorAll('*').forEach(el => {
      const cs = window.getComputedStyle(el);
      const ml = parseFloat(cs.marginLeft) || 0;
      const mr = parseFloat(cs.marginRight) || 0;
      if (ml < 0 || mr < 0) {
        el.style.marginLeft = '0';
        el.style.marginRight = '0';
        el.style.width = '100%';
      }
      if (cs.overflow === 'auto' || cs.overflow === 'hidden') {
        el.style.overflow = 'visible';
      }
    });

    // Remove input borders for cleaner PDF
    clone.querySelectorAll('input').forEach(el => {
      el.style.border = 'none';
      el.style.outline = 'none';
      el.style.background = 'transparent';
      el.style.width = 'auto';
    });

    // Hide no-print elements
    clone.querySelectorAll('button, .no-print').forEach(el => {
      el.style.display = 'none';
    });

    document.body.appendChild(clone);
    await new Promise(r => setTimeout(r, 300));

    const waAnchor = clone.querySelector('a[href^="https://wa.me/"]');
    let waLinkBox = null;
    if (waAnchor) {
      const box = waAnchor.getBoundingClientRect();
      const root = clone.getBoundingClientRect();
      waLinkBox = {
        left: box.left - root.left,
        top: box.top - root.top,
        width: box.width,
        height: box.height,
        url: waAnchor.href,
      };
    }

    const cloneHeight = clone.scrollHeight + 80;
    const canvas = await html2canvasExport(clone, {
      scale: 2,
      useCORS: true,
      logging: false,
      backgroundColor: '#ffffff',
      width: 794,
      height: cloneHeight,
      windowWidth: 794,
      windowHeight: cloneHeight,
      scrollY: 0,
      scrollX: 0,
    });

    document.body.removeChild(clone);

    const imgData = canvas.toDataURL("image/jpeg", 0.98);
    const pdf = new jsPDF("p", "mm", "a4");

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 10;
    const imgWidth = pageWidth - 2 * margin;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    let heightLeft = imgHeight;
    let position = margin;

    pdf.addImage(imgData, "JPEG", margin, position, imgWidth, imgHeight, undefined, 'SLOW');
    heightLeft -= (pageHeight - 2 * margin);

    while (heightLeft > 0) {
      position = -(imgHeight - heightLeft) + margin;
      pdf.addPage();
      pdf.addImage(imgData, "JPEG", margin, position, imgWidth, imgHeight, undefined, 'SLOW');
      heightLeft -= (pageHeight - 2 * margin);
    }

    if (waLinkBox && waLinkBox.width > 0 && waLinkBox.height > 0 && waLinkBox.url) {
      const pxToMm = imgWidth / 794;
      pdf.setPage(1);
      pdf.link(
        margin + waLinkBox.left * pxToMm,
        margin + waLinkBox.top * pxToMm,
        waLinkBox.width * pxToMm,
        waLinkBox.height * pxToMm,
        { url: waLinkBox.url }
      );
    }

    const filename = details.vehicleNo ? `${details.vehicleNo}_estimate.pdf` : "estimate.pdf";
    return { pdf, filename };
  };

  const handleSavePDF = () => {
    handleActionWithAdvanceConfirm(async () => {
      try {
        const built = await buildEstimatePdf();
        if (!built) return;
        built.pdf.save(built.filename);
        toast.success('Estimate PDF saved successfully');
      } catch (error) {
        console.error('PDF generation error:', error);
        toast.error('Failed to save PDF. Please try again.');
      }
    });
  };

  const handleSendWhatsApp = () => {
    if (!toWaPhone(details.contactNo)) {
      toast.error('Customer mobile number missing');
      return;
    }
    handleActionWithAdvanceConfirm(async () => {
      try {
        // Persist estimate first, then PDF → DB, then open WhatsApp with text + download link only
        try {
          await saveEstimate();
        } catch (saveErr) {
          console.warn('Estimate save before WhatsApp skipped:', saveErr);
        }

        const built = await buildEstimatePdf();
        if (!built) return;
        const { pdf, filename } = built;
        const blob = pdf.output('blob');
        const base64 = await blobToBase64(blob);

        toast.message('PDF server pe save ho rahi hai...');
        const uploaded = await uploadEstimatePdf({
          filename,
          base64,
          docType: 'estimate',
          vehicleNo: details.vehicleNo,
          partyName: details.partyName,
          estimateId: currentRecordId,
          referenceId: currentRecordId,
          phone: toWaPhone(details.contactNo),
        });
        const downloadUrl = uploaded?.downloadUrl;
        if (!downloadUrl) {
          toast.error('PDF server pe save nahi hui');
          return;
        }
        const sent = await sendEstimateViaExtension(details.contactNo, {
          downloadUrl,
          filename,
          vehicleNo: details.vehicleNo,
          partyName: details.partyName,
          amount: totalWithRoundOff,
          items,
        });
        if (sent?.ok) {
          toast.success('WhatsApp pe estimate text + PDF link send ho gaya');
        } else {
          toast.error(sent?.error || 'WhatsApp send nahi hua');
        }
      } catch (error) {
        console.error('WhatsApp send error:', error);
        toast.error(error?.message || 'Failed to send on WhatsApp. Please try again.');
      }
    });
  };

  return (
    <div className="space-y-4">
      <DevJobUidChip jobUid={jobUid} recordId={currentRecordId} label="est" />
      <div className="flex justify-between items-center">
        <h3 className="text-xl font-bold">Estimate</h3>
        <Button onClick={handleNewRecord} variant="secondary" size="sm">
          <PlusCircle className="h-4 w-4 mr-2" />
          New Estimate
        </Button>
      </div>

      <Card>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
          <div>
            <label className="font-medium">Vehicle No:</label>
            <input
              type="text"
              value={details.vehicleNo}
              onChange={(e) => setDetails({ ...details, vehicleNo: e.target.value })}
              className="w-full mt-1 p-2 border rounded-lg dark:bg-gray-700 dark:border-gray-600 dark:text-white"
            />
          </div>
          <div>
            <label className="font-medium">Party Name:</label>
            <input
              type="text"
              value={details.partyName}
              onChange={(e) => setDetails({ ...details, partyName: e.target.value })}
              className="w-full mt-1 p-2 border rounded-lg dark:bg-gray-700 dark:border-gray-600 dark:text-white"
            />
          </div>
          <div>
            <label className="font-medium">GST Number:</label>
            <input
              type="text"
              value={details.gstNumber}
              maxLength={15}
              onChange={(e) =>
                setDetails({
                  ...details,
                  gstNumber: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15),
                })
              }
              placeholder="Optional"
              className="w-full mt-1 p-2 border rounded-lg uppercase dark:bg-gray-700 dark:border-gray-600 dark:text-white"
            />
          </div>
          <div>
            <label className="font-medium">Status:</label>
            <select
              value={details.status}
              onChange={(e) => setDetails({ ...details, status: e.target.value })}
              className="w-full mt-1 p-2 border rounded-lg dark:bg-gray-700 dark:border-gray-600 dark:text-white"
            >
              <option value="pending-confirmation">Pending for Customer Confirmation</option>
              <option value="in-progress">Work in Progress</option>
              <option value="on-hold">Hold for Material</option>
              <option value="completed">Completed</option>
              <option value="deal-not-done">Deal Not Done</option>
            </select>
          </div>
        </div>
        <AssignedManagerLine manager={assignedManager} className="mt-3" />
      </Card>

      <FitZoomPane className="max-w-4xl mx-auto w-full overflow-x-hidden">
      <div id="estimate-body" className="estimate-doc bg-white w-full max-w-4xl mx-auto overflow-x-hidden">
        {/* Header Section */}
        <div className="mb-6 px-4 sm:px-6">
          <div className="bg-red-600 text-white py-3 -mx-4 sm:-mx-6 mb-4 flex items-center justify-center">
            <h1 className="text-2xl font-bold tracking-wider text-center">ESTIMATE</h1>
          </div>
          
          <div className="flex items-center justify-between mb-4 gap-3">
            <div className="flex-1 min-w-0">
              <h2 className="text-2xl sm:text-3xl font-bold text-red-600 mb-2">{companyDetails.name || "Malwa Trolley Indore"}</h2>
              <p className="text-gray-600 italic mb-1">{`${companyDetails.address || ''}, ${companyDetails.city || ''}`.replace(/^, /, '').replace(/, $/, '') || "09, Nemawar Road, Udyog nagar, Palda, Indore"}</p>
              <a href={`http://${companyDetails.website || "www.malwatrolley.com"}`} className="text-blue-600 underline">{companyDetails.website || "www.malwatrolley.com"}</a>
              <p className="text-gray-700 mt-1">Contact :- {companyDetails.phone || "+91 822 4000 822"}</p>
              <p className="text-gray-700">GST : {companyDetails.gstin || "23CLKPM9473J1ZI"}</p>
            </div>
            
            {companyDetails.logo && (
              <div className="flex-shrink-0">
                <img 
                  src={companyDetails.logo} 
                  alt="Company Logo" 
                  className="h-24 w-24 sm:h-32 sm:w-32 object-contain"
                  onError={(e) => {
                    e.target.style.display = 'none';
                  }}
                />
              </div>
            )}
          </div>
        </div>

        <div className="px-4 sm:px-6">
        {/* Customer Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4 text-base">
          <div className="border p-3">
            <h5 className="font-bold mb-2">ESTIMATE FOR:</h5>
            <div><strong>Vehicle No:</strong> {details.vehicleNo || 'N/A'}</div>
            <div>
              <strong>Party Name:</strong> {details.partyName || 'N/A'}
              {details.contactNo ? (
                <>
                  {', '}
                  {toWhatsAppLink(details.contactNo) ? (
                    <a
                      href={toWhatsAppLink(details.contactNo)}
                      onClick={(e) => {
                        e.preventDefault();
                        handleSendWhatsApp();
                      }}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: '#2563eb', textDecoration: 'underline' }}
                    >
                      {details.contactNo}
                    </a>
                  ) : (
                    details.contactNo
                  )}
                </>
              ) : null}
            </div>
            <div><strong>GST No:</strong> {details.gstNumber || 'N/A'}</div>
          </div>
          <div className="border p-3">
            <div><strong>Estimate Date:</strong> {new Date(details.date).toLocaleDateString('en-GB')}</div>
            <div><strong>Status:</strong> {ESTIMATE_STATUS_LABELS[details.status] || details.status}</div>
            <div><strong>Assigned Manager:</strong> {getAssignedManagerLabel(assignedManager) || 'N/A'}</div>
          </div>
        </div>
        
        <h4 className="font-semibold mb-2">ITEMS</h4>
        <div className="w-full overflow-x-auto">
        <table className="w-full text-sm sm:text-base border border-collapse table-fixed">
          <thead className="estimate-items-thead bg-gray-100">
            <tr>
              <th className="p-1 border" style={{width: '8%'}}>S.No</th>
              <th className="p-1 border" style={{width: '44%'}}>Work</th>
              <th className="p-1 border" style={{width: '16%'}}>Cost (₹)</th>
              <th className="p-1 border" style={{width: '12%'}}>Qty.</th>
              <th className="p-1 border" style={{width: '20%'}}>Total (₹)</th>
            </tr>
          </thead>
          <tbody>

            {items.length === 0 && (
              <tr>
                <td colSpan={5} className="py-1 px-2 text-center text-gray-500">
                  No inspection items.
                </td>
              </tr>
            )}
            {items.map((item, index) => {
              const qty = getLineQty(item);
              return (
                <tr key={index}>
                  <td className="p-1 border text-center">{index + 1}</td>
                  <td className="p-1 border break-words">{item.item || item.name}</td>
                  <td className="p-1 border text-right">{item.cost}</td>
                  <td className="p-1 border text-center">{qty}</td>
                  <td className="p-1 border text-right">{calculateTotal(item).toFixed(2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>

        {/* Totals Section */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Left side - Amount in Words and Account Details */}
          <div className="text-base">
            <div className="font-semibold mb-2">Amount in Words:</div>
            <div className="italic mb-4">{numberToWords(Math.round(totalWithRoundOff))}</div>
            
            {/* Account Details */}
            <div className="mt-4 pt-4 border-t">
              <div className="font-semibold mb-2">Account Details:</div>
              <div><strong>{companyDetails.bankDetails?.accountHolderName || companyDetails.name || "MALWA TROLLEY"}</strong></div>
              {companyDetails.bankDetails?.accountNumber && (
                <div>ACC. NO.: {companyDetails.bankDetails.accountNumber}</div>
              )}
              {companyDetails.bankDetails?.ifscCode && (
                <div>IFSC: {companyDetails.bankDetails.ifscCode}</div>
              )}
              {companyDetails.bankDetails?.bankName && companyDetails.bankDetails?.branch && (
                <div>{companyDetails.bankDetails.bankName} {companyDetails.bankDetails.branch}</div>
              )}
              {/* Fallback to default if no bank details are set */}
              {!companyDetails.bankDetails?.accountNumber && (
                <>
                  <div>ACC. NO.: 917020005504917</div>
                  <div>IFSC: UTIB0002512</div>
                  <div>AXIS BANK PALDA INDORE</div>
                </>
              )}
              <div className="mt-2 text-sm italic text-gray-600">*GST Extra on above amount</div>
              {companyDetails.termsEstimate && companyDetails.termsEstimate.length > 0 && (
                <div className="mt-3 pt-2 border-t border-gray-200">
                  <div className="text-xs font-semibold mb-1">Terms & Conditions:</div>
                  <ul className="text-xs space-y-0.5 list-disc list-inside text-gray-700">
                    {companyDetails.termsEstimate.map((term, index) => (
                      <li key={index} className="leading-tight">{term}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
          
          {/* Right side - Totals and Signature */}
          <div>
            <div className="text-base">
              <div className="flex justify-between border-b py-1">
                <span>Subtotal:</span>
                <span className="font-bold">₹{subTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between items-center border-b py-1 gap-2">
                <span>Discount:</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={discount}
                    onChange={(e) => handleDiscountAmountChange(e.target.value)}
                    className="w-24 border px-2 py-1 text-right"
                    placeholder="0.00"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={discountPct}
                    onChange={(e) => handleDiscountPctChange(e.target.value)}
                    className="w-16 border px-2 py-1 text-right"
                    placeholder="0"
                    title="Discount %"
                  />
                  <span className="text-sm font-semibold w-4">%</span>
                </div>
              </div>
              <div className="flex justify-between font-bold text-xl py-2 border-t-2">
                <span>Total:</span>
                <span>₹{totalAfterDiscount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between border-b py-1">
                <div className="flex gap-2 items-center">
                  <button
                    type="button"
                    onClick={() => setIsCashReceiptModalOpen(true)}
                    disabled={!details.partyName}
                    className="px-2 py-1 text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 hover:bg-blue-50 dark:hover:bg-gray-700 font-bold disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                    style={{
                      textShadow: '1px 1px 2px rgba(0,0,0,0.3)',
                      filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.2))',
                      minWidth: '30px'
                    }}
                    title="Record Advance Payment"
                  >
                    ₹
                  </button>
                  <span>Advance Payment:</span>
                </div>
                <span className="text-right font-bold">₹{(advancePayment || 0).toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-bold text-xl py-2 border-t-2">
                <span>Final Amount:</span>
                <span className="text-red-600">₹{totalWithRoundOff.toFixed(2)}</span>
              </div>
            </div>
            
            {/* Authorized Signature */}
            <div className="mt-8 text-right">
              <div className="inline-block border-t-2 border-black pt-2 px-8">
                <div className="font-semibold">Authorized Signature</div>
              </div>
            </div>
          </div>
        </div>
          {details.partyName ? (
            <div className="mt-4 pt-2 text-sm text-black">
              NOTE : last due amount{' '}
              <span className="font-bold text-red-600">
                Rs. {Math.max(0, lastDue.amount).toFixed(2)}
              </span>
              {' '}is pending since {formatDueDateDdMmYyyy(lastDue.since) || '—'}
            </div>
          ) : null}
        </div>
      </div>
      </FitZoomPane>

      <div className="flex flex-wrap gap-2 justify-end">
        <Button onClick={() => handleActionWithAdvanceConfirm(saveEstimate)}>
          <Save className="h-4 w-4 mr-2" />
          {currentRecordId ? 'Update' : 'Save'} Estimate
        </Button>
        <Button onClick={handlePrint} variant="secondary">
          <Printer className="h-4 w-4 mr-2" />
          Print Estimate
        </Button>
        <Button onClick={handleSavePDF} variant="secondary">
          Save PDF
        </Button>
        <SendForApprovalButton
          buildPayload={() => ({
            request_type: 'estimate_discount',
            vehicle_no: details.vehicleNo,
            party_name: details.partyName,
            amount: totalAfterDiscount,
            reference_type: 'estimates',
            reference_id: currentRecordId || null,
            data_json: { discount, discountPct, advancePayment, subTotal: totalAfterDiscount + discount },
            message: `Estimate discount approval requested.\nDiscount: ₹${Number(discount || 0).toFixed(2)} (${discountPct || 0}%)\nTotal after discount: ₹${Number(totalAfterDiscount || 0).toFixed(2)}`,
          })}
        />
        <Button
          onClick={handleSendWhatsApp}
          disabled={!toWaPhone(details.contactNo)}
          title={toWaPhone(details.contactNo) ? 'Save PDF + send WhatsApp text with download link' : 'Customer mobile number missing'}
          className="!bg-[#25D366] hover:!bg-[#128C7E] !text-white !border-transparent focus:!ring-green-300"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4 mr-2" fill="currentColor" aria-hidden="true">
            <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.5 0 .16 5.33.16 11.89c0 2.1.55 4.14 1.6 5.95L0 24l6.3-1.65a11.9 11.9 0 0 0 5.76 1.47h.01c6.56 0 11.9-5.34 11.9-11.9 0-3.18-1.24-6.16-3.45-8.44zM12.07 21.3h-.01a9.4 9.4 0 0 1-4.79-1.31l-.34-.2-3.74.98 1-3.64-.22-.37a9.36 9.36 0 0 1-1.44-5.0C2.53 6.64 6.8 2.38 12.07 2.38c2.5 0 4.85.97 6.62 2.75a9.3 9.3 0 0 1 2.74 6.61c0 5.26-4.28 9.56-9.36 9.56zm5.32-7.15c-.29-.15-1.72-.85-1.99-.94-.27-.1-.46-.15-.66.14-.19.29-.76.94-.93 1.13-.17.2-.34.22-.63.07-.29-.15-1.22-.45-2.33-1.43-.86-.77-1.44-1.71-1.61-2-.17-.29-.02-.45.13-.59.13-.13.29-.34.44-.51.15-.17.19-.29.29-.48.1-.2.05-.36-.02-.51-.07-.15-.66-1.59-.9-2.18-.24-.57-.48-.49-.66-.5h-.56c-.2 0-.51.07-.78.36-.27.29-1.02 1-1.02 2.43s1.05 2.82 1.19 3.01c.15.2 2.06 3.15 5 4.42.7.3 1.24.48 1.67.62.7.22 1.34.19 1.84.12.56-.08 1.72-.7 1.96-1.38.24-.68.24-1.26.17-1.38-.07-.12-.27-.19-.56-.34z" />
          </svg>
          Send
        </Button>
      </div>

      <JobSearchBar onSearch={handleSearch} onReset={handleReset} />

      <JobReportList
        records={filteredRecords}
        onEdit={handleEditRecord}
        onDelete={(id) => setDeleteConfirmId(id)}
        stepName="Estimate"
        showStatus={true}
      />

      <ConfirmModal
        isOpen={!!deleteConfirmId}
        onClose={() => setDeleteConfirmId(null)}
        onConfirm={() => handleDeleteRecord(deleteConfirmId)}
        title="Delete Estimate"
        message="Are you sure you want to delete this estimate record? This action cannot be undone."
      />

      <CashReceiptModal
        isOpen={isCashReceiptModalOpen}
        onClose={() => setIsCashReceiptModalOpen(false)}
        onSubmit={handleCashReceiptSubmit}
        customerName={details.partyName}
      />
    </div>
  );
};

export default EstimateStep;
