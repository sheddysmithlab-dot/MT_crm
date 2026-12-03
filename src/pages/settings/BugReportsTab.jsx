import { useCallback, useEffect, useMemo, useState } from 'react';
import useBackgroundRefresh from '@/hooks/useBackgroundRefresh';
import {
  Bug, Check, Eye, Lock, RefreshCw, Trash2, X,
} from 'lucide-react';
import { toast } from 'sonner';
import { dbOperations } from '@/lib/db';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { USER_MANAGEMENT_PASSWORD } from '@/constants/userManagementGate';

const formatWhen = (iso) => {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const statusClass = (status) => {
  if (status === 'resolved') {
    return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200';
  }
  return 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200';
};

const DeleteSelectedModal = ({ isOpen, onClose, onConfirm, count }) => {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isOpen) setPassword('');
  }, [isOpen]);

  const submit = async () => {
    if (!password.trim()) {
      toast.error('Password required');
      return;
    }
    if (password !== USER_MANAGEMENT_PASSWORD) {
      toast.error('Invalid password');
      return;
    }
    setBusy(true);
    try {
      await onConfirm();
      setPassword('');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Delete Selected Bug Reports">
      <div className="space-y-4">
        <div className="flex items-start gap-3 p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm dark:bg-red-900/20 dark:border-red-800 dark:text-red-200">
          <Lock className="h-4 w-4 shrink-0 mt-0.5" />
          <p>
            Selected {count} bug report{count === 1 ? '' : 's'} permanently delete ho jayenge. Password enter karke confirm karein.
          </p>
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Password</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            className="w-full p-2 border rounded-lg dark:bg-gray-800 dark:border-gray-600 dark:text-dark-text"
            autoFocus
            placeholder="Enter password"
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="button" onClick={submit} disabled={busy} className="bg-red-600 hover:bg-red-700">
            {busy ? 'Deleting…' : 'Delete Selected'}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

const BugReportsTab = () => {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('open');
  const [selected, setSelected] = useState(null);
  const [busyId, setBusyId] = useState('');
  const [loadError, setLoadError] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await dbOperations.getAll('bug_reports', { forceRefresh: true });
      const sorted = (Array.isArray(list) ? list : [])
        .filter((row) => row && !row.deleted_at && row.status !== 'deleted')
        .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
      setRows(sorted);
      setSelectedIds((prev) => {
        if (!prev.size) return prev;
        const alive = new Set(sorted.map((row) => row.id));
        const next = new Set([...prev].filter((id) => alive.has(id)));
        return next.size === prev.size ? prev : next;
      });
      setLoadError('');
    } catch (err) {
      const message = err?.message || 'Bug reports load nahi hue';
      setLoadError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useBackgroundRefresh(load);

  const openRow = async (row) => {
    setSelected(row);
    if (row?.screenshot || !row?.id) return;
    try {
      const full = await dbOperations.getById('bug_reports', row.id);
      if (full?.id) setSelected((current) => (current?.id === row.id ? { ...row, ...full } : current));
    } catch {
      /* list text is already visible */
    }
  };

  const visible = useMemo(() => {
    if (filter === 'all') return rows;
    return rows.filter((row) => (row.status || 'open') === filter);
  }, [rows, filter]);

  const visibleIds = useMemo(() => visible.map((row) => row.id).filter(Boolean), [visible]);
  const selectedCount = useMemo(
    () => visibleIds.filter((id) => selectedIds.has(id)).length,
    [visibleIds, selectedIds]
  );
  const allVisibleSelected = visibleIds.length > 0 && selectedCount === visibleIds.length;
  const someVisibleSelected = selectedCount > 0 && !allVisibleSelected;

  const openCount = rows.filter((row) => (row.status || 'open') !== 'resolved').length;

  const toggleOne = (id) => {
    if (!id) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelectedIds((prev) => {
      if (allVisibleSelected) {
        const next = new Set(prev);
        visibleIds.forEach((id) => next.delete(id));
        return next;
      }
      const next = new Set(prev);
      visibleIds.forEach((id) => next.add(id));
      return next;
    });
  };

  const setStatus = async (row, status) => {
    setBusyId(row.id);
    try {
      const saved = await dbOperations.update('bug_reports', row.id, { status });
      setRows((prev) => prev.map((item) => (item.id === row.id ? { ...item, ...saved, status } : item)));
      setSelected((current) => (current?.id === row.id ? { ...current, ...saved, status } : current));
      toast.success(status === 'resolved' ? 'Marked resolved' : 'Reopened');
    } catch (err) {
      toast.error(err?.message || 'Status update nahi hua');
    } finally {
      setBusyId('');
    }
  };

  const remove = async (row) => {
    if (!window.confirm('Is bug report ko delete karna hai?')) return;
    setBusyId(row.id);
    try {
      await dbOperations.delete('bug_reports', row.id);
      setRows((prev) => prev.filter((item) => item.id !== row.id));
      setSelectedIds((prev) => {
        if (!prev.has(row.id)) return prev;
        const next = new Set(prev);
        next.delete(row.id);
        return next;
      });
      setSelected((current) => (current?.id === row.id ? null : current));
      toast.success('Bug report delete ho gaya');
    } catch (err) {
      toast.error(err?.message || 'Delete nahi hua');
    } finally {
      setBusyId('');
    }
  };

  const deleteSelected = async () => {
    const ids = [...selectedIds];
    if (!ids.length) return;
    let deleted = 0;
    for (const id of ids) {
      try {
        await dbOperations.delete('bug_reports', id);
        deleted += 1;
      } catch (err) {
        console.warn('[BugReports] delete selected failed', id, err?.message || err);
      }
    }
    const gone = new Set(ids);
    setRows((prev) => prev.filter((row) => !gone.has(row.id)));
    setSelectedIds(new Set());
    setSelected((current) => (current && gone.has(current.id) ? null : current));
    toast.success(`Deleted ${deleted} bug report${deleted === 1 ? '' : 's'}`);
  };

  return (
    <div className="space-y-4">
      <DeleteSelectedModal
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={deleteSelected}
        count={selectedCount}
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-brand-dark dark:text-dark-text flex items-center gap-2">
            <Bug className="h-5 w-5 text-brand-red" />
            Bug Reports
          </h2>
          <p className="text-sm text-gray-500 mt-0.5">
            Compact list — View pe full detail. Open: {openCount}
            {selectedCount > 0 ? ` · Selected: ${selectedCount}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {['open', 'resolved', 'all'].map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold capitalize ${
                filter === key
                  ? 'bg-brand-red text-white'
                  : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'
              }`}
            >
              {key}
            </button>
          ))}
          <button
            type="button"
            onClick={load}
            className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800"
            title="Refresh"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <Button
            type="button"
            onClick={() => setDeleteOpen(true)}
            disabled={selectedCount === 0}
            className="bg-red-600 hover:bg-red-700 disabled:opacity-50"
            title="Password protected"
          >
            <Trash2 className="h-4 w-4 mr-1.5" />
            Delete Selected
          </Button>
        </div>
      </div>

      {loading && rows.length === 0 ? (
        <p className="text-sm text-gray-500 py-8 text-center">Loading reports…</p>
      ) : null}

      {loadError ? (
        <p className="text-sm text-red-600">{loadError}</p>
      ) : null}

      {!loading && visible.length === 0 ? (
        <div className="py-12 text-center border border-dashed border-gray-200 dark:border-gray-700 rounded-xl">
          <Bug className="h-8 w-8 mx-auto text-gray-300 mb-2" />
          <p className="text-sm text-gray-500">Is filter me koi bug report nahi hai.</p>
        </div>
      ) : null}

      {visible.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border dark:border-gray-700">
          <table className="w-full text-sm dark:text-dark-text-secondary">
            <thead className="bg-gray-50 dark:bg-gray-700 text-left">
              <tr>
                <th className="px-2 py-2 w-12">
                  {/* span (not button): theme-1 forces all buttons to pill radius + gold border */}
                  <span
                    role="checkbox"
                    tabIndex={0}
                    aria-checked={allVisibleSelected ? 'true' : someVisibleSelected ? 'mixed' : 'false'}
                    title="Select all"
                    onClick={toggleSelectAll}
                    onKeyDown={(e) => {
                      if (e.key === ' ' || e.key === 'Enter') {
                        e.preventDefault();
                        toggleSelectAll();
                      }
                    }}
                    className={`h-5 w-5 shrink-0 rounded border-2 inline-flex items-center justify-center cursor-pointer transition-colors ${
                      allVisibleSelected
                        ? 'bg-brand-red border-brand-red text-white'
                        : someVisibleSelected
                          ? 'bg-brand-red/30 border-brand-red text-brand-red'
                          : 'bg-white border-gray-500 text-transparent hover:border-brand-red dark:bg-gray-900 dark:border-gray-400'
                    }`}
                  >
                    {allVisibleSelected || someVisibleSelected ? (
                      <Check className="h-3.5 w-3.5" strokeWidth={3} />
                    ) : null}
                  </span>
                </th>
                <th className="px-2 py-2 whitespace-nowrap">Date</th>
                <th className="px-2 py-2 whitespace-nowrap">Reporter</th>
                <th className="px-2 py-2 whitespace-nowrap">Status</th>
                <th className="px-2 py-2">Title</th>
                <th className="px-2 py-2 whitespace-nowrap">Source</th>
                <th className="px-2 py-2 text-right whitespace-nowrap">View</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const checked = selectedIds.has(row.id);
                return (
                  <tr
                    key={row.id}
                    className={`border-t dark:border-gray-700 even:bg-gray-50 dark:even:bg-gray-800/50 ${
                      checked ? 'bg-red-50/60 dark:bg-red-900/10' : ''
                    }`}
                  >
                    <td className="px-2 py-1.5">
                      <span
                        role="checkbox"
                        tabIndex={0}
                        aria-checked={checked}
                        aria-label={`Select ${row.title || row.details || 'bug report'}`}
                        onClick={() => toggleOne(row.id)}
                        onKeyDown={(e) => {
                          if (e.key === ' ' || e.key === 'Enter') {
                            e.preventDefault();
                            toggleOne(row.id);
                          }
                        }}
                        className={`h-5 w-5 shrink-0 rounded border-2 inline-flex items-center justify-center cursor-pointer transition-colors ${
                          checked
                            ? 'bg-brand-red border-brand-red text-white'
                            : 'bg-white border-gray-500 text-transparent hover:border-brand-red dark:bg-gray-900 dark:border-gray-400'
                        }`}
                      >
                        {checked ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : null}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-xs">
                      {formatWhen(row.created_at)}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-xs font-medium dark:text-dark-text max-w-[120px] truncate">
                      {row.reporter_name || 'User'}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap">
                      <span className={`inline-block px-1.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${statusClass(row.status)}`}>
                        {row.status || 'open'}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 max-w-[280px]">
                      <p className="truncate text-xs dark:text-dark-text" title={row.title || row.details}>
                        {row.title || row.details || 'Bug report'}
                      </p>
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-[10px] uppercase text-gray-500">
                      {row.source === 'error_popup' ? (
                        <span className="font-bold text-red-600">Error</span>
                      ) : (
                        <span>Manual</span>
                      )}
                    </td>
                    <td className="px-2 py-1.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openRow(row)}
                        className="p-1 rounded hover:bg-blue-50 dark:hover:bg-gray-700"
                        title="View full details"
                      >
                        <Eye className="h-4 w-4 text-blue-600" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {visible.length > 0 ? (
        <p className="text-xs text-gray-500 text-center">
          Showing {visible.length} of {rows.length}
          {selectedCount > 0 ? ` · ${selectedCount} selected` : ''}
          {' · Eye = full detail + screenshot'}
        </p>
      ) : null}

      <Modal
        isOpen={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.title || 'Bug report'}
        size="xl"
      >
        {selected ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-xs font-semibold uppercase text-gray-500">Date & Time</p>
                <p className="font-medium dark:text-dark-text mt-0.5">{formatWhen(selected.created_at)}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-gray-500">Status</p>
                <span className={`inline-block mt-0.5 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-full ${statusClass(selected.status)}`}>
                  {selected.status || 'open'}
                </span>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-gray-500">Reporter</p>
                <p className="font-medium dark:text-dark-text mt-0.5">{selected.reporter_name || 'User'}</p>
                <p className="text-[11px] text-gray-500">
                  {[selected.reporter_role, selected.reporter_email].filter(Boolean).join(' · ') || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-gray-500">Source</p>
                <p className="font-medium dark:text-dark-text mt-0.5">
                  {selected.source === 'error_popup' ? 'Error popup' : 'Manual report'}
                </p>
              </div>
              {selected.page_path ? (
                <div className="sm:col-span-2">
                  <p className="text-xs font-semibold uppercase text-gray-500">Page</p>
                  <p className="text-xs font-mono text-gray-500 mt-0.5 break-all">{selected.page_path}</p>
                </div>
              ) : null}
            </div>

            <div>
              <p className="text-xs font-semibold uppercase text-gray-500 mb-1">Details</p>
              <p className="text-sm whitespace-pre-wrap text-gray-800 dark:text-gray-100 rounded-lg border dark:border-gray-700 bg-gray-50 dark:bg-gray-900/60 p-3 max-h-48 overflow-auto">
                {selected.details || '—'}
              </p>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase text-gray-500 mb-1">Screenshot</p>
              {selected.screenshot ? (
                <img
                  src={selected.screenshot}
                  alt={selected.image_name || 'Screenshot'}
                  className="w-full max-h-[28rem] object-contain rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50"
                />
              ) : (
                <p className="text-xs text-gray-400">No screenshot attached.</p>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t dark:border-gray-700">
              <Button type="button" variant="secondary" onClick={() => setSelected(null)}>
                <X className="h-4 w-4 mr-1" /> Close
              </Button>
              {(selected.status || 'open') === 'resolved' ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busyId === selected.id}
                  onClick={() => setStatus(selected, 'open')}
                >
                  Reopen
                </Button>
              ) : (
                <Button
                  type="button"
                  disabled={busyId === selected.id}
                  onClick={() => setStatus(selected, 'resolved')}
                  className="bg-emerald-600 hover:bg-emerald-700"
                >
                  Mark resolved
                </Button>
              )}
              <Button
                type="button"
                disabled={busyId === selected.id}
                onClick={() => remove(selected)}
                className="bg-red-600 hover:bg-red-700"
              >
                <Trash2 className="h-4 w-4 mr-1" />
                Delete
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
};

export default BugReportsTab;
