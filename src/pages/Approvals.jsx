import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Inbox,
  Send,
  PenSquare,
  Archive,
  Search,
  CheckCircle2,
  XCircle,
  Clock3,
  AlertTriangle,
  RefreshCw,
  Building2,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import { dbOperations, ensureStore } from '@/lib/db';
import { useAuthStore, useUserManagementStore } from '@/store/authManagementStore';
import { usePageAccess } from '@/hooks/usePageAccess';
import { broadcastDataChange, DATA_SYNC_EVENT } from '@/utils/dataSync';
import Button from '@/components/ui/Button';
import RecipientSelect from '@/components/approvals/RecipientSelect';
import {
  APPROVAL_PRIORITIES,
  APPROVAL_STORE as STORE,
  REQUEST_TYPES,
  getReadByIds,
  isAddressedToMe,
  isUnreadForMe,
  sendForApproval,
  typeLabel,
} from '@/utils/approvalsModuleHelpers';
import { isMasterAdminUser } from '@/utils/roleDefinitions';

const statusMeta = (status) => {
  switch (status) {
    case 'approved':
      return { label: 'Approved', color: '#059669', bg: '#ecfdf5', icon: CheckCircle2 };
    case 'rejected':
      return { label: 'Rejected', color: '#dc2626', bg: '#fef2f2', icon: XCircle };
    default:
      return { label: 'Pending', color: '#d97706', bg: '#fffbeb', icon: Clock3 };
  }
};

const priorityColor = (p) => {
  if (p === 'urgent') return '#dc2626';
  if (p === 'high') return '#ea580c';
  if (p === 'low') return '#6b7280';
  return '#2563eb';
};

const formatWhen = (iso) => {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(iso);
  }
};

const emptyForm = () => ({
  request_type: 'general',
  subject: '',
  message: '',
  amount: '',
  priority: 'normal',
  vehicle_no: '',
  party_name: '',
  branch_name: '',
  recipients: [],
  recipientMode: 'multi',
});

