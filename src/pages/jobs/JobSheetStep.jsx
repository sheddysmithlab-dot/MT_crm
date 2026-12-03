





import { Save, FileText, Printer, ClipboardList } from "lucide-react";
import React, { useState, useEffect } from "react";
import SendForApprovalButton from "@/components/approvals/SendForApprovalButton";
import { toItemsArray } from "@/utils/jsonField";
import JobSearchBar from "@/components/jobs/JobSearchBar";
import JobReportList from "@/components/jobs/JobReportList";
import ConfirmModal from "@/components/ui/ConfirmModal";
import Modal from "@/components/ui/Modal";
import MaterialPlanningModal from "@/components/jobs/MaterialPlanningModal";
import AssignedManagerLine, { AssignedManagerTableRow } from "@/components/jobs/AssignedManagerLine";
import AutocompleteInput from "@/components/ui/AutocompleteInput";
import ComboBox from "@/components/ui/ComboBox";
import { dbOperations } from "@/lib/db";
import { toast } from "sonner";
import { openPrintPreview, PRINT_PRESETS } from '@/utils/printHelpers';
import Button from "@/components/ui/Button";
import {
  blobToBase64,
  handleWhatsAppLinkClick,
  hasWhatsAppExtension,
  isMobileDevice,
  openWhatsAppChat,
  sendWhatsAppBatch,
  toWhatsAppLink,
} from "@/utils/whatsapp";
import {
  buildSectionJpeg,
  downloadBlob,
  findWorkerPhone,
  workOrderFileName,
} from "@/utils/workOrderWhatsApp";
import { saveRateListMemory } from "@/utils/rateListMemory";
import useDeleteHistoryStore from '@/store/deleteHistoryStore';
import { broadcastDataChange, DATA_SYNC_EVENT } from '@/utils/dataSync';
import { getAssignedManagerFields, normalizeAssignedManager, deleteLinkedJobRecords } from "@/utils/jobAssignment";
import FitZoomPane from "@/components/FitZoomPane";
import { buildJobSheetDbPayload, persistWorkOrdersFromJobSheet } from "@/utils/workOrderPersist";
import { syncJobSheetLedgers } from "@/utils/jobSheetLedgerSync";
import { ensureJobUid, getJobUid } from "@/utils/jobUid";
import DevJobUidChip from "@/components/DevJobUidChip";
import {
  ctxJobSheetDate,
  isNewJobSheet,
  jobSheetDateOf,
  localDateString,
  lookupJobSheetDate,
  todayDateString,
  withJobSheetDate,
} from "@/utils/jobSheetDate";
import { lookupJobContactNo } from "@/utils/jobContactLookup";

const WhatsAppIcon = ({ className }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
    <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.5 0 .16 5.33.16 11.89c0 2.1.55 4.14 1.6 5.95L0 24l6.3-1.65a11.9 11.9 0 0 0 5.76 1.47h.01c6.56 0 11.9-5.34 11.9-11.9 0-3.18-1.24-6.16-3.45-8.44zM12.07 21.3h-.01a9.4 9.4 0 0 1-4.79-1.31l-.34-.2-3.74.98 1-3.64-.22-.37a9.36 9.36 0 0 1-1.44-5.0C2.53 6.64 6.8 2.38 12.07 2.38c2.5 0 4.85.97 6.62 2.75a9.3 9.3 0 0 1 2.74 6.61c0 5.26-4.28 9.56-9.36 9.56zm5.32-7.15c-.29-.15-1.72-.85-1.99-.94-.27-.1-.46-.15-.66.14-.19.29-.76.94-.93 1.13-.17.2-.34.22-.63.07-.29-.15-1.22-.45-2.33-1.43-.86-.77-1.44-1.71-1.61-2-.17-.29-.02-.45.13-.59.13-.13.29-.34.44-.51.15-.17.19-.29.29-.48.1-.2.05-.36-.02-.51-.07-.15-.66-1.59-.9-2.18-.24-.57-.48-.49-.66-.5h-.56c-.2 0-.51.07-.78.36-.27.29-1.02 1-1.02 2.43s1.05 2.82 1.19 3.01c.15.2 2.06 3.15 5 4.42.7.3 1.24.48 1.67.62.7.22 1.34.19 1.84.12.56-.08 1.72-.7 1.96-1.38.24-.68.24-1.26.17-1.38-.07-.12-.27-.19-.56-.34z" />
  </svg>
);

const EMPTY_JOB_FILTERS = {
  vehicleNo: '',
  partyName: '',
  dateFrom: '',
  dateTo: '',
};

/** Always stamp an explicit qty so Labour Bill / Invoice never fall back to multiplier-as-qty. */
const lineHasQty = (item) =>
  (item?.qty != null && item.qty !== '') ||
  (item?.quantity != null && item.quantity !== '');

const normalizeLineForCarry = (item, fallback = null) => {
  const src = item || {};
  const fb = fallback || {};
  const hasExplicitQty = lineHasQty(src) || lineHasQty(fb);
  const qty = hasExplicitQty
    ? Math.max(1, parseFloat(src.qty ?? src.quantity ?? fb.qty ?? fb.quantity) || 1)
    : Math.max(1, parseFloat(src.multiplier ?? fb.multiplier) || 1);
  const multiplier = hasExplicitQty
    ? (parseFloat(src.multiplier ?? fb.multiplier) || 1)
    : 1;
  return { ...fb, ...src, qty, multiplier };
};

