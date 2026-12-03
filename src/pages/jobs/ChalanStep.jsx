import { useState, useEffect, useRef } from "react";
import { toItemsArray } from "@/utils/jsonField";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import { Save, Trash2, Receipt, Printer } from "lucide-react";
import SendForApprovalButton from "@/components/approvals/SendForApprovalButton";
import { jsPDF } from "jspdf";
import { html2canvasExport } from "@/utils/printHelpers";
import { uploadJobPdf } from "@/api/estimatePdfs";
import {
  blobToBase64,
  labourBillWhatsAppText,
  sendWhatsAppText,
  toWaPhone,
} from "@/utils/whatsapp";
import JobSearchBar from "@/components/jobs/JobSearchBar";
import JobReportList from "@/components/jobs/JobReportList";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { dbOperations } from "@/lib/db";
import { createStockMovement } from "@/utils/dataFlow";
import { toast } from "sonner";
import { openPrintPreview, PRINT_PRESETS } from '@/utils/printHelpers';
import useMultiplierStore from "@/store/multiplierStore";
import { broadcastDataChange } from "@/utils/dataSync";
import { saveRateListMemory } from "@/utils/rateListMemory";
import useDeleteHistoryStore from '@/store/deleteHistoryStore';
import { getAssignedManagerFields, normalizeAssignedManager, syncAssignedManagerToJob, deleteLinkedJobRecords, findLockedEstimate, estimateRecordDay } from "@/utils/jobAssignment";
import FitZoomPane from "@/components/FitZoomPane";
import useCompanyStore from "@/store/companyStore";
import {
  findCustomerByIdentity,
  buildCustomerIdentityPatch,
  createCustomerPayloadFromIdentity,
} from "@/utils/customerIdentity";
import { getFinalSettledAmount, enrichWithReceiptSettled } from "@/utils/settledAmount";
import { mergePreferNonEmpty } from "@/utils/apiDbBridge";
import { isInvoiceLedgerRow, ledgerCredit, ledgerDebit } from "@/utils/invoiceLedgerSync";
import headCache from "@/utils/headCacheManager";
import {
  ctxJobSheetDate,
  isNewJobSheet,
  localDateString,
  lookupJobSheetDate,
  syncJobSheetDate,
  withJobSheetDate,
} from "@/utils/jobSheetDate";
import { retimeJobSheetLedgerEntries } from "@/utils/jobSheetLedgerSync";
import { lookupJobContactNo } from "@/utils/jobContactLookup";
import { ensureJobUid, getJobUid, withJobUid } from "@/utils/jobUid";
import DevJobUidChip from "@/components/DevJobUidChip";

const formatDisplayDate = (value) => {
  if (!value) return '--';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    const s = String(value);
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
      const [y, m, day] = s.slice(0, 10).split('-');
      return `${day}/${m}/${y}`;
    }
    return s;
  }
  return d.toLocaleDateString('en-GB');
};

const hasLineQty = (item) =>
  (item?.qty != null && item.qty !== '') ||
  (item?.quantity != null && item.quantity !== '');

const lineQtyOf = (item) => {
  if (hasLineQty(item)) return Math.max(1, parseFloat(item.qty ?? item.quantity) || 1);
  return Math.max(1, parseFloat(item?.multiplier) || 1);
};

// Cash Receipt Modal Component
const CashReceiptModal = ({
  isOpen,
  onClose,
  onSubmit,
  customerName,
  vehicleNo,
  maxAmount,
  labourBillAmount = 0,
  alreadyPaid = 0,
  advancePaid = 0,
  finalSettledAmount = 0,
  vehicleDelivered = false,
}) => {
  const initialSettledAmount = parseFloat(finalSettledAmount || 0) || 0;
  const [formData, setFormData] = useState({
    name: customerName || "",
    vehicleNo: vehicleNo || "",
    finalSettledAmount: initialSettledAmount.toFixed(2),
    paymentType: "Cash",
    amount: "",
    status: "Received",
    date: new Date().toISOString().split('T')[0],
    vehicleDelivered: Boolean(vehicleDelivered),
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (customerName) {
      setFormData(prev => ({ ...prev, name: customerName }));
    }
  }, [customerName]);

  useEffect(() => {
    setFormData(prev => ({ ...prev, vehicleNo: vehicleNo || "" }));
  }, [vehicleNo]);

  useEffect(() => {
    setFormData(prev => ({
      ...prev,
      finalSettledAmount: (parseFloat(finalSettledAmount || 0) || 0).toFixed(2),
    }));
  }, [finalSettledAmount]);

  useEffect(() => {
    setFormData(prev => ({ ...prev, vehicleDelivered: Boolean(vehicleDelivered) }));
  }, [vehicleDelivered, isOpen]);

  useEffect(() => {
    if (!isOpen) setSubmitting(false);
  }, [isOpen]);

  const resetForm = () => {
    setFormData({
      name: customerName || "",
      vehicleNo: vehicleNo || "",
      finalSettledAmount: (parseFloat(finalSettledAmount || 0) || 0).toFixed(2),
      paymentType: "Cash",
      amount: "",
      status: "Received",
      date: new Date().toISOString().split('T')[0],
      vehicleDelivered: Boolean(vehicleDelivered),
    });
  };

  const currentReceivableAmount = parseFloat(formData.finalSettledAmount) || maxAmount || 0;
  const labourBillCap = parseFloat(labourBillAmount || maxAmount || currentReceivableAmount) || 0;
  // Payment cannot exceed labour bill OR final settled, and cannot exceed remaining due.
  const hardCap = Math.min(
    currentReceivableAmount > 0 ? currentReceivableAmount : labourBillCap,
    labourBillCap > 0 ? labourBillCap : currentReceivableAmount,
  );
  const paidSoFar = parseFloat(alreadyPaid || 0) || 0;
  const remainingDue = Math.max(0, hardCap - paidSoFar);
  const currentPaymentAmount = parseFloat(formData.amount) || 0;
  const currentDueAmount = Math.max(0, remainingDue - currentPaymentAmount);
  // ₹0 payment is always allowed (update Final Settled only). Extra cash only up to remaining due.
  const paymentMax = remainingDue;

  // Keep typed Amount within remaining due when settle / already-paid changes
  useEffect(() => {
    if (!isOpen) return;
    setFormData((prev) => {
      const n = parseFloat(prev.amount);
      if (!Number.isFinite(n) || prev.amount === '' || prev.amount === '.') return prev;
      if (n <= paymentMax + 0.0001) return prev;
      return { ...prev, amount: String(paymentMax) };
    });
  }, [isOpen, paymentMax]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const receivableAmount = parseFloat(formData.finalSettledAmount) || 0;
    // Blank amount = ₹0 (allowed — settle now, collect later)
    const parsedAmt = parseFloat(formData.amount);
    const paymentAmount = Number.isFinite(parsedAmt) ? parsedAmt : 0;
    const billCap = parseFloat(labourBillAmount || maxAmount || receivableAmount) || 0;
    const amountCap = Math.min(
      receivableAmount > 0 ? receivableAmount : billCap,
      billCap > 0 ? billCap : receivableAmount,
    );
    const maxAllowed = Math.max(0, amountCap - (parseFloat(alreadyPaid || 0) || 0));

    if (receivableAmount <= 0) {
      toast.error("Please enter a valid final settled amount");
      return;
    }
    if (paymentAmount < 0) {
      toast.error("Labour bill receipt amount cannot be negative");
      return;
    }
    if (paymentAmount > amountCap + 0.009) {
      toast.error(`Amount cannot exceed labour bill / settled amount: ₹${amountCap.toFixed(2)}`);
      return;
    }
    if (paymentAmount > maxAllowed + 0.009) {
      toast.error(
        maxAllowed <= 0.009
          ? `Already fully paid (₹${paidSoFar.toFixed(2)}). Raise Final Settled Amount to take more payment, or set Amount to 0 to update settle only.`
          : `Amount cannot exceed remaining due: ₹${maxAllowed.toFixed(2)}`
      );
      return;
    }

    setSubmitting(true);
    try {
      await Promise.resolve(onSubmit({ ...formData, amount: String(paymentAmount) }));
      resetForm();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Cash Receipt">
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
          <label className="block text-sm font-medium mb-1 dark:text-gray-300">Vehicle Number</label>
          <input
            type="text"
            value={formData.vehicleNo}
            readOnly
            className="w-full p-2 border rounded bg-gray-100 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-300"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1 dark:text-gray-300">Advance Paid</label>
            <input
              type="text"
              value={`₹${parseFloat(advancePaid || 0).toFixed(2)}`}
              readOnly
              className="w-full p-2 border rounded bg-gray-100 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-300"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1 dark:text-gray-300">Final Settled Amount *</label>
            <input
              type="number"
              value={formData.finalSettledAmount}
              onChange={(e) => setFormData({ ...formData, finalSettledAmount: e.target.value })}
              className="w-full p-2 border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              min="0"
              step="0.01"
              required
            />
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Set here only — updates customer ledger on submit
            </p>
          </div>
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
            <label className="block text-sm font-medium mb-1 dark:text-gray-300">Amount (₹)</label>
            <input
              type="number"
              value={formData.amount}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === '' || raw === '.') {
                  setFormData({ ...formData, amount: raw });
                  return;
                }
                const n = parseFloat(raw);
                if (!Number.isFinite(n)) return;
                // Cap to remaining due only (₹0 always ok). Do NOT fall back to hardCap when due is 0.
                const capped = Math.min(Math.max(0, n), paymentMax);
                setFormData({ ...formData, amount: String(capped) });
              }}
              className="w-full p-2 border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              placeholder="0.00 (allowed)"
              step="0.01"
              min="0"
              max={paymentMax}
              disabled={submitting}
            />
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              ₹0 allowed · Remaining due: ₹{paymentMax.toFixed(2)}
              {" · "}Labour bill: ₹{labourBillCap.toFixed(2)}
              {" · "}Already paid: ₹{paidSoFar.toFixed(2)}
            </p>
            {paymentMax <= 0.009 && (
              <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
                Fully paid for current settle. Raise Final Settled Amount to collect more, or submit with ₹0 to update settle only.
              </p>
            )}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1 dark:text-gray-300">Due Amount</label>
          <input
            type="text"
            value={`₹${currentDueAmount.toFixed(2)}`}
            readOnly
            className="w-full p-2 border rounded bg-gray-100 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-300"
          />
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

        <label className="flex items-center gap-2 cursor-pointer select-none rounded border border-emerald-200 bg-emerald-50 px-3 py-2 dark:border-emerald-800 dark:bg-emerald-900/20">
          <input
            type="checkbox"
            checked={formData.vehicleDelivered}
            onChange={(e) => setFormData({ ...formData, vehicleDelivered: e.target.checked })}
            disabled={submitting}
            className="h-4 w-4 cursor-pointer accent-emerald-600"
          />
          <span className="text-sm font-medium text-gray-800 dark:text-gray-200">Vehicle Delivered</span>
          <span className="ml-auto text-xs text-gray-500 dark:text-gray-400">O&amp;M Parking list</span>
        </label>

        <div className="flex justify-end gap-2 pt-4 border-t dark:border-gray-600">
          <Button type="button" variant="secondary" disabled={submitting} onClick={() => { resetForm(); onClose(); }}>
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={submitting || !(parseFloat(formData.finalSettledAmount) > 0)}
          >
            {submitting ? 'Saving...' : 'Submit Receipt'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};

const resolveLockedEstimate = async (jobCtx) => {
  const stored = String(jobCtx?.estimateDate || '').slice(0, 10);
  const estimateId = jobCtx?.estimateId || '';
  try {
    const estimates = await dbOperations.getAll('estimates');
    const locked = findLockedEstimate(estimates, {
      vehicle_no: jobCtx?.vehicleNo,
      party_name: jobCtx?.partyName,
      estimate_date: stored,
      estimate_id: estimateId,
    });
    return {
      day: locked ? estimateRecordDay(locked) : stored,
      id: locked?.id || estimateId || '',
    };
  } catch (error) {
    console.warn('Estimate date lock lookup failed', error);
    return { day: stored, id: estimateId || '' };
  }
};

