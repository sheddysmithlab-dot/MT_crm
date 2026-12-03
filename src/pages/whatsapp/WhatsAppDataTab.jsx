import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  X,
  RefreshCw,
  Eye,
  Check,
  Ban,
  MessageCircle,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import Button from '@/components/ui/Button';
import ConfirmModal from '@/components/ui/ConfirmModal';
import AttachmentIcons from '@/components/whatsapp/AttachmentPreview';
import WhatsAppReviewFlow from './WhatsAppReviewFlow';
import {
  listInbox,
  processAiQueue,
  moduleKeyFromLabel,
  normalizeInboxRow,
  bulkDeleteCaptures,
  isNotReady,
} from '@/api/whatsappCapture';

const MODULE_OPTIONS = ['All', 'Jobs', 'Accounts', 'Customer', 'Vendors', 'Supplier', 'Employee'];
const GROUP_OPTIONS = ['All Groups', 'Jobs', 'Accounts', 'Customer', 'Vendors', 'Supplier', 'Employee', 'Announcements'];
const STATUS_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'analyzing', label: 'Analyzing' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'ignored', label: 'Ignored' },
];

const STATUS_STYLE = {
  pending: 'bg-amber-100 text-amber-800 border-amber-200',
  analyzing: 'bg-sky-100 text-sky-800 border-sky-200',
  approved: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  rejected: 'bg-red-100 text-red-800 border-red-200',
  ignored: 'bg-slate-100 text-slate-600 border-slate-200',
};

const isLocalSampleId = (id) => String(id || '').startsWith('wa-');