const JobSheetStep = ({ registerOnNext }) => {
  // ALL STATE DECLARATIONS AT TOP
  const [records, setRecords] = useState([]);
  const [filteredRecords, setFilteredRecords] = useState([]);
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_JOB_FILTERS);
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);
  const [vendors, setVendors] = useState([]);
  const [labourers, setLabourers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [inventoryItems, setInventoryItems] = useState([]);
  const [isWorkOrderModalOpen, setIsWorkOrderModalOpen] = useState(false);
  const [isMaterialPlanningOpen, setIsMaterialPlanningOpen] = useState(false);
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [workOrderTimelines, setWorkOrderTimelines] = useState({});
  const [waSendQueue, setWaSendQueue] = useState(null);
  const [waBusy, setWaBusy] = useState(false);
  const [estimateItems, setEstimateItems] = useState(() => {
    const saved = localStorage.getItem("inspectionItems");
    return saved ? JSON.parse(saved) : [];
  });
  const [jobStatus, setJobStatus] = useState('in-progress');
  const [jobCtx, setJobCtx] = useState({ vehicleNo: "", partyName: "", contactNo: "", wheeler: "", date: "", assignedManager: null });
  // Extra work is NEVER read from generic localStorage — always tied to a specific job record id
  const [extraWork, setExtraWork] = useState([]);
  const [currentJobId, setCurrentJobId] = useState(null); // tracks which job record is being edited
  const [discount, setDiscount] = useState(0);
  const [advancePayment, setAdvancePayment] = useState(0);
  const [roundOff, setRoundOff] = useState(0);

  useEffect(() => {
    loadRecords();
    loadVendorsAndLabourers();
    loadCategories();
    loadInventoryItems();
  }, []);

  useEffect(() => {
    const handler = (e) => {
      if (e.detail?.entity === 'jobsheets') loadRecords();
    };
    window.addEventListener(DATA_SYNC_EVENT, handler);
    return () => window.removeEventListener(DATA_SYNC_EVENT, handler);
  }, []);

  const loadVendorsAndLabourers = async () => {
    try {
      const [vendorData, labourData] = await Promise.all([
        dbOperations.refreshFromApi('vendors').catch(() => dbOperations.getAll('vendors')),
        dbOperations.refreshFromApi('labour').catch(() => dbOperations.getAll('labour')),
      ]);
      setVendors(vendorData || []);
      setLabourers(labourData || []);
      return { vendors: vendorData || [], labourers: labourData || [] };
    } catch (error) {
      console.error('Failed to load vendors/labourers:', error);
      return { vendors: [], labourers: [] };
    }
  };

  const loadCategories = async () => {
    try {
      const categoryData = await dbOperations.getAll('inventory_categories');
      setCategories(categoryData || []);
    } catch (error) {
      console.error('Failed to load categories:', error);
    }
  };

  const loadInventoryItems = async () => {
    try {
      const items = await dbOperations.getAll('inventory_items');
      const cats = await dbOperations.getAll('inventory_categories');
      const rateMemory = await dbOperations.getAll('rate_list_memory') || [];
      
      // Enrich items with category names
      const enrichedItems = (items || []).map(item => {
        const category = cats.find(c => c.id === item.category_id);
        return {
          ...item,
          category_name: category ? category.name : 'Uncategorized'
        };
      });
      
      // Also add rate list memory items that don't exist in inventory
      const inventoryNames = enrichedItems.map(i => i.name?.toLowerCase());
      const rateMemoryItems = rateMemory
        .filter(r => r.material_name && !inventoryNames.includes(r.material_name?.toLowerCase()))
        .map(r => {
          const category = cats.find(c => c.id === r.category_id);
          return {
            id: `rate_${r.id}`,
            name: r.material_name,
            category_id: r.category_id,
            category_name: category ? category.name : 'Uncategorized',
            selling_price: r.selling_price || r.rate || 0,
            cost_price: r.actual_price || 0
          };
        });
      
      setInventoryItems([...enrichedItems, ...rateMemoryItems]);
    } catch (error) {
      console.error('Failed to load inventory items:', error);
    }
  };

  const loadRecords = async () => {
    try {
      const [data, challans] = await Promise.all([
        dbOperations.getAll('jobsheets'),
        dbOperations.getAll('sell_challans'),
      ]);

      // Reconcile: if a challan (completed) exists for same vehicle+party, jobsheet = completed
      const dbUpdates = [];
      const reconciled = (data || []).map(js => {
        const vNo   = (js.vehicle_no  || '').trim().toLowerCase();
        const pName = (js.party_name  || '').trim().toLowerCase();
        if (!vNo && !pName) return js;
        const hasChallan = (challans || []).some(c =>
          (c.vehicle_no  || '').trim().toLowerCase() === vNo &&
          (c.party_name  || '').trim().toLowerCase() === pName
        );
        if (hasChallan && js.status !== 'completed') {
          dbUpdates.push(dbOperations.update('jobsheets', js.id, { status: 'completed' }));
          return { ...js, status: 'completed' };
        }
        return js;
      });
      if (dbUpdates.length) Promise.all(dbUpdates).catch(console.error);

      const sorted = reconciled.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      setRecords(sorted);
      setFilteredRecords(sorted);
    } catch (error) {
      console.error('Failed to load job sheets:', error);
      toast.error('Failed to load job sheets');
    }
  };

  // 🔧 Backend Save Function - Saves job sheets to JSON file
  const saveJobSheetsToBackend = async () => {
    if (!(window.__MALWA_LEGACY_CDRIVE_SYNC__ && window.electron?.fs?.writeFile)) {
      console.log('⚠️ Electron not available - skipping backend save');
      return;
    }
    
    try {
      const allJobSheets = await dbOperations.getAll('jobsheets');
      const filePath = 'C:/malwa-crm/Data_base/jobs/JobSheetStep.json';
      await window.electron.fs.writeFile(
        filePath,
        JSON.stringify(allJobSheets, null, 2)
      );
      console.log('✅ Job sheets saved to backend:', filePath);
    } catch (error) {
      console.error('❌ Failed to save job sheets to backend:', error);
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
    setAppliedFilters({
      vehicleNo: filters.vehicleNo || '',
      partyName: filters.partyName || '',
      dateFrom: filters.dateFrom || '',
      dateTo: filters.dateTo || '',
    });
    setFilteredRecords(filtered);
  };

  const handleReset = () => {
    setFilteredRecords(records);
    setAppliedFilters(EMPTY_JOB_FILTERS);
  };

  const handleEditRecord = (record) => {
    try {
      const uid = ensureJobUid(record);
      const ctx = withJobSheetDate({
        vehicleNo: record.vehicle_no,
        partyName: record.party_name,
        contactNo: record.phone || record.contactNo || '',
        wheeler: record.wheeler,
        date: record.date,
        assignedManager: normalizeAssignedManager(record),
        job_uid: uid,
        jobUid: uid,
      }, jobSheetDateOf(record) || todayDateString());
      localStorage.setItem('jobsContext', JSON.stringify(ctx));
      setJobCtx(ctx);

      // Track which job record is currently open — extra work is scoped to this id
      setCurrentJobId(record.id);

      const parseMaybeJson = (value) => {
        let cur = value;
        for (let i = 0; i < 3; i += 1) {
          if (typeof cur !== 'string') break;
          const text = cur.trim();
          if (!(text.startsWith('{') || text.startsWith('['))) break;
          try {
            cur = JSON.parse(text);
          } catch {
            break;
          }
        }
        return cur;
      };

      const normalizeJobLine = (raw = {}) => {
        const cost = parseFloat(raw.cost ?? raw.rate ?? raw.amount ?? 0) || 0;
        const qty = parseFloat(raw.qty ?? raw.quantity ?? 1) || 1;
        const total = parseFloat(raw.total ?? raw.amount ?? cost * qty) || 0;
        const workBy = raw.workBy || raw.work_by || raw.workOrder || 'Labour';
        return {
          ...raw,
          item: raw.item || raw.work || raw.name || '',
          category: raw.category || '',
          condition: raw.condition || 'OK',
          cost,
          qty,
          multiplier: parseFloat(raw.multiplier ?? 1) || 1,
          total,
          workBy,
          notes: raw.notes || '',
          workOrder: raw.workOrder || workBy,
          assignedTo: raw.assignedTo || raw.assigned_to || '',
        };
      };

      const itemsBlob = parseMaybeJson(record.items);
      let inspection = parseMaybeJson(record.inspection_items);
      if (!Array.isArray(inspection) || inspection.length === 0) {
        if (Array.isArray(itemsBlob?.inspection_items)) inspection = itemsBlob.inspection_items;
        else if (Array.isArray(itemsBlob)) inspection = itemsBlob.filter((x) => !x?.is_extra && !x?.isExtra);
        else inspection = [];
      }

      // Load extra work ONLY from the database record — never from generic localStorage
      let extra = parseMaybeJson(record.extra_work);
      if (!Array.isArray(extra) || extra.length === 0) {
        if (Array.isArray(itemsBlob?.extra_work)) extra = itemsBlob.extra_work;
        else if (Array.isArray(itemsBlob)) extra = itemsBlob.filter((x) => x?.is_extra || x?.isExtra);
        else extra = [];
      }

      const mappedInspection = (Array.isArray(inspection) ? inspection : []).map(normalizeJobLine);
      const mappedExtra = (Array.isArray(extra) ? extra : []).map(normalizeJobLine);
      setEstimateItems(mappedInspection);
      localStorage.setItem('inspectionItems', JSON.stringify(mappedInspection));
      setExtraWork(mappedExtra);

      if (record.discount !== undefined) setDiscount(record.discount);
      if (record.status) setJobStatus(record.status);

      toast.success('Job sheet loaded successfully');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      console.error('Failed to load record:', error);
      toast.error('Failed to load record');
    }
  };

  const handleDeleteRecord = async (id) => {
    try {
      const { addDeletedItem } = useDeleteHistoryStore.getState();
      
      // Get the jobsheet before deleting
      const jobsheet = await dbOperations.getById('jobsheets', id);
      if (jobsheet) {
        addDeletedItem('jobsheets', jobsheet);
      }
      
      await dbOperations.delete('jobsheets', id);
      if (jobsheet) {
        try {
          await deleteLinkedJobRecords(dbOperations, jobsheet);
        } catch (linkError) {
          console.error('Linked job delete failed:', linkError);
        }
      }
      await saveJobSheetsToBackend();
      toast.success('Job sheet deleted successfully');
      loadRecords();
      setDeleteConfirmId(null);
    } catch (error) {
      console.error('Failed to delete job sheet:', error);
      toast.error('Failed to delete job sheet');
    }
  };

  const calculateJobItemAmount = (item) => {
    const explicitTotal = parseFloat(item?.total);
    if (!Number.isNaN(explicitTotal) && explicitTotal > 0) {
      return explicitTotal;
    }

    const cost = parseFloat(item?.cost ?? item?.rate ?? 0) || 0;
    const hasExplicitQty =
      (item?.qty != null && item.qty !== '') ||
      (item?.quantity != null && item.quantity !== '');
    if (hasExplicitQty) {
      const qty = Math.max(1, parseFloat(item.qty ?? item.quantity) || 1);
      const mult = parseFloat(item?.multiplier) || 1;
      return cost * qty * mult;
    }
    const multiplier = parseFloat(item?.multiplier ?? 1) || 1;
    return cost * multiplier;
  };


  // Auto load saved workBy & notes if present in jobSheetEstimate
  useEffect(() => {
    const savedJobSheet = JSON.parse(localStorage.getItem("jobSheetEstimate") || "[]");
    if (savedJobSheet.length > 0) {
      const merged = estimateItems.map((item) => {
        const existing = savedJobSheet.find(
          (e) => e.item === item.item && e.category === item.category
        );
        // Prefer Job Sheet draft qty (user edits) over inspection carry when both exist
        const qtySource = lineHasQty(existing) ? existing : item;
        return normalizeLineForCarry(
          {
            ...item,
            workOrder: existing?.workOrder || item.workOrder || "",
            assignedTo: existing?.assignedTo || item.assignedTo || "",
            workBy: existing?.workBy || "Labour",
            notes: existing?.notes || "",
            qty: qtySource?.qty ?? qtySource?.quantity,
            quantity: qtySource?.quantity ?? qtySource?.qty,
            multiplier: existing?.multiplier ?? item.multiplier,
          },
          existing
        );
      });
      setEstimateItems(merged);
    } else {
      setEstimateItems(
        estimateItems.map((item) =>
          normalizeLineForCarry({
            ...item,
            workOrder: item.workOrder || "",
            assignedTo: item.assignedTo || "",
            workBy: "Labour",
            notes: "",
          })
        )
      );
    }
    
    // extraWork is loaded from DB — no localStorage init needed here
  }, []);

  // Sync estimateItems to localStorage whenever they change (for data carry-forward to next steps)
  useEffect(() => {
    if (estimateItems && estimateItems.length > 0) {
      localStorage.setItem(
        'jobSheetEstimate',
        JSON.stringify(estimateItems.map((it) => normalizeLineForCarry(it)))
      );
    }
  }, [estimateItems]);

  // Keep non-empty extra work draft in sync (empty [] on first mount must not wipe a prior draft
  // before the DB match effect loads the correct rows; Next/save always writes the final copy)
  useEffect(() => {
    if (!extraWork?.length) return;
    localStorage.setItem(
      'extraWork',
      JSON.stringify(extraWork.map((it) => normalizeLineForCarry(it)))
    );
  }, [extraWork]);

  // When job context has job_uid and no record is being edited, hydrate from that uid only
  useEffect(() => {
    if (!jobCtx.vehicleNo || !jobCtx.date) return;
    // If a record is already loaded via handleEditRecord, currentJobId is set — don't override
    if (currentJobId) return;

    const ctxUid = getJobUid(jobCtx);
    (async () => {
      try {
        // Never auto-bind by vehicle+date (causes overwrite across visits).
        // Only hydrate when the same job_uid is already in context.
        if (!ctxUid) {
          setExtraWork([]);
          setJobCtx((prev) => withJobSheetDate(prev, prev.jobSheetDate || todayDateString()));
          return;
        }
        const allRecords = await dbOperations.getAll('jobsheets');
        const match = allRecords.find((r) => getJobUid(r) === ctxUid);
        if (match) {
          setCurrentJobId(match.id);
          setExtraWork(Array.isArray(match.extra_work) ? match.extra_work : []);
          setJobCtx((prev) => withJobSheetDate({
            ...prev,
            job_uid: ctxUid,
            jobUid: ctxUid,
          }, prev.jobSheetDate || jobSheetDateOf(match)));
        } else {
          setExtraWork([]);
          setJobCtx((prev) => withJobSheetDate(prev, prev.jobSheetDate || todayDateString()));
        }
      } catch (e) {
        console.error('Failed to load job extra work from DB:', e);
        setExtraWork([]);
      }
    })();
  }, [jobCtx.vehicleNo, jobCtx.date, jobCtx.job_uid, jobCtx.jobUid]);

  // Fill what the step context did not carry: Estimate never passes the phone, and without an
  // estimate date the record match above cannot run.
  useEffect(() => {
    if (!jobCtx.vehicleNo && !jobCtx.partyName) return;
    let cancelled = false;
    (async () => {
      let contactNo = '';
      let jobSheetDate = '';
      if (!jobCtx.contactNo) {
        contactNo = await lookupJobContactNo({ vehicleNo: jobCtx.vehicleNo, partyName: jobCtx.partyName }).catch(() => '');
      }
      if (!jobCtx.jobSheetDate && !jobCtx.date) {
        jobSheetDate = jobCtx.vehicleNo
          ? (await lookupJobSheetDate({ vehicleNo: jobCtx.vehicleNo, partyName: jobCtx.partyName }).catch(() => ({}))).jobSheetDate
          : '';
        jobSheetDate = jobSheetDate || todayDateString();
      }
      if (cancelled || (!contactNo && !jobSheetDate)) return;
      setJobCtx((prev) => {
        const next = contactNo && !prev.contactNo ? { ...prev, contactNo } : prev;
        return jobSheetDate && !prev.jobSheetDate ? withJobSheetDate(next, jobSheetDate) : next;
      });
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobCtx.vehicleNo, jobCtx.partyName, jobCtx.date]);

  // Handle field changes
  const handleEstimateChange = (index, field, value) => {
    const updated = [...estimateItems];
    updated[index][field] = value;
    setEstimateItems(updated);
  };

  /** Every task row must have Work Order (Vendor/Labour) and Assigned To. Blank extra-work rows are ignored. */
  const findUnassignedRow = () => {
    const check = (rows, label, skipBlank) => {
      for (let i = 0; i < rows.length; i += 1) {
        const it = rows[i] || {};
        if (skipBlank && !String(it.item || '').trim() && !(parseFloat(it.cost) > 0)) continue;
        const name = String(it.item || '').trim() || `row ${i + 1}`;
        if (!it.workOrder) return `${label} "${name}": Work Order (Vendor / Labour) select karein`;
        if (!String(it.assignedTo || '').trim()) return `${label} "${name}": Assigned To select karein`;
      }
      return '';
    };
    return check(estimateItems, 'Inspection Task', false) || check(extraWork, 'Extra Work', true);
  };

  // Save Notes & WorkBy to localStorage and database
  const saveJobSheet = async ({ silentUpdate = false } = {}) => {
    const missing = findUnassignedRow();
    if (missing) {
      toast.error(missing);
      return false;
    }
    try {
      const vehicleNo = jobCtx.vehicleNo || '';
      const date = jobCtx.date || new Date().toISOString().split('T')[0];
      
      // Save inspection items, extra work, and job context for carry-forward to ChalanStep
      // Always stamp explicit qty so Labour Bill does not fall back to multiplier-as-qty
      const carryEstimate = estimateItems.map((it) => normalizeLineForCarry(it));
      const carryExtra = extraWork.map((it) => normalizeLineForCarry(it));
      localStorage.setItem("jobSheetEstimate", JSON.stringify(carryEstimate));
      localStorage.setItem("extraWork", JSON.stringify(carryExtra));
      const visitUid = ensureJobUid(jobCtx);
      const jobCtxWithUid = { ...jobCtx, job_uid: visitUid, jobUid: visitUid };
      localStorage.setItem('jobsContext', JSON.stringify({
        ...jobCtxWithUid,
        assignedManager: normalizeAssignedManager(jobCtxWithUid),
      }));

      // Save to Rate List Memory (Estimate prices as actual_price)
      const allItems = [...estimateItems, ...extraWork];
      const rateItems = allItems
        .filter(item => item.item && parseFloat(item.cost) > 0)
        .map(item => ({
          material_name: item.item,
          category_id: item.category || '',
          actual_price: parseFloat(item.cost) || 0,
          selling_price: parseFloat(item.cost) || 0  // Same as actual for estimate
        }));
      
      if (rateItems.length > 0) {
        await saveRateListMemory(rateItems, 'estimate');
      }

      // Update only by currentJobId — never merge by vehicle+date
      const allRecords = await dbOperations.getAll('jobsheets');
      const existingRecord =
        currentJobId
          ? allRecords.find((record) => String(record.id) === String(currentJobId))
          : null;

      const jobSheetDate =
        jobCtx.jobSheetDate || (existingRecord ? jobSheetDateOf(existingRecord) : '') || todayDateString();
      const ctxWithDate = withJobSheetDate(jobCtxWithUid, jobSheetDate);
      if (ctxWithDate.jobSheetDate !== jobCtx.jobSheetDate || getJobUid(jobCtx) !== visitUid) {
        setJobCtx(ctxWithDate);
      }
      localStorage.setItem('jobsContext', JSON.stringify({
        ...ctxWithDate,
        assignedManager: normalizeAssignedManager(jobCtxWithUid),
      }));

      const jobSheetData = buildJobSheetDbPayload({
        vehicleNo,
        partyName: jobCtx.partyName || '',
        wheeler: jobCtx.wheeler || '',
        contactNo: jobCtx.contactNo || jobCtx.phone || '',
        date,
        estimateItems,
        extraWork,
        estimateSubTotal,
        extraWorkSubTotal,
        discount,
        finalTotal,
        jobCtx: ctxWithDate,
        jobStatus,
        jobId: jobCtx.jobId || null,
      });

      // Pre-cutoff job sheets keep posting ledgers on the estimate date (jobCtx.date)
      const ledgerDateOpts = isNewJobSheet(existingRecord)
        ? {
            date: jobCtx.jobSheetDate || existingRecord?.jobsheet_date || localDateString(),
            scopeToJobSheet: true,
            previousDates: existingRecord?.jobsheet_date ? [existingRecord.jobsheet_date] : [],
          }
        : { date };

      // Electron Malwa_crm_4.5 flow: refresh masters → delete old (vehicle+date) → add credits
      const runLedgerSync = async (jobsheetId) => {
        try {
          const fresh = await loadVendorsAndLabourers();
          const result = await syncJobSheetLedgers({
            estimateItems,
            extraWork,
            vendors: fresh.vendors?.length ? fresh.vendors : vendors,
            labourers: fresh.labourers?.length ? fresh.labourers : labourers,
            jobCtx: ctxWithDate,
            jobsheetId,
            ...ledgerDateOpts,
            vehicleNo,
          });
          if (result.unmatched?.length) {
            toast.error(`Ledger skipped (name not found): ${result.unmatched.slice(0, 3).join(', ')}`);
          }
          if (result.vendorCount || result.labourCount) {
            toast.success(
              `Ledger updated: ${result.vendorCount} vendor, ${result.labourCount} labour`
            );
          } else if (!(result.unmatched?.length)) {
            toast.message('No Vendor/Labour assignments with cost — ledger unchanged');
          }
          return result;
        } catch (err) {
          console.error('Error syncing job sheet ledgers:', err);
          toast.error(`Ledger sync failed: ${err.message}`);
          return null;
        }
      };

      // Map jobsheet status → estimate status (same job_uid only when present)
      const estimateStatusMap = {
        'in-progress': 'pending-confirmation',
        'on-hold':     'deal-not-done',
        'completed':   'completed',
      };
      const propagatedEstimateStatus = estimateStatusMap[jobStatus] || 'pending-confirmation';

      const propagateToEstimates = async () => {
        try {
          const allEstimates = await dbOperations.getAll('estimates');
          const toUpdate = allEstimates.filter((r) => getJobUid(r) === visitUid);
          if (!toUpdate.length) return;
          await Promise.all(
            toUpdate.map(r => dbOperations.update('estimates', r.id, { status: propagatedEstimateStatus }))
          );
          console.log(`✅ Propagated jobsheet status "${jobStatus}" → estimate "${propagatedEstimateStatus}" for ${toUpdate.length} record(s)`);
          broadcastDataChange('estimates', 'updated', { job_uid: visitUid });
        } catch (err) {
          console.error('⚠️ Estimate status propagation failed:', err);
        }
      };

      if (existingRecord) {
        await dbOperations.update('jobsheets', existingRecord.id, jobSheetData);
        setCurrentJobId(existingRecord.id);
        await runLedgerSync(existingRecord.id);
        await saveJobSheetsToBackend();
        await propagateToEstimates();
        toast.success('Job Sheet updated successfully!');
        await loadRecords();
      } else {
        const newRecord = await dbOperations.insert('jobsheets', jobSheetData);
        if (newRecord?.id) setCurrentJobId(newRecord.id);
        await runLedgerSync(newRecord?.id);
        await saveJobSheetsToBackend();
        await propagateToEstimates();
        toast.success('Job Sheet saved successfully!');
        await loadRecords();
      }
    } catch (error) {
      console.error('Error saving job sheet:', error);
      toast.error('Failed to save job sheet: ' + error.message);
    }
  };

  // Register auto-save for global Next navigation to Challan
  useEffect(() => {
    if (typeof registerOnNext !== 'function') return;
    registerOnNext(async () => {
      const missing = findUnassignedRow();
      if (missing) {
        toast.error(missing);
        const err = new Error(missing);
        err.code = 'STEP_VALIDATION';
        throw err;
      }
      try {
        await saveJobSheet({ silentUpdate: true });
      } catch (err) {
        console.error('Job sheet save on Next failed:', err);
      }
    });
  }, [registerOnNext, estimateItems, extraWork, jobStatus, discount, currentJobId, jobCtx.vehicleNo, jobCtx.partyName, jobCtx.wheeler, jobCtx.date, jobCtx.jobSheetDate, jobCtx.assignedManager]);

  const handleJobSheetDateChange = (value) => {
    const next = withJobSheetDate(jobCtx, value);
    setJobCtx(next);
    try {
      const current = JSON.parse(localStorage.getItem('jobsContext') || '{}');
      localStorage.setItem('jobsContext', JSON.stringify({
        ...current,
        jobSheetDate: next.jobSheetDate,
        jobSheetKey: next.jobSheetKey,
      }));
    } catch {
      /* ignore */
    }
  };

  const workOrderSectionEl = (idx) => document.getElementById(`work-order-${idx}`);

  const workOrderCaption = (personName) =>
    `Work Order - ${jobCtx.vehicleNo || ''} - ${personName}`.replace(/\s+-\s+-/g, ' -');

  const handleSaveAllJpeg = async (people) => {
    if (!people.length) return;
    setWaBusy(true);
    try {
      for (let i = 0; i < people.length; i += 1) {
        const p = people[i];
        toast.message(`JPEG ban rahi hai ${i + 1}/${people.length}`, { id: 'wo-jpeg' });
        const blob = await buildSectionJpeg(workOrderSectionEl(p.idx));
        downloadBlob(blob, workOrderFileName(jobCtx.vehicleNo, p.name));
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
      toast.success(`${people.length} Work Order JPEG saved`, { id: 'wo-jpeg' });
    } catch (error) {
      console.error('Work order JPEG error:', error);
      toast.error('JPEG save failed: ' + error.message, { id: 'wo-jpeg' });
    } finally {
      setWaBusy(false);
    }
  };

  const shareWorkOrderMobile = async (person) => {
    try {
      const filename = workOrderFileName(jobCtx.vehicleNo, person.name);
      const blob = await buildSectionJpeg(workOrderSectionEl(person.idx));
      const file = new File([blob], filename, { type: 'image/jpeg' });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], text: workOrderCaption(person.name) });
          return;
        } catch (err) {
          if (err?.name === 'AbortError') return;
        }
      }
      downloadBlob(blob, filename);
      window.open(toWhatsAppLink(person.phone), '_blank');
    } catch (error) {
      console.error('Work order share error:', error);
      toast.error('WhatsApp share failed: ' + error.message);
    }
  };

  const askWorkOrderSend = (people) => {
    const send = people.filter((p) => p.phone);
    const skipped = people.filter((p) => !p.phone).map((p) => p.name);
    if (!send.length) {
      toast.error('Vendor/Labour ka WhatsApp number nahi mila. Vendor/Labour master mein phone add karein.');
      return;
    }
    if (isMobileDevice()) {
      shareWorkOrderMobile(send[0]);
      return;
    }
    setWaSendQueue({ send, skipped });
  };

  const runWorkOrderSend = async () => {
    const queue = waSendQueue;
    setWaSendQueue(null);
    if (!queue || waBusy) return;
    setWaBusy(true);
    try {
      const built = [];
      for (let i = 0; i < queue.send.length; i += 1) {
        const p = queue.send[i];
        toast.message(`JPEG ban rahi hai ${i + 1}/${queue.send.length}`, { id: 'wo-jpeg' });
        const blob = await buildSectionJpeg(workOrderSectionEl(p.idx));
        built.push({ person: p, blob, filename: workOrderFileName(jobCtx.vehicleNo, p.name) });
      }
      toast.dismiss('wo-jpeg');

      if (hasWhatsAppExtension()) {
        const items = await Promise.all(built.map(async ({ person, blob, filename }) => ({
          phone: person.phone,
          name: person.name,
          filename,
          mimeType: 'image/jpeg',
          base64: await blobToBase64(blob),
          caption: workOrderCaption(person.name),
        })));
        const ack = await sendWhatsAppBatch(items, queue.skipped);
        if (ack.ok) {
          toast.success(`WhatsApp par ${items.length} work order bheje ja rahe hain. WhatsApp tab band na karein.`);
          return;
        }
        toast.error(`Extension se send nahi hua (${ack.error || 'no reply'}). JPEG download ho rahi hai.`);
      } else {
        toast.error('Malwa extension install/reload karein. JPEG download ho rahi hai.');
      }
      built.forEach(({ blob, filename }, i) => setTimeout(() => downloadBlob(blob, filename), i * 400));
      openWhatsAppChat(built[0].person.phone);
    } catch (error) {
      console.error('Work order WhatsApp error:', error);
      toast.error('Work order send failed: ' + error.message, { id: 'wo-jpeg' });
    } finally {
      setWaBusy(false);
    }
  };

  const addExtraWork = () => {
    setExtraWork([
      ...extraWork,
      {
        category: "",
        item: "",
        condition: "OK",
        cost: 0,
        qty: 1,
        multiplier: 1,
        workOrder: "",
        assignedTo: "",
        workBy: "Labour",
        notes: "",
      },
    ]);
  };

  const handleExtraWorkChange = (index, field, value) => {
    const updated = [...extraWork];
    updated[index][field] = value;
    setExtraWork(updated);
  };

  const deleteExtraWork = (index) => {
    setExtraWork((prev) => prev.filter((_, i) => i !== index));
  };

  // Total Calculation — qty from inspection; multiplier is category factor when qty is present
  const calculateTotal = (item) => {
    const cost = parseFloat(item.cost) || 0;
    const hasExplicitQty =
      (item?.qty != null && item.qty !== '') ||
      (item?.quantity != null && item.quantity !== '');
    if (hasExplicitQty) {
      const qty = Math.max(1, parseFloat(item.qty ?? item.quantity) || 1);
      const mult = parseFloat(item.multiplier) || 1;
      return cost * qty * mult;
    }
    return cost * (parseFloat(item.multiplier) || 1);
  };

  const estimateSubTotal = estimateItems.reduce((acc, item) => acc + calculateTotal(item), 0);
  const extraWorkSubTotal = extraWork.reduce((acc, item) => acc + calculateTotal(item), 0);
  const grandTotal = estimateSubTotal + extraWorkSubTotal;

  useEffect(() => {
    try {
      const estimateContext = localStorage.getItem("estimateContext");
      if (estimateContext) {
        const ctx = JSON.parse(estimateContext);
        setDiscount(ctx.discount || 0);
        setAdvancePayment(ctx.advancePayment || 0);
        setRoundOff(ctx.roundOff || 0);
      } else {
        // Fallback to old method
        setDiscount(parseFloat(localStorage.getItem("estimateDiscount")) || 0);
        setAdvancePayment(parseFloat(localStorage.getItem("estimateAdvancePayment")) || 0);
        setRoundOff(parseFloat(localStorage.getItem("estimateRoundOff")) || 0);
      }
    } catch (e) {
      console.error('Failed to load estimate context:', e);
    }
  }, []);
  
  const finalTotal = grandTotal - discount + roundOff;
  const balanceDue = finalTotal - advancePayment;

  useEffect(() => {
    try {
      const raw = localStorage.getItem('jobsContext');
      const parsed = raw ? JSON.parse(raw) || {} : {};
      let est = {};
      try {
        est = JSON.parse(localStorage.getItem('estimateContext') || '{}') || {};
      } catch {
        est = {};
      }
      if (raw || est.vehicleNo || est.partyName) {
        const uid = getJobUid(parsed) || getJobUid(est) || '';
        setJobCtx({
          ...parsed,
          vehicleNo: parsed.vehicleNo || est.vehicleNo || '',
          partyName: parsed.partyName || est.partyName || '',
          date: parsed.date || est.date || '',
          jobSheetDate: ctxJobSheetDate(parsed),
          assignedManager: normalizeAssignedManager(parsed) || normalizeAssignedManager(est.assignedManager),
          ...(uid ? { job_uid: uid, jobUid: uid } : {}),
        });
      }
    } catch {}
  }, []);

  return (
    <div className="space-y-6 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-xl font-bold">Job Sheet</h3>
        <DevJobUidChip jobUid={getJobUid(jobCtx)} recordId={currentJobId} label="js" />
      </div>

      {/* Context Header */}
      <div className="border rounded-lg p-3 shadow bg-gray-50">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-center">
          <div className="text-sm font-medium">Party Name: <span className="font-semibold">{jobCtx.partyName || '--'}</span></div>
          <div className="text-sm font-medium">Vehicle No: <span className="font-semibold">{jobCtx.vehicleNo || '--'}</span></div>
          <div className="text-sm font-medium flex items-center gap-2">
            Job Sheet Date:
            <input
              type="date"
              value={jobCtx.jobSheetDate || ''}
              onChange={(e) => handleJobSheetDateChange(e.target.value)}
              className="p-1 border rounded font-semibold"
            />
          </div>
          <div className="text-sm font-medium">Contact: <span className="font-semibold">{jobCtx.contactNo || '--'}</span></div>
          <div className="text-sm font-medium">
            Status: 
            <select
              value={jobStatus}
              onChange={(e) => setJobStatus(e.target.value)}
              className="ml-2 p-1 border rounded font-semibold"
            >
              <option value="pending-confirmation">Waiting for Approval</option>
              <option value="in-progress">Work in Progress</option>
              <option value="on-hold">Hold for Material</option>
              <option value="completed">Completed</option>
            </select>
          </div>
        </div>
        <AssignedManagerLine manager={jobCtx.assignedManager} className="mt-3" />
      </div>

      {/* Tasks from Inspection */}
      <div className="border rounded-lg p-4 shadow">
        <div className="flex justify-between items-center mb-2">
          <h4 className="font-semibold">Tasks from Inspection</h4>
        </div>

        <FitZoomPane>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border dark:border-gray-700">
            <thead className="bg-gray-50 dark:bg-gray-800 text-left">
              <tr>
                <th className="p-1 border dark:border-gray-700" style={{width: '30%'}}>Work</th>
                <th className="p-1 border dark:border-gray-700" style={{width: '10%'}}>Category</th>
                <th className="p-1 border dark:border-gray-700" style={{width: '10%'}}>Cost</th>
                <th className="p-1 border dark:border-gray-700" style={{width: '8%'}}>Qty</th>
                <th className="p-1 border dark:border-gray-700" style={{width: '10%'}}>Total</th>
                <th className="p-1 border dark:border-gray-700" style={{width: '10%'}}>Work Order <span className="text-red-500">*</span></th>
                <th className="p-1 border dark:border-gray-700" style={{width: '12%'}}>Assigned To <span className="text-red-500">*</span></th>
                <th className="p-1 border dark:border-gray-700" style={{width: '10%'}}>Actions</th>
              </tr>
            </thead>
            <tbody>

              {estimateItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-1 px-2 text-gray-500">
                    No items in Inspection.
                  </td>
                </tr>
              ) : (
                estimateItems.map((item, index) => (
                  <tr key={index} className="border-b dark:border-gray-700">
                    <td className="p-1">
                      <input
                        type="text"
                        value={item.item || ''}
                        onChange={(e) => handleEstimateChange(index, "item", e.target.value)}
                        className="w-full bg-transparent border-none outline-none focus:outline-none dark:text-white"
                        placeholder="Work description"
                      />
                    </td>
                    <td className="p-1">
                      <input
                        type="text"
                        value={item.category || ''}
                        onChange={(e) => handleEstimateChange(index, "category", e.target.value)}
                        list="categories-list-extra"
                        placeholder="Category"
                        className="w-full bg-transparent border-none outline-none focus:outline-none dark:text-white"
                      />
                    </td>
                    <td className="p-1">
                      <input
                        type="number"
                        value={item.cost}
                        onChange={(e) => handleEstimateChange(index, "cost", e.target.value)}
                        className="w-full bg-transparent border-none outline-none focus:outline-none dark:text-white"
                      />
                    </td>
                    <td className="p-1">
                      <input
                        type="number"
                        min="1"
                        value={item.qty ?? item.quantity ?? item.multiplier ?? 1}
                        onChange={(e) => {
                          const q = Math.max(1, parseInt(e.target.value, 10) || 1);
                          handleEstimateChange(index, "qty", q);
                        }}
                        className="w-full bg-transparent border-none outline-none focus:outline-none dark:text-white"
                      />
                    </td>
                    <td className="p-1">{calculateTotal(item).toFixed(2)}</td>
                    <td className="p-1">
                      <div className="flex gap-1">
                        <button
                          onClick={() => {
                            handleEstimateChange(index, "workOrder", 'Vendor');
                            handleEstimateChange(index, "assignedTo", '');
                          }}
                          className={`px-2 py-1 rounded text-xs font-semibold transition-all duration-150 ${
                            item.workOrder === 'Vendor'
                              ? 'bg-blue-600 text-white shadow-md scale-105'
                              : 'bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-800 hover:shadow-sm'
                          }`}
                        >
                          Vendor
                        </button>
                        <button
                          onClick={() => {
                            handleEstimateChange(index, "workOrder", 'Labour');
                            handleEstimateChange(index, "assignedTo", '');
                          }}
                          className={`px-2 py-1 rounded text-xs font-semibold transition-all duration-150 ${
                            item.workOrder === 'Labour'
                              ? 'bg-blue-600 text-white shadow-md scale-105'
                              : 'bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-800 hover:shadow-sm'
                          }`}
                        >
                          Labour
                        </button>
                      </div>
                    </td>
                    <td className="p-1">
                      {!item.workOrder ? (
                        <span className="text-gray-400 text-xs italic">Pick above first</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {item.workOrder === 'Vendor' && (item.assignedTo
                            ? vendors.filter(v => v.name === item.assignedTo).map(v => (
                              <button
                                key={v.id}
                                onClick={() => handleEstimateChange(index, "assignedTo", '')}
                                className="px-3 py-1.5 rounded text-xs font-semibold bg-blue-600 text-white shadow-md ring-2 ring-blue-400 hover:ring-blue-300 transition-all duration-150"
                              >
                                {v.name} ✕
                              </button>
                            ))
                            : vendors.map(v => (
                              <button
                                key={v.id}
                                onClick={() => handleEstimateChange(index, "assignedTo", v.name)}
                                className="px-2 py-1 rounded text-xs font-medium transition-all duration-150 bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-800 hover:shadow-md active:scale-95"
                              >
                                {v.name}
                              </button>
                            ))
                          )}
                          {item.workOrder === 'Labour' && (item.assignedTo
                            ? labourers.filter(l => l.name === item.assignedTo).map(l => (
                              <button
                                key={l.id}
                                onClick={() => handleEstimateChange(index, "assignedTo", '')}
                                className="px-3 py-1.5 rounded text-xs font-semibold bg-blue-600 text-white shadow-md ring-2 ring-blue-400 hover:ring-blue-300 transition-all duration-150"
                              >
                                {l.name} ✕
                              </button>
                            ))
                            : labourers.map(l => (
                              <button
                                key={l.id}
                                onClick={() => handleEstimateChange(index, "assignedTo", l.name)}
                                className="px-2 py-1 rounded text-xs font-medium transition-all duration-150 bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-800 hover:shadow-md active:scale-95"
                              >
                                {l.name}
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </td>
                    <td className="p-1">
                      <input
                        type="text"
                        value={item.notes || ''}
                        onChange={(e) =>
                          handleEstimateChange(index, "notes", e.target.value)
                        }
                        placeholder="Notes..."
                        className="w-full bg-transparent border-none outline-none focus:outline-none dark:text-white"
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          <div className="mt-3 text-right font-semibold">
            Subtotal (Inspection): ₹{estimateSubTotal.toFixed(2)}
          </div>
        </div>
        </FitZoomPane>
      </div>

      {/* Extra Work Section */}
      <div className="border rounded-lg p-4 shadow">
        <div className="flex justify-between items-center mb-2">
          <h4 className="font-semibold">Extra Work</h4>
          <div className="flex gap-2">
            <button
              onClick={addExtraWork}
              className="flex items-center gap-1 bg-gray-200 px-3 py-1 rounded hover:bg-gray-300"
            >
              ➕ Add Extra Work
            </button>
          </div>
        </div>

        <FitZoomPane>
        <div className="overflow-visible">
          <table className="w-full text-sm border">
            <thead className="bg-gray-100">
              <tr>
                <th className="p-1 border" style={{width: '30%'}}>Work</th>
                <th className="p-1 border" style={{width: '10%'}}>Category</th>
                <th className="p-1 border" style={{width: '10%'}}>Cost (₹)</th>
                <th className="p-1 border" style={{width: '8%'}}>Qty</th>
                <th className="p-1 border" style={{width: '10%'}}>Total (₹)</th>
                <th className="p-1 border" style={{width: '10%'}}>Work Order <span className="text-red-500">*</span></th>
                <th className="p-1 border" style={{width: '12%'}}>Assigned To <span className="text-red-500">*</span></th>
                <th className="p-1 border" style={{width: '10%'}}>Actions</th>
              </tr>
            </thead>
            <tbody className="relative">

              {extraWork.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-1 px-2 text-gray-500">
                    No extra work added.
                  </td>
                </tr>
              ) : (
                extraWork.map((item, index) => (
                  <tr key={index} className="border-b">
                    <td className="p-1 relative">
                      <ComboBox
                        value={item.item}
                        onChange={(value) =>
                          handleExtraWorkChange(index, "item", value)
                        }
                        onSelect={(suggestion) => {
                          if (suggestion) {
                            const sellingPrice = parseFloat(suggestion.selling_price) || 0;
                            const categoryName = suggestion.category_name || '';

                            handleExtraWorkChange(index, "item", suggestion.name);
                            handleExtraWorkChange(index, "category", categoryName);
                            handleExtraWorkChange(index, "cost", sellingPrice.toFixed(2));
                          }
                        }}
                        suggestions={inventoryItems}
                        placeholder="Select or type work item..."
                        displayKey="name"
                        className="w-full text-sm bg-transparent border-none outline-none focus:outline-none dark:text-white"
                      />
                    </td>
                    <td className="p-1">
                      <input
                        type="text"
                        value={item.category || ''}
                        onChange={(e) => handleExtraWorkChange(index, "category", e.target.value)}
                        list="categories-list-extra"
                        placeholder="Category"
                        className="w-full bg-transparent border-none outline-none focus:outline-none dark:text-white"
                      />
                    </td>
                    <td className="p-1">
                      <input
                        type="number"
                        value={item.cost}
                        onChange={(e) =>
                          handleExtraWorkChange(index, "cost", e.target.value)
                        }
                        className="w-full bg-transparent border-none outline-none focus:outline-none"
                      />
                    </td>
                    <td className="p-1">
                      <input
                        type="number"
                        min="1"
                        value={item.qty ?? item.quantity ?? item.multiplier ?? 1}
                        onChange={(e) => {
                          const q = Math.max(1, parseInt(e.target.value, 10) || 1);
                          handleExtraWorkChange(index, "qty", q);
                        }}
                        className="w-full bg-transparent border-none outline-none focus:outline-none"
                      />
                    </td>
                    <td className="p-1">{calculateTotal(item).toFixed(2)}</td>
                    <td className="p-1">
                      <div className="flex gap-1">
                        <button
                          onClick={() => {
                            handleExtraWorkChange(index, "workOrder", 'Vendor');
                            handleExtraWorkChange(index, "assignedTo", '');
                          }}
                          className={`px-2 py-1 rounded text-xs font-semibold transition-all duration-150 ${
                            item.workOrder === 'Vendor'
                              ? 'bg-blue-600 text-white shadow-md scale-105'
                              : 'bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-800 hover:shadow-sm'
                          }`}
                        >
                          Vendor
                        </button>
                        <button
                          onClick={() => {
                            handleExtraWorkChange(index, "workOrder", 'Labour');
                            handleExtraWorkChange(index, "assignedTo", '');
                          }}
                          className={`px-2 py-1 rounded text-xs font-semibold transition-all duration-150 ${
                            item.workOrder === 'Labour'
                              ? 'bg-blue-600 text-white shadow-md scale-105'
                              : 'bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-800 hover:shadow-sm'
                          }`}
                        >
                          Labour
                        </button>
                      </div>
                    </td>
                    <td className="p-1">
                      {!item.workOrder ? (
                        <span className="text-gray-400 text-xs italic">Pick above first</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {item.workOrder === 'Vendor' && (item.assignedTo
                            ? vendors.filter(v => v.name === item.assignedTo).map(v => (
                              <button
                                key={v.id}
                                onClick={() => handleExtraWorkChange(index, "assignedTo", '')}
                                className="px-3 py-1.5 rounded text-xs font-semibold bg-blue-600 text-white shadow-md ring-2 ring-blue-400 hover:ring-blue-300 transition-all duration-150"
                              >
                                {v.name} ✕
                              </button>
                            ))
                            : vendors.map(v => (
                              <button
                                key={v.id}
                                onClick={() => handleExtraWorkChange(index, "assignedTo", v.name)}
                                className="px-2 py-1 rounded text-xs font-medium transition-all duration-150 bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-800 hover:shadow-md active:scale-95"
                              >
                                {v.name}
                              </button>
                            ))
                          )}
                          {item.workOrder === 'Labour' && (item.assignedTo
                            ? labourers.filter(l => l.name === item.assignedTo).map(l => (
                              <button
                                key={l.id}
                                onClick={() => handleExtraWorkChange(index, "assignedTo", '')}
                                className="px-3 py-1.5 rounded text-xs font-semibold bg-blue-600 text-white shadow-md ring-2 ring-blue-400 hover:ring-blue-300 transition-all duration-150"
                              >
                                {l.name} ✕
                              </button>
                            ))
                            : labourers.map(l => (
                              <button
                                key={l.id}
                                onClick={() => handleExtraWorkChange(index, "assignedTo", l.name)}
                                className="px-2 py-1 rounded text-xs font-medium transition-all duration-150 bg-gray-200 dark:bg-gray-700 text-gray-800 dark:text-gray-300 hover:bg-blue-100 dark:hover:bg-blue-800 hover:shadow-md active:scale-95"
                              >
                                {l.name}
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </td>
                    <td className="p-1">
                      <button
                        onClick={() => deleteExtraWork(index)}
                        className="text-red-500 hover:text-red-700"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        </FitZoomPane>

        <div className="mt-3 text-right font-semibold">
          Subtotal (Extra Work): ₹{extraWorkSubTotal.toFixed(2)}
        </div>
      </div>

      {/* Totals */}
      <div className="text-right font-bold text-lg space-y-2">
        <div>Grand Total: ₹{grandTotal.toFixed(2)}</div>
        <div>Estimate Discount: ₹{discount.toFixed(2)}</div>
        <div>Round Off: ₹{roundOff.toFixed(2)}</div>
        <div className="text-xl border-t-2 pt-2">Final Total: ₹{finalTotal.toFixed(2)}</div>
        <div className="text-green-600">Advance Payment: ₹{advancePayment.toFixed(2)}</div>
        <div className="text-xl text-red-600 border-t-2 pt-2">Balance Due: ₹{balanceDue.toFixed(2)}</div>
      </div>

      {/* Save Job Sheet Button */}
      <div className="mt-6 flex justify-end gap-3 flex-wrap">
        <button
          type="button"
          onClick={() => {
            const hasLines =
              (estimateItems || []).some((it) => String(it?.item || it?.description || '').trim()) ||
              (extraWork || []).some((it) => String(it?.item || it?.description || '').trim());
            if (!hasLines && !(estimateItems || []).length && !(extraWork || []).length) {
              toast.error('Material Planning ke liye kam se kam ek Work / Extra Work line chahiye');
              return;
            }
            setIsMaterialPlanningOpen(true);
          }}
          className="bg-amber-600 hover:bg-amber-700 text-white px-6 py-3 rounded-lg font-semibold flex items-center gap-2 shadow-md transition-colors"
        >
          <ClipboardList className="w-5 h-5" />
          Material Planning
        </button>
        <button
          onClick={() => {
            const missing = findUnassignedRow();
            if (missing) {
              toast.error(missing);
              return;
            }
            setIsWorkOrderModalOpen(true);
          }}
          className="bg-green-600 hover:bg-green-700 text-white px-6 py-3 rounded-lg font-semibold flex items-center gap-2 shadow-md transition-colors"
        >
          <FileText className="w-5 h-5" />
          Work Order Generate
        </button>
        <button
          onClick={saveJobSheet}
          className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-lg font-semibold flex items-center gap-2 shadow-md transition-colors"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
          </svg>
          Save Job Sheet
        </button>
        <SendForApprovalButton
          buildPayload={() => ({
            request_type: 'job_sheet',
            vehicle_no: jobCtx.vehicleNo,
            party_name: jobCtx.partyName,
            amount: balanceDue,
            reference_type: 'jobsheets',
            reference_id: currentJobId || null,
            message: `Job Sheet approval.\nVehicle: ${jobCtx.vehicleNo || '—'}\nParty: ${jobCtx.partyName || '—'}\nBalance due: ₹${Number(balanceDue || 0).toFixed(2)}`,
          })}
        />
      </div>
      {/* Job Search Bar */}
      <div>
        <JobSearchBar
          onSearch={handleSearch}
          onReset={handleReset}
        />
      </div>

      <JobReportList
        records={filteredRecords}
        onEdit={handleEditRecord}
        onDelete={(id) => setDeleteConfirmId(id)}
        stepName="Job Sheet"
      />

      <ConfirmModal
        isOpen={!!deleteConfirmId}
        onClose={() => setDeleteConfirmId(null)}
        onConfirm={() => handleDeleteRecord(deleteConfirmId)}
        title="Delete Job Sheet"
        message="Are you sure you want to delete this job sheet record? This action cannot be undone."
      />

      <MaterialPlanningModal
        isOpen={isMaterialPlanningOpen}
        onClose={() => setIsMaterialPlanningOpen(false)}
        estimateItems={estimateItems}
        extraWork={extraWork}
        jobCtx={jobCtx}
        jobsheetId={currentJobId}
      />

      {/* Work Order Modal */}
      <Modal
        isOpen={isWorkOrderModalOpen}
        onClose={() => setIsWorkOrderModalOpen(false)}
        title="Work Order"
        size="xxl"
      >
        <div className="space-y-6">
          {(() => {
            // Combine inspection items and extra work
            const allItems = [...estimateItems, ...extraWork];
            
            // Group items by assignedTo person
            const groupedByPerson = {};
            
            allItems.forEach(item => {
              if (item.assignedTo && item.workOrder) {
                if (!groupedByPerson[item.assignedTo]) {
                  groupedByPerson[item.assignedTo] = {
                    workOrder: item.workOrder,
                    items: []
                  };
                }
                groupedByPerson[item.assignedTo].items.push(item);
              }
            });

            // If no items assigned
            if (Object.keys(groupedByPerson).length === 0) {
              return (
                <div className="text-center py-8 text-gray-500">
                  No work orders assigned yet. Please assign work to Labour or Vendor in the job sheet.
                </div>
              );
            }



            const handlePrintWorkOrders = () => {
              const input = document.getElementById('all-work-orders');
              if (!input) {
                toast.error('Work orders not found. Please try again.');
                return;
              }

              const success = openPrintPreview({
                elementId: 'all-work-orders',
                title: 'Work Orders',
                ...PRINT_PRESETS.jobSheet
              });

              if (!success) {
                toast.error('Failed to open print preview');
              }
            };

            const people = Object.entries(groupedByPerson).map(([personName, data], idx) => ({
              name: personName,
              workOrder: data.workOrder,
              idx,
              phone: findWorkerPhone(personName, data.workOrder, vendors, labourers),
            }));

            const handleSaveWorkOrdersToDb = async () => {
              try {
                toast.info('Saving work orders + ledgers…');
                // Persist assignments on jobsheet first so MySQL has Vendor/Labour lines
                let sheetId = currentJobId;
                const vehicleNo = jobCtx.vehicleNo || '';
                const date = jobCtx.date || new Date().toISOString().split('T')[0];
                const payload = buildJobSheetDbPayload({
                  vehicleNo,
                  partyName: jobCtx.partyName || '',
                  wheeler: jobCtx.wheeler || '',
                  contactNo: jobCtx.contactNo || jobCtx.phone || '',
                  date,
                  estimateItems,
                  extraWork,
                  estimateSubTotal,
                  extraWorkSubTotal,
                  discount,
                  finalTotal,
                  jobCtx,
                  jobStatus,
                  jobId: jobCtx.jobId || null,
                });
                const existingSheet = sheetId
                  ? await dbOperations.getById('jobsheets', sheetId).catch(() => null)
                  : null;
                // Unknown existing sheet → treat as pre-cutoff so its old ledger rows keep the old rules
                const newSheet = sheetId ? Boolean(existingSheet) && isNewJobSheet(existingSheet) : true;
                const ledgerDateOpts = newSheet
                  ? {
                      date: jobCtx.jobSheetDate || existingSheet?.jobsheet_date || localDateString(),
                      scopeToJobSheet: true,
                      previousDates: existingSheet?.jobsheet_date ? [existingSheet.jobsheet_date] : [],
                    }
                  : { date };
                if (sheetId) {
                  await dbOperations.update('jobsheets', sheetId, payload);
                } else {
                  const created = await dbOperations.insert('jobsheets', payload);
                  sheetId = created?.id || null;
                  if (sheetId) setCurrentJobId(sheetId);
                }

                const fresh = await loadVendorsAndLabourers();
                const ledger = await syncJobSheetLedgers({
                  estimateItems,
                  extraWork,
                  vendors: fresh.vendors?.length ? fresh.vendors : vendors,
                  labourers: fresh.labourers?.length ? fresh.labourers : labourers,
                  jobCtx,
                  jobsheetId: sheetId,
                  ...ledgerDateOpts,
                  vehicleNo,
                });

                const { workOrders } = await persistWorkOrdersFromJobSheet({
                  jobCtx,
                  estimateItems,
                  extraWork,
                  timelines: workOrderTimelines,
                  jobsheetId: sheetId,
                });
                broadcastDataChange('work_orders', 'created', { count: workOrders.length });
                broadcastDataChange('om_recent_jobs', 'created', { count: workOrders.length });
                toast.success(
                  `${workOrders.length} work order(s) saved` +
                    (ledger
                      ? ` · ledger: ${ledger.vendorCount} vendor, ${ledger.labourCount} labour`
                      : '')
                );
                if (ledger?.unmatched?.length) {
                  toast.error(`Ledger skipped: ${ledger.unmatched.slice(0, 3).join(', ')}`);
                }
              } catch (error) {
                console.error(error);
                toast.error(error.message || 'Failed to save work orders');
              }
            };

            // Display work orders grouped by person
            return (
              <>
                <div id="all-work-orders" className="bg-white" style={{fontSize: '16px'}}>
                  {Object.entries(groupedByPerson).map(([personName, data], personIdx) => (
                    <div key={personName} id={`work-order-${personIdx}`} className="work-order-section mb-6">
                      <div className="header mb-3 pb-2 border-b-2 border-black">
                        <div className="flex justify-between items-center">
                          <div>
                            <h3 className="font-bold text-gray-800 uppercase flex flex-wrap items-center gap-x-2" style={{fontSize: '24px'}}>
                              <span>
                                {personName}
                                {people[personIdx]?.phone ? (
                                  <>
                                    {', '}
                                    <a
                                      href={toWhatsAppLink(people[personIdx].phone)}
                                      onClick={(e) => handleWhatsAppLinkClick(e, people[personIdx].phone)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      style={{ color: '#2563eb', textDecoration: 'underline', fontWeight: 600 }}
                                    >
                                      {people[personIdx].phone}
                                    </a>
                                  </>
                                ) : null}
                              </span>
                              {!people[personIdx]?.phone && (
                                <span data-html2canvas-ignore="true" className="no-print normal-case text-xs font-medium text-red-500">
                                  No WhatsApp number
                                </span>
                              )}
                              <button
                                type="button"
                                data-html2canvas-ignore="true"
                                disabled={waBusy || !people[personIdx]?.phone}
                                onClick={() => askWorkOrderSend([people[personIdx]])}
                                title={people[personIdx]?.phone ? 'Send this work order on WhatsApp' : 'Vendor/Labour master mein phone add karein'}
                                className="no-print normal-case inline-flex items-center gap-1 rounded bg-[#25D366] px-2 py-1 text-xs font-semibold text-white hover:bg-[#128C7E] disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <WhatsAppIcon className="h-3.5 w-3.5" />
                                Send
                              </button>
                            </h3>
                            <p className="subtitle text-gray-600" style={{fontSize: '16px', marginTop: '4px'}}>
                              {data.workOrder} Work Order
                            </p>
                          </div>
                          <div className="info text-right">
                            <p className="text-gray-600" style={{fontSize: '16px'}}><strong>Vehicle:</strong> {jobCtx.vehicleNo || 'N/A'}</p>
                            {jobCtx.assignedManager && (
                              <p className="text-gray-600" style={{fontSize: '16px'}}>
                                <strong>Assigned Manager:</strong> {jobCtx.assignedManager.name || '--'} {jobCtx.assignedManager.phone ? `| Number: ${jobCtx.assignedManager.phone}` : ''}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      <table className="w-full border border-black border-collapse" style={{fontSize: '16px'}}>
                        <thead className="bg-gray-100">
                          <tr>
                            <th className="border border-black text-left" style={{width: '6%', padding: '6px 8px'}}>S.No</th>
                            <th className="border border-black text-left" style={{width: '40%', padding: '6px 8px'}}>Work Description</th>
                            <th className="border border-black text-left" style={{width: '12%', padding: '6px 8px'}}>Category</th>
                            <th className="border border-black text-center" style={{width: '8%', padding: '6px 8px'}}>Qty</th>
                            <th className="border border-black text-left" style={{width: '12%', padding: '6px 8px'}}>Extra Work</th>
                            <th className="border border-black text-left" style={{width: '15%', padding: '6px 8px'}}>Time Line</th>
                            <th className="border border-black text-center" style={{width: '7%', padding: '6px 8px'}}>होगा</th>
                          </tr>
                        </thead>
                        <tbody>
                          {toItemsArray(data.items).map((item, idx) => (
                            <tr key={idx}>
                              <td className="border border-black" style={{padding: '6px 8px', fontSize: '16px'}}>{idx + 1}</td>
                              <td className="border border-black" style={{padding: '6px 8px', fontSize: '16px'}}>{item.item || 'N/A'}</td>
                              <td className="border border-black" style={{padding: '6px 8px', fontSize: '16px'}}>{item.category || 'N/A'}</td>
                              <td className="border border-black text-center" style={{padding: '6px 8px', fontSize: '16px'}}>{item.qty ?? item.quantity ?? item.multiplier ?? 1}</td>
                              <td className="border border-black" style={{padding: '6px 8px', fontSize: '16px'}}>&nbsp;</td>
                              <td className="border border-black" style={{padding: '4px 6px', fontSize: '14px'}}>
                                {idx === 0 ? (
                                  <input
                                    type="text"
                                    value={workOrderTimelines[personName]?.deadline || ''}
                                    onChange={(e) => {
                                      setWorkOrderTimelines(prev => ({
                                        ...prev,
                                        [personName]: {
                                          ...prev[personName],
                                          deadline: e.target.value
                                        }
                                      }));
                                    }}
                                    placeholder="Enter deadline"
                                    className="w-full border-0 bg-transparent focus:outline-none focus:ring-1 focus:ring-blue-400 rounded px-2 py-1"
                                    style={{fontSize: '14px', minHeight: '24px'}}
                                  />
                                ) : (
                                  <span style={{fontSize: '14px'}}>{workOrderTimelines[personName]?.deadline || ''}</span>
                                )}
                              </td>
                              <td className="border border-black text-center" style={{padding: '4px 6px'}}>
                                {idx === 0 ? (
                                  <div className="flex items-center justify-center gap-3" style={{fontSize: '14px'}}>
                                    <label className="flex items-center gap-1 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={workOrderTimelines[personName]?.canComplete === true}
                                        onChange={(e) => {
                                          setWorkOrderTimelines(prev => ({
                                            ...prev,
                                            [personName]: {
                                              ...prev[personName],
                                              canComplete: e.target.checked ? true : false
                                            }
                                          }));
                                        }}
                                        className="w-4 h-4"
                                      />
                                      <span>Yes</span>
                                    </label>
                                    <label className="flex items-center gap-1 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={workOrderTimelines[personName]?.canComplete === false}
                                        onChange={(e) => {
                                          setWorkOrderTimelines(prev => ({
                                            ...prev,
                                            [personName]: {
                                              ...prev[personName],
                                              canComplete: e.target.checked ? false : undefined
                                            }
                                          }));
                                        }}
                                        className="w-4 h-4"
                                      />
                                      <span>No</span>
                                    </label>
                                  </div>
                                ) : (
                                  <span style={{fontSize: '14px'}}>
                                    {workOrderTimelines[personName]?.canComplete === true ? '✓ Yes' : 
                                     workOrderTimelines[personName]?.canComplete === false ? '✗ No' : ''}
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>

                {/* Print and Save PDF buttons */}
                <div className="mt-6 flex gap-3 justify-between border-t pt-4">
                  <button
                    onClick={() => setShowPrintPreview(!showPrintPreview)}
                    className="bg-purple-600 hover:bg-purple-700 text-white px-6 py-3 rounded-lg font-semibold flex items-center gap-2 shadow-md transition-colors"
                  >
                    <FileText className="w-5 h-5" />
                    {showPrintPreview ? 'Hide Preview' : 'Show Preview'}
                  </button>
                  <div className="flex gap-3">
                    <button
                      onClick={handlePrintWorkOrders}
                      className="bg-green-600 hover:bg-green-700 text-white px-6 py-3 rounded-lg font-semibold flex items-center gap-2 shadow-md transition-colors"
                    >
                      <Printer className="w-5 h-5" />
                      Print Work Orders
                    </button>
                    <button
                      onClick={handleSaveWorkOrdersToDb}
                      className="bg-emerald-700 hover:bg-emerald-800 text-white px-6 py-3 rounded-lg font-semibold flex items-center gap-2 shadow-md transition-colors"
                    >
                      <Save className="w-5 h-5" />
                      Save to Database
                    </button>
                    <button
                      onClick={() => handleSaveAllJpeg(people)}
                      disabled={waBusy}
                      className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-lg font-semibold flex items-center gap-2 shadow-md transition-colors disabled:opacity-60"
                    >
                      <Save className="w-5 h-5" />
                      Save JPEG
                    </button>
                    {!isMobileDevice() && (
                      <button
                        onClick={() => askWorkOrderSend(people)}
                        disabled={waBusy || !people.some((p) => p.phone)}
                        title={people.some((p) => p.phone) ? 'Send every work order on WhatsApp' : 'Vendor/Labour master mein phone add karein'}
                        className="bg-[#25D366] hover:bg-[#128C7E] text-white px-6 py-3 rounded-lg font-semibold flex items-center gap-2 shadow-md transition-colors disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <WhatsAppIcon className="w-5 h-5" />
                        Send All on WhatsApp
                      </button>
                    )}
                  </div>
                </div>

                {/* Print Preview Section */}
                {showPrintPreview && (
                  <div className="mt-6 border-2 border-gray-300 rounded-lg p-4 bg-gray-50">
                    <h4 className="text-lg font-semibold mb-3 text-gray-700">Print Preview:</h4>
                    <div className="bg-white shadow-lg p-6 rounded" style={{maxHeight: '600px', overflow: 'auto'}}>
                      <div dangerouslySetInnerHTML={{ __html: document.getElementById('all-work-orders')?.innerHTML || '<p>No preview available</p>' }} />
                    </div>
                  </div>
                )}
              </>
            );
          })()}
        </div>
      </Modal>

      <Modal
        isOpen={!!waSendQueue}
        onClose={() => setWaSendQueue(null)}
        title="Send Work Orders on WhatsApp"
        size="md"
      >
        {waSendQueue && (
          <div className="space-y-4 text-sm">
            <p>Confirm karne par extension in sabko apne aap WhatsApp par work order (JPEG) bhej dega:</p>
            <ul className="space-y-1 rounded-lg border border-gray-200 p-3 dark:border-gray-700">
              {waSendQueue.send.map((p) => (
                <li key={p.name} className="flex justify-between gap-3">
                  <span className="font-semibold">{p.name}</span>
                  <span className="text-gray-500">+91 {String(p.phone).replace(/\D/g, '').slice(-10)}</span>
                </li>
              ))}
            </ul>
            {waSendQueue.skipped.length > 0 && (
              <p className="text-red-600">
                Number nahi mila, skip honge: {waSendQueue.skipped.join(', ')}
              </p>
            )}
            <p className="text-xs text-gray-500">
              Bhejte waqt WhatsApp Web tab band na karein. Har work order mein lagbhag 10 second lagenge.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setWaSendQueue(null)}>Cancel</Button>
              <Button
                onClick={runWorkOrderSend}
                className="!bg-[#25D366] hover:!bg-[#128C7E] text-white"
              >
                Confirm &amp; Send ({waSendQueue.send.length})
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <datalist id="categories-list-extra">
        {categories.map((cat) => <option key={cat.id} value={cat.name} />)}
      </datalist>
    </div>
  );
};

export default JobSheetStep;
