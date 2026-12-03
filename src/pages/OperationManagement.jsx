import { useState, useRef, useMemo, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileBarChart2, X, Printer, CheckCircle2, User, Calendar } from 'lucide-react';
import TabbedPage from '@/components/TabbedPage';
import SendForApprovalButton from '@/components/approvals/SendForApprovalButton';
import WorkInProgressTab from './om/WorkInProgressTab';
import PendingConfirmationTab from './om/PendingConfirmationTab';
import ApproveNextStepTab from './om/ApproveNextStepTab';
import DealNotDoneTab from './om/DealNotDoneTab';
import HoldForMaterialTab from './om/HoldForMaterialTab';
import CompleteTab from './om/CompleteTab';
import { dbOperations } from '@/lib/db';
import { normalizeAssignedManager, getAssignedManagerFields, isDeletedJobRecord, lockedEstimateDay } from '@/utils/jobAssignment';
import { toast } from 'sonner';
import useCompanyStore from '@/store/companyStore';
import { html2canvasExport } from '@/utils/printHelpers';
import { getIsoWeekParts, newId } from '@/utils/omPeriod';
import { useAuthStore } from '@/store/authManagementStore';
import { usePageAccess } from '@/hooks/usePageAccess';
import { parseMoney, buildSettlementIndex, getChallanSettlementClear, pickSettled, revisionTime } from '@/utils/settledAmount';

const INCENTIVE_RATE = 0.01; // 1%
const RESERVE_ALL_MANAGERS = 15; // All Managers → first 15 vehicles (#1–15) = reserve
const RESERVE_SINGLE_MANAGER = 5; // Single manager → first 5 vehicles (#1–5) = reserve

const MONTHS = [
  { value: '01', label: 'January' },  { value: '02', label: 'February' },
  { value: '03', label: 'March' },    { value: '04', label: 'April' },
  { value: '05', label: 'May' },      { value: '06', label: 'June' },
  { value: '07', label: 'July' },     { value: '08', label: 'August' },
  { value: '09', label: 'September' },{ value: '10', label: 'October' },
  { value: '11', label: 'November' }, { value: '12', label: 'December' },
];

const fmtINR = (v) =>
  `₹${(Number(v) || 0).toLocaleString('en-IN', { minimumFractionDigits: 0 })}`;

const nowMM   = () => String(new Date().getMonth() + 1).padStart(2, '0');
const nowYYYY = () => String(new Date().getFullYear());

const normLookup = (v) => String(v || '').trim().toLowerCase();

/** Normalize plate for dedupe: "RJ 09 GD 5838" === "rj09gd5838". */
const normVehicle = (v) => String(v || '').replace(/[\s-]/g, '').toLowerCase();

const isGenericVehicle = (vn) => {
  if (!vn) return true;
  if (/^0+$/.test(vn)) return true; // 00000
  return [
    'newvehicle', 'new', 'container', 'na', 'n/a', 'newghoda', 'ghoda',
    'temp', 'temporary', 'tbd', 'unknown',
  ].includes(vn);
};

/** Incentive report date is locked to the Estimate date. Labour-bill document date is never used. */
const billDateOf = (r) =>
  String(r?.estimate_date || r?.estimateDate || '').slice(0, 10);

/**
 * Unique job identity = Estimation Date + Vehicle No.
 * Same plate on different dates = different jobs (no cross-month double from plate-only key).
 * Generic plates also include party so "new vehicle" rows stay distinct.
 */
const uniqueJobKey = (r) => {
  const d = billDateOf(r) || 'nodate';
  const vn = normVehicle(r.vehicle_no || r.vehicleNo);
  if (isGenericVehicle(vn)) {
    const party = normLookup(r.party_name || r.customer_name);
    return `${d}|gen:${vn}|${party || r.id || ''}`;
  }
  return `${d}|veh:${vn}`;
};

/** Link estimate ↔ jobsheet ↔ labour bill by plate (before date is finalized). */
const vehicleLinkKey = (r) => {
  const vn = normVehicle(r.vehicle_no || r.vehicleNo);
  if (isGenericVehicle(vn)) {
    const party = normLookup(r.party_name || r.customer_name);
    return `gen:${vn}|${party}`;
  }
  return `veh:${vn}`;
};

/** @deprecated alias — all dedupe uses uniqueJobKey (date+vehicle) */
const vehicleDedupeKey = (r) => uniqueJobKey(r);

const getChallanSettlementState = (r) => getChallanSettlementClear(r);

const normChallanNo = (v) => String(v || '').trim().toLowerCase();

const resolveOmStatus = (source, fallback = 'pending-confirmation') => {
  const raw = String(source?.status || source?._omStatus || fallback || '').toLowerCase().trim();
  if (!raw) return fallback;
  if (raw === 'complete') return 'completed';
  if (raw === 'open') return 'in-progress';
  return raw;
};

// DB status → display label
const STATUS_LABELS = {
  'completed':            'Completed',
  'complete':             'Completed',
  'in-progress':          'Work in Progress',
  'on-hold':              'Hold for Material',
  'pending-confirmation': 'Waiting for Approval',
  'waiting':              'Waiting for Approval',
  'issued':               'Issued',
  'deal-not-done':        'Parking Status',
};
const STATUS_COLORS = {
  'completed':            { bg: '#d1fae5', color: '#065f46' },
  'complete':             { bg: '#d1fae5', color: '#065f46' },
  'in-progress':          { bg: '#dbeafe', color: '#1e40af' },
  'on-hold':              { bg: '#fed7aa', color: '#9a3412' },
  'pending-confirmation': { bg: '#fef9c3', color: '#854d0e' },
  'waiting':              { bg: '#fef9c3', color: '#854d0e' },
  'issued':               { bg: '#ede9fe', color: '#5b21b6' },
  'deal-not-done':        { bg: '#fee2e2', color: '#991b1b' },
};

/** Job stage for incentive: waiting | pending | completed */
const getJobStage = (r) => {
  const raw = String(r._omStatus || r.status || '').toLowerCase().trim();
  if (
    raw === 'pending-confirmation' ||
    raw === 'pending_confirmation' ||
    raw === 'waiting' ||
    raw.includes('waiting') ||
    raw.includes('approval')
  ) {
    return 'waiting';
  }
  if (raw === 'completed' || raw === 'complete') {
    return 'completed';
  }
  if (
    raw === 'in-progress' ||
    raw === 'in_progress' ||
    raw === 'on-hold' ||
    raw === 'on_hold' ||
    raw === 'hold' ||
    raw === 'issued' ||
    raw.includes('progress') ||
    raw.includes('pending')
  ) {
    return 'pending';
  }
  if (r._source === 'Challan') return 'completed';
  return 'pending';
};

/** Prefer labour bill (clear) > jobsheet WIP > waiting estimate when same date+vehicle. */
const rowRank = (r) => {
  const stage = getJobStage(r);
  const stageScore = stage === 'completed' ? 3 : stage === 'pending' ? 2 : stage === 'waiting' ? 1 : 0;
  const srcScore = r._source === 'Challan' ? 3 : r._source === 'JobSheet' ? 2 : 1;
  const settled = parseMoney(r.final_settled_amount ?? r.finalSettledAmount);
  const paid = parseMoney(r.payment_received ?? r.paymentReceived);
  const clearBonus = getChallanSettlementClear(r).clear ? 1e8 : 0;
  return stageScore * 1e9 + srcScore * 1e6 + clearBonus + settled * 100 + paid;
};