/** Frontend sample rows when capture API is offline. */
const SAMPLE_MESSAGES = [
  {
    id: 'wa-1',
    capturedAt: '2026-10-28T14:32:00',
    fromNumber: '+91 98765 43210',
    senderName: 'Ramesh Transport',
    group: 'Jobs',
    module: 'Jobs',
    vehicleNo: 'MP09 AB 4521',
    message: 'Ashok Leyland 2820 ka dumper body banwana hai. Rate aur delivery time batao.',
    attachments: ['image'],
    status: 'pending',
  },
  {
    id: 'wa-2',
    capturedAt: '2026-10-28T13:10:00',
    fromNumber: '+91 98111 22334',
    senderName: 'Suresh',
    group: 'Jobs',
    module: 'Jobs',
    vehicleNo: 'MP04 CD 8890',
    message: '18 feet trolley estimate chahiye. Voice note me details diye.',
    attachments: ['voice'],
    status: 'analyzing',
  },
  {
    id: 'wa-3',
    capturedAt: '2026-10-28T11:45:00',
    fromNumber: '+91 90000 11122',
    senderName: 'Malwa Accounts Desk',
    group: 'Accounts',
    module: 'Accounts',
    vehicleNo: '',
    message: 'Purchase challan photo — party: Indore Steels, amount 1,25,000.',
    attachments: ['image', 'pdf'],
    status: 'pending',
  },
  {
    id: 'wa-4',
    capturedAt: '2026-10-27T18:20:00',
    fromNumber: '+91 91234 56789',
    senderName: 'Vikas Traders',
    group: 'Accounts',
    module: 'Accounts',
    vehicleNo: '',
    message: 'Voucher payment done via UPI. Receipt attach kiya.',
    attachments: ['image'],
    status: 'approved',
  },
  {
    id: 'wa-5',
    capturedAt: '2026-10-27T16:05:00',
    fromNumber: '+91 99887 76655',
    senderName: 'New Lead — Kavita',
    group: 'Customer',
    module: 'Customer',
    vehicleNo: 'MH12 EF 3344',
    message: 'Accident body repair quotation chahiye. Indore se call karungi.',
    attachments: [],
    status: 'pending',
  },
  {
    id: 'wa-6',
    capturedAt: '2026-10-27T12:40:00',
    fromNumber: '+91 97777 88899',
    senderName: 'Existing Customer — Patel Motors',
    group: 'Customer',
    module: 'Customer',
    vehicleNo: 'MP09 XY 1200',
    message: 'Ledger statement bhejo April–Sept.',
    attachments: [],
    status: 'ignored',
  },
  {
    id: 'wa-7',
    capturedAt: '2026-10-26T19:15:00',
    fromNumber: '+91 95555 44332',
    senderName: 'Vendor — Hydraulic Hub',
    group: 'Vendors',
    module: 'Vendors',
    vehicleNo: '',
    message: 'Jack cylinder rate list updated. Photo attached.',
    attachments: ['image'],
    status: 'pending',
  },
  {
    id: 'wa-8',
    capturedAt: '2026-10-26T10:22:00',
    fromNumber: '+91 93333 22110',
    senderName: 'Steel Supplier — Apex',
    group: 'Supplier',
    module: 'Supplier',
    vehicleNo: '',
    message: 'MS plate delivery challan — 12 ton.',
    attachments: ['pdf'],
    status: 'pending',
  },
  {
    id: 'wa-9',
    capturedAt: '2026-10-25T09:05:00',
    fromNumber: '+91 92222 10001',
    senderName: 'Employee — Amit',
    group: 'Employee',
    module: 'Employee',
    vehicleNo: '',
    message: 'Aaj late aaunga — doctor visit. Attendance note.',
    attachments: ['voice'],
    status: 'approved',
  },
  {
    id: 'wa-10',
    capturedAt: '2026-10-25T08:30:00',
    fromNumber: '+91 91111 00022',
    senderName: 'Workshop Floor',
    group: 'Jobs',
    module: 'Jobs',
    vehicleNo: 'MP09 GH 7788',
    message: 'Hydraulic jack repair + leaf spring — job sheet pe add karo.',
    attachments: ['image'],
    status: 'pending',
  },
  {
    id: 'wa-11',
    capturedAt: '2026-10-24T17:50:00',
    fromNumber: '+91 98888 77766',
    senderName: 'Cash Desk',
    group: 'Accounts',
    module: 'Accounts',
    vehicleNo: 'MP09 AB 4521',
    message: 'Advance cash receipt 50,000 received against estimate.',
    attachments: [],
    status: 'rejected',
  },
  {
    id: 'wa-12',
    capturedAt: '2026-10-24T15:12:00',
    fromNumber: '+91 96666 55544',
    senderName: 'Lead — Farhan',
    group: 'Customer',
    module: 'Customer',
    vehicleNo: '',
    message: 'Tipper body rate? 16 feet.',
    attachments: [],
    status: 'pending',
  },
];

const formatDateTime = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const inputCls =
  'w-full h-10 px-3 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-dark-card text-sm text-gray-800 dark:text-dark-text focus:outline-none focus:ring-2 focus:ring-brand-red/30 focus:border-brand-red';

const labelCls = 'block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1';

/**
 * Per-module WhatsApp capture inbox (pending → review → post).
 */
