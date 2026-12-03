import { useState, useEffect, useMemo } from 'react';
import {
  FileText, Download, Search, Calendar, Eye, Lock, X, RotateCcw,
} from 'lucide-react';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { dbOperations } from '@/lib/db';
import { toast } from 'sonner';
import {
  normalizeAuditLog,
  clearAllAuditLogs,
  getAuditRestoreSnapshot,
  restoreFromAuditLog,
} from '@/utils/auditLogger';
import { USER_MANAGEMENT_PASSWORD } from '@/constants/userManagementGate';

const formatDateTime = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
};

const actionBadge = (actionType) => {
  const a = String(actionType || '').toUpperCase();
  if (a === 'CREATE' || a.includes('CREATED') || a === 'ADD') {
    return 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200';
  }
  if (a === 'DELETE' || a.includes('DELETED') || a === 'CLEAR') {
    return 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200';
  }
  if (a === 'UPDATE' || a.includes('UPDATED') || a.includes('CHANGE')) {
    return 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200';
  }
  if (a === 'RESTORE') {
    return 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200';
  }
  return 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200';
};

const AuditDetailModal = ({ log, onClose, onRestored }) => {
  const [restoring, setRestoring] = useState(false);
  const canRestore = Boolean(log && getAuditRestoreSnapshot(log));

  const handleRestore = async () => {
    if (!log || !canRestore || restoring) return;
    const store = log.entityType || 'record';
    const ok = window.confirm(
      `Restore this ${store} record from audit snapshot?\n\nCurrent data (if any) will be overwritten with the saved JSON.`
    );
    if (!ok) return;

    setRestoring(true);
    try {
      const result = await restoreFromAuditLog(log);
      toast.success(
        result.mode === 'insert'
          ? `Restored ${result.storeName} (re-created)`
          : result.mode === 'undelete'
            ? `Restored ${result.storeName} (undeleted)`
            : `Restored ${result.storeName}`
      );
      if (typeof onRestored === 'function') await onRestored(result);
      onClose();
    } catch (err) {
      console.error('Audit restore failed:', err);
      toast.error(err?.message || 'Restore failed');
    } finally {
      setRestoring(false);
    }
  };

  if (!log) return null;

  const jsonPayload = {
    id: log.id,
    createdAt: log.createdAt,
    user: { id: log.userId, name: log.userName },
    branch: { id: log.branchId, name: log.branchName },
    action: log.actionType,
    entity: { type: log.entityType, id: log.entityId },
    description: log.description,
    details: log.details,
    metadata: log.metadata,
    data_json: log.data_json,
  };

  return (
    <Modal isOpen={!!log} onClose={onClose} title="Audit Log Detail" size="xl">
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <div>
            <p className="text-xs font-semibold uppercase text-gray-500">Date & Time</p>
            <p className="font-medium dark:text-dark-text flex items-center gap-1.5 mt-0.5">
              <Calendar className="h-3.5 w-3.5 text-gray-400" />
              {formatDateTime(log.createdAt)}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase text-gray-500">User</p>
            <p className="font-medium dark:text-dark-text mt-0.5">{log.userName}</p>
            <p className="text-[11px] text-gray-500">{log.userId}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase text-gray-500">Branch</p>
            <p className="font-medium dark:text-dark-text mt-0.5">{log.branchName || '—'}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase text-gray-500">Action</p>
            <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-xs font-semibold ${actionBadge(log.actionType)}`}>
              {String(log.actionType || '').replace(/_/g, ' ')}
            </span>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase text-gray-500">Entity</p>
            <p className="font-medium dark:text-dark-text mt-0.5">{log.entityType}</p>
            {log.entityId ? (
              <p className="text-[11px] text-gray-500 font-mono break-all">{log.entityId}</p>
            ) : null}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase text-gray-500">Description</p>
            <p className="dark:text-dark-text mt-0.5">{log.description}</p>
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold uppercase text-gray-500 mb-1">JSON (SQL)</p>
          <pre className="max-h-72 overflow-auto rounded-lg border dark:border-gray-700 bg-gray-50 dark:bg-gray-900/60 p-3 text-[11px] font-mono leading-relaxed whitespace-pre-wrap break-words">
            {JSON.stringify(jsonPayload, null, 2)}
          </pre>
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t dark:border-gray-700">
          <Button type="button" variant="secondary" onClick={onClose} disabled={restoring}>
            <X className="h-4 w-4 mr-1" /> Close
          </Button>
          <Button
            type="button"
            onClick={handleRestore}
            disabled={!canRestore || restoring}
            title={canRestore ? 'Restore this snapshot into the live table' : 'No restoreable snapshot in this log'}
            className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50"
          >
            <RotateCcw className={`h-4 w-4 mr-1 ${restoring ? 'animate-spin' : ''}`} />
            {restoring ? 'Restoring…' : 'Restore'}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

const ClearPasswordModal = ({ isOpen, onClose, onConfirm }) => {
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
    <Modal isOpen={isOpen} onClose={onClose} title="Clear Audit Logs">
      <div className="space-y-4">
        <div className="flex items-start gap-3 p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm dark:bg-red-900/20 dark:border-red-800 dark:text-red-200">
          <Lock className="h-4 w-4 shrink-0 mt-0.5" />
          <p>
            Saare audit logs permanently clear ho jayenge. Password enter karke confirm karein.
            Edit allowed nahi hai — sirf clear.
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
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="button" onClick={submit} disabled={busy} className="bg-red-600 hover:bg-red-700">
            {busy ? 'Clearing…' : 'Clear All Logs'}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

const AuditLogsTab = () => {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterAction, setFilterAction] = useState('All');
  const [filterEntity, setFilterEntity] = useState('All');
  const [dateRange, setDateRange] = useState({ start: '', end: '' });
  const [viewLog, setViewLog] = useState(null);
  const [clearOpen, setClearOpen] = useState(false);

  const loadLogs = async () => {
    setLoading(true);
    try {
      const allLogs = await dbOperations.getAll('audit_logs');
      const normalized = (allLogs || [])
        .map(normalizeAuditLog)
        .filter(Boolean)
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      setLogs(normalized);
    } catch (error) {
      console.error('Error loading audit logs:', error);
      toast.error('Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
  }, []);

  const actionTypes = useMemo(
    () => [...new Set(logs.map((l) => l.actionType).filter(Boolean))].sort(),
    [logs]
  );
  const entityTypes = useMemo(
    () => [...new Set(logs.map((l) => l.entityType).filter(Boolean))].sort(),
    [logs]
  );

  const filteredLogs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return logs.filter((log) => {
      const searchMatch =
        !q ||
        [
          log.description,
          log.userName,
          log.branchName,
          log.entityType,
          log.actionType,
          log.entityId,
        ]
          .map((v) => String(v || '').toLowerCase())
          .some((s) => s.includes(q));

      const actionMatch = filterAction === 'All' || log.actionType === filterAction;
      const entityMatch = filterEntity === 'All' || log.entityType === filterEntity;

      let dateMatch = true;
      if (dateRange.start || dateRange.end) {
        const logDate = new Date(log.createdAt || 0);
        if (dateRange.start) {
          const startDate = new Date(dateRange.start);
          startDate.setHours(0, 0, 0, 0);
          if (logDate < startDate) dateMatch = false;
        }
        if (dateRange.end) {
          const endDate = new Date(dateRange.end);
          endDate.setHours(23, 59, 59, 999);
          if (logDate > endDate) dateMatch = false;
        }
      }

      return searchMatch && actionMatch && entityMatch && dateMatch;
    });
  }, [logs, searchTerm, filterAction, filterEntity, dateRange]);

  const exportLogs = () => {
    try {
      const headers = ['Date & Time', 'User', 'Branch', 'Action', 'Entity', 'Description'];
      const rows = filteredLogs.map((log) => [
        formatDateTime(log.createdAt),
        log.userName,
        log.branchName,
        log.actionType,
        log.entityType,
        log.description,
      ]);
      const csv = [
        headers.join(','),
        ...rows.map((row) => row.map((cell) => `"${String(cell || '').replace(/"/g, '""')}"`).join(',')),
      ].join('\n');
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `audit_logs_${new Date().toISOString().split('T')[0]}.csv`;
      link.click();
      toast.success('Audit logs exported');
    } catch (error) {
      console.error('Error exporting logs:', error);
      toast.error('Failed to export logs');
    }
  };

  const handleClear = async () => {
    try {
      const n = await clearAllAuditLogs();
      toast.success(`Cleared ${n} audit logs`);
      await loadLogs();
    } catch (err) {
      toast.error(err?.message || 'Clear failed');
      throw err;
    }
  };

  if (loading && !logs.length) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <AuditDetailModal
        log={viewLog}
        onClose={() => setViewLog(null)}
        onRestored={loadLogs}
      />
      <ClearPasswordModal
        isOpen={clearOpen}
        onClose={() => setClearOpen(false)}
        onConfirm={handleClear}
      />

      <Card className="p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <FileText className="text-blue-600" size={24} />
            <div>
              <h3 className="text-xl font-bold dark:text-dark-text">Audit Logs</h3>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                Add / update / delete history — view only (JSON in SQL)
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={exportLogs} className="bg-green-600 hover:bg-green-700">
              <Download size={16} className="mr-1.5" />
              Export
            </Button>
            <Button
              type="button"
              onClick={() => setClearOpen(true)}
              className="bg-red-600 hover:bg-red-700"
              title="Password protected"
            >
              <Lock size={16} className="mr-1.5" />
              Clear
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-2 mb-4">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input
              type="text"
              placeholder="Search user, branch, entity, description…"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 p-2 border rounded-lg text-sm dark:bg-gray-800 dark:border-gray-700 dark:text-dark-text"
            />
          </div>
          <select
            value={filterAction}
            onChange={(e) => setFilterAction(e.target.value)}
            className="p-2 border rounded-lg text-sm dark:bg-gray-800 dark:border-gray-700 dark:text-dark-text"
          >
            <option value="All">All Actions</option>
            {actionTypes.map((action) => (
              <option key={action} value={action}>{String(action).replace(/_/g, ' ')}</option>
            ))}
          </select>
          <select
            value={filterEntity}
            onChange={(e) => setFilterEntity(e.target.value)}
            className="p-2 border rounded-lg text-sm dark:bg-gray-800 dark:border-gray-700 dark:text-dark-text"
          >
            <option value="All">All Entities</option>
            {entityTypes.map((ent) => (
              <option key={ent} value={ent}>{ent}</option>
            ))}
          </select>
          <div className="flex gap-1">
            <input
              type="date"
              value={dateRange.start}
              onChange={(e) => setDateRange({ ...dateRange, start: e.target.value })}
              className="flex-1 p-2 border rounded-lg text-sm dark:bg-gray-800 dark:border-gray-700 dark:text-dark-text"
            />
            <input
              type="date"
              value={dateRange.end}
              onChange={(e) => setDateRange({ ...dateRange, end: e.target.value })}
              className="flex-1 p-2 border rounded-lg text-sm dark:bg-gray-800 dark:border-gray-700 dark:text-dark-text"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-4">
          <div className="bg-blue-50 dark:bg-blue-900/20 p-3 rounded-lg">
            <div className="text-xs text-gray-600 dark:text-gray-400">Total</div>
            <div className="text-xl font-bold text-blue-600">{logs.length}</div>
          </div>
          <div className="bg-green-50 dark:bg-green-900/20 p-3 rounded-lg">
            <div className="text-xs text-gray-600 dark:text-gray-400">Showing</div>
            <div className="text-xl font-bold text-green-600">{filteredLogs.length}</div>
          </div>
          <div className="bg-emerald-50 dark:bg-emerald-900/20 p-3 rounded-lg">
            <div className="text-xs text-gray-600 dark:text-gray-400">Adds</div>
            <div className="text-xl font-bold text-emerald-600">
              {logs.filter((l) => l.actionType === 'CREATE').length}
            </div>
          </div>
          <div className="bg-red-50 dark:bg-red-900/20 p-3 rounded-lg">
            <div className="text-xs text-gray-600 dark:text-gray-400">Deletes</div>
            <div className="text-xl font-bold text-red-600">
              {logs.filter((l) => l.actionType === 'DELETE').length}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border dark:border-gray-700">
          <table className="w-full text-sm dark:text-dark-text-secondary">
            <thead className="bg-gray-50 dark:bg-gray-700 text-left">
              <tr>
                <th className="px-2 py-2">Date & Time</th>
                <th className="px-2 py-2">User</th>
                <th className="px-2 py-2">Branch</th>
                <th className="px-2 py-2">Action</th>
                <th className="px-2 py-2">Entity</th>
                <th className="px-2 py-2">Description</th>
                <th className="px-2 py-2 text-right">View</th>
              </tr>
            </thead>
            <tbody>
              {filteredLogs.length > 0 ? (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="border-t dark:border-gray-700 even:bg-gray-50 dark:even:bg-gray-800/50">
                    <td className="px-2 py-2 whitespace-nowrap text-xs">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="px-2 py-2 font-medium dark:text-dark-text">{log.userName}</td>
                    <td className="px-2 py-2">{log.branchName || '—'}</td>
                    <td className="px-2 py-2">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${actionBadge(log.actionType)}`}>
                        {String(log.actionType || '').replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-2 py-2 text-xs">{log.entityType}</td>
                    <td className="px-2 py-2 max-w-[280px]">
                      <p className="line-clamp-2" title={log.description}>{log.description}</p>
                    </td>
                    <td className="px-2 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => setViewLog(log)}
                        className="p-1 rounded hover:bg-blue-50 dark:hover:bg-gray-700"
                        title="View details / JSON"
                      >
                        <Eye className="h-4 w-4 text-blue-600" />
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="text-center p-8 text-gray-500">
                    No audit logs found. New add / edit / delete actions will appear here.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {filteredLogs.length > 0 && (
          <p className="mt-3 text-xs text-gray-500 text-center">
            Showing {filteredLogs.length} of {logs.length} logs · Edit disabled · Eye = full JSON
          </p>
        )}
      </Card>
    </div>
  );
};

export default AuditLogsTab;