const fmtEstimateDate = (raw) => {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw).slice(0, 10);
  return d.toLocaleDateString('en-GB');
};

const pickManager = (...sources) => {
  for (const s of sources) {
    const m = normalizeAssignedManager(s);
    if (m?.name) return m;
  }
  return null;
};

const normalizeIncentiveRow = (r, { source, om, estimateDate, challanDate = null }) => {
  const d = String(estimateDate || '').slice(0, 10) || null;
  const mgr = pickManager(r);
  return {
    ...r,
    _source: source,
    _omStatus: om,
    status: om,
    party_name: r.party_name || r.customer_name || '',
    vehicle_no: r.vehicle_no || r.vehicleNo || '',
    challan_no: r.challan_no || r.challanNo || '',
    challan_date: challanDate,
    estimate_date: d,
    date: d,
    ...getAssignedManagerFields(mgr || {
      id: r.assignedManagerId,
      name: r.assignedManagerName,
      phone: r.assignedManagerPhone,
    }),
  };
};

const dedupeRows = (list) => {
  const byKey = new Map();
  (list || []).forEach((r) => {
    const key = uniqueJobKey(r);
    const prev = byKey.get(key);
    if (!prev || rowRank(r) > rowRank(prev)) byKey.set(key, r);
  });
  return Array.from(byKey.values());
};

const day10 = (value) => String(value || '').slice(0, 10);
const monthOf = (value) => day10(value).slice(0, 7);
const plateKey = (value) => String(value || '').replace(/[\s-]/g, '').toLowerCase();

const customerVehiclePlates = (customer) => {
  const list = Array.isArray(customer?.vehicles) ? customer.vehicles : [];
  return list
    .map((entry) => {
      if (typeof entry === 'string') return plateKey(entry);
      return plateKey(entry?.vehicle_no || entry?.vehicleNo || entry?.number || '');
    })
    .filter(Boolean);
};

const billEstimateDay = (bill) => day10(bill?.estimate_date || bill?.estimateDate);
const billBalance = (bill) => parseMoney(bill?.balance_due ?? bill?.due_amount);

const managerMatches = (record, managerFilter) => {
  if (!managerFilter) return true;
  return normalizeAssignedManager(record)?.name === managerFilter;
};

const findBillForReceipt = (bills, receipt) => {
  const cn = normChallanNo(receipt?.challan_no);
  if (cn) {
    const byNo = (bills || []).find((bill) => normChallanNo(bill.challan_no || bill.challanNo) === cn);
    if (byNo) return byNo;
  }
  const vehicle = plateKey(receipt?.vehicle_no);
  if (!vehicle) return null;
  const party = normLookup(receipt?.received_from || receipt?.party_name || receipt?.customer_name);
  const challanDate = day10(receipt?.challan_date);
  return (bills || []).find((bill) => {
    if (plateKey(bill.vehicle_no || bill.vehicleNo) !== vehicle) return false;
    const billParty = normLookup(bill.party_name || bill.customer_name);
    if (party && billParty && party !== billParty) return false;
    if (challanDate && day10(bill.date) && day10(bill.date) !== challanDate) return false;
    return true;
  }) || null;
};

/** Earlier-month jobs whose payment, completion, or delivery happened in the selected month. */
const buildUpdateRows = ({ bills, receipts, month, year, managerFilter }) => {
  const selected = `${year}-${month}`;
  const earlier = (estimateDate) => {
    const key = monthOf(estimateDate);
    return Boolean(key) && key < selected;
  };
  const inSelected = (value) => monthOf(value) === selected;
  const out = [];
  const seen = new Set();
  const push = (row) => {
    if (!row.key || seen.has(row.key)) return;
    seen.add(row.key);
    out.push(row);
  };

  (receipts || []).forEach((receipt) => {
    const eventDate = day10(receipt.receipt_date || receipt.date);
    if (!inSelected(eventDate)) return;
    const bill = findBillForReceipt(bills, receipt);
    if (!bill) return;
    const estimateDate = billEstimateDay(bill);
    if (!earlier(estimateDate) || !managerMatches(bill, managerFilter)) return;
    push({
      key: `payment:${receipt.id || receipt.receipt_no}`,
      changeType: 'Payment received',
      eventDate,
      estimateDate,
      vehicle_no: bill.vehicle_no || receipt.vehicle_no || '',
      party_name: bill.party_name || bill.customer_name || receipt.received_from || '',
      amount: parseMoney(receipt.amount),
      balance_due: billBalance(bill),
      challan_no: bill.challan_no || bill.challanNo || receipt.challan_no || '',
      receipt_no: receipt.receipt_no || '',
      source_id: receipt.id || '',
      assignedManagerName: normalizeAssignedManager(bill)?.name || '',
    });
  });

  (bills || []).forEach((bill) => {
    const estimateDate = billEstimateDay(bill);
    if (!earlier(estimateDate) || !managerMatches(bill, managerFilter)) return;
    const completeDate = day10(bill.date);
    if (inSelected(completeDate)) {
      push({
        key: `complete:${bill.id}`,
        changeType: 'Completed',
        eventDate: completeDate,
        estimateDate,
        vehicle_no: bill.vehicle_no || '',
        party_name: bill.party_name || bill.customer_name || '',
        amount: parseMoney(bill.final_settled_amount ?? bill.finalSettledAmount),
        balance_due: billBalance(bill),
        challan_no: bill.challan_no || bill.challanNo || '',
        receipt_no: '',
        source_id: bill.id || '',
        assignedManagerName: normalizeAssignedManager(bill)?.name || '',
      });
    }
    const delivered = day10(bill.delivery_date);
    if (inSelected(delivered)) {
      push({
        key: `delivered:${bill.id}`,
        changeType: 'Delivered',
        eventDate: delivered,
        estimateDate,
        vehicle_no: bill.vehicle_no || '',
        party_name: bill.party_name || bill.customer_name || '',
        amount: null,
        balance_due: billBalance(bill),
        challan_no: bill.challan_no || bill.challanNo || '',
        receipt_no: '',
        source_id: bill.id || '',
        assignedManagerName: normalizeAssignedManager(bill)?.name || '',
      });
    }
  });

  out.sort((a, b) => {
    if (a.eventDate !== b.eventDate) return String(a.eventDate).localeCompare(String(b.eventDate));
    return String(a.vehicle_no).localeCompare(String(b.vehicle_no));
  });
  return out;
};

const partyPhone = (customers, party, vehicles, fallbacks) => {
  const plates = new Set((vehicles || []).map(plateKey).filter(Boolean));
  const byVehicle = (customers || []).find((customer) =>
    customerVehiclePlates(customer).some((plate) => plates.has(plate))
  );
  if (byVehicle?.phone) return String(byVehicle.phone);
  const name = String(party || '').trim().toLowerCase();
  const byName = (customers || []).find((customer) => String(customer.name || '').trim().toLowerCase() === name);
  if (byName?.phone) return String(byName.phone);
  return (fallbacks || []).map((phone) => String(phone || '').trim()).find(Boolean) || '';
};