const WhatsAppDataTab = ({ moduleName = 'Module', groupName }) => {
  const defaultGroup = groupName || moduleName;

  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState(moduleName);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [groupFilter, setGroupFilter] = useState(defaultGroup);
  const [statusFilter, setStatusFilter] = useState('all');
  const [applied, setApplied] = useState({
    search: '',
    module: moduleName,
    fromDate: '',
    toDate: '',
    group: defaultGroup,
    status: 'all',
  });
  const [autoSync, setAutoSync] = useState(true);
  const [selected, setSelected] = useState(null);
  const [localStatus, setLocalStatus] = useState({});
  const [apiRows, setApiRows] = useState(null);
  const [loading, setLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [removedLocalIds, setRemovedLocalIds] = useState(() => new Set());
  const selectAllRef = useRef(null);

  const loadInbox = useCallback(async () => {
    setLoading(true);
    try {
      try {
        await processAiQueue(8);
      } catch {
        /* offline / no queue */
      }
      const mod = moduleKeyFromLabel(applied.module === 'All' ? moduleName : applied.module);
      const res = await listInbox({
        module: mod,
        status: applied.status === 'all' ? '' : applied.status,
        q: applied.search,
        from: applied.fromDate,
        to: applied.toDate,
        limit: 100,
      });
      const live = (res?.items || []).map(normalizeInboxRow).filter(Boolean);
      setApiRows(live);
    } catch (err) {
      if (!isNotReady(err)) toast.message('WhatsApp inbox offline — sample data');
      setApiRows(null);
    } finally {
      setLoading(false);
    }
  }, [applied, moduleName]);

  useEffect(() => {
    loadInbox();
  }, [loadInbox]);

  useEffect(() => {
    if (!autoSync) return undefined;
    const t = setInterval(loadInbox, 45000);
    return () => clearInterval(t);
  }, [autoSync, loadInbox]);

  const sourceRows =
    apiRows ||
    SAMPLE_MESSAGES.filter((r) => r.module === moduleName || moduleName === 'Module');
  const liveApi = Array.isArray(apiRows);

  const rows = useMemo(() => {
    const q = applied.search.trim().toLowerCase();
    return sourceRows
      .filter((row) => {
        if (removedLocalIds.has(String(row.id))) return false;
        const status = localStatus[row.id] || row.status;
        if (applied.module && applied.module !== 'All' && row.module !== applied.module) return false;
        if (applied.group && applied.group !== 'All Groups' && row.group !== applied.group) return false;
        if (applied.status && applied.status !== 'all' && status !== applied.status) return false;
        if (applied.fromDate) {
          const day = String(row.capturedAt || '').slice(0, 10);
          if (day && day < applied.fromDate) return false;
        }
        if (applied.toDate) {
          const day = String(row.capturedAt || '').slice(0, 10);
          if (day && day > applied.toDate) return false;
        }
        if (q) {
          const hay = [row.message, row.vehicleNo, row.fromNumber, row.senderName, row.group]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => String(b.capturedAt).localeCompare(String(a.capturedAt)));
  }, [applied, localStatus, sourceRows, removedLocalIds]);

  const visibleSelectedCount = rows.filter((row) => selectedIds.has(String(row.id))).length;
  const allVisibleSelected = rows.length > 0 && visibleSelectedCount === rows.length;
  const selectedCount = selectedIds.size;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = visibleSelectedCount > 0 && !allVisibleSelected;
    }
  }, [visibleSelectedCount, allVisibleSelected]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [applied]);

  const toggleRow = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const key = String(id);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        rows.forEach((row) => next.delete(String(row.id)));
      } else {
        rows.forEach((row) => next.add(String(row.id)));
      }
      return next;
    });
  };

  const confirmBulkDelete = async () => {
    const ids = [...selectedIds];
    if (ids.length === 0 || bulkDeleting) return;
    setBulkDeleting(true);
    try {
      const backendIds = ids.filter((id) => !isLocalSampleId(id));
      const sampleIds = ids.filter((id) => isLocalSampleId(id));
      if (liveApi && backendIds.length > 0) {
        await bulkDeleteCaptures(backendIds);
      }
      if (sampleIds.length > 0 || !liveApi) {
        setRemovedLocalIds((prev) => {
          const next = new Set(prev);
          ids.forEach((id) => next.add(String(id)));
          return next;
        });
      }
      if (liveApi && backendIds.length > 0) {
        setApiRows((prev) =>
          Array.isArray(prev) ? prev.filter((r) => !selectedIds.has(String(r.id))) : prev
        );
      }
      setSelectedIds(new Set());
      setBulkDeleteOpen(false);
      toast.success(`Deleted ${ids.length} message${ids.length !== 1 ? 's' : ''}`);
      if (liveApi) await loadInbox();
    } catch (e) {
      toast.error(e?.message || 'Delete failed');
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleSearch = (e) => {
    e?.preventDefault?.();
    setApplied({
      search,
      module: moduleFilter,
      fromDate,
      toDate,
      group: groupFilter,
      status: statusFilter,
    });
  };

  const handleReset = () => {
    setSearch('');
    setModuleFilter(moduleName);
    setFromDate('');
    setToDate('');
    setGroupFilter(defaultGroup);
    setStatusFilter('all');
    setApplied({
      search: '',
      module: moduleName,
      fromDate: '',
      toDate: '',
      group: defaultGroup,
      status: 'all',
    });
  };

  const setRowStatus = (id, status) => {
    setLocalStatus((prev) => ({ ...prev, [id]: status }));
  };

  const openReview = (row, status) => {
    setSelected({ ...row, status: status || localStatus[row.id] || row.status });
  };

  const handleReviewSubmitted = (payload) => {
    if (payload?.sourceId) setRowStatus(payload.sourceId, 'approved');
  };

  return (
    <div className="space-y-4">
      {/* Filter bar */}
      <form
        onSubmit={handleSearch}
        className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark-card p-3 sm:p-4 shadow-sm"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-7 gap-3 items-end">
          <div className="xl:col-span-2">
            <label className={labelCls}>Search</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search message, vehicle, sender…"
                className={`${inputCls} pl-9`}
              />
            </div>
          </div>

          <div>
            <label className={labelCls}>Module</label>
            <select
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
              className={inputCls}
            >
              {MODULE_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls}>To Date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls}>Group</label>
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className={inputCls}
            >
              {GROUP_OPTIONS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={inputCls}
            >
              {STATUS_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="submit" className="bg-brand-red hover:bg-red-700 text-white min-h-10">
            <Search className="h-4 w-4 mr-1.5" /> Search
          </Button>
          <Button type="button" variant="secondary" onClick={handleReset} className="min-h-10">
            <X className="h-4 w-4 mr-1.5" /> Reset
          </Button>
        </div>
      </form>

      {/* Header + stats */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2 flex-wrap">
          <MessageCircle className="h-5 w-5 text-brand-red" />
          <h3 className="text-base sm:text-lg font-bold text-brand-dark dark:text-dark-text">
            WhatsApp Messages (Latest First)
          </h3>
          <span className="hidden sm:inline text-xs text-gray-400">· {moduleName}</span>
        </div>
        <div className="flex items-center gap-3 text-sm flex-wrap justify-end">
          <span className="font-semibold text-gray-700 dark:text-gray-200">
            Total: <span className="text-brand-red">{rows.length}</span>
          </span>
          {selectedCount > 0 && (
            <>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="rounded-md px-2 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700"
              >
                Clear selection
              </button>
              <button
                type="button"
                onClick={() => setBulkDeleteOpen(true)}
                disabled={bulkDeleting}
                className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 transition-colors disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Selected ({selectedCount})
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => loadInbox()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-bold bg-white dark:bg-dark-card"
            title="AI filter + rate memory + refresh"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Syncing…' : 'Refresh'}
          </button>
          <button
            type="button"
            onClick={() => setAutoSync((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-bold transition-colors ${
              autoSync
                ? 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-700'
                : 'bg-gray-50 text-gray-500 border-gray-300 dark:bg-gray-800 dark:text-gray-400'
            }`}
            title="Auto-run AI queue + pull module inbox"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${autoSync ? 'animate-spin' : ''}`}
              style={autoSync ? { animationDuration: '2.5s' } : undefined}
            />
            Auto Sync: {autoSync ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark-card overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-[1100px] w-full text-sm">
            <thead>
              <tr className="bg-gray-100 dark:bg-gray-800/80 text-left text-xs font-semibold uppercase tracking-wide text-gray-600 dark:text-gray-300">
                <th className="px-3 py-2.5 w-10">#</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Date &amp; Time</th>
                <th className="px-3 py-2.5 whitespace-nowrap">From Number</th>
                <th className="px-3 py-2.5">Sender</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Group / Module</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Vehicle No</th>
                <th className="px-3 py-2.5 min-w-[220px]">Message</th>
                <th className="px-3 py-2.5 text-center">Attachments</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-center whitespace-nowrap">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none normal-case">
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleAllVisible}
                      disabled={rows.length === 0}
                      title="Select all"
                      className="h-3.5 w-3.5 cursor-pointer accent-red-600"
                    />
                    <span className="uppercase tracking-wide">Actions</span>
                  </label>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-16 text-center text-gray-500 dark:text-gray-400">
                    <MessageCircle className="h-8 w-8 mx-auto mb-2 opacity-40" />
                    No WhatsApp messages match these filters.
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => {
                  const status = localStatus[row.id] || row.status;
                  const isChecked = selectedIds.has(String(row.id));
                  return (
                    <tr
                      key={row.id}
                      className={`hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20 transition-colors ${
                        isChecked ? 'bg-red-50/50 dark:bg-red-950/20' : ''
                      }`}
                    >
                      <td className="px-3 py-2.5 text-gray-500 tabular-nums">{idx + 1}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-gray-700 dark:text-gray-200">
                        {formatDateTime(row.capturedAt)}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap font-medium text-gray-800 dark:text-gray-100">
                        {row.fromNumber}
                      </td>
                      <td className="px-3 py-2.5 text-gray-800 dark:text-gray-100">{row.senderName}</td>
                      <td className="px-3 py-2.5">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-xs font-semibold border border-emerald-200 dark:border-emerald-800">
                          {row.group} / {row.module}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap font-mono text-xs text-gray-700 dark:text-gray-300">
                        {row.vehicleNo || '—'}
                      </td>
                      <td className="px-3 py-2.5 text-gray-700 dark:text-gray-200 max-w-xs">
                        <span className="line-clamp-2" title={row.message}>
                          {row.message}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <AttachmentIcons types={row.attachments} files={row.mediaFiles} />
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full border text-[11px] font-bold capitalize ${
                            STATUS_STYLE[status] || STATUS_STYLE.ignored
                          }`}
                        >
                          {status}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="inline-flex items-center justify-center gap-1">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleRow(row.id)}
                            title="Select for bulk delete"
                            className="h-3.5 w-3.5 cursor-pointer accent-red-600"
                          />
                          <button
                            type="button"
                            onClick={() => openReview(row, status)}
                            className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                            title="View / Edit"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openReview(row, status)}
                            className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                            title="Review & Post"
                          >
                            <Check className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRowStatus(row.id, 'rejected')}
                            className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                            title="Reject"
                          >
                            <Ban className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedIds(new Set([String(row.id)]));
                              setBulkDeleteOpen(true);
                            }}
                            className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                            title="Delete"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="px-3 py-2 border-t border-gray-100 dark:border-gray-800 text-[11px] text-gray-400">
          {liveApi
            ? 'Live WhatsApp Data — Select All / Delete Selected syncs with the server.'
            : 'Offline sample data — Select All / Delete Selected works locally until API is online.'}
        </div>
      </div>

      {selected && (
        <WhatsAppReviewFlow
          key={selected.id}
          row={selected}
          moduleName={moduleName}
          open
          onClose={() => setSelected(null)}
          onRejected={(r) => r?.id && setRowStatus(r.id, 'rejected')}
          onSubmitted={handleReviewSubmitted}
        />
      )}

      <ConfirmModal
        isOpen={bulkDeleteOpen}
        onClose={() => {
          if (!bulkDeleting) setBulkDeleteOpen(false);
        }}
        onConfirm={confirmBulkDelete}
        title="Delete selected messages"
        message={
          bulkDeleting
            ? `Deleting ${selectedCount} WhatsApp message${selectedCount !== 1 ? 's' : ''}…`
            : `Permanently delete ${selectedCount} selected WhatsApp message${
                selectedCount !== 1 ? 's' : ''
              }? This cannot be undone.`
        }
      />
    </div>
  );
};

export const createWhatsAppDataTab = (moduleName, groupName) => {
  const Tab = (props) => (
    <WhatsAppDataTab moduleName={moduleName} groupName={groupName || moduleName} {...props} />
  );
  Tab.displayName = `WhatsAppDataTab(${moduleName})`;
  return Tab;
};

export default WhatsAppDataTab;