const ChalanStep = ({ registerOnNext }) => {
  const getTodayString = () => new Date().toISOString().split('T')[0];
  const [records, setRecords] = useState([]);
  const [filteredRecords, setFilteredRecords] = useState([]);
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);
  const [jobCtx, setJobCtx] = useState({
    vehicleNo: "",
    partyName: "",
    contactNo: "",
    assignedManager: null,
    estimateDate: "",
    estimateId: "",
    jobSheetDate: "",
  });
  const [isCashReceiptModalOpen, setIsCashReceiptModalOpen] = useState(false);
  const [vehicleDelivered, setVehicleDelivered] = useState(false);
  const [challanNo, setChallanNo] = useState(""); // Challan number state
  const [challanDate, setChallanDate] = useState(getTodayString());
  const [currentChallanId, setCurrentChallanId] = useState(null);
  const [teamMembers, setTeamMembers] = useState([]);
  const { companyDetails } = useCompanyStore();

  useEffect(() => {
    const members = [];
    if (companyDetails?.director?.name && companyDetails?.director?.phone) {
      members.push({
        id: 'director',
        name: companyDetails.director.name,
        phone: companyDetails.director.phone,
        email: companyDetails.director.email,
        role: 'Director',
      });
    }
    if (companyDetails?.projectManager?.name && companyDetails?.projectManager?.phone) {
      members.push({
        id: 'projectManager',
        name: companyDetails.projectManager.name,
        phone: companyDetails.projectManager.phone,
        email: companyDetails.projectManager.email,
        role: 'Project Manager',
      });
    }
    if (companyDetails?.marketingManager?.name && companyDetails?.marketingManager?.phone) {
      members.push({
        id: 'marketingManager',
        name: companyDetails.marketingManager.name,
        phone: companyDetails.marketingManager.phone,
        email: companyDetails.marketingManager.email,
        role: 'Marketing Manager',
      });
    }
    if (companyDetails?.headEngineer?.name && companyDetails?.headEngineer?.phone) {
      members.push({
        id: 'headEngineer',
        name: companyDetails.headEngineer.name,
        phone: companyDetails.headEngineer.phone,
        email: companyDetails.headEngineer.email,
        role: 'Head Engineer',
      });
    }
    setTeamMembers(members);
  }, [companyDetails]);

  const updateAssignedManager = (manager) => {
    const normalized = normalizeAssignedManager(manager);
    setJobCtx((prev) => ({ ...prev, assignedManager: normalized }));
    try {
      const current = JSON.parse(localStorage.getItem('jobsContext') || '{}');
      localStorage.setItem(
        'jobsContext',
        JSON.stringify({
          ...current,
          assignedManager: normalized,
          estimateDate: current.estimateDate || current.date || jobCtx.estimateDate || '',
          date: current.date || jobCtx.estimateDate || '',
        })
      );
    } catch {
      /* ignore */
    }
    syncAssignedManagerToJob(dbOperations, normalized, {
      vehicle_no: jobCtx.vehicleNo,
      party_name: jobCtx.partyName,
      estimate_date: jobCtx.estimateDate || jobCtx.date,
      date: jobCtx.estimateDate || jobCtx.date,
    }).catch((error) => {
      console.error('Assigned manager sync failed:', error);
      toast.error('Assigned manager incentive report tak save nahi hua');
    });
  };

  useEffect(() => {
    loadRecords();
  }, []);

  const loadRecords = async () => {
    try {
      const [data, cashReceipts, estimates] = await Promise.all([
        dbOperations.getAll('sell_challans'),
        dbOperations.getAll('cash_receipts').catch(() => []),
        dbOperations.getAll('estimates').catch(() => []),
      ]);
      const enriched = enrichWithReceiptSettled(data || [], cashReceipts || []);
      const withEstimateDate = enriched.map((row) => {
        const locked = findLockedEstimate(estimates, row);
        if (!locked) return row;
        return {
          ...row,
          estimate_date: estimateRecordDay(locked),
          estimate_id: locked.id,
        };
      });
      const sorted = withEstimateDate.sort((a, b) => new Date(b.created_at || b.date || 0) - new Date(a.created_at || a.date || 0));
      setRecords(sorted);
      setFilteredRecords(sorted);
    } catch (e) {
      console.error('Failed to load challans:', e);
    }
  };

  const findMatchingChallanRecord = (challans, {
    challanId = '',
    challanNumber = '',
    jobUid = '',
    vehicleNo = '',
    partyName = '',
    date = '',
  } = {}) => {
    const normalizedId = String(challanId || '').trim();
    if (normalizedId) {
      const byId = challans.find((record) => String(record.id || '').trim() === normalizedId);
      if (byId) return byId;
    }

    const normalizedUid = String(jobUid || '').trim();
    if (normalizedUid) {
      const byUid = challans.find((record) => getJobUid(record) === normalizedUid);
      if (byUid) return byUid;
    }

    const normalizedChallanNumber = String(challanNumber || '').trim();
    if (normalizedChallanNumber) {
      const directMatch = challans.find(
        (record) => String(record.challan_no || '').trim() === normalizedChallanNumber
      );
      if (directMatch) return directMatch;
    }

    // Do not match by vehicle+party+date for writes — that overwrites other visits.
    void vehicleNo;
    void partyName;
    void date;
    return null;
  };

  const buildPaymentReceiptUpdates = (receipts = [], settledAmount = 0) =>
    receipts
      .map((receipt) => {
        const amount = parseFloat(receipt.amount || 0) || 0;
        const finalSettledAmount = parseFloat(receipt.final_settled_amount || settledAmount || 0) || 0;

        return {
          id: receipt.id,
          receipt_no: receipt.receipt_no || '',
          date: receipt.receipt_date || receipt.date || '',
          amount,
          payment_mode: receipt.payment_mode || '',
          final_settled_amount: finalSettledAmount,
          due_amount: Math.max(0, parseFloat(receipt.due_amount ?? finalSettledAmount - amount) || 0),
        };
      })
      .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

  // Generate challan number
  const generateChallanNo = async (overrides = {}) => {
    try {
      const effectiveDate = overrides.date || challanDate || getTodayString();
      const effectiveVehicle = overrides.vehicleNo ?? jobCtx.vehicleNo;
      const effectiveParty = overrides.partyName ?? jobCtx.partyName;
      const year = new Date(effectiveDate || getTodayString()).getFullYear();
      const prefix = `CHN/${year}/`;
      
      const allChallans = await dbOperations.getAll('sell_challans');
      const existingMatchingChallan = findMatchingChallanRecord(allChallans, {
        challanNumber: overrides.challanNumber || challanNo,
        vehicleNo: effectiveVehicle,
        partyName: effectiveParty,
        date: effectiveDate,
      });

      if (existingMatchingChallan?.challan_no) {
        setChallanNo(existingMatchingChallan.challan_no);
        return existingMatchingChallan.challan_no;
      }

      const currentYearChallans = allChallans.filter(
        ch => ch.challan_no && ch.challan_no.startsWith(prefix)
      );
      
      let nextSeq = 1;
      if (currentYearChallans.length > 0) {
        const sequences = currentYearChallans.map(ch => {
          const parts = ch.challan_no.split('/');
          return parseInt(parts[2]) || 0;
        });
        nextSeq = Math.max(...sequences) + 1;
      }
      
      const newChallanNo = `${prefix}${nextSeq.toString().padStart(3, '0')}`;
      setChallanNo(newChallanNo);
      return newChallanNo;
    } catch (error) {
      console.error('Failed to generate challan number:', error);
      const fallback = `CHN/${new Date().getFullYear()}/001`;
      setChallanNo(fallback);
      return fallback;
    }
  };

  // 🔧 Backend Save Function - Saves challans to JSON file
  const saveChallansToBackend = async () => {
    if (!(window.__MALWA_LEGACY_CDRIVE_SYNC__ && window.electron?.fs?.writeFile)) {
      console.log('⚠️ Electron not available - skipping backend save');
      return;
    }
    
    try {
      const allChallans = await dbOperations.getAll('sell_challans');
      const filePath = 'C:/malwa-crm/Data_base/jobs/ChalanStep.json';
      await window.electron.fs.writeFile(
        filePath,
        JSON.stringify(allChallans, null, 2)
      );
      console.log('✅ Challans saved to backend:', filePath);
    } catch (error) {
      console.error('❌ Failed to save challans to backend:', error);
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
    if (filters.dateFrom || filters.dateTo) {
      const inRange = (value) => {
        const day = String(value || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}/.test(day)) return false;
        if (filters.dateFrom && day < filters.dateFrom) return false;
        if (filters.dateTo && day > filters.dateTo) return false;
        return true;
      };
      filtered = filtered.filter((r) =>
        inRange(r.estimate_date || r.estimateDate) || inRange(r.date)
      );
    }
    setFilteredRecords(filtered);
  };

  const handleReset = () => {
    setFilteredRecords(records);
  };

  const handleEditRecord = async (record) => {
    try {
      let source = record;
      try {
        const fresh = record?.id ? await dbOperations.getById('sell_challans', record.id) : null;
        if (fresh) {
          // The later updated_at is the record on screen, including a cleared field.
          source = mergePreferNonEmpty(record, fresh);
        }
      } catch {
        /* use list row */
      }

      const loadedItems = toItemsArray(source.items).map((item) => {
        const hasSavedMult = item.multiplier != null && item.multiplier !== '';
        const hasSavedQty = (item.qty != null && item.qty !== '') || (item.quantity != null && item.quantity !== '');
        if (hasSavedQty && hasSavedMult) {
          return {
            item: item.productName || item.item || item.name || '',
            cost: item.rate ?? item.cost ?? 0,
            qty: Math.max(1, parseFloat(item.qty ?? item.quantity) || 1),
            multiplier: parseFloat(item.multiplier) || 1,
            category: item.category || '',
          };
        }
        return {
          item: item.productName || item.item || item.name || '',
          cost: item.rate ?? item.cost ?? 0,
          multiplier: item.qty ?? item.multiplier ?? 1,
          category: item.category || '',
        };
      });

      let vehicleNo =
        source.vehicle_no || source.vehicleNo || source.vehicleNumber || source.vehicle_number || '';
      let partyName =
        source.party_name || source.partyName || source.ownerName || source.owner_name ||
        source.customerName || source.customer_name || source.received_from || '';
      let contactNo =
        source.phone || source.contactNo || source.contact_no || source.phone_number ||
        source.phoneNumber || source.customer_phone || source.customerPhone || '';

      if (!vehicleNo || !partyName || !contactNo) {
        try {
          const estimates = await dbOperations.getAll('estimates');
          const vn = String(vehicleNo || '').trim().toLowerCase();
          const pn = String(partyName || '').trim().toLowerCase();
          const match =
            (estimates || []).find((e) =>
              vn && String(e.vehicle_no || '').trim().toLowerCase() === vn &&
              (!pn || String(e.party_name || '').trim().toLowerCase() === pn)
            ) ||
            (estimates || []).find((e) =>
              pn && String(e.party_name || '').trim().toLowerCase() === pn
            );
          if (match) {
            vehicleNo = vehicleNo || match.vehicle_no || '';
            partyName = partyName || match.party_name || match.customer_name || '';
            contactNo = contactNo || match.phone || match.contact_no || match.contactNo || '';
          }
        } catch (enrichErr) {
          console.warn('Estimate enrich failed', enrichErr);
        }
      }

      // Estimate date is locked to the related estimate. Labour bill document date stays separate.
      let estimateDate = String(source.estimate_date || source.estimateDate || '').slice(0, 10);
      let estimateId = source.estimate_id || source.estimateId || '';
      let assignedManager = normalizeAssignedManager(source);
      try {
        const estimates = await dbOperations.getAll('estimates');
        const locked = findLockedEstimate(estimates, {
          vehicle_no: vehicleNo,
          party_name: partyName,
          estimate_date: estimateDate,
          estimate_id: estimateId,
        });
        if (locked) {
          estimateDate = estimateRecordDay(locked);
          estimateId = locked.id;
          if (!assignedManager) assignedManager = normalizeAssignedManager(locked);
          if (
            source.id &&
            (
              String(source.estimate_date || source.estimateDate || '').slice(0, 10) !== estimateDate ||
              String(source.estimate_id || source.estimateId || '') !== String(locked.id)
            )
          ) {
            dbOperations.update('sell_challans', source.id, {
              estimate_date: estimateDate,
              estimate_id: locked.id,
            }).catch((lockErr) => {
              console.warn('Labour bill estimate date lock failed', lockErr);
            });
          }
        }
      } catch (estErr) {
        console.warn('Estimate date/manager lookup failed', estErr);
      }

      let jobSheetDate = String(source.jobsheet_date || '').slice(0, 10);
      if (!jobSheetDate) {
        try {
          jobSheetDate = (await lookupJobSheetDate({ vehicleNo, partyName, date: estimateDate })).jobSheetDate;
        } catch (jsErr) {
          console.warn('Job sheet date lookup failed', jsErr);
        }
      }

      const nextChallanNo = source.challan_no || source.challanNo || '';
      const nextChallanDate = source.date || getTodayString();
      const uid = ensureJobUid(source);

      setJobSheetEstimate(loadedItems);
      setExtraWork([]);
      setDiscount(source.discount ?? 0);
      setAdvancePayment(source.advance_payment ?? 0);
      setRoundOff(source.round_off ?? 0);
      setPaymentStatus(source.payment_status || 'pending');
      setManualPayment(source.payment_received ?? 0);
      setSettledAmountOverride(getFinalSettledAmount(source) || '');
      setCompletionRemark(source.remark || '');
      setCreateInvoice(source.create_invoice ?? false);
      setCurrentChallanId(source.id || null);
      setJobCtx({
        vehicleNo,
        partyName,
        contactNo,
        assignedManager,
        estimateDate: estimateDate || '',
        estimateId: estimateId || '',
        jobSheetDate: jobSheetDate || '',
        challanNo: nextChallanNo,
        challanDate: nextChallanDate,
        job_uid: uid,
        jobUid: uid,
      });
      setChallanNo(nextChallanNo);
      setChallanDate(nextChallanDate);

      localStorage.setItem('jobSheetEstimate', JSON.stringify(loadedItems));
      localStorage.setItem('extraWork', JSON.stringify([]));
      localStorage.setItem(
        'challanEditContext',
        JSON.stringify({
          discount: source.discount ?? 0,
          advance_payment: source.advance_payment ?? 0,
          round_off: source.round_off ?? 0,
          payment_status: source.payment_status || 'pending',
          payment_received: source.payment_received ?? 0,
          final_settled_amount: source.final_settled_amount ?? source.total ?? '',
          status: source.status || 'issued',
          remark: source.remark || '',
          create_invoice: source.create_invoice ?? false,
          vehicleNo,
          partyName,
          contactNo,
          estimateDate: estimateDate || '',
          estimateId: estimateId || '',
          jobSheetDate: jobSheetDate || '',
          assignedManager,
        })
      );
      localStorage.setItem(
        'jobsContext',
        JSON.stringify(withJobSheetDate({
          vehicleNo,
          partyName,
          contactNo,
          challanNo: nextChallanNo,
          challanDate: nextChallanDate,
          date: estimateDate || '',
          estimateDate: estimateDate || '',
          estimateId: estimateId || '',
          assignedManager,
          job_uid: uid,
          jobUid: uid,
        }, jobSheetDate))
      );
      headCache.markJobFlowResume();

      if (source.id && (vehicleNo || partyName || contactNo)) {
        const needsHeal =
          !(source.party_name || source.partyName) ||
          !(source.vehicle_no || source.vehicleNo) ||
          !(source.phone || source.contact_no || source.contactNo);
        if (needsHeal) {
          try {
            await dbOperations.update('sell_challans', source.id, {
              party_name: partyName || '',
              customer_name: partyName || '',
              vehicle_no: vehicleNo || '',
              phone: contactNo || '',
              contact_no: contactNo || '',
            });
            await saveChallansToBackend();
            await loadRecords();
          } catch (healErr) {
            console.warn('Identity heal failed', healErr);
          }
        }
      }

      toast.success('Labour Bill loaded for edit');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      console.error('Failed to load record:', error);
      toast.error('Failed to load record');
    }
  };

  const handleDeleteRecord = async (id) => {
    try {
      // Get challan details before deleting
      const challan = await dbOperations.getById('sell_challans', id);
      
      // Track in delete history
      const { addDeletedItem } = useDeleteHistoryStore.getState();
      if (challan) {
        addDeletedItem('sell_challans', challan);
      }
      
      // Delete the challan
      await dbOperations.delete('sell_challans', id);
      if (challan) {
        try {
          await deleteLinkedJobRecords(dbOperations, challan);
        } catch (linkError) {
          console.error('Linked job delete failed:', linkError);
        }
      }
      await saveChallansToBackend();
      
      // Delete related ledger entries
      if (challan && challan.customer_id) {
        try {
          const allLedgerEntries = await dbOperations.getAll('customer_ledger_entries');
          
          // Find and delete ledger entries for this challan
          const ledgerEntriesToDelete = allLedgerEntries.filter(entry => 
            entry.customer_id === challan.customer_id &&
            entry.reference_type === 'challan' &&
            (
              (challan.challan_no && entry.challan_no === challan.challan_no && entry.vehicle_no === challan.vehicle_no) ||
              entry.reference_id === id
            )
          );
          
          console.log('Deleting ledger entries for challan:', ledgerEntriesToDelete.length);
          
          for (const entry of ledgerEntriesToDelete) {
            await dbOperations.delete('customer_ledger_entries', entry.id);
            broadcastDataChange('customer_ledger_entries', 'delete', { id: entry.id, customer_id: entry.customer_id });
          }
          
          // Save ledger to backend
          if ((window.__MALWA_LEGACY_CDRIVE_SYNC__ && window.electron?.fs?.writeFile)) {
            const updatedLedger = await dbOperations.getAll('customer_ledger_entries');
            await window.electron.fs.writeFile(
              'C:/malwa-crm/Data_base/customer/Ledger.json',
              JSON.stringify(updatedLedger, null, 2)
            );
            console.log('✅ Ledger entries deleted and saved to backend');
          }
        } catch (ledgerError) {
          console.error('Failed to delete ledger entries:', ledgerError);
        }
      }
      
      toast.success('Labour Bill deleted successfully');
      await loadRecords();
      setDeleteConfirmId(null);
    } catch (error) {
      console.error(error);
      toast.error('Failed to delete challan');
    }
  };

  const normalizeReceiptLookup = (value) => String(value || '').trim().toLowerCase();

  useEffect(() => {
    generateChallanNo({
      vehicleNo: jobCtx.vehicleNo,
      partyName: jobCtx.partyName,
      date: challanDate,
    });
  }, [jobCtx.vehicleNo, jobCtx.partyName, challanDate, records.length]);

  const saveCustomersToBackend = async () => {
    if (!(window.__MALWA_LEGACY_CDRIVE_SYNC__ && window.electron?.fs?.writeFile)) return;

    try {
      const allCustomers = await dbOperations.getAll('customers');
      await window.electron.fs.writeFile(
        'C:/malwa-crm/Data_base/customer/Details.json',
        JSON.stringify(allCustomers, null, 2)
      );
      console.log('✅ Customers saved to backend');
    } catch (error) {
      console.error('❌ Failed to save customers to backend:', error);
    }
  };

  const ensureCustomerAccount = async ({ customerId = '', name = '', phone = '' }) => {
    const trimmedName = String(name || '').trim();
    const trimmedPhone = String(phone || '').trim();
    const customers = await dbOperations.getAll('customers');
    const { customer: matchedCustomer, matchType } = findCustomerByIdentity(customers, {
      customerId,
      name: trimmedName,
      phone: trimmedPhone,
    });

    if (matchedCustomer) {
      const patch = buildCustomerIdentityPatch(matchedCustomer, {
        name: trimmedName,
        phone: trimmedPhone,
        matchType,
      });

      if (Object.keys(patch).length > 0) {
        const updatedCustomer = { ...matchedCustomer, ...patch };
        await dbOperations.update('customers', matchedCustomer.id, updatedCustomer);
        await saveCustomersToBackend();
        broadcastDataChange('customers', 'update', updatedCustomer);
        return { customer: updatedCustomer, created: false, updated: true };
      }

      return { customer: matchedCustomer, created: false, updated: false };
    }

    if (!trimmedName && !trimmedPhone) {
      return { customer: null, created: false, updated: false };
    }

    const newCustomer = await dbOperations.insert(
      'customers',
      createCustomerPayloadFromIdentity({
        name: trimmedName,
        phone: trimmedPhone,
      })
    );

    await saveCustomersToBackend();
    broadcastDataChange('customers', 'add', newCustomer);
    return { customer: newCustomer, created: true, updated: false };
  };

  const getEstimateAdvancePaid = async (vehicleNo, partyName, date) => {
    try {
      const estimates = await dbOperations.getAll('estimates');
      const normalizedVehicle = normalizeReceiptLookup(vehicleNo);
      const normalizedParty = normalizeReceiptLookup(partyName);
      const normalizedDate = String(date || '').trim();

      const matchingEstimate =
        estimates.find((estimate) =>
          normalizeReceiptLookup(estimate.vehicle_no) === normalizedVehicle &&
          normalizeReceiptLookup(estimate.party_name) === normalizedParty &&
          String(estimate.date || '').trim() === normalizedDate
        ) ||
        estimates.find((estimate) =>
          normalizeReceiptLookup(estimate.vehicle_no) === normalizedVehicle &&
          normalizeReceiptLookup(estimate.party_name) === normalizedParty
        ) ||
        estimates.find((estimate) =>
          normalizeReceiptLookup(estimate.vehicle_no) === normalizedVehicle &&
          String(estimate.date || '').trim() === normalizedDate
        );

      return parseFloat(matchingEstimate?.advance_payment || advancePayment || 0) || 0;
    } catch (error) {
      console.error('Failed to fetch estimate advance payment:', error);
      return parseFloat(advancePayment || 0) || 0;
    }
  };

  // Handle Cash Receipt submission
  const cashReceiptSavingRef = useRef(false);
  const postAfterReceiptRef = useRef(false);
  const handleCashReceiptSubmit = async (receiptData) => {
    if (cashReceiptSavingRef.current) return { ok: false };
    cashReceiptSavingRef.current = true;
    try {
      const { customer } = await ensureCustomerAccount({
        name: receiptData.name || jobCtx.partyName,
        phone: jobCtx.contactNo,
      });

      if (!customer) {
        toast.error('Customer name or phone is required for payment receipt');
        return { ok: false };
      }

      const parsedAmount = parseFloat(receiptData.amount);
      const amount = Number.isFinite(parsedAmount) ? parsedAmount : 0;
      if (amount < 0) {
        toast.error('Payment amount cannot be negative');
        return { ok: false };
      }

      const vehicleNo = jobCtx.vehicleNo || '';
      const entryDate = receiptData.date;
      const estimateAdvancePaid = await getEstimateAdvancePaid(
        vehicleNo,
        receiptData.name || jobCtx.partyName,
        jobCtx.date || entryDate
      );
      const settledAmount = parseFloat(receiptData.finalSettledAmount || receivableAmount || finalTotal || 0) || 0;
      const labourBillCap = parseFloat(finalTotal || settledAmount || 0) || 0;
      const amountCap = Math.min(
        settledAmount > 0 ? settledAmount : labourBillCap,
        labourBillCap > 0 ? labourBillCap : settledAmount,
      );
      const allChallans = await dbOperations.getAll('sell_challans');
      const matchingChallan = findMatchingChallanRecord(allChallans, {
        challanNumber: challanNo,
        vehicleNo,
        partyName: receiptData.name || jobCtx.partyName,
        date: challanDate || getTodayString(),
      });
      const currentPaymentReceived = parseFloat(matchingChallan?.payment_received || manualPayment || 0) || 0;
      const remainingDue = Math.max(0, amountCap - currentPaymentReceived);
      if (amount > remainingDue + 0.009) {
        toast.error(`Amount cannot exceed remaining due: ₹${remainingDue.toFixed(2)}`);
        return { ok: false };
      }
      const updatedPaymentReceived = currentPaymentReceived + amount;
      let dueAmount = Math.max(0, settledAmount - updatedPaymentReceived);

      // Same money is often recorded twice: once via "Settle" in Overall Credit Ledger, then again here.
      if (amount > 0) {
        try {
          const thisChallanNo = matchingChallan?.challan_no || challanNo || '';
          const customerEntries = (await dbOperations.getAll('customer_ledger_entries')).filter(
            (entry) => String(entry.customer_id) === String(customer.id)
          );
          const otherNet = customerEntries
            .filter((entry) => !(thisChallanNo && entry.challan_no === thisChallanNo))
            .reduce((sum, entry) => sum + (parseFloat(entry.debit || 0) || 0) - (parseFloat(entry.credit || 0) || 0), 0);
          const projectedBalance =
            (parseFloat(customer.opening_balance || 0) || 0) + otherNet + settledAmount - updatedPaymentReceived;
          if (projectedBalance < -0.5) {
            const proceed = window.confirm(
              `Is payment ke baad ${customer.name || 'customer'} ka ledger ₹${Math.abs(projectedBalance).toFixed(2)} credit (advance) mein chala jayega.\n\n` +
              `Ho sakta hai yeh payment pehle hi Overall Credit Ledger me "Settle" ya advance ke roop me record ho chuki ho.\n\n` +
              `Phir bhi ₹${amount.toFixed(2)} ki payment save karein?`
            );
            if (!proceed) return { ok: false };
          }
        } catch (guardErr) {
          console.warn('Ledger double-payment check skipped:', guardErr);
        }
      }

      setSettledAmountOverride(settledAmount);

      // Save to cash receipts IndexedDB (for Accounts/Cash Receipt page)
      const receiptNo = `CR${Date.now()}`;
      const cashReceiptEntry = {
        id: `cr_${Date.now()}`,
        receipt_no: receiptNo,
        receipt_date: receiptData.date,
        challan_date: challanDate || getTodayString(),
        customer_id: customer.id,
        received_from: receiptData.name,
        amount: amount,
        payment_mode: receiptData.paymentType?.toLowerCase() || 'cash',
        particulars: `Payment for Challan - ${challanNo}`,
        notes: `Vehicle: ${jobCtx.vehicleNo || 'N/A'}`,
        source: 'challan',
        challan_no: challanNo,
        vehicle_no: jobCtx.vehicleNo || '',
        advance_paid: estimateAdvancePaid,
        final_settled_amount: settledAmount,
        due_amount: dueAmount,
        customer_phone: jobCtx.contactNo || customer.phone || '',
        created_at: new Date().toISOString(),
      };
      await dbOperations.insert('cash_receipts', cashReceiptEntry);

      const effectiveChallanNo = matchingChallan?.challan_no || challanNo || '';
      let challanId = matchingChallan?.id || null;

      // Same fields the O&M Parking tab writes when a vehicle is delivered from there
      const wasDelivered = matchingChallan?.parking_status === 'delivered';
      const markDelivered = Boolean(receiptData.vehicleDelivered);
      let parkingUpdates = {};
      if (markDelivered && !wasDelivered) {
        parkingUpdates = { parking_status: 'delivered', delivery_date: receiptData.date || localDateString() };
      } else if (!markDelivered && wasDelivered) {
        parkingUpdates = { parking_status: 'parking', delivery_date: '', parking_hidden: false };
      }

      if (matchingChallan) {
        const existingReceiptUpdates = Array.isArray(matchingChallan.payment_receipt_updates)
          ? matchingChallan.payment_receipt_updates
          : [];
        const nextReceiptUpdates = [
          ...existingReceiptUpdates,
          ...buildPaymentReceiptUpdates([cashReceiptEntry], settledAmount),
        ];
        const lockedEstimate = await resolveLockedEstimate(jobCtx);
        await dbOperations.update('sell_challans', matchingChallan.id, {
          final_settled_amount: settledAmount,
          payment_received: updatedPaymentReceived,
          balance_due: dueAmount,
          due_amount: dueAmount,
          payment_receipt_updates: nextReceiptUpdates,
          ...(lockedEstimate.day ? { estimate_date: lockedEstimate.day } : {}),
          ...(lockedEstimate.id ? { estimate_id: lockedEstimate.id } : {}),
          ...parkingUpdates,
        });
        await saveChallansToBackend();
        broadcastDataChange('sell_challans', 'update', {
          id: matchingChallan.id,
          challan_no: matchingChallan.challan_no,
        });
      } else if (effectiveChallanNo || vehicleNo) {
        // No challan yet — create one so settled amount + list/incentive stay in sync
        const lockedEstimate = await resolveLockedEstimate(jobCtx);
        const created = await dbOperations.insert('sell_challans', {
          date: challanDate || getTodayString(),
          estimate_date: lockedEstimate.day,
          estimate_id: lockedEstimate.id,
          jobsheet_date: jobCtx.jobSheetDate || '',
          challan_no: effectiveChallanNo || `CHN/${new Date().getFullYear()}/${Date.now().toString().slice(-4)}`,
          vehicle_no: vehicleNo || undefined,
          party_name: receiptData.name || jobCtx.partyName || undefined,
          phone: jobCtx.contactNo || undefined,
          total: finalTotal,
          final_settled_amount: settledAmount,
          payment_received: updatedPaymentReceived,
          balance_due: dueAmount,
          due_amount: dueAmount,
          payment_receipt_updates: buildPaymentReceiptUpdates([cashReceiptEntry], settledAmount),
          status: 'completed',
          ...getAssignedManagerFields(jobCtx.assignedManager || jobCtx),
          ...parkingUpdates,
        });
        challanId = created?.id || null;
        if (created?.challan_no) setChallanNo(created.challan_no);
        await saveChallansToBackend();
        broadcastDataChange('sell_challans', 'add', created);
      }

      // Sync customer ledger: sale debit = final settled, payment credit = received
      try {
        const allLedgerEntries = await dbOperations.getAll('customer_ledger_entries');
        const ledgerDate = entryDate || challanDate || getTodayString();
        const cn = matchingChallan?.challan_no || challanNo || effectiveChallanNo;
        const matchingSaleEntries = allLedgerEntries.filter((entry) =>
          entry.customer_id === customer.id &&
          (entry.type === 'sale' || entry.type === 'invoice' || entry.type === 'challan') &&
          (
            (cn && entry.challan_no === cn) ||
            (
              !isInvoiceLedgerRow(entry) &&
              vehicleNo && entry.vehicle_no === vehicleNo && entry.entry_date === ledgerDate
            )
          )
        );
        const matchingPaymentEntries = allLedgerEntries.filter((entry) =>
          entry.customer_id === customer.id &&
          entry.type === 'payment' &&
          (
            (cn && entry.challan_no === cn) ||
            (vehicleNo && entry.vehicle_no === vehicleNo && entry.entry_date === ledgerDate)
          )
        );
        const existingSale = matchingSaleEntries.find((e) => e.challan_no === cn) || matchingSaleEntries[0];
        const existingPayment = matchingPaymentEntries.find((e) => e.challan_no === cn) || matchingPaymentEntries[0];

        const receiptJobUid = ensureJobUid(jobCtx);
        if (existingSale) {
          await dbOperations.update('customer_ledger_entries', existingSale.id, withJobUid({
            entry_date: ledgerDate,
            ...ledgerDebit(settledAmount),
            challan_no: cn,
            vehicle_no: vehicleNo,
            reference_id: challanId || existingSale.reference_id,
            description: existingSale.description || `Challan Sale - ${cn} | ${vehicleNo}`,
          }, receiptJobUid));
          broadcastDataChange('customer_ledger_entries', 'update', { id: existingSale.id, customer_id: customer.id });
        } else {
          const saleEntry = await dbOperations.insert('customer_ledger_entries', withJobUid({
            customer_id: customer.id,
            entry_date: ledgerDate,
            type: 'sale',
            description: `Challan Sale - ${cn} | ${vehicleNo}`,
            ...ledgerDebit(settledAmount),
            reference_type: 'challan',
            reference_id: challanId,
            challan_no: cn,
            vehicle_no: vehicleNo,
          }, receiptJobUid));
          broadcastDataChange('customer_ledger_entries', 'add', { ...saleEntry, customer_id: customer.id });
        }

        if (updatedPaymentReceived > 0) {
          if (existingPayment) {
            await dbOperations.update('customer_ledger_entries', existingPayment.id, withJobUid({
              entry_date: ledgerDate,
              ...ledgerCredit(updatedPaymentReceived),
              challan_no: cn,
              vehicle_no: vehicleNo,
              reference_id: challanId || existingPayment.reference_id,
              description: `Payment - ${cn} | ${vehicleNo}`,
            }, receiptJobUid));
            broadcastDataChange('customer_ledger_entries', 'update', { id: existingPayment.id, customer_id: customer.id });
          } else {
            const payEntry = await dbOperations.insert('customer_ledger_entries', withJobUid({
              customer_id: customer.id,
              entry_date: ledgerDate,
              type: 'payment',
              description: `Payment - ${cn} | ${vehicleNo}`,
              ...ledgerCredit(updatedPaymentReceived),
              reference_type: 'challan',
              reference_id: challanId,
              challan_no: cn,
              vehicle_no: vehicleNo,
            }, receiptJobUid));
            broadcastDataChange('customer_ledger_entries', 'add', { ...payEntry, customer_id: customer.id });
          }
        }
      } catch (ledgerErr) {
        console.error('Failed to sync customer ledger from payment receipt:', ledgerErr);
      }
      
      // Also save to localStorage for backward compatibility
      const cashReceipts = JSON.parse(localStorage.getItem('cashReceipts') || '[]');
      const newReceipt = {
        id: cashReceiptEntry.id,
        name: receiptData.name,
        customer_id: customer.id,
        vehicleNo: jobCtx.vehicleNo || 'N/A',
        purpose: `Payment for Challan - ${challanNo}`,
        paymentType: receiptData.paymentType,
        amount: amount,
        advancePaid: estimateAdvancePaid,
        finalSettledAmount: settledAmount,
        dueAmount: dueAmount,
        customerPhone: jobCtx.contactNo || customer.phone || '',
        status: 'Received',
        date: receiptData.date,
        source: 'challan',
        challan_no: challanNo,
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

      // Update manual payment amount + settled override, then refresh list
      setSettledAmountOverride(settledAmount);
      setManualPayment(updatedPaymentReceived);
      setPaymentStatus(dueAmount <= 0.009 ? 'paid' : 'partial');
      await loadRecords();

      toast.success(`Cash receipt of ₹${amount.toFixed(2)} recorded — settled ₹${settledAmount.toFixed(2)}`);
      if (parkingUpdates.parking_status === 'delivered') {
        toast.success(`${vehicleNo || 'Vehicle'} marked as Delivered in O&M Parking`);
        setVehicleDelivered(true);
      } else if (parkingUpdates.parking_status === 'parking') {
        toast.success(`${vehicleNo || 'Vehicle'} moved back to O&M Parking`);
        setVehicleDelivered(false);
      }
      setIsCashReceiptModalOpen(false);
      return { ok: true, settledAmount, parkingUpdates };
    } catch (error) {
      console.error('Cash receipt error:', error);
      toast.error('Failed to record cash receipt');
      return { ok: false };
    } finally {
      cashReceiptSavingRef.current = false;
    }
  };

  const [jobSheetEstimate, setJobSheetEstimate] = useState([]);
  const [extraWork, setExtraWork] = useState([]);
  const [discount, setDiscount] = useState(0);
  const [roundOff, setRoundOff] = useState(0);
  const [advancePayment, setAdvancePayment] = useState(0);
  const [paymentStatus, setPaymentStatus] = useState('pending');
  const [manualPayment, setManualPayment] = useState(0);
  const [settledAmountOverride, setSettledAmountOverride] = useState('');
  const [createInvoice, setCreateInvoice] = useState(false);
  const [completionStatus] = useState('completed');
  const [completionRemark, setCompletionRemark] = useState('');

  useEffect(() => {
    const stampQty = (list) =>
      (Array.isArray(list) ? list : []).map((item) => {
        if (hasLineQty(item)) {
          return {
            ...item,
            qty: Math.max(1, parseFloat(item.qty ?? item.quantity) || 1),
            multiplier: parseFloat(item.multiplier) || 1,
          };
        }
        // Legacy rows stored multiplier-as-qty — promote to explicit qty for display/totals
        return {
          ...item,
          qty: Math.max(1, parseFloat(item.multiplier) || 1),
          multiplier: 1,
        };
      });

    const estimateData = stampQty(JSON.parse(localStorage.getItem("jobSheetEstimate") || "[]"));
    const extraData = stampQty(JSON.parse(localStorage.getItem("extraWork") || "[]"));

    setJobSheetEstimate(estimateData);
    setExtraWork(extraData);

    // If we just reloaded after editing an old challan, restore its specific fields
    const editCtxRaw = localStorage.getItem('challanEditContext');
    if (editCtxRaw) {
      try {
        const ec = JSON.parse(editCtxRaw);
        setDiscount(ec.discount ?? 0);
        setAdvancePayment(ec.advance_payment ?? 0);
        setRoundOff(ec.round_off ?? 0);
        setPaymentStatus(ec.payment_status || 'pending');
        setManualPayment(ec.payment_received ?? 0);
        setSettledAmountOverride(getFinalSettledAmount(ec) || '');
        // status is always 'completed' for challans
        setCompletionRemark(ec.remark || '');
        setCreateInvoice(ec.create_invoice ?? false);
        if (ec.estimateDate || ec.assignedManager) {
          setJobCtx((prev) => ({
            ...prev,
            estimateDate: ec.estimateDate || prev.estimateDate || '',
            assignedManager: normalizeAssignedManager(ec.assignedManager) || prev.assignedManager,
            vehicleNo: ec.vehicleNo || prev.vehicleNo || '',
            partyName: ec.partyName || prev.partyName || '',
            contactNo: ec.contactNo || prev.contactNo || '',
            jobSheetDate: ec.jobSheetDate || prev.jobSheetDate || '',
          }));
        }
        // Consume it so a future fresh load doesn't reuse old values
        localStorage.removeItem('challanEditContext');
      } catch (e) {
        console.error('Failed to parse challanEditContext:', e);
        localStorage.removeItem('challanEditContext');
      }
    } else {
      // Normal forward flow — load from estimate context
      try {
        const estimateContext = localStorage.getItem("estimateContext");
        if (estimateContext) {
          const ctx = JSON.parse(estimateContext);
          setDiscount(ctx.discount || 0);
          setAdvancePayment(ctx.advancePayment || 0);
          setRoundOff(ctx.roundOff || 0);
          setJobCtx((prev) => ({
            ...prev,
            estimateDate: ctx.date || prev.estimateDate || '',
            assignedManager: normalizeAssignedManager(ctx.assignedManager) || prev.assignedManager,
            vehicleNo: ctx.vehicleNo || prev.vehicleNo || '',
            partyName: ctx.partyName || prev.partyName || '',
          }));
        } else {
          setDiscount(parseFloat(localStorage.getItem("estimateDiscount")) || 0);
          setAdvancePayment(parseFloat(localStorage.getItem("estimateAdvancePayment")) || 0);
          setRoundOff(parseFloat(localStorage.getItem("estimateRoundOff")) || 0);
        }
      } catch (e) {
        console.error('Failed to load estimate context:', e);
      }
    }
    
    try {
      const raw = localStorage.getItem('jobsContext');
      if (raw) {
        const parsed = JSON.parse(raw);
        const hasIdentity = !!(parsed.vehicleNo || parsed.partyName || parsed.contactNo);
        if (hasIdentity) {
          const estimateDate = parsed.estimateDate || parsed.date || '';
          setJobCtx((prev) => ({
            ...prev,
            ...parsed,
            vehicleNo: parsed.vehicleNo || prev.vehicleNo || '',
            partyName: parsed.partyName || prev.partyName || '',
            contactNo: parsed.contactNo || prev.contactNo || '',
            estimateDate: estimateDate || prev.estimateDate || '',
            jobSheetDate: ctxJobSheetDate(parsed) || prev.jobSheetDate || '',
            assignedManager: normalizeAssignedManager(parsed) || prev.assignedManager,
          }));
          if (parsed.challanNo) setChallanNo(parsed.challanNo);
          if (parsed.challanDate) setChallanDate(parsed.challanDate);
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!jobCtx.vehicleNo) return undefined;
    let cancelled = false;
    resolveLockedEstimate(jobCtx).then(({ day, id }) => {
      if (cancelled || !day) return;
      setJobCtx((prev) => {
        if (prev.estimateDate === day && String(prev.estimateId || '') === String(id || '')) return prev;
        return { ...prev, estimateDate: day, estimateId: id || prev.estimateId || '' };
      });
    });
    return () => {
      cancelled = true;
    };
  }, [jobCtx.vehicleNo, jobCtx.partyName, jobCtx.estimateDate, jobCtx.estimateId]);

  useEffect(() => {
    if (!jobCtx.vehicleNo || jobCtx.jobSheetDate) return;
    let cancelled = false;
    lookupJobSheetDate({ vehicleNo: jobCtx.vehicleNo, partyName: jobCtx.partyName, date: jobCtx.estimateDate })
      .then(({ jobSheetDate }) => {
        if (!cancelled && jobSheetDate) {
          setJobCtx((prev) => (prev.jobSheetDate ? prev : { ...prev, jobSheetDate }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [jobCtx.vehicleNo, jobCtx.partyName, jobCtx.estimateDate, jobCtx.jobSheetDate]);

  useEffect(() => {
    if (jobCtx.contactNo || (!jobCtx.vehicleNo && !jobCtx.partyName)) return;
    let cancelled = false;
    lookupJobContactNo({ vehicleNo: jobCtx.vehicleNo, partyName: jobCtx.partyName })
      .then((contactNo) => {
        if (!cancelled && contactNo) {
          setJobCtx((prev) => (prev.contactNo ? prev : { ...prev, contactNo }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [jobCtx.vehicleNo, jobCtx.partyName, jobCtx.contactNo]);

  const handleJobSheetDateChange = (value) => {
    setJobCtx((prev) => ({ ...prev, jobSheetDate: value }));
    try {
      const current = JSON.parse(localStorage.getItem('jobsContext') || '{}');
      localStorage.setItem('jobsContext', JSON.stringify(withJobSheetDate(current, value)));
    } catch {
      /* ignore */
    }
  };

  const { getCategoryMultiplier, getMultiplierByWorkType } = useMultiplierStore();

  const calculateTotal = (item) => {
    const cost = parseFloat(item.cost) || 0;
    if (hasLineQty(item)) {
      return cost * lineQtyOf(item) * (parseFloat(item.multiplier) || 1);
    }
    let multiplier = 1;
    if (item.multiplier !== undefined && item.multiplier !== null) {
      multiplier = parseFloat(item.multiplier) || 1;
    } else if (item.category) {
      multiplier = getCategoryMultiplier(item.category.trim());
    } else if (item.workBy) {
      multiplier = getMultiplierByWorkType(item.workBy);
    }
    return cost * multiplier;
  };

  const subTotalEstimate = jobSheetEstimate.reduce(
    (acc, item) => acc + calculateTotal(item),
    0
  );

  const subTotalExtra = extraWork.reduce(
    (acc, item) => acc + calculateTotal(item),
    0
  );

  const grandTotal = subTotalEstimate + subTotalExtra;
  const totalAfterDiscount = grandTotal - discount;
  const totalWithRoundOff = totalAfterDiscount + roundOff;
  const finalTotal = totalWithRoundOff - advancePayment;
  const receivableAmount = parseFloat(settledAmountOverride || finalTotal || 0) || 0;

  // ✅ Delete entry from localStorage + UI
  const handleDelete = (type, index) => {
    if (type === "estimate") {
      const updated = jobSheetEstimate.filter((_, i) => i !== index);
      setJobSheetEstimate(updated);
      localStorage.setItem("jobSheetEstimate", JSON.stringify(updated));
    } else if (type === "extra") {
      const updated = extraWork.filter((_, i) => i !== index);
      setExtraWork(updated);
      localStorage.setItem("extraWork", JSON.stringify(updated));
    }
  };

  // ✅ Print Challan
  const handlePrint = () => {
    const input = document.getElementById('challan-body');
    if (!input) {
      toast.error('Labour Bill not found. Please try again.');
      return;
    }

    const success = openPrintPreview({
      elementId: 'challan-body',
      title: `Labour Bill - ${jobCtx.vehicleNo || 'N/A'}`,
      ...PRINT_PRESETS.invoice
    });

    if (!success) {
      toast.error('Failed to open print preview');
    }
  };

  const buildLabourBillPdf = async () => {
    const input = document.getElementById("challan-body");
    if (!input) {
      toast.error('Labour Bill not found. Please try again.');
      return null;
    }

    const clone = input.cloneNode(true);
    clone.style.position = 'fixed';
    clone.style.top = '-9999px';
    clone.style.left = '-9999px';
    clone.style.width = '794px';
    clone.style.background = '#fff';
    clone.style.padding = '28px 32px 120px 32px';
    clone.style.fontFamily = "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif";
    clone.style.fontSize = '13px';
    clone.style.color = '#000';
    clone.querySelectorAll('*').forEach((el) => {
      const cs = window.getComputedStyle(el);
      if (cs.overflow === 'auto' || cs.overflow === 'hidden' || cs.overflowX === 'auto') {
        el.style.overflow = 'visible';
        el.style.overflowX = 'visible';
      }
    });
    clone.querySelectorAll('input').forEach((el) => {
      el.style.border = 'none';
      el.style.outline = 'none';
      el.style.background = 'transparent';
      el.style.width = '100%';
    });
    clone.querySelectorAll('button, .no-print').forEach((el) => {
      el.style.display = 'none';
    });
    document.body.appendChild(clone);
    await new Promise((resolve) => setTimeout(resolve, 300));

    const cloneHeight = clone.scrollHeight + 60;
    const canvas = await html2canvasExport(clone, {
      scale: 2,
      useCORS: true,
      logging: false,
      width: 794,
      height: cloneHeight,
      windowWidth: 794,
      windowHeight: cloneHeight,
      scrollY: 0,
      scrollX: 0,
    });
    document.body.removeChild(clone);

    const imgData = canvas.toDataURL("image/png");
    const pdf = new jsPDF("p", "mm", "a4");
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = pdf.internal.pageSize.getHeight();
    const imgHeight = (canvas.height * pdfWidth) / canvas.width;

    if (imgHeight <= pdfHeight) {
      pdf.addImage(imgData, "PNG", 0, 0, pdfWidth, imgHeight);
    } else {
      let yOffset = 0;
      let remainingHeight = imgHeight;
      while (remainingHeight > 0) {
        pdf.addImage(imgData, "PNG", 0, -yOffset, pdfWidth, imgHeight);
        remainingHeight -= pdfHeight;
        yOffset += pdfHeight;
        if (remainingHeight > 0) pdf.addPage();
      }
    }

    const challanSuffix = challanNo ? 'CHN' + String(challanNo).slice(-3) : 'CHN000';
    const vehicleSuffix = jobCtx.vehicleNo ? String(jobCtx.vehicleNo).slice(-4) : '0000';
    const filename = `${vehicleSuffix}_${challanSuffix}.pdf`;
    return { pdf, filename };
  };

  // ✅ Save as PDF using html2canvas - Fixed A4 width rendering
  const handleSavePDF = async () => {
    try {
      const built = await buildLabourBillPdf();
      if (!built) return;
      built.pdf.save(built.filename);
      toast.success('Labour Bill PDF saved successfully');
    } catch (error) {
      console.error('PDF generation error:', error);
      toast.error('Failed to generate PDF. Please try Print Labour Bill instead.');
    }
  };

  const handleSendWhatsApp = async () => {
    const phone = jobCtx.contactNo || jobCtx.phone || '';
    if (!toWaPhone(phone)) {
      toast.error('Customer mobile number missing');
      return;
    }
    try {
      const built = await buildLabourBillPdf();
      if (!built) return;
      const { pdf, filename } = built;
      const blob = pdf.output('blob');
      const base64 = await blobToBase64(blob);
      const workItems = [...(jobSheetEstimate || []), ...(extraWork || [])];

      toast.message('PDF server pe save ho rahi hai...');
      const uploaded = await uploadJobPdf({
        filename,
        base64,
        docType: 'labour_bill',
        vehicleNo: jobCtx.vehicleNo,
        partyName: jobCtx.partyName,
        referenceId: challanNo || null,
        phone: toWaPhone(phone),
      });
      const downloadUrl = uploaded?.downloadUrl;
      if (!downloadUrl) {
        toast.error('PDF server pe save nahi hui');
        return;
      }
      const text = labourBillWhatsAppText({
        vehicleNo: jobCtx.vehicleNo,
        items: workItems,
        amount: receivableAmount,
        downloadUrl,
      });
      const sent = await sendWhatsAppText(phone, text);
      if (sent?.ok) {
        toast.success('WhatsApp me Labour Bill download link ready hai');
      } else {
        toast.error(sent?.error || 'WhatsApp open nahi hua');
      }
    } catch (error) {
      console.error('WhatsApp send error:', error);
      toast.error(error?.message || 'Failed to send on WhatsApp. Please try again.');
    }
  };

  // ✅ Persist challan to IndexedDB and create stock movements (OUT)
  // settledOverride: pass immediately after Cash Receipt so we don't overwrite with stale React state
  const handlePersistChallan = async (settledOverride = undefined, extra = {}) => {
    try {
      const effectiveSettled =
        settledOverride !== undefined && settledOverride !== null && settledOverride !== ''
          ? parseFloat(settledOverride) || 0
          : receivableAmount;

      const items = [...jobSheetEstimate, ...extraWork].map((item) => {
        const cost = parseFloat(item.cost) || 0;
        const qty = lineQtyOf(item);
        const catMult = hasLineQty(item)
          ? (parseFloat(item.multiplier) || 1)
          : (item.multiplier !== undefined && item.multiplier !== null
            ? parseFloat(item.multiplier) || 1
            : item.category
              ? getCategoryMultiplier(item.category.trim())
              : item.workBy
                ? getMultiplierByWorkType(item.workBy)
                : 1);
        return {
          productName: item.item,
          qty,
          multiplier: catMult,
          rate: cost,
          total: calculateTotal(item),
          category: item.category || '',
        };
      });

      const subtotal = items.reduce((s, i) => s + (i.total || 0), 0);
      const tax = 0;
      const total = subtotal - (discount || 0);
      const vehicleNo = jobCtx.vehicleNo || '';
      const date = challanDate || getTodayString();

      const visitUid = ensureJobUid(jobCtx);
      const allRecords = await dbOperations.getAll('sell_challans');
      const existingRecord = findMatchingChallanRecord(allRecords, {
        challanId: currentChallanId,
        challanNumber: challanNo,
        jobUid: visitUid,
        vehicleNo,
        partyName: jobCtx.partyName,
        date,
      });

      const effectiveChallanNo = existingRecord?.challan_no || challanNo || await generateChallanNo({
        vehicleNo,
        partyName: jobCtx.partyName,
        date,
      });
      const relatedCashReceipts = (await dbOperations.getAll('cash_receipts')).filter((receipt) =>
        receipt.source === 'challan' &&
        (
          (effectiveChallanNo && receipt.challan_no === effectiveChallanNo) ||
          (
            normalizeReceiptLookup(receipt.vehicle_no) === normalizeReceiptLookup(vehicleNo) &&
            normalizeReceiptLookup(receipt.received_from) === normalizeReceiptLookup(jobCtx.partyName) &&
            String(receipt.challan_date || date).trim() === String(date).trim()
          )
        )
      );
      const paymentReceiptUpdates = buildPaymentReceiptUpdates(relatedCashReceipts, effectiveSettled);
      const paymentReceivedTotal = paymentReceiptUpdates.reduce((sum, receipt) => sum + (parseFloat(receipt.amount || 0) || 0), 0);
      const normalizedPaymentReceived = Math.max(paymentReceivedTotal, parseFloat(manualPayment || 0) || 0);
      const lockedEstimate = await resolveLockedEstimate(jobCtx);

    const challanData = withJobUid({
      date: date,
      estimate_date: lockedEstimate.day,
      estimate_id: lockedEstimate.id,
      jobsheet_date: jobCtx.jobSheetDate || '',
      challan_no: effectiveChallanNo,
      vehicle_no: vehicleNo || '',
      party_name: jobCtx.partyName || '',
      customer_name: jobCtx.partyName || '',
      phone: jobCtx.contactNo || '',
      contact_no: jobCtx.contactNo || '',
      items,
      subtotal,
      tax,
      discount: discount,
      advance_payment: advancePayment,
      total,
      payment_status: paymentStatus,
      payment_received: normalizedPaymentReceived,
      final_settled_amount: effectiveSettled,
      due_amount: Math.max(0, effectiveSettled - normalizedPaymentReceived),
      balance_due: Math.max(0, effectiveSettled - normalizedPaymentReceived),
      payment_receipt_updates: paymentReceiptUpdates,
      ...getAssignedManagerFields(jobCtx.assignedManager || jobCtx),
      create_invoice: createInvoice,
      status: completionStatus,
      remark: completionRemark || '',
      parking_status:
        extra.parkingUpdates?.parking_status ||
        existingRecord?.parking_status ||
        'parking',
      delivery_date:
        extra.parkingUpdates?.delivery_date ??
        existingRecord?.delivery_date ??
        '',
      parking_hidden:
        extra.parkingUpdates?.parking_hidden ??
        existingRecord?.parking_hidden ??
        false,
    }, visitUid);
      let challanId = null;
      setChallanNo(effectiveChallanNo);
      setManualPayment(normalizedPaymentReceived);
      if (settledOverride !== undefined && settledOverride !== null && settledOverride !== '') {
        setSettledAmountOverride(String(effectiveSettled));
      }

      if (existingRecord) {
        await dbOperations.update('sell_challans', existingRecord.id, challanData);
        await saveChallansToBackend();
        challanId = existingRecord.id;
        setCurrentChallanId(existingRecord.id);
        toast.success('Labour Bill updated successfully');
        try {
          localStorage.setItem(
            'jobsContext',
            JSON.stringify(withJobSheetDate({
              vehicleNo,
              partyName: jobCtx.partyName || '',
              contactNo: jobCtx.contactNo || '',
              challanNo: effectiveChallanNo,
              challanDate: date,
              date: jobCtx.estimateDate || '',
              estimateDate: jobCtx.estimateDate || '',
              assignedManager: normalizeAssignedManager(jobCtx.assignedManager || jobCtx),
              job_uid: visitUid,
              jobUid: visitUid,
            }, jobCtx.jobSheetDate))
          );
        } catch {
          /* ignore */
        }
        // Propagate completed status to prior modules on update too
        try {
          const vNo   = vehicleNo?.trim().toLowerCase();
          const pName = jobCtx.partyName?.trim().toLowerCase();
          if (vNo || pName) {
            const match = r =>
              (vNo   ? (r.vehicle_no  || '').trim().toLowerCase() === vNo   : true) &&
              (pName ? (r.party_name  || '').trim().toLowerCase() === pName : true);
            const [allEstimates, allJobsheets, allInspections] = await Promise.all([
              dbOperations.getAll('estimates'),
              dbOperations.getAll('jobsheets'),
              dbOperations.getAll('inspections'),
            ]);
            await Promise.all([
              ...allEstimates.filter(match).map(r => dbOperations.update('estimates',    r.id, { status: 'completed' })),
              ...allJobsheets.filter(match).map(r => dbOperations.update('jobsheets',   r.id, { status: 'completed' })),
              ...allInspections.filter(match).map(r => dbOperations.update('inspections', r.id, { status: 'complete' })),
            ]);
            broadcastDataChange('estimates',  'updated', { vehicleNo: vNo, partyName: pName });
            broadcastDataChange('jobsheets',  'updated', { vehicleNo: vNo, partyName: pName });
          }
        } catch (propErr) {
          console.error('⚠️ Status propagation (update) failed:', propErr);
        }
      } else {
        // Create new record
        const challan = await dbOperations.insert('sell_challans', challanData);
        await saveChallansToBackend();
        challanId = challan.id;

        // Create stock movements only for new challans
        for (const it of items) {
          await createStockMovement(undefined, it.productName, 'out', it.qty || 0, 'sell-challan', { challanId: challan.id });
          
          // Update inventory stock - reduce quantity
          try {
            const allInventoryItems = await dbOperations.getAll('inventory_items');
            const inventoryItem = allInventoryItems.find(item => 
              item.material_name?.toLowerCase() === it.productName?.toLowerCase()
            );
            
            if (inventoryItem) {
              const currentQty = parseFloat(inventoryItem.stock_quantity) || 0;
              const qtyToReduce = parseFloat(it.qty) || 0;
              const newQty = Math.max(0, currentQty - qtyToReduce); // Don't allow negative stock
              
              await dbOperations.update('inventory_items', inventoryItem.id, {
                stock_quantity: newQty,
                updated_at: new Date().toISOString(),
              });
              
              console.log(`✅ Updated stock for ${it.productName}: ${currentQty} -> ${newQty} (reduced by ${qtyToReduce})`);
            } else {
              console.warn(`⚠️ Item "${it.productName}" not found in inventory`);
            }
          } catch (invError) {
            console.error('Error updating inventory:', invError);
          }
          
          // Save sell rate history
          try {
            await dbOperations.insert('rate_history', {
              id: `rate_challan_${challan.id}_${item.id || Date.now()}_${Math.random()}`,
              item_name: it.productName,
              category_id: it.category || '',
              rate: parseFloat(it.rate) || 0,
              vendor_name: jobCtx.partyName || 'N/A',
              source: 'sell_challan',
              reference_no: vehicleNo,
              reference_id: challan.id,
              date: date,
              created_at: new Date().toISOString(),
            });
          } catch (err) {
            console.error('Error saving rate history:', err);
          }
        }

        // Save to Rate List Memory
        await saveRateListMemory(items.map(it => ({
          material_name: it.productName,
          category_id: it.category || '',
          rate: parseFloat(it.rate) || 0
        })));

        toast.success('Labour Bill saved and stock updated');
        setCurrentChallanId(challan.id);
        try {
          localStorage.setItem(
            'jobsContext',
            JSON.stringify(withJobSheetDate({
              vehicleNo,
              partyName: jobCtx.partyName || '',
              contactNo: jobCtx.contactNo || '',
              challanNo: effectiveChallanNo,
              challanDate: date,
              date: jobCtx.estimateDate || '',
              estimateDate: jobCtx.estimateDate || '',
              assignedManager: normalizeAssignedManager(jobCtx.assignedManager || jobCtx),
              job_uid: visitUid,
              jobUid: visitUid,
            }, jobCtx.jobSheetDate))
          );
        } catch {
          /* ignore */
        }

        // Auto-propagate 'completed' status to all prior modules for same vehicle + party
        try {
          const vNo    = vehicleNo?.trim().toLowerCase();
          const pName  = jobCtx.partyName?.trim().toLowerCase();
          if (vNo || pName) {
            const match = (r) =>
              (vNo   ? (r.vehicle_no  || '').trim().toLowerCase() === vNo   : true) &&
              (pName ? (r.party_name  || '').trim().toLowerCase() === pName : true);

            const [allEstimates, allJobsheets, allInspections] = await Promise.all([
              dbOperations.getAll('estimates'),
              dbOperations.getAll('jobsheets'),
              dbOperations.getAll('inspections'),
            ]);

            await Promise.all([
              ...allEstimates.filter(match).map(r =>
                dbOperations.update('estimates',    r.id, { status: 'completed' })
              ),
              ...allJobsheets.filter(match).map(r =>
                dbOperations.update('jobsheets',   r.id, { status: 'completed' })
              ),
              ...allInspections.filter(match).map(r =>
                dbOperations.update('inspections', r.id, { status: 'complete' })
              ),
            ]);
            broadcastDataChange('estimates', 'updated', { vehicleNo: vNo, partyName: pName });
            broadcastDataChange('jobsheets', 'updated', { vehicleNo: vNo, partyName: pName });
            console.log('✅ Status propagated to estimates, jobsheets, inspections');
          }
        } catch (propErr) {
          console.error('⚠️ Status propagation failed:', propErr);
        }
      }

      try {
        const { record: jobSheetRecord, previousDate, changed } = await syncJobSheetDate(
          { vehicleNo, partyName: jobCtx.partyName, date: jobCtx.estimateDate },
          jobCtx.jobSheetDate
        );
        if (changed && isNewJobSheet(jobSheetRecord)) {
          const moved = await retimeJobSheetLedgerEntries({
            jobsheetId: jobSheetRecord.id,
            vehicleNo: jobSheetRecord.vehicle_no || vehicleNo,
            fromDates: [previousDate],
            toDate: jobCtx.jobSheetDate,
          });
          if (moved.vendorUpdated || moved.labourUpdated) {
            toast.success(
              `Vendor/Labour ledger date updated: ${moved.vendorUpdated} vendor, ${moved.labourUpdated} labour`
            );
          }
        }
      } catch (jsDateErr) {
        console.warn('Job sheet date sync failed:', jsDateErr);
      }

      // Update customer ledger for challan
      if (jobCtx.partyName || jobCtx.contactNo) {
        try {
          const { customer } = await ensureCustomerAccount({
            name: jobCtx.partyName,
            phone: jobCtx.contactNo,
          });

          if (customer) {
            const allLedgerEntries = await dbOperations.getAll('customer_ledger_entries');
            const matchingSaleEntries = allLedgerEntries.filter(entry =>
              entry.customer_id === customer.id &&
              (entry.type === 'sale' || entry.type === 'invoice') &&
              (
                (effectiveChallanNo && entry.challan_no === effectiveChallanNo) ||
                (
                  !isInvoiceLedgerRow(entry) &&
                  entry.vehicle_no === vehicleNo && entry.entry_date === date
                )
              )
            );
            const matchingPaymentEntries = allLedgerEntries.filter(entry =>
              entry.customer_id === customer.id &&
              entry.type === 'payment' &&
              (
                entry.challan_no === effectiveChallanNo ||
                (entry.vehicle_no === vehicleNo && entry.entry_date === date)
              )
            );
            const matchingDiscountEntries = allLedgerEntries.filter(entry =>
              entry.customer_id === customer.id &&
              entry.type === 'discount' &&
              (
                entry.challan_no === effectiveChallanNo ||
                (entry.vehicle_no === vehicleNo && entry.entry_date === date)
              )
            );

            const existingSaleLedger = matchingSaleEntries.find((entry) => entry.challan_no === effectiveChallanNo) || matchingSaleEntries[0];
            const existingPaymentLedger = matchingPaymentEntries.find((entry) => entry.challan_no === effectiveChallanNo) || matchingPaymentEntries[0];
            const ledgerSettledAmount = getFinalSettledAmount(challanData, { explicit: effectiveSettled });
            const ledgerPaymentAmount = parseFloat(challanData.payment_received || 0) || 0;
            const itemsList = items.map(it => it.productName).join(', ');
            
            if (existingSaleLedger) {
              await dbOperations.update('customer_ledger_entries', existingSaleLedger.id, withJobUid({
                entry_date: date,
                description: existingSaleLedger.type === 'invoice' ? `Invoice - ${effectiveChallanNo} | ${vehicleNo}\n${itemsList}` : `Challan Sale - ${effectiveChallanNo} | ${vehicleNo}\n${itemsList}`,
                ...ledgerDebit(ledgerSettledAmount),
                reference_id: challanId,
                challan_no: effectiveChallanNo,
                vehicle_no: vehicleNo,
              }, visitUid));
              
              broadcastDataChange('customer_ledger_entries', 'update', { 
                id: existingSaleLedger.id, 
                customer_id: customer.id 
              });
              for (const duplicateEntry of matchingSaleEntries) {
                if (duplicateEntry.id !== existingSaleLedger.id) {
                  await dbOperations.delete('customer_ledger_entries', duplicateEntry.id);
                  broadcastDataChange('customer_ledger_entries', 'delete', { id: duplicateEntry.id, customer_id: customer.id });
                }
              }
            } else {
              const saleLedgerEntry = await dbOperations.insert('customer_ledger_entries', withJobUid({
                customer_id: customer.id,
                entry_date: date,
                type: 'sale',
                description: `Challan Sale - ${effectiveChallanNo} | ${vehicleNo}\nItems: ${itemsList}`,
                ...ledgerDebit(ledgerSettledAmount),
                reference_type: 'challan',
                reference_id: challanId,
                challan_no: effectiveChallanNo,
                vehicle_no: vehicleNo,
              }, visitUid));
              
              broadcastDataChange('customer_ledger_entries', 'add', { ...saleLedgerEntry, customer_id: customer.id });
            }
            
            if (ledgerPaymentAmount > 0) {
              if (existingPaymentLedger) {
                await dbOperations.update('customer_ledger_entries', existingPaymentLedger.id, withJobUid({
                  entry_date: date,
                  description: `Payment - ${effectiveChallanNo} | ${vehicleNo}`,
                  ...ledgerCredit(ledgerPaymentAmount),
                  reference_id: challanId,
                  challan_no: effectiveChallanNo,
                  vehicle_no: vehicleNo,
                }, visitUid));
                
                broadcastDataChange('customer_ledger_entries', 'update', { 
                  id: existingPaymentLedger.id, 
                  customer_id: customer.id 
                });
                for (const duplicateEntry of matchingPaymentEntries) {
                  if (duplicateEntry.id !== existingPaymentLedger.id) {
                    await dbOperations.delete('customer_ledger_entries', duplicateEntry.id);
                    broadcastDataChange('customer_ledger_entries', 'delete', { id: duplicateEntry.id, customer_id: customer.id });
                  }
                }
              } else {
                const paymentLedgerEntry = await dbOperations.insert('customer_ledger_entries', withJobUid({
                  customer_id: customer.id,
                  entry_date: date,
                  type: 'payment',
                  description: `Payment - ${effectiveChallanNo} | ${vehicleNo}`,
                  ...ledgerCredit(ledgerPaymentAmount),
                  reference_type: 'challan',
                  reference_id: challanId,
                  challan_no: effectiveChallanNo,
                  vehicle_no: vehicleNo,
                }, visitUid));
                
                broadcastDataChange('customer_ledger_entries', 'add', { ...paymentLedgerEntry, customer_id: customer.id });
              }
            } else {
              for (const entry of matchingPaymentEntries) {
                await dbOperations.delete('customer_ledger_entries', entry.id);
                broadcastDataChange('customer_ledger_entries', 'delete', { id: entry.id, customer_id: customer.id });
              }
            }

            for (const entry of matchingDiscountEntries) {
              await dbOperations.delete('customer_ledger_entries', entry.id);
              broadcastDataChange('customer_ledger_entries', 'delete', { id: entry.id, customer_id: customer.id });
            }
            
            // Save ledger entries to backend
            if ((window.__MALWA_LEGACY_CDRIVE_SYNC__ && window.electron?.fs?.writeFile)) {
              try {
                const allLedgerEntries = await dbOperations.getAll('customer_ledger_entries');
                await window.electron.fs.writeFile(
                  'C:/malwa-crm/Data_base/customer/Ledger.json',
                  JSON.stringify(allLedgerEntries, null, 2)
                );
                console.log('✅ Customer ledger entries saved to backend');
              } catch (err) {
                console.error('❌ Failed to save ledger to backend:', err);
              }
            }

            toast.success('Customer ledger updated');
          }
        } catch (ledgerError) {
          console.error('Ledger update error:', ledgerError);
          toast.error('Failed to update customer ledger');
        }
      }

      // Create invoice if requested
      if (createInvoice && (jobCtx.partyName || jobCtx.contactNo)) {
        try {
          const { customer } = await ensureCustomerAccount({
            name: jobCtx.partyName,
            phone: jobCtx.contactNo,
          });

          if (customer) {
            await dbOperations.insert('invoices', {
              customer_id: customer.id,
              invoice_no: `INV-${Date.now()}`,
              date: date,
              vehicle_no: vehicleNo,
              items: items,
              subtotal: subtotal,
              tax: tax,
              discount: discount,
              total: effectiveSettled,
              payment_received: manualPayment,
              balance_due: Math.max(0, effectiveSettled - manualPayment),
              status: paymentStatus === 'full' ? 'paid' : 'pending',
            });
            toast.success('Invoice created successfully');
          }
        } catch (invoiceError) {
          console.error('Invoice creation error:', invoiceError);
          toast.error('Failed to create invoice');
        }
      }

      await loadRecords();
    } catch (e) {
      console.error(e);
      toast.error('Failed to save challan');
    }
  };

  // Post Labour Bill → open Payment Receipt first; after save → close + post stock out
  const handlePostLabourBillClick = () => {
    const remaining = Math.max(
      0,
      (parseFloat(receivableAmount || 0) || 0) - (parseFloat(manualPayment || 0) || 0)
    );
    if (remaining <= 0.009) {
      // Already settled — post directly
      handlePersistChallan();
      return;
    }
    postAfterReceiptRef.current = true;
    setIsCashReceiptModalOpen(true);
  };

  useEffect(() => {
    if (!isCashReceiptModalOpen) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const allChallans = await dbOperations.getAll('sell_challans');
        const match = findMatchingChallanRecord(allChallans, {
          challanNumber: challanNo,
          vehicleNo: jobCtx.vehicleNo || '',
          partyName: jobCtx.partyName,
          date: challanDate || getTodayString(),
        });
        if (!cancelled) setVehicleDelivered(match?.parking_status === 'delivered');
      } catch (err) {
        console.warn('Parking status lookup failed:', err);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCashReceiptModalOpen]);

  const handleCashReceiptClose = () => {
    postAfterReceiptRef.current = false;
    setIsCashReceiptModalOpen(false);
  };

  const handleCashReceiptSubmitAndMaybePost = async (receiptData) => {
    const result = await handleCashReceiptSubmit(receiptData);
    if (result?.ok && postAfterReceiptRef.current) {
      postAfterReceiptRef.current = false;
      await handlePersistChallan(result.settledAmount, { parkingUpdates: result.parkingUpdates });
    }
  };

  // Register auto-save for global Next navigation to Invoice
  useEffect(() => {
    if (typeof registerOnNext !== 'function') return;
    registerOnNext(async () => {
      try {
        await handlePersistChallan();
        const uid = ensureJobUid(jobCtx);
        const ctx = withJobSheetDate({
          vehicleNo: jobCtx.vehicleNo,
          partyName: jobCtx.partyName,
          contactNo: jobCtx.contactNo || '',
          challanNo: challanNo || '',
          challanDate: challanDate || getTodayString(),
          date: jobCtx.estimateDate || '',
          estimateDate: jobCtx.estimateDate || '',
          assignedManager: normalizeAssignedManager(jobCtx.assignedManager || jobCtx),
          job_uid: uid,
          jobUid: uid,
        }, jobCtx.jobSheetDate);
        localStorage.setItem('jobsContext', JSON.stringify(ctx));
      } catch (err) {
        console.error('Challan save on Next failed:', err);
      }
    });
  }, [registerOnNext, jobCtx.vehicleNo, jobCtx.partyName, jobCtx.contactNo, jobCtx.estimateDate, jobCtx.jobSheetDate, jobCtx.assignedManager, jobCtx.job_uid, jobCtx.jobUid, jobSheetEstimate, extraWork, discount, advancePayment, paymentStatus, manualPayment, completionStatus, completionRemark, challanNo, challanDate, settledAmountOverride, currentChallanId]);

  // ✅ Print with proper styling


  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-xl font-bold">Labour Bill</h3>
        <DevJobUidChip jobUid={getJobUid(jobCtx)} recordId={currentChallanId} label="bill" />
      </div>

      <Card>
        <FitZoomPane>
        <div id="challan-body" style={{ padding: '10px 14px 80px 14px' }}>
          {/* Labour Bill Header with Details */}
          <div className="mb-4 border-b pb-4">
            <h2 className="text-2xl font-bold text-center mb-4">LABOUR BILL</h2>
            <table className="w-full text-sm border">
              <tbody>
                <tr>
                  <td className="p-2 border bg-gray-50 font-semibold w-1/4">Labour Bill No:</td>
                  <td className="p-2 border">
                    <input
                      type="text"
                      value={challanNo}
                      onChange={(e) => setChallanNo(e.target.value)}
                      className="w-full p-1 border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                      placeholder="Auto-generated"
                    />
                  </td>
                  <td className="p-2 border bg-gray-50 font-semibold w-1/4">Challan Date:</td>
                  <td className="p-2 border">{formatDisplayDate(challanDate || getTodayString())}</td>
                </tr>
                <tr>
                  <td className="p-2 border bg-gray-50 font-semibold w-1/4">Estimation Date:</td>
                  <td className="p-2 border">{formatDisplayDate(jobCtx.estimateDate)}</td>
                  <td className="p-2 border bg-gray-50 font-semibold w-1/4">Job Sheet Date:</td>
                  <td className="p-2 border">
                    <input
                      type="date"
                      value={jobCtx.jobSheetDate || ''}
                      onChange={(e) => handleJobSheetDateChange(e.target.value)}
                      className="w-full p-1 border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                    />
                  </td>
                </tr>
                <tr>
                  <td className="p-2 border bg-gray-50 font-semibold w-1/4">Vehicle Number:</td>
                  <td className="p-2 border">{jobCtx.vehicleNo || '--'}</td>
                  <td className="p-2 border bg-gray-50 font-semibold w-1/4">Assign Manager:</td>
                  <td className="p-2 border">
                    <select
                      value={jobCtx.assignedManager?.id || ''}
                      onChange={(e) => {
                        const selected = teamMembers.find((m) => m.id === e.target.value);
                        updateAssignedManager(selected || null);
                      }}
                      className="w-full p-1 border rounded dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                    >
                      <option value="">-- Select manager --</option>
                      {teamMembers.map((member) => (
                        <option key={member.id} value={member.id}>
                          {member.name}{member.phone ? ` - ${member.phone}` : ''}
                        </option>
                      ))}
                      {jobCtx.assignedManager?.id &&
                        !teamMembers.some((m) => m.id === jobCtx.assignedManager.id) && (
                          <option value={jobCtx.assignedManager.id}>
                            {jobCtx.assignedManager.name || 'Assigned'}
                            {jobCtx.assignedManager.phone ? ` - ${jobCtx.assignedManager.phone}` : ''}
                          </option>
                        )}
                    </select>
                  </td>
                </tr>
                <tr>
                  <td className="p-2 border bg-gray-50 font-semibold w-1/4">Party Name:</td>
                  <td className="p-2 border">{jobCtx.partyName || '--'}</td>
                  <td className="p-2 border bg-gray-50 font-semibold w-1/4">Phone Number:</td>
                  <td className="p-2 border">{jobCtx.contactNo || '--'}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <h4 className="font-semibold mb-2">LABOUR BILL</h4>
          <div className="overflow-x-auto">
            <table className="w-full text-base border">
              <thead className="bg-gray-100">
                <tr>
                  <th className="p-2 border" style={{width: '40%'}}>Work</th>
                  <th className="p-2 border text-center" style={{width: '15%'}}>Extra Work</th>
                  <th className="p-2 border text-center" style={{width: '15%'}}>Category</th>
                  <th className="p-2 border text-center" style={{width: '12%'}}>Cost (₹)</th>
                  <th className="p-2 border text-center" style={{width: '8%'}}>Qty</th>
                  <th className="p-2 border text-center" style={{width: '10%'}}>Total (₹)</th>
                </tr>
              </thead>

              <tbody>

                {/* Estimate Data */}
                {jobSheetEstimate.map((item, idx) => {
                  return (
                    <tr key={`est-${idx}`} className="border-b">
                      <td className="p-2">{item.item}</td>
                      <td className="p-2 text-center">--</td>
                      <td className="p-2 text-center">{item.category}</td>
                      <td className="p-2 text-center">₹{item.cost}</td>
                      <td className="p-2 text-center">{lineQtyOf(item)}</td>
                      <td className="p-2 text-center font-semibold">₹{calculateTotal(item).toFixed(2)}</td>
                    </tr>
                  );
                })}

                {/* Extra Work Data */}
                {extraWork.map((item, idx) => {
                  return (
                    <tr key={`extra-${idx}`} className="border-b">
                      <td className="p-2">{item.item}</td>
                      <td className="p-2 text-center">✓</td>
                      <td className="p-2 text-center">{item.category}</td>
                      <td className="p-2 text-center">₹{item.cost}</td>
                      <td className="p-2 text-center">{lineQtyOf(item)}</td>
                      <td className="p-2 text-center font-semibold">₹{calculateTotal(item).toFixed(2)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

          </div>

          {/* Summary totals - outside overflow-x-auto so they never get clipped */}
          <div className="mt-4 text-right font-semibold pr-2">
            <div>Subtotal (Estimate): ₹{subTotalEstimate.toFixed(2)}</div>
            <div>Subtotal (Extra Work): ₹{subTotalExtra.toFixed(2)}</div>
            <div>Estimate Discount: ₹{discount.toFixed(2)}</div>
            <div className="font-semibold">Total: ₹{totalAfterDiscount.toFixed(2)}</div>
            <div className="text-green-600">Advance Payment: ₹{advancePayment.toFixed(2)}</div>
            <div className="font-bold text-2xl mt-1">Grand Total: ₹{finalTotal.toFixed(2)}</div>
          </div>

          {/* Settled / Pay / Due — included in Print + PDF (was previously no-print only) */}
          <div className="mt-6 ml-auto w-full max-w-xl">
            <table className="w-full text-base border border-gray-800">
              <thead className="bg-gray-100">
                <tr>
                  <th className="p-2 border border-gray-800 text-center font-semibold">Settled Amount</th>
                  <th className="p-2 border border-gray-800 text-center font-semibold">Pay Amount</th>
                  <th className="p-2 border border-gray-800 text-center font-semibold">Due Balance</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="p-2 border border-gray-800 text-center font-bold text-lg">
                    ₹{receivableAmount.toFixed(2)}
                  </td>
                  <td className="p-2 border border-gray-800 text-center font-bold text-lg text-green-700">
                    ₹{(parseFloat(manualPayment || 0) || 0).toFixed(2)}
                  </td>
                  <td className="p-2 border border-gray-800 text-center font-bold text-lg text-red-700">
                    ₹{Math.max(0, receivableAmount - (parseFloat(manualPayment || 0) || 0)).toFixed(2)}
                  </td>
                </tr>
              </tbody>
            </table>
            <p className="mt-1 text-xs text-right text-gray-500 no-print" data-html2canvas-ignore="true">
              Settled amount set via Payment Receipt only
            </p>
          </div>

        </div>
        </FitZoomPane>


        <div className="flex flex-wrap gap-4 mt-4">
          <Button onClick={handlePrint} variant="secondary">
            <Printer className="h-4 w-4 mr-2" /> Print Labour Bill
          </Button>
          <Button variant="secondary" onClick={handleSavePDF}>
            <Save className="h-4 w-4 mr-2" /> Save Labour Bill
          </Button>

          <Button onClick={handlePostLabourBillClick}>
            <Save className="h-4 w-4 mr-2" /> Save
          </Button>

          <SendForApprovalButton
            buildPayload={() => ({
              request_type: 'labour_bill',
              vehicle_no: jobCtx.vehicleNo,
              party_name: jobCtx.partyName,
              amount: receivableAmount,
              reference_type: 'sell_challans',
              reference_id: null,
              message: `Labour Bill approval.\nVehicle: ${jobCtx.vehicleNo || '—'}\nParty: ${jobCtx.partyName || '—'}\nSettled/Receivable: ₹${Number(receivableAmount || 0).toFixed(2)}`,
            })}
          />

          <Button
            onClick={handleSendWhatsApp}
            disabled={!toWaPhone(jobCtx.contactNo || jobCtx.phone)}
            title={
              toWaPhone(jobCtx.contactNo || jobCtx.phone)
                ? 'Save PDF + send WhatsApp text with download link'
                : 'Customer mobile number missing'
            }
            className="!bg-[#25D366] hover:!bg-[#128C7E] !text-white !border-transparent focus:!ring-green-300"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4 mr-2" fill="currentColor" aria-hidden="true">
              <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.5 0 .16 5.33.16 11.89c0 2.1.55 4.14 1.6 5.95L0 24l6.3-1.65a11.9 11.9 0 0 0 5.76 1.47h.01c6.56 0 11.9-5.34 11.9-11.9 0-3.18-1.24-6.16-3.45-8.44zM12.07 21.3h-.01a9.4 9.4 0 0 1-4.79-1.31l-.34-.2-3.74.98 1-3.64-.22-.37a9.36 9.36 0 0 1-1.44-5.0C2.53 6.64 6.8 2.38 12.07 2.38c2.5 0 4.85.97 6.62 2.75a9.3 9.3 0 0 1 2.74 6.61c0 5.26-4.28 9.56-9.36 9.56zm5.32-7.15c-.29-.15-1.72-.85-1.99-.94-.27-.1-.46-.15-.66.14-.19.29-.76.94-.93 1.13-.17.2-.34.22-.63.07-.29-.15-1.22-.45-2.33-1.43-.86-.77-1.44-1.71-1.61-2-.17-.29-.02-.45.13-.59.13-.13.29-.34.44-.51.15-.17.19-.29.29-.48.1-.2.05-.36-.02-.51-.07-.15-.66-1.59-.9-2.18-.24-.57-.48-.49-.66-.5h-.56c-.2 0-.51.07-.78.36-.27.29-1.02 1-1.02 2.43s1.05 2.82 1.19 3.01c.15.2 2.06 3.15 5 4.42.7.3 1.24.48 1.67.62.7.22 1.34.19 1.84.12.56-.08 1.72-.7 1.96-1.38.24-.68.24-1.26.17-1.38-.07-.12-.27-.19-.56-.34z" />
            </svg>
            Send
          </Button>
        </div>
      </Card>

      <JobSearchBar onSearch={handleSearch} onReset={handleReset} />

      <JobReportList
        records={filteredRecords}
        onEdit={handleEditRecord}
        onDelete={(id) => setDeleteConfirmId(id)}
        stepName="Chalan"
      />

      <ConfirmModal
        isOpen={!!deleteConfirmId}
        onClose={() => setDeleteConfirmId(null)}
        onConfirm={() => handleDeleteRecord(deleteConfirmId)}
        title="Delete Chalan"
        message="Are you sure you want to delete this chalan record? This action cannot be undone."
      />

      {/* Cash Receipt Modal — opens from Post Labour Bill; save closes then posts */}
      <CashReceiptModal
        isOpen={isCashReceiptModalOpen}
        onClose={handleCashReceiptClose}
        onSubmit={handleCashReceiptSubmitAndMaybePost}
        customerName={jobCtx.partyName}
        vehicleNo={jobCtx.vehicleNo}
        maxAmount={receivableAmount}
        labourBillAmount={finalTotal}
        alreadyPaid={parseFloat(manualPayment || 0) || 0}
        advancePaid={advancePayment}
        finalSettledAmount={receivableAmount}
        vehicleDelivered={vehicleDelivered}
      />
    </div>
  );
};

export default ChalanStep;