/** One row per party: outstanding labour-bill balance on manager-assigned vehicles. */
const buildPartyDueRows = ({ bills, customers, managerFilter }) => {
  const groups = new Map();
  (bills || []).forEach((bill) => {
    const manager = normalizeAssignedManager(bill);
    if (!manager?.name || !managerMatches(bill, managerFilter)) return;
    const due = billBalance(bill);
    if (!(due > 0.009)) return;
    const party = String(bill.party_name || bill.customer_name || '').trim();
    if (!party) return;
    const key = party.toLowerCase();
    const group = groups.get(key) || {
      party_name: party,
      due_amount: 0,
      vehicles: [],
      phones: [],
      assignedManagerName: managerFilter || '',
    };
    group.due_amount += due;
    if (bill.vehicle_no) group.vehicles.push(bill.vehicle_no);
    const phone = bill.phone || bill.contact_no || bill.customer_phone;
    if (phone) group.phones.push(phone);
    groups.set(key, group);
  });
  return Array.from(groups.values())
    .map((group) => ({
      party_name: group.party_name,
      phone: partyPhone(customers, group.party_name, group.vehicles, group.phones),
      due_amount: group.due_amount,
      vehicle_count: new Set(group.vehicles.map(plateKey).filter(Boolean)).size,
      assignedManagerName: group.assignedManagerName,
    }))
    .sort((a, b) => a.party_name.localeCompare(b.party_name));
};