export default function Approvals() {
  const { user, profile } = useAuthStore();
  const { branches, fetchBranches } = useUserManagementStore();
  const { hasAccess, loading: accessLoading } = usePageAccess();
  const [searchParams, setSearchParams] = useSearchParams();

  const masterAdmin = isMasterAdminUser(user, profile);
  const loggedIn = !!(user?.id || profile?.user_id || user?.email);
  // Personal mailbox — any user with approvals access (or Master Admin)
  const canInbox = masterAdmin || hasAccess('approvals', 'inbox') || hasAccess('approvals');
  const canRequest = masterAdmin || hasAccess('approvals', 'request') || hasAccess('approvals');
  const canSent = masterAdmin || hasAccess('approvals', 'sent') || hasAccess('approvals');
  const canHistory = masterAdmin || hasAccess('approvals', 'history') || hasAccess('approvals');

  const [folder, setFolder] = useState('inbox');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState(null);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [adminNote, setAdminNote] = useState('');
  const [acting, setActing] = useState(false);

  useEffect(() => {
    fetchBranches?.().catch(() => {});
  }, [fetchBranches]);

  useEffect(() => {
    if (accessLoading) return;
    // Prefer ?tab= (TabbedPage style); keep legacy ?folder= working
    const raw = searchParams.get('tab') || searchParams.get('folder') || '';
    const param = raw === 'compose' ? 'request' : raw;
    if (param === 'request' && canRequest) setFolder('request');
    else if (param === 'inbox' && canInbox) setFolder('inbox');
    else if (param === 'sent' && canSent) setFolder('sent');
    else if (param === 'history' && canHistory) setFolder('history');
    else if (canInbox) setFolder('inbox');
    else if (canRequest) setFolder('request');
    else if (canSent) setFolder('sent');
    else if (canHistory) setFolder('history');
  }, [accessLoading, searchParams, canInbox, canRequest, canSent, canHistory]);

  const userId = user?.id || profile?.user_id || '';
  const userName = profile?.name || user?.name || user?.email || 'User';
  const userEmail = profile?.email || user?.email || '';
  const userRole = profile?.role || user?.role || '';
  const branchId = profile?.branch_id || user?.branch_id || '';

  const branchNameFromMaster = useMemo(() => {
    if (!branchId || !Array.isArray(branches)) return '';
    const b = branches.find((x) => String(x.id) === String(branchId));
    return b?.name || b?.code || '';
  }, [branchId, branches]);

  const goFolder = (id) => {
    setFolder(id);
    setSearchParams({ tab: id }, { replace: true });
    if (id === 'request') {
      setForm({
        ...emptyForm(),
        branch_name: branchNameFromMaster || '',
      });
    }
  };

  const addressedToMe = useCallback(
    (r) => isAddressedToMe(r, userId, branchId, { masterAdmin }),
    [userId, branchId, masterAdmin]
  );

  useEffect(() => {
    if (folder === 'request') {
      setForm((f) => ({
        ...f,
        branch_name: f.branch_name || branchNameFromMaster || '',
      }));
    }
  }, [folder, branchNameFromMaster]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      await ensureStore(STORE);
      const data = await dbOperations.getAll(STORE);
      const list = Array.isArray(data) ? data : [];
      list.sort(
        (a, b) =>
          new Date(b.created_at || b.updated_at || 0).getTime() -
          new Date(a.created_at || a.updated_at || 0).getTime()
      );
      setRows(list);
    } catch (err) {
      console.error(err);
      toast.error('Failed to load approval requests');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onSync = (e) => {
      if (e?.detail?.entity === STORE || e?.detail?.entity === 'approval_requests') load();
    };
    window.addEventListener(DATA_SYNC_EVENT, onSync);
    return () => window.removeEventListener(DATA_SYNC_EVENT, onSync);
  }, [load]);


  const pendingCount = useMemo(
    () =>
      rows.filter(
        (r) => (r.status || 'pending') === 'pending' && addressedToMe(r)
      ).length,
    [rows, addressedToMe]
  );

  const unreadCount = useMemo(
    () =>
      rows.filter(
        (r) => addressedToMe(r) && isUnreadForMe(r, userId)
      ).length,
    [rows, addressedToMe, userId]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      const status = r.status || 'pending';
      if (folder === 'inbox') {
        if (!canInbox) return false;
        if (status !== 'pending') return false;
        // Personal inbox: only requests addressed to my user_id / branch_id
        if (!addressedToMe(r)) return false;
      } else if (folder === 'sent') {
        if (!canSent) return false;
        if (String(r.requester_id || '') !== String(userId)) return false;
      } else if (folder === 'history') {
        if (!canHistory) return false;
        if (status === 'pending') return false;
        // History: I sent it, OR it was addressed to me
        const mine =
          String(r.requester_id || '') === String(userId) || addressedToMe(r);
        if (!mine) return false;
      } else {
        return false;
      }
      if (!q) return true;
      const hay = [
        r.subject,
        r.message,
        r.requester_name,
        r.requester_role,
        r.branch_name,
        r.vehicle_no,
        r.party_name,
        r.request_type,
        r.admin_note,
        ...(Array.isArray(r.recipient_names) ? r.recipient_names : []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [rows, folder, search, canInbox, canSent, canHistory, userId, addressedToMe]);

  const selected = useMemo(
    () => filtered.find((r) => r.id === selectedId) || rows.find((r) => r.id === selectedId) || null,
    [filtered, rows, selectedId]
  );

  useEffect(() => {
    if (!filtered.length) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !filtered.some((r) => r.id === selectedId)) {
      setSelectedId(filtered[0].id);
    }
  }, [filtered, selectedId]);

  useEffect(() => {
    if (!selected || !canInbox || !userId) return;
    if ((selected.status || 'pending') !== 'pending') return;
    if (!addressedToMe(selected)) return;
    if (!isUnreadForMe(selected, userId)) return;
    (async () => {
      try {
        const prevReads = getReadByIds(selected);
        const read_by_ids = prevReads.includes(String(userId))
          ? prevReads
          : [...prevReads, String(userId)];
        const patch = {
          ...selected,
          read_by_ids,
          read_by_admin: 1,
          data_json: {
            ...(selected.data_json && typeof selected.data_json === 'object'
              ? selected.data_json
              : {}),
            read_by_ids,
          },
          updated_at: new Date().toISOString(),
        };
        await dbOperations.update(STORE, selected.id, patch);
        setRows((prev) => prev.map((r) => (r.id === selected.id ? patch : r)));
      } catch {
        /* ignore */
      }
    })();
  }, [selected?.id, canInbox, userId, addressedToMe]);

  const submitRequest = async (e) => {
    e.preventDefault();
    if (!(form.recipients || []).length) {
      toast.error('Select at least one person to send to');
      return;
    }
    setSaving(true);
    try {
      const record = await sendForApproval({
        request_type: form.request_type || 'general',
        subject: form.subject.trim(),
        message: form.message.trim(),
        amount: form.amount !== '' ? form.amount : null,
        priority: form.priority || 'normal',
        vehicle_no: form.vehicle_no.trim() || null,
        party_name: form.party_name.trim() || null,
        branch_name: (form.branch_name || branchNameFromMaster || '').trim() || '—',
        branch_id: branchId || null,
        requester_id: userId,
        requester_name: userName,
        requester_email: userEmail,
        requester_role: userRole,
        recipients: form.recipients || [],
      });
      if (!record) return;
      setForm(emptyForm());
      if (canSent) goFolder('sent');
      await load();
      setSelectedId(record.id);
    } catch (err) {
      console.error(err);
      toast.error('Failed to send request: ' + (err?.message || err));
    } finally {
      setSaving(false);
    }
  };

  const canDecideSelected =
    selected &&
    canInbox &&
    (selected.status || 'pending') === 'pending' &&
    addressedToMe(selected);

  const decide = async (decision) => {
    if (!canDecideSelected) return;
    if ((selected.status || 'pending') !== 'pending') return;
    setActing(true);
    try {
      const now = new Date().toISOString();
      const patch = {
        ...selected,
        status: decision,
        admin_note: adminNote.trim() || null,
        reviewed_by_id: userId,
        reviewed_by_name: userName,
        reviewed_at: now,
        read_by_admin: 1,
        notify_requester: 1,
        updated_at: now,
      };
      await dbOperations.update(STORE, selected.id, patch);
      broadcastDataChange(STORE, 'updated', { id: selected.id });
      toast.success(
        decision === 'approved'
          ? 'Approved — requester will see the decision in Sent/History'
          : 'Rejected — requester will see the decision in Sent/History'
      );
      setAdminNote('');
      await load();
      if (canHistory) goFolder('history');
    } catch (err) {
      console.error(err);
      toast.error('Failed to update request');
    } finally {
      setActing(false);
    }
  };

  const tabs = [
    canInbox && {
      id: 'inbox',
      label: unreadCount > 0 ? `Inbox (${unreadCount})` : pendingCount > 0 ? `Inbox (${pendingCount})` : 'Inbox',
      icon: Inbox,
    },
    canRequest && { id: 'request', label: 'New Request', icon: PenSquare },
    canSent && { id: 'sent', label: 'Sent', icon: Send },
    canHistory && { id: 'history', label: 'History', icon: Archive },
  ].filter(Boolean);

  if (!accessLoading && !loggedIn) {
    return (
      <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark-card p-8 text-center text-gray-500">
        Please log in to use Approvals.
      </div>
    );
  }

  if (!accessLoading && !canInbox && !canRequest && !canSent && !canHistory) {
    return (
      <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark-card p-8 text-center text-gray-500">
        Approvals is not enabled for your role. Ask Master Admin to grant access.
      </div>
    );
  }

  const requestForm = (
    <form onSubmit={submitRequest} className="max-w-3xl space-y-4">
      <p className="text-sm text-gray-500">
        Sending as <strong className="text-gray-800 dark:text-gray-100">{userName}</strong>
        {userRole ? ` · ${userRole}` : ''}
        {branchNameFromMaster ? ` · ${branchNameFromMaster}` : ''}
        {userId ? (
          <span className="text-[11px] text-gray-400 ml-1 font-mono">(UID {String(userId).slice(0, 8)}…)</span>
        ) : null}
      </p>

      <RecipientSelect
        value={form.recipients || []}
        mode={form.recipientMode || 'multi'}
        excludeUserId={userId}
        onModeChange={(m) => setForm((f) => ({ ...f, recipientMode: m }))}
        onChange={(rows) => setForm((f) => ({ ...f, recipients: rows }))}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-semibold text-gray-600">Type *</label>
          <select
            value={form.request_type}
            onChange={(e) => setForm((f) => ({ ...f, request_type: e.target.value }))}
            className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600"
          >
            {REQUEST_TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-xs font-semibold text-gray-600">Priority</label>
          <select
            value={form.priority}
            onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}
            className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600"
          >
            {APPROVAL_PRIORITIES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label className="text-xs font-semibold text-gray-600">Subject *</label>
        <input
          required
          value={form.subject}
          onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
          className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600"
          placeholder="Short title"
        />
      </div>
      <div>
        <label className="text-xs font-semibold text-gray-600">Message *</label>
        <textarea
          required
          rows={5}
          value={form.message}
          onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
          className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600"
          placeholder="Explain what you need approved…"
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-semibold text-gray-600">Your Branch</label>
          <input
            value={form.branch_name}
            onChange={(e) => setForm((f) => ({ ...f, branch_name: e.target.value }))}
            list="approval-branch-suggestions"
            className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600"
            placeholder="Khategaon / Sahil / Head Office…"
          />
          <datalist id="approval-branch-suggestions">
            {(branches || []).map((b) => (
              <option key={b.id} value={b.name || b.code || ''} />
            ))}
            <option value="Khategaon" />
            <option value="Sahil" />
            <option value="Head Office" />
          </datalist>
        </div>
        <div>
          <label className="text-xs font-semibold text-gray-600">Amount (₹)</label>
          <input
            type="number"
            min="0"
            step="0.01"
            value={form.amount}
            onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
            className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-gray-600">Vehicle No</label>
          <input
            value={form.vehicle_no}
            onChange={(e) => setForm((f) => ({ ...f, vehicle_no: e.target.value }))}
            className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-gray-600">Party Name</label>
          <input
            value={form.party_name}
            onChange={(e) => setForm((f) => ({ ...f, party_name: e.target.value }))}
            className="mt-1 w-full px-3 py-2 rounded-lg border dark:bg-gray-800 dark:border-gray-600"
          />
        </div>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="submit" disabled={saving}>
          <Send className="h-4 w-4 mr-2" />
          {saving ? 'Sending…' : 'Send Request'}
        </Button>
      </div>
    </form>
  );

  const mailboxPanel = (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-h-[520px]">
      <section className="rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-900/30 flex flex-col overflow-hidden">
        <div className="p-3 border-b border-gray-100 dark:border-gray-700">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search subject, person, branch, vehicle…"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm"
            />
          </div>
          {canInbox && folder === 'inbox' && unreadCount > 0 && (
            <div className="mt-2 px-2 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 text-xs font-medium flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {unreadCount} unread waiting
            </div>
          )}
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800">
          {loading && (
            <p className="p-6 text-center text-sm text-gray-500">Loading mailbox…</p>
          )}
            {!loading && filtered.length === 0 && (
              <p className="p-8 text-center text-sm text-gray-500">
                {folder === 'inbox'
                  ? 'Your personal inbox is empty'
                  : folder === 'sent'
                    ? 'No sent requests yet'
                    : 'No history yet'}
              </p>
            )}
            {filtered.map((r) => {
              const st = statusMeta(r.status || 'pending');
              const active = r.id === selectedId;
              const unread = folder === 'inbox' && isUnreadForMe(r, userId);
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedId(r.id)}
                className={`w-full text-left px-3 py-3 transition-colors ${
                  active
                    ? 'bg-red-50 dark:bg-red-950/30'
                    : 'hover:bg-white dark:hover:bg-gray-800/60'
                }`}
              >
                <div className="flex items-start gap-2">
                  {unread && (
                    <span className="mt-1.5 h-2 w-2 rounded-full bg-brand-red shrink-0" />
                  )}
                  <div className={`min-w-0 flex-1 ${unread ? '' : 'pl-4'}`}>
                    <div className="flex items-center justify-between gap-2">
                      <p
                        className={`text-sm truncate ${
                          unread
                            ? 'font-extrabold text-gray-900 dark:text-white'
                            : 'font-semibold text-gray-800 dark:text-gray-100'
                        }`}
                      >
                        {r.subject || '(No subject)'}
                      </p>
                      <span className="text-[10px] text-gray-400 shrink-0">
                        {formatWhen(r.created_at)}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 truncate mt-0.5">
                      {r.requester_name || 'Unknown'}
                      {r.branch_name ? ` · ${r.branch_name}` : ''}
                      {r.requester_role ? ` · ${r.requester_role}` : ''}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      <span
                        className="text-[10px] font-bold uppercase tracking-wide"
                        style={{ color: priorityColor(r.priority) }}
                      >
                        {r.priority || 'normal'}
                      </span>
                      <span
                        className="text-[10px] px-1.5 py-0.5 rounded font-semibold"
                        style={{ color: st.color, background: st.bg }}
                      >
                        {st.label}
                      </span>
                      <span className="text-[10px] text-gray-400 truncate">
                        {typeLabel(r.request_type)}
                      </span>
                      {r.vehicle_no && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium tracking-wide">
                          {r.vehicle_no}
                        </span>
                      )}
                      {r.party_name && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium truncate max-w-[9rem]">
                          {r.party_name}
                        </span>
                      )}
                      {r.amount != null && r.amount !== '' && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 font-semibold">
                          ₹{Number(r.amount || 0).toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark-card flex flex-col overflow-hidden">
        {!selected ? (
          <div className="flex-1 flex items-center justify-center p-8 text-sm text-gray-500">
            Select a message to read
          </div>
        ) : (
          <>
            <div className="p-4 border-b border-gray-100 dark:border-gray-700 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-lg font-bold text-gray-900 dark:text-white leading-snug">
                  {selected.subject}
                </h2>
                {(() => {
                  const st = statusMeta(selected.status || 'pending');
                  const Icon = st.icon;
                  return (
                    <span
                      className="inline-flex items-center gap-1 text-xs font-bold px-2 py-1 rounded-full shrink-0"
                      style={{ color: st.color, background: st.bg }}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {st.label}
                    </span>
                  );
                })()}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
                <span className="inline-flex items-center gap-1">
                  <User className="h-3.5 w-3.5" />
                  {selected.requester_name}
                  {selected.requester_role ? ` (${selected.requester_role})` : ''}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Building2 className="h-3.5 w-3.5" />
                  {selected.branch_name || '—'}
                </span>
                <span>{formatWhen(selected.created_at)}</span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-gray-50 dark:bg-gray-900 p-3">
                  <p className="text-[10px] uppercase font-bold text-gray-400">Type</p>
                  <p className="font-semibold mt-0.5">{typeLabel(selected.request_type)}</p>
                </div>
                <div className="rounded-lg bg-gray-50 dark:bg-gray-900 p-3">
                  <p className="text-[10px] uppercase font-bold text-gray-400">Priority</p>
                  <p className="font-semibold mt-0.5" style={{ color: priorityColor(selected.priority) }}>
                    {(selected.priority || 'normal').toUpperCase()}
                  </p>
                </div>
                {Array.isArray(selected.recipient_names) && selected.recipient_names.length > 0 && (
                  <div className="rounded-lg bg-gray-50 dark:bg-gray-900 p-3 col-span-2">
                    <p className="text-[10px] uppercase font-bold text-gray-400">Sent to</p>
                    <p className="font-semibold mt-0.5">{selected.recipient_names.join(', ')}</p>
                  </div>
                )}
                {selected.amount != null && selected.amount !== '' && (
                  <div className="rounded-lg bg-gray-50 dark:bg-gray-900 p-3">
                    <p className="text-[10px] uppercase font-bold text-gray-400">Amount</p>
                    <p className="font-semibold mt-0.5">
                      ₹{Number(selected.amount || 0).toLocaleString('en-IN')}
                    </p>
                  </div>
                )}
                {selected.vehicle_no && (
                  <div className="rounded-lg bg-gray-50 dark:bg-gray-900 p-3">
                    <p className="text-[10px] uppercase font-bold text-gray-400">Vehicle</p>
                    <p className="font-semibold mt-0.5 tracking-wide">{selected.vehicle_no}</p>
                  </div>
                )}
                {selected.party_name && (
                  <div className="rounded-lg bg-gray-50 dark:bg-gray-900 p-3 col-span-2">
                    <p className="text-[10px] uppercase font-bold text-gray-400">Party</p>
                    <p className="font-semibold mt-0.5">{selected.party_name}</p>
                  </div>
                )}
                {(selected.reference_id || selected.reference_type) && (
                  <div className="rounded-lg bg-gray-50 dark:bg-gray-900 p-3 col-span-2">
                    <p className="text-[10px] uppercase font-bold text-gray-400">Reference</p>
                    <p className="font-semibold mt-0.5">
                      {selected.reference_type ? `${selected.reference_type} · ` : ''}
                      {selected.reference_id || '—'}
                    </p>
                  </div>
                )}
              </div>

              {selected.notify_requester &&
                String(selected.requester_id || '') === String(userId) &&
                (selected.status === 'approved' || selected.status === 'rejected') && (
                  <div
                    className={`rounded-lg border p-3 text-sm font-medium ${
                      selected.status === 'approved'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-red-200 bg-red-50 text-red-800'
                    }`}
                  >
                    Your request was {selected.status}
                    {selected.reviewed_by_name ? ` by ${selected.reviewed_by_name}` : ''}.
                    {selected.admin_note ? ` Note: ${selected.admin_note}` : ''}
                  </div>
                )}

              <div>
                <p className="text-[10px] uppercase font-bold text-gray-400 mb-1">Message</p>
                <div className="rounded-lg border border-gray-100 dark:border-gray-700 p-3 whitespace-pre-wrap text-gray-800 dark:text-gray-100 leading-relaxed">
                  {selected.message || '—'}
                </div>
              </div>

              {(selected.admin_note || selected.reviewed_at) && (
                <div className="rounded-lg border border-emerald-100 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/20 p-3">
                  <p className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-300 mb-1">
                    Admin decision
                  </p>
                  <p className="text-xs text-gray-600 dark:text-gray-300 mb-1">
                    {selected.reviewed_by_name || 'Admin'} · {formatWhen(selected.reviewed_at)}
                  </p>
                  {selected.admin_note && (
                    <p className="whitespace-pre-wrap text-gray-800 dark:text-gray-100">
                      {selected.admin_note}
                    </p>
                  )}
                </div>
              )}
            </div>

            {canDecideSelected && folder === 'inbox' && (
              <div className="p-4 border-t border-gray-100 dark:border-gray-700 space-y-3 bg-gray-50/80 dark:bg-gray-900/40">
                <textarea
                  value={adminNote}
                  onChange={(e) => setAdminNote(e.target.value)}
                  rows={2}
                  placeholder="Admin note (optional)…"
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm"
                />
                <div className="flex gap-2">
                  <Button
                    type="button"
                    className="flex-1 bg-emerald-600 hover:bg-emerald-700"
                    disabled={acting}
                    onClick={() => decide('approved')}
                  >
                    <CheckCircle2 className="h-4 w-4 mr-2" />
                    Approve
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    className="flex-1 !text-red-600 !border-red-200 hover:!bg-red-50"
                    disabled={acting}
                    onClick={() => decide('rejected')}
                  >
                    <XCircle className="h-4 w-4 mr-2" />
                    Reject
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between">
        <h1 className="text-2xl font-bold text-brand-dark dark:text-dark-text mb-2 sm:mb-0">
          Approvals
        </h1>
        <div className="flex items-center space-x-2">
          <Button type="button" variant="secondary" onClick={load} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 10, scale: 1 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.3, ease: 'easeOut' }}
        className="bg-white dark:bg-dark-card p-4 sm:p-6 rounded-xl shadow-card dark:shadow-dark-card border border-gray-100 dark:border-gray-700"
      >
        <div className="border-b border-gray-200 dark:border-gray-700">
          <nav className="-mb-px flex space-x-4 sm:space-x-8 overflow-x-auto" aria-label="Tabs">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = folder === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => goFolder(tab.id)}
                  className={`relative whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm focus:outline-none transition-colors inline-flex items-center gap-2 ${
                    active
                      ? 'border-brand-red text-brand-red'
                      : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-brand-red'
                  }`}
                >
                  {active && (
                    <motion.div
                      layoutId="approvals-tab-underline"
                      className="absolute bottom-[-1px] left-0 right-0 h-0.5 bg-brand-red"
                      transition={{ duration: 0.2, ease: 'easeOut', type: 'tween' }}
                    />
                  )}
                  <Icon className="h-4 w-4" />
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>
        <div className="pt-6">
          {folder === 'request' ? requestForm : mailboxPanel}
        </div>
      </motion.div>
    </div>
  );
}