// ─── Incentive Report Modal ────────────────────────────────────────────────────
const IncentiveReportModal = ({ onClose, company }) => {
  const [month, setMonth]           = useState(nowMM());
  const [year, setYear]             = useState(nowYYYY());
  const [managerFilter, setManagerFilter] = useState('');
  const [allData, setAllData]       = useState([]);   // raw fetched rows
  const [sourceBills, setSourceBills] = useState([]);
  const [sourceReceipts, setSourceReceipts] = useState([]);
  const [sourceCustomers, setSourceCustomers] = useState([]);
  const [loading, setLoading]       = useState(false);
  const [saving, setSaving]         = useState(false);
  const reportRef = useRef(null);
  const years = Array.from({ length: 5 }, (_, i) => String(new Date().getFullYear() - i));

  // Amount only from labour-bill Final Settled Amount (never estimate total fallback).
  const getAmt = (r) => {
    if (r._source !== 'Challan') return 0;
    return parseMoney(r.final_settled_amount ?? r.finalSettledAmount);
  };

  // Auto-generate on open with current month
  useEffect(() => { fetchData(); }, []);

  // Labour bills + WIP jobsheets + Waiting estimates.
  // Identity = Estimation Date + Vehicle (prevents same gadi doubling across months).
  const fetchData = async () => {
    setLoading(true);
    try {
      const [challans, cashReceipts, estimates, jobsheets, workOrders, customers] = await Promise.all([
        dbOperations.getAll('sell_challans'),
        dbOperations.getAll('cash_receipts'),
        dbOperations.getAll('estimates').catch(() => []),
        dbOperations.getAll('jobsheets').catch(() => []),
        dbOperations.getAll('work_orders').catch(() => []),
        dbOperations.getAll('customers').catch(() => []),
      ]);

      const liveChallans = (challans || []).filter((row) => !isDeletedJobRecord(row));
      const liveEstimates = (estimates || []).filter((row) => !isDeletedJobRecord(row));
      const liveSheets = (jobsheets || []).filter((row) => !isDeletedJobRecord(row));
      const settlementIndex = buildSettlementIndex(cashReceipts || [], liveChallans);

      const enrichChallan = (r) => {
        const cn = normChallanNo(r.challan_no || r.challanNo);
        const hit = (cn && settlementIndex.byChallan[cn]) || null;
        if (!hit) return r;
        const ownSettled = parseMoney(r.final_settled_amount ?? r.finalSettledAmount);
        const ownPaid = parseMoney(r.payment_received ?? r.paymentReceived);
        const settled = pickSettled(ownSettled, revisionTime(r), hit.settled || 0, hit.settledAt || 0);
        const paid = Math.max(ownPaid, hit.paid || 0);
        let due = r.due_amount ?? r.balance_due ?? null;
        if (hit.due != null) {
          due = due == null ? hit.due : Math.min(parseMoney(due), hit.due);
        }
        if (due == null && settled > 0.009) due = Math.max(0, settled - paid);
        return {
          ...r,
          final_settled_amount: settled > 0.009 ? settled : (r.final_settled_amount ?? null),
          payment_received: paid,
          due_amount: due == null ? r.due_amount : due,
          balance_due: due == null ? r.balance_due : due,
          _settlementFromChallan: true,
        };
      };

      const day10 = (value) => String(value || '').slice(0, 10);
      const estDay = (est) => day10(est?.date || est?.estimate_date || est?.estimateDate);
      const estimatesByLink = new Map();
      liveEstimates.forEach((est) => {
        if (!estDay(est)) return;
        const link = vehicleLinkKey(est);
        if (!estimatesByLink.has(link)) estimatesByLink.set(link, []);
        estimatesByLink.get(link).push(est);
      });
      const dateLocks = [];
      const sheetDateLocks = [];

      // Index labour bills / jobsheets by plate; match prefer same Estimation Date.
      const challansByLink = new Map(); // link -> [challan...]
      const usedChallanIds = new Set();
      liveChallans.forEach((raw) => {
        const r = enrichChallan(raw);
        const ranked = {
          ...r,
          _source: 'Challan',
          _omStatus: 'completed',
          status: 'completed',
          party_name: r.party_name || r.customer_name || '',
        };
        const k = vehicleLinkKey(ranked);
        if (!challansByLink.has(k)) challansByLink.set(k, []);
        challansByLink.get(k).push(ranked);
      });

      const challanEstimateDay = (c) => day10(c.estimate_date || c.estimateDate);

      const takeBestChallan = (link, estDate) => {
        const list = (challansByLink.get(link) || []).filter((c) => !usedChallanIds.has(String(c.id)));
        if (!list.length || !estDate) return null;
        const exact = list.filter((c) => challanEstimateDay(c) === estDate);
        let pool = exact;
        if (!pool.length) {
          const liveDays = new Set((estimatesByLink.get(link) || []).map(estDay));
          const stale = list.filter((c) => {
            const cd = challanEstimateDay(c);
            return !cd || !liveDays.has(cd);
          });
          const siblings = estimatesByLink.get(link) || [];
          const withoutExact = siblings.filter((est) => {
            const d = estDay(est);
            return d && !(challansByLink.get(link) || []).some(
              (c) => challanEstimateDay(c) === d && !usedChallanIds.has(String(c.id))
            );
          });
          const unambiguous =
            stale.length === 1 &&
            (siblings.length === 1 ||
              (withoutExact.length === 1 && estDay(withoutExact[0]) === estDate));
          if (unambiguous) pool = stale;
        }
        if (!pool.length) return null;
        pool.sort((a, b) => rowRank(b) - rowRank(a));
        const pick = pool[0];
        if (pick?.id != null) usedChallanIds.add(String(pick.id));
        return pick;
      };

      const jsPriority = { completed: 3, 'in-progress': 2, open: 2, 'on-hold': 1 };
      const sheetsByLink = new Map();
      const usedSheetIds = new Set();
      const completedSheetIds = new Set(
        liveSheets
          .filter((j) => String(j.status || '').toLowerCase() === 'completed')
          .map((j) => String(j.id))
      );
      const allSheets = [
        ...liveSheets,
        ...((workOrders || [])
          .filter((w) => {
            if (isDeletedJobRecord(w)) return false;
            if (w.om_visible === 0 || w.om_visible === false || w.om_visible === '0') return false;
            const jsId = w.jobsheet_id || w.jobsheetId;
            if (jsId && completedSheetIds.has(String(jsId))) return false;
            return w.status === 'open' || w.status === 'in-progress' || !w.status;
          })
          .map((w) => ({
            ...w,
            party_name: w.party_name || w.customer_name || '',
            status: w.status === 'open' || !w.status ? 'in-progress' : w.status,
          }))),
      ];
      allSheets.forEach((r) => {
        const k = vehicleLinkKey(r);
        if (!sheetsByLink.has(k)) sheetsByLink.set(k, []);
        sheetsByLink.get(k).push(r);
      });

      const sheetEstimateDay = (s) => day10(s.estimate_date || s.estimateDate || s.date);
      const isWorkOrder = (s) => s?.work_order_type != null || s?.assignee_type != null;

      const takeBestSheet = (link, estDate) => {
        const list = (sheetsByLink.get(link) || []).filter((s) => !usedSheetIds.has(String(s.id)));
        if (!list.length || !estDate) return null;
        const exact = list.filter((s) => sheetEstimateDay(s) === estDate);
        let pool = exact;
        if (!pool.length) {
          const liveDays = new Set((estimatesByLink.get(link) || []).map(estDay));
          const stale = list.filter((s) => {
            const sd = sheetEstimateDay(s);
            return !sd || !liveDays.has(sd);
          });
          const siblings = estimatesByLink.get(link) || [];
          const withoutExact = siblings.filter((est) => {
            const d = estDay(est);
            return d && !(sheetsByLink.get(link) || []).some(
              (s) => sheetEstimateDay(s) === d && !usedSheetIds.has(String(s.id))
            );
          });
          const unambiguous =
            stale.length === 1 &&
            (siblings.length === 1 ||
              (withoutExact.length === 1 && estDay(withoutExact[0]) === estDate));
          if (unambiguous) pool = stale;
        }
        if (!pool.length) return null;
        pool.sort(
          (a, b) => (jsPriority[b.status] || 0) - (jsPriority[a.status] || 0)
        );
        const pick = pool[0];
        if (pick?.id != null) usedSheetIds.add(String(pick.id));
        return pick;
      };

      const rows = [];
      const coveredJobKeys = new Set(); // date|vehicle keys already emitted

      // 1) Estimates → Waiting / WIP / Completed(labour bill)
      liveEstimates.forEach((est) => {
        const link = vehicleLinkKey(est);
        const estDate =
          String(est.date || est.estimate_date || est.estimateDate || '').slice(0, 10) || null;
        if (!estDate) return;

        const ch = takeBestChallan(link, estDate);
        if (ch) {
          // Report date stays on the live estimate date, even after that date is edited.
          const estimateDate = estDate;
          if (ch.id != null && challanEstimateDay(ch) !== estimateDate) {
            dateLocks.push({ id: ch.id, estimate_date: estimateDate });
          }
          const jobKey = uniqueJobKey({
            estimate_date: estimateDate,
            vehicle_no: ch.vehicle_no || est.vehicle_no,
            party_name: ch.party_name || est.party_name,
          });
          if (coveredJobKeys.has(jobKey)) return;
          coveredJobKeys.add(jobKey);
          // Prefer estimate manager — stale challan manager (e.g. wrong Akram tag) must not win
          const mgr = pickManager(est, ch);
          rows.push(
            normalizeIncentiveRow(
              {
                ...est,
                ...ch,
                id: ch.id || est.id,
                party_name: ch.party_name || ch.customer_name || est.party_name || '',
                vehicle_no: ch.vehicle_no || est.vehicle_no || '',
                final_settled_amount: ch.final_settled_amount ?? ch.finalSettledAmount ?? null,
                payment_received: ch.payment_received ?? ch.paymentReceived ?? null,
                due_amount: ch.due_amount ?? ch.balance_due ?? null,
                balance_due: ch.balance_due ?? ch.due_amount ?? null,
                challan_no: ch.challan_no || ch.challanNo || '',
                payment_receipt_updates: ch.payment_receipt_updates,
                ...getAssignedManagerFields(mgr),
              },
              {
                source: 'Challan',
                om: 'completed',
                estimateDate,
                challanDate: String(ch.date || '').slice(0, 10) || null,
              }
            )
          );
          return;
        }

        const js = takeBestSheet(link, estDate);
        if (js) {
          if (js.id != null && !isWorkOrder(js) && sheetEstimateDay(js) !== estDate) {
            sheetDateLocks.push({ id: js.id, date: estDate });
          }
          const jobKey = uniqueJobKey({
            estimate_date: estDate,
            vehicle_no: js.vehicle_no || est.vehicle_no,
            party_name: js.party_name || est.party_name,
          });
          if (coveredJobKeys.has(jobKey)) return;
          coveredJobKeys.add(jobKey);
          const mgr = pickManager(js, est);
          const om = resolveOmStatus(js, 'in-progress');
          rows.push(
            normalizeIncentiveRow(
              {
                ...est,
                ...js,
                id: js.id || est.id,
                party_name: js.party_name || js.customer_name || est.party_name || '',
                vehicle_no: js.vehicle_no || est.vehicle_no || '',
                final_settled_amount: null,
                ...getAssignedManagerFields(mgr),
              },
              { source: 'JobSheet', om, estimateDate: estDate }
            )
          );
          return;
        }

        const jobKey = uniqueJobKey({
          estimate_date: estDate,
          vehicle_no: est.vehicle_no,
          party_name: est.party_name || est.customer_name,
        });
        if (coveredJobKeys.has(jobKey)) return;
        coveredJobKeys.add(jobKey);
        const om = resolveOmStatus(est, 'pending-confirmation');
        rows.push(
          normalizeIncentiveRow(
            { ...est, final_settled_amount: null },
            { source: 'Estimate', om, estimateDate: estDate }
          )
        );
      });

      // 2) Orphan WIP jobsheets / work orders (no estimate consumed)
      allSheets.forEach((js) => {
        if (js?.id != null && usedSheetIds.has(String(js.id))) return;
        let estDate =
          lockedEstimateDay(liveEstimates, js, { recordDateIsEstimate: !isWorkOrder(js) }) || null;
        if (!estDate && isWorkOrder(js)) estDate = day10(js.date) || null;
        if (!estDate) return;
        const om = resolveOmStatus(js, 'in-progress');
        if (om === 'completed' || om === 'complete') return;
        const jobKey = uniqueJobKey({
          estimate_date: estDate,
          vehicle_no: js.vehicle_no,
          party_name: js.party_name || js.customer_name,
        });
        if (coveredJobKeys.has(jobKey)) return;
        coveredJobKeys.add(jobKey);
        if (js?.id != null) usedSheetIds.add(String(js.id));
        rows.push(
          normalizeIncentiveRow(
            { ...js, final_settled_amount: null },
            { source: 'JobSheet', om, estimateDate: estDate }
          )
        );
      });

      // 3) Orphan labour bills (not linked to an estimate)
      liveChallans.forEach((raw) => {
        const ch = enrichChallan(raw);
        if (ch?.id != null && usedChallanIds.has(String(ch.id))) return;
        const estimateDate = lockedEstimateDay(liveEstimates, ch) || null;
        if (!estimateDate) return;
        const jobKey = uniqueJobKey({
          estimate_date: estimateDate,
          vehicle_no: ch.vehicle_no,
          party_name: ch.party_name || ch.customer_name,
        });
        if (coveredJobKeys.has(jobKey)) return;
        coveredJobKeys.add(jobKey);
        if (ch?.id != null) usedChallanIds.add(String(ch.id));
        rows.push(
          normalizeIncentiveRow(ch, {
            source: 'Challan',
            om: 'completed',
            estimateDate,
            challanDate: String(ch.date || '').slice(0, 10) || null,
          })
        );
      });

      // Final safety dedupe by date+vehicle
      setAllData(dedupeRows(rows));
      setSourceBills(liveChallans.map((raw) => enrichChallan(raw)));
      setSourceReceipts(cashReceipts || []);
      setSourceCustomers(customers || []);

      // Keep stored estimate dates equal to the live estimate date. Labour-bill document date is not rewritten.
      const seenChallan = new Set();
      const challanWrites = dateLocks.filter((row) => {
        const key = String(row.id);
        if (seenChallan.has(key)) return false;
        seenChallan.add(key);
        return true;
      });
      const seenSheet = new Set();
      const sheetWrites = sheetDateLocks.filter((row) => {
        const key = String(row.id);
        if (seenSheet.has(key)) return false;
        seenSheet.add(key);
        return true;
      });
      if (challanWrites.length || sheetWrites.length) {
        Promise.all([
          ...challanWrites.map((row) =>
            dbOperations.update('sell_challans', row.id, { estimate_date: row.estimate_date })
              .catch((error) => console.warn('Labour bill estimate date lock failed', error))
          ),
          ...sheetWrites.map((row) =>
            dbOperations.update('jobsheets', row.id, { date: row.date })
              .catch((error) => console.warn('Jobsheet estimate date lock failed', error))
          ),
        ]).catch((error) => console.warn('Estimate date lock failed', error));
      }
    } catch (e) {
      console.error(e);
      toast.error('Failed to load report data');
    } finally {
      setLoading(false);
    }
  };

  // Month/year on Estimation Date; one row per date+vehicle.
  const periodData = useMemo(() => {
    const inPeriod = (allData || []).filter((r) => {
      const d = billDateOf(r);
      return d.slice(0, 4) === year && d.slice(5, 7) === month;
    });
    return dedupeRows(inPeriod);
  }, [allData, month, year]);

  const managerOptions = useMemo(() => {
    const names = new Set();
    periodData.forEach((r) => {
      const n = normalizeAssignedManager(r)?.name;
      if (n) names.add(n);
    });
    allData.forEach((r) => {
      const n = normalizeAssignedManager(r)?.name;
      if (n) names.add(n);
    });
    return Array.from(names).sort();
  }, [allData, periodData]);

  // Reserve by display # after estimation-date sort.
  // Amount + 1% only when labour bill completed AND settlement balance is ₹0.
  // WIP / Waiting always show as Due (no amount).
  const rows = useMemo(() => {
    const filtered = managerFilter
      ? periodData.filter((r) => normalizeAssignedManager(r)?.name === managerFilter)
      : periodData;

    // Re-dedupe after manager filter (same plate shouldn't appear twice)
    const unique = dedupeRows(filtered);

    const list = [...unique].sort((a, b) => {
      const da = billDateOf(a);
      const db = billDateOf(b);
      if (da !== db) return da.localeCompare(db);
      const pa = normLookup(a.party_name || a.customer_name);
      const pb = normLookup(b.party_name || b.customer_name);
      if (pa !== pb) return pa.localeCompare(pb);
      return uniqueJobKey(a).localeCompare(uniqueJobKey(b));
    });

    const reserveLimit = managerFilter ? RESERVE_SINGLE_MANAGER : RESERVE_ALL_MANAGERS;

    return list.map((r, i) => {
      const stage = getJobStage(r);
      const settlement = getChallanSettlementState(r);
      const isReserve = i < reserveLimit;
      const displayNo = i + 1;
      const isCompleted = stage === 'completed';

      let incentiveStatus = 'due';
      if (isReserve) incentiveStatus = 'reserve';
      else if (isCompleted && settlement.clear) incentiveStatus = 'clear';
      else incentiveStatus = 'due';

      const incentiveEligible = incentiveStatus === 'clear';

      return {
        ...r,
        _displayNo: displayNo,
        _rowKey: `${uniqueJobKey(r)}::${displayNo}`,
        _jobStage: stage,
        _balanceDue: settlement.balanceDue,
        _incentiveStatus: incentiveStatus,
        _isReserve: isReserve,
        _incentiveEligible: incentiveEligible,
        // Never show amount for WIP / waiting / reserve / unpaid
        _showAmount: incentiveEligible,
      };
    });
  }, [periodData, managerFilter]);

  const updateRows = useMemo(
    () => buildUpdateRows({ bills: sourceBills, receipts: sourceReceipts, month, year, managerFilter }),
    [sourceBills, sourceReceipts, month, year, managerFilter]
  );
  const partyDueRows = useMemo(
    () => buildPartyDueRows({ bills: sourceBills, customers: sourceCustomers, managerFilter }),
    [sourceBills, sourceCustomers, managerFilter]
  );
  const partyDueTotal = partyDueRows.reduce((sum, row) => sum + (Number(row.due_amount) || 0), 0);

  const totalAmt = rows
    .filter((r) => r._showAmount)
    .reduce((s, r) => s + getAmt(r), 0);
  const totalInc = rows.reduce(
    (s, r) => s + (r._incentiveEligible ? getAmt(r) * INCENTIVE_RATE : 0),
    0
  );
  const clearCount = rows.filter((r) => r._incentiveEligible).length;
  const dueCount = rows.filter((r) => r._incentiveStatus === 'due').length;
  const reserveCount = rows.filter((r) => r._incentiveStatus === 'reserve').length;

  const handleSavePng = async () => {
    if (!reportRef.current) return;
    setSaving(true);
    try {
      const canvas = await html2canvasExport(reportRef.current, {
        scale: 2, backgroundColor: '#ffffff', useCORS: true,
      });
      const link = document.createElement('a');
      const mLabel = MONTHS.find((m) => m.value === month)?.label || month;
      link.download = `incentive-report-${mLabel}-${year}${managerFilter ? `-${managerFilter}` : ''}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      toast.success('Report saved as PNG');
    } catch (e) {
      console.error(e);
      toast.error('Failed to save PNG');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveToDatabase = async () => {
    if (rows.length === 0) {
      toast.error('No rows to save');
      return;
    }
    setSaving(true);
    try {
      const mLabel = MONTHS.find((m) => m.value === month)?.label || month;
      const period = getIsoWeekParts(`${year}-${month}-15`);
      const reportId = newId();
      const now = new Date().toISOString();
      const user = useAuthStore.getState()?.user;
      const report_no = `INC-${year}${month}-${Date.now().toString(36).toUpperCase()}`;

      const faultCount = 0;
      await dbOperations.insert('incentive_reports', {
        id: reportId,
        report_no,
        year: Number(year),
        month: Number(month),
        month_label: mLabel,
        week_of_year: period.week_of_year,
        week_start: period.week_start,
        week_end: period.week_end,
        manager_filter: managerFilter || '',
        assignedManagerName: managerFilter || '',
        total_jobs: rows.length,
        total_amount: totalAmt,
        total_incentive: totalInc,
        incentive_rate: INCENTIVE_RATE,
        fault_count: faultCount,
        due_count: dueCount,
        reserve_count: reserveCount,
        clear_count: clearCount,
        status: 'saved',
        generated_by: user?.id || null,
        generated_by_name: user?.name || user?.email || '',
        created_at: now,
        updated_at: now,
      });

      let lineNo = 0;
      for (const r of rows) {
        lineNo += 1;
        const amt = r._showAmount ? getAmt(r) : 0;
        const status = r._incentiveStatus;
        const eligible = status === 'clear';
        const mgr = normalizeAssignedManager(r);
        const st = r._omStatus || r.status || 'completed';
        const baseLabel = STATUS_LABELS[st] || st;
        await dbOperations.insert('incentive_report_lines', {
          id: newId(),
          report_id: reportId,
          line_no: lineNo,
          source_store: 'sell_challans',
          source_id: r.id,
          vehicle_no: r.vehicle_no || '',
          party_name: r.party_name || r.customer_name || '',
          customer_name: r.customer_name || r.party_name || '',
          status: r._isReserve ? `${baseLabel}+reserve` : (r.status || 'completed'),
          date: r.estimate_date || null,
          estimate_date: r.estimate_date || null,
          challan_date: r.challan_date || null,
          assignedManagerId: mgr?.id || '',
          assignedManagerName: mgr?.name || '',
          assignedManagerPhone: mgr?.phone || '',
          amount: amt,
          final_settled_amount: amt,
          balance_due: r._balanceDue || 0,
          incentive_status: status,
          is_fault: status === 'fault' ? 1 : 0,
          is_due: status === 'due' ? 1 : 0,
          is_reserve: r._isReserve || status === 'reserve' ? 1 : 0,
          incentive_eligible: eligible ? 1 : 0,
          incentive_amount: eligible ? amt * INCENTIVE_RATE : 0,
          incentive_rate: INCENTIVE_RATE,
          challan_no: r.challan_no || '',
          invoice_no: r.invoice_no || '',
          created_at: now,
          updated_at: now,
        });
      }

      let updateNo = 0;
      for (const row of updateRows) {
        updateNo += 1;
        await dbOperations.insert('incentive_report_updates', {
          id: newId(),
          report_id: reportId,
          line_no: updateNo,
          change_type: row.changeType,
          event_date: row.eventDate || null,
          estimate_date: row.estimateDate || null,
          vehicle_no: row.vehicle_no || '',
          party_name: row.party_name || '',
          challan_no: row.challan_no || '',
          receipt_no: row.receipt_no || '',
          source_id: row.source_id || '',
          amount: row.amount == null ? 0 : row.amount,
          balance_due: row.balance_due || 0,
          assignedManagerName: row.assignedManagerName || '',
          created_at: now,
          updated_at: now,
        });
      }

      let dueNo = 0;
      for (const row of partyDueRows) {
        dueNo += 1;
        await dbOperations.insert('incentive_report_party_dues', {
          id: newId(),
          report_id: reportId,
          line_no: dueNo,
          party_name: row.party_name || '',
          phone: row.phone || '',
          due_amount: row.due_amount || 0,
          vehicle_count: row.vehicle_count || 0,
          assignedManagerName: row.assignedManagerName || managerFilter || '',
          created_at: now,
          updated_at: now,
        });
      }

      toast.success(`Incentive report saved (${report_no}) — ${rows.length} lines`);
    } catch (e) {
      console.error(e);
      toast.error('Failed to save report to database: ' + (e.message || e));
    } finally {
      setSaving(false);
    }
  };

  const mLabel = MONTHS.find((m) => m.value === month)?.label || month;

  const renderIncentiveCell = (r, amt) => {
    if (r._incentiveStatus === 'clear' || r._incentiveEligible) {
      return <span style={{ color: '#16a34a', fontWeight: 700 }}>{fmtINR(amt * INCENTIVE_RATE)}</span>;
    }
    if (r._incentiveStatus === 'reserve') {
      return <span style={{ color: '#4f46e5', fontWeight: 700 }}>Reserve</span>;
    }
    return <span style={{ color: '#d97706', fontWeight: 700 }}>Due</span>;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div
        data-incentive-light
        className="rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden border border-gray-200"
        style={{ background: '#ffffff', color: '#111827', colorScheme: 'light' }}
      >

        {/* ── Header ── */}
        <div
          className="flex items-center justify-between px-6 py-4 border-b shrink-0"
          style={{ background: '#ffffff', borderColor: '#e5e7eb', color: '#111827' }}
        >
          <div className="flex items-center gap-2">
            <FileBarChart2 className="w-5 h-5 text-brand-red" />
            <h2 className="text-lg font-bold" style={{ color: '#111827' }}>Incentive Report</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg transition-colors"
            style={{ color: '#6b7280' }}
            onMouseEnter={(e) => { e.currentTarget.style.background = '#f3f4f6'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ── Filters ── */}
        <div
          className="flex flex-wrap items-center gap-3 px-6 py-3 border-b shrink-0"
          style={{ background: '#f9fafb', borderColor: '#e5e7eb', color: '#111827' }}
        >
          <div className="relative">
            <Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none" style={{ color: '#9ca3af' }} />
            <select
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="pl-8 pr-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-red"
              style={{ background: '#ffffff', color: '#111827', borderColor: '#d1d5db' }}
            >
              {MONTHS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </div>

          <select
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className="px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-red"
            style={{ background: '#ffffff', color: '#111827', borderColor: '#d1d5db' }}
          >
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>

          <div className="relative">
            <User className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none" style={{ color: '#9ca3af' }} />
            <select
              value={managerFilter}
              onChange={(e) => setManagerFilter(e.target.value)}
              className="pl-8 pr-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-red min-w-[160px]"
              style={{ background: '#ffffff', color: '#111827', borderColor: '#d1d5db' }}
            >
              <option value="">All Managers</option>
              {managerOptions.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>

          <span className="ml-auto text-sm" style={{ color: '#4b5563' }}>
            {rows.length} record{rows.length !== 1 ? 's' : ''}
            {rows.length > 0 && (
              <span className="ml-2">
                · <span className="font-semibold" style={{ color: '#059669' }}>{clearCount} clear</span>
                {dueCount > 0 && <> · <span className="font-semibold" style={{ color: '#d97706' }}>{dueCount} due</span></>}
                {reserveCount > 0 && <> · <span className="font-semibold" style={{ color: '#4f46e5' }}>{reserveCount} reserve</span></>}
              </span>
            )}
          </span>
        </div>

        {/* ── Table ── */}
        <div className="flex-1 overflow-y-auto">
          {loading && !allData.length ? (
            <div className="flex items-center justify-center h-40 text-gray-400">
              <FileBarChart2 className="w-8 h-8 animate-pulse mr-2" /> Loading…
            </div>
          ) : (
            <div ref={reportRef} style={{ fontFamily: 'sans-serif', background: '#fff', color: '#1a1a1a' }}>

              <div style={{ textAlign: 'center', padding: '20px 24px 12px', borderBottom: '2px solid #e5e7eb' }}>
                <div style={{ fontSize: 18, fontWeight: 800 }}>{company || 'AUTO WORKSHOP'}</div>
                <div style={{ fontSize: 13, fontWeight: 600, marginTop: 4 }}>Incentive Report — {mLabel} {year}{managerFilter ? ` · ${managerFilter}` : ''}</div>
                <div style={{ fontSize: 11, color: '#6b7280', marginTop: 4 }}>
                  Date locked to Estimate date · Unique = Estimation Date + Vehicle · Includes Completed + WIP + Waiting for Approval · 1% only if Completed + settlement ₹0.00 · else Due · First {managerFilter ? RESERVE_SINGLE_MANAGER : RESERVE_ALL_MANAGERS} = reserve
                </div>
              </div>

              {rows.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '48px 24px', color: '#9ca3af' }}>
                  No records found for {mLabel} {year}
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ background: '#f3f4f6', borderBottom: '2px solid #e5e7eb' }}>
                      {[
                        { label: '#',          align: 'center' },
                        { label: 'Vehicle No', align: 'left'   },
                        { label: 'Date',       align: 'left'   },
                        { label: 'Party Name', align: 'left'   },
                        { label: 'Manager',    align: 'left'   },
                        { label: 'Amount',     align: 'right'  },
                        { label: 'Status',     align: 'center' },
                        { label: 'Incentive (1%)', align: 'right' },
                      ].map(({ label, align }) => (
                        <th key={label} style={{ padding: '8px 12px', textAlign: align, fontWeight: 700, color: '#374151', textTransform: 'uppercase', fontSize: 11, letterSpacing: 0.5, whiteSpace: 'nowrap' }}>
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const amt = getAmt(r);
                      const status = r._incentiveStatus;
                      const isReserve = !!r._isReserve;
                      const st = r._omStatus || r.status || 'completed';
                      const stStyle = isReserve
                        ? { bg: '#e0e7ff', color: '#3730a3' }
                        : (STATUS_COLORS[st] || { bg: '#f3f4f6', color: '#374151' });
                      const baseLabel = STATUS_LABELS[st] || st;
                      const statusLabel = isReserve ? `${baseLabel}+reserve` : baseLabel;
                      const showAmount = !!r._showAmount;
                      const mgr = normalizeAssignedManager(r)?.name || '—';
                      const estimateDateLabel = fmtEstimateDate(r.estimate_date);
                      const i = (r._displayNo || 1) - 1;
                      const rowBg =
                        status === 'due' ? '#fffbeb'
                          : status === 'reserve' ? '#eef2ff'
                            : i % 2 === 0 ? '#fff' : '#f9fafb';

                      return (
                        <tr
                          key={r._rowKey || `${uniqueJobKey(r)}-${r._displayNo}`}
                          style={{
                            borderBottom: '1px solid #e5e7eb',
                            background: rowBg,
                            opacity: status === 'due' || status === 'reserve' ? 0.9 : 1,
                          }}
                        >
                          <td style={{ padding: '7px 12px', textAlign: 'center', color: '#9ca3af', fontSize: 12 }}>{r._displayNo}</td>

                          <td style={{ padding: '7px 12px', fontWeight: 700, whiteSpace: 'nowrap', color: '#111827' }}>
                            {r.vehicle_no || '—'}
                          </td>

                          <td style={{ padding: '7px 12px', whiteSpace: 'nowrap', color: '#374151', fontWeight: 600 }}>
                            {estimateDateLabel}
                          </td>

                          <td style={{ padding: '7px 12px' }}>{r.party_name || r.customer_name || '—'}</td>

                          <td style={{ padding: '7px 12px', color: '#6b7280' }}>{mgr}</td>

                          <td style={{ padding: '7px 12px', textAlign: 'right', fontWeight: 600 }}>
                            {showAmount ? fmtINR(amt) : (
                              <span style={{ color: '#9ca3af' }}>—</span>
                            )}
                          </td>

                          <td style={{ padding: '7px 12px', textAlign: 'center' }}>
                            <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 99, fontSize: 11, fontWeight: 600, background: stStyle.bg, color: stStyle.color }}>
                              {statusLabel}
                            </span>
                          </td>

                          <td style={{ padding: '7px 12px', textAlign: 'right' }}>
                            {renderIncentiveCell(r, amt)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>

                  <tfoot>
                    <tr style={{ borderTop: '2px solid #1f2937', background: '#f3f4f6' }}>
                      <td colSpan={5} style={{ padding: '10px 12px', fontWeight: 700, textAlign: 'right' }}>Total</td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700 }}>{fmtINR(totalAmt)}</td>
                      <td style={{ padding: '10px 12px', textAlign: 'center', fontSize: 11, color: '#6b7280' }}>
                        {clearCount} clear
                      </td>
                      <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 800, color: '#16a34a', fontSize: 14 }}>
                        {fmtINR(totalInc)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              )}

              <div style={{ padding: '8px 24px 4px', borderTop: '2px solid #e5e7eb' }}>
                <div style={{ fontSize: 13, fontWeight: 800, margin: '12px 0 8px' }}>
                  Is month ke updates — pichhle month ki gaadiyan
                </div>
                {updateRows.length === 0 ? (
                  <div style={{ color: '#9ca3af', fontSize: 12, paddingBottom: 12 }}>No updates this month</div>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, marginBottom: 8 }}>
                    <thead>
                      <tr style={{ background: '#f3f4f6', borderBottom: '2px solid #e5e7eb' }}>
                        {['Vehicle No', 'Party', 'Estimate Date', 'Change', 'Event Date', 'Amount', 'Balance'].map((label) => (
                          <th key={label} style={{ padding: '8px 12px', textAlign: label === 'Amount' || label === 'Balance' ? 'right' : 'left', fontWeight: 700, color: '#374151', textTransform: 'uppercase', fontSize: 11 }}>
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {updateRows.map((row) => (
                        <tr key={row.key} style={{ borderBottom: '1px solid #e5e7eb' }}>
                          <td style={{ padding: '7px 12px', fontWeight: 700 }}>{row.vehicle_no || '—'}</td>
                          <td style={{ padding: '7px 12px' }}>{row.party_name || '—'}</td>
                          <td style={{ padding: '7px 12px' }}>{fmtEstimateDate(row.estimateDate)}</td>
                          <td style={{ padding: '7px 12px' }}>{row.changeType}</td>
                          <td style={{ padding: '7px 12px' }}>{fmtEstimateDate(row.eventDate)}</td>
                          <td style={{ padding: '7px 12px', textAlign: 'right' }}>{row.amount == null ? '—' : fmtINR(row.amount)}</td>
                          <td style={{ padding: '7px 12px', textAlign: 'right' }}>{fmtINR(row.balance_due)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                <div style={{ fontSize: 13, fontWeight: 800, margin: '12px 0 8px' }}>
                  Party due — overall
                </div>
                {partyDueRows.length === 0 ? (
                  <div style={{ color: '#9ca3af', fontSize: 12, paddingBottom: 12 }}>No due amount</div>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr style={{ background: '#f3f4f6', borderBottom: '2px solid #e5e7eb' }}>
                        {['Party Name', 'Mobile', 'Due Amount'].map((label) => (
                          <th key={label} style={{ padding: '8px 12px', textAlign: label === 'Due Amount' ? 'right' : 'left', fontWeight: 700, color: '#374151', textTransform: 'uppercase', fontSize: 11 }}>
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {partyDueRows.map((row) => (
                        <tr key={row.party_name} style={{ borderBottom: '1px solid #e5e7eb' }}>
                          <td style={{ padding: '7px 12px', fontWeight: 700 }}>{row.party_name}</td>
                          <td style={{ padding: '7px 12px' }}>{row.phone || '—'}</td>
                          <td style={{ padding: '7px 12px', textAlign: 'right', fontWeight: 700 }}>{fmtINR(row.due_amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr style={{ borderTop: '2px solid #1f2937', background: '#f3f4f6' }}>
                        <td colSpan={2} style={{ padding: '10px 12px', fontWeight: 700, textAlign: 'right' }}>Due Total</td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 800 }}>{fmtINR(partyDueTotal)}</td>
                      </tr>
                    </tfoot>
                  </table>
                )}
              </div>

              <div style={{ textAlign: 'center', fontSize: 11, color: '#9ca3af', padding: '12px 0 16px' }}>
                Generated on {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })}
              </div>
            </div>
          )}
        </div>

        {/* ── Bottom actions ── */}
        <div
          className="flex items-center gap-3 px-6 py-4 border-t shrink-0"
          style={{ background: '#f9fafb', borderColor: '#e5e7eb' }}
        >
          <button
            onClick={fetchData}
            disabled={loading}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-red text-white text-sm font-semibold hover:bg-red-700 transition-colors disabled:opacity-60"
          >
            <FileBarChart2 className="w-4 h-4" />
            {loading ? 'Generating…' : 'Generate Report'}
          </button>

          <button
            onClick={handleSavePng}
            disabled={saving || rows.length === 0}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl border text-sm font-semibold transition-colors disabled:opacity-50"
            style={{ borderColor: '#d1d5db', color: '#374151', background: '#ffffff' }}
          >
            <Printer className="w-4 h-4" />
            {saving ? 'Saving…' : 'Save PNG'}
          </button>

          <button
            onClick={handleSaveToDatabase}
            disabled={saving || rows.length === 0}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" />
            Save to Database
          </button>

          <SendForApprovalButton
            buildPayload={() => ({
              request_type: 'om_incentive',
              subject: `Incentive Report · ${mLabel || ''} ${year || ''}`.trim(),
              amount: null,
              message: `O&M incentive report approval.\nPeriod: ${mLabel || ''} ${year || ''}\nRows: ${rows.length}\nDue: ${dueCount}`,
              data_json: { year, month, rowCount: rows.length, dueCount },
            })}
          />

          <button
            onClick={onClose}
            className="ml-auto px-5 py-2.5 rounded-xl border text-sm font-semibold transition-colors"
            style={{ borderColor: '#d1d5db', color: '#4b5563', background: '#ffffff' }}
          >
            Cancel
          </button>
        </div>

      </div>
    </div>
  );
};

// ─── Tabs ─────────────────────────────────────────────────────────────────────
const ALL_OM_TABS = [
  { id: 'overall',           label: 'Overall',                       component: ApproveNextStepTab,      accessKey: 'overall' },
  { id: 'waiting-approval',  label: 'Waiting for Customer Approval', component: PendingConfirmationTab,  accessKey: 'waitingApproval' },
  { id: 'hold-for-material', label: 'Hold for Material',             component: HoldForMaterialTab,      accessKey: 'holdForMaterial' },
  { id: 'work-in-progress',  label: 'Work in Progress',              component: WorkInProgressTab,       accessKey: 'workInProgress' },
  { id: 'completed',         label: 'Completed',                     component: CompleteTab,             accessKey: 'completed' },
  { id: 'deal-not-done',     label: 'Parking Status',                component: DealNotDoneTab,          accessKey: 'parkingStatus' },
];

const OperationManagement = () => {
  const [showReport, setShowReport] = useState(false);
  const company = useCompanyStore((s) => s.companyDetails?.name || '');
  const { hasAccess, loading: accessLoading } = usePageAccess();
  const [searchParams, setSearchParams] = useSearchParams();

  const tabs = useMemo(
    () => ALL_OM_TABS.filter((t) => hasAccess('om', t.accessKey)),
    [hasAccess, accessLoading]
  );

  const canIncentive = hasAccess('om', 'incentiveReport');

  useEffect(() => {
    if (accessLoading || !canIncentive) return;
    if (searchParams.get('incentive') === '1') {
      setShowReport(true);
      const next = new URLSearchParams(searchParams);
      next.delete('incentive');
      setSearchParams(next, { replace: true });
    }
  }, [accessLoading, canIncentive, searchParams, setSearchParams]);

  const headerActions = canIncentive ? (
    <button
      type="button"
      onClick={() => setShowReport(true)}
      className="flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-red text-white text-sm font-semibold hover:bg-red-700 transition-colors shadow-sm"
    >
      <FileBarChart2 className="w-4 h-4" />
      Generate Incentive Report
    </button>
  ) : null;

  if (!accessLoading && tabs.length === 0 && !canIncentive) {
    return (
      <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark-card p-8 text-center text-gray-500">
        No O&amp;M pages are enabled for your role. Ask an admin to grant access in User Management.
      </div>
    );
  }

  return (
    <>
      {tabs.length > 0 ? (
        <TabbedPage tabs={tabs} title="Operation & Management" headerActions={headerActions} />
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-brand-dark dark:text-dark-text">Operation & Management</h2>
            {headerActions}
          </div>
        </div>
      )}
      {showReport && canIncentive && (
        <IncentiveReportModal onClose={() => setShowReport(false)} company={company} />
      )}
    </>
  );
};

export default OperationManagement;
