import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Plug, CheckCircle2, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import { getEtimeofficeStatus, syncEtimeofficeAttendance, testEtimeofficeConnection } from '@/api/etimeoffice';
import { dbOperations } from '@/lib/db';
import { broadcastDataChange } from '@/utils/dataSync';

const todayISO = () => new Date().toISOString().slice(0, 10);

const daysAgoISO = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
};

const EtimeofficeTab = () => {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [fromDate, setFromDate] = useState(() => daysAgoISO(7));
  const [toDate, setToDate] = useState(todayISO);
  const [empCode, setEmpCode] = useState('ALL');
  const [lastResult, setLastResult] = useState(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getEtimeofficeStatus();
      setStatus(data);
    } catch (e) {
      console.error(e);
      toast.error(e?.message || 'Failed to load eTimeOffice status');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const onTest = async () => {
    setBusy('test');
    try {
      const data = await testEtimeofficeConnection(empCode || 'ALL');
      setLastResult({ type: 'test', data });
      toast.success(`Connected — ${data.punch_count ?? 0} punches in sample window`);
    } catch (e) {
      toast.error(e?.detail || e?.message || 'Connection test failed');
    } finally {
      setBusy('');
    }
  };

  const onSync = async () => {
    setBusy('sync');
    try {
      const data = await syncEtimeofficeAttendance({
        fromDate,
        toDate,
        empCode: empCode || 'ALL',
      });
      setLastResult({ type: 'sync', data });
      const unmapped = Array.isArray(data.unmapped) && data.unmapped.length
        ? data.unmapped.map((u) => (u.name ? `${u.empcode} (${u.name})` : u.empcode))
        : (data.unmapped_empcodes || []);
      const created = data.created || 0;
      const updated = data.updated || 0;
      const kept = data.skipped_existing || 0;

      if (unmapped.length) {
        toast.error(`data not match — Emp Code: ${unmapped.join(', ')}`);
      }
      if (!created && !updated && !kept && !unmapped.length) {
        toast.error('data not match — no machine punches for this range / Emp code');
      } else if (created || updated || kept) {
        const bits = [`Attendance marks added: ${created}`];
        if (updated) bits.push(`${updated} OT days re-priced from machine`);
        if (kept) bits.push(`${kept} days already in CRM (unchanged)`);
        toast.success(bits.join(' · '));
      }
      const deductions = Array.isArray(data.short_hours_deductions) ? data.short_hours_deductions : [];
      if (deductions.length) {
        toast.warning(
          `Short-hours deduction (over 24h/month): ` +
            deductions
              .map((d) => `${d.name || d.labour_id} ${d.month} −₹${Number(d.deduction || 0).toFixed(0)}`)
              .join(', ')
        );
      }
      try {
        await dbOperations.refreshFromApi('labour_attendance');
      } catch {
        /* ignore */
      }
      broadcastDataChange('labour_attendance', 'synced', { source: 'etimeoffice' });
    } catch (e) {
      toast.error(e?.detail || e?.message || 'Sync failed');
    } finally {
      setBusy('');
    }
  };

  if (loading && !status) {
    return (
      <div className="flex items-center justify-center py-12 text-gray-500">
        Loading attendance integration…
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-3xl">
      <Card className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
              Team Office / eTimeOffice
            </h3>
            <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
              Machine only fills <strong>missing</strong> attendance marks (status, IN/OUT) when you press Sync.
              Existing CRM rows, payment, vouchers and ledger are never changed.
              Set each employee&apos;s <strong>Attendance Emp Code</strong> to match the machine
              (e.g. 0007, 0012).
            </p>
          </div>
          {status?.configured ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700 bg-green-50 border border-green-200 px-2 py-1 rounded">
              <CheckCircle2 className="h-3.5 w-3.5" /> Configured
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2 py-1 rounded">
              <AlertCircle className="h-3.5 w-3.5" /> Credentials missing
            </span>
          )}
        </div>

        <dl className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
          <div>
            <dt className="text-gray-500">Corporate ID</dt>
            <dd className="font-medium dark:text-white">{status?.corp_id || '—'}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Username</dt>
            <dd className="font-medium dark:text-white">{status?.username || '—'}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Auto sync</dt>
            <dd className="font-medium dark:text-white">
              {status?.auto_sync ? `Every ${status.sync_interval_min || 30} min` : 'Off (button only)'}
            </dd>
          </div>
          <div>
            <dt className="text-gray-500">Late after</dt>
            <dd className="font-medium dark:text-white">{status?.late_after || '10:00'}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Lookback</dt>
            <dd className="font-medium dark:text-white">{status?.lookback_days || 7} days</dd>
          </div>
          <div>
            <dt className="text-gray-500">API</dt>
            <dd className="font-medium dark:text-white text-xs break-all">{status?.base_url || '—'}</dd>
          </div>
        </dl>
      </Card>

      <Card className="p-4 space-y-3">
        <h4 className="font-semibold text-gray-900 dark:text-white">Manual sync</h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs text-gray-500 mb-1">From date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full p-2 border rounded-lg bg-white dark:bg-dark-card dark:border-gray-600 dark:text-dark-text"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">To date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full p-2 border rounded-lg bg-white dark:bg-dark-card dark:border-gray-600 dark:text-dark-text"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Emp code</label>
            <input
              type="text"
              value={empCode}
              onChange={(e) => setEmpCode(e.target.value)}
              placeholder="ALL or 0007"
              className="w-full p-2 border rounded-lg bg-white dark:bg-dark-card dark:border-gray-600 dark:text-dark-text"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={onTest} disabled={!!busy || !status?.configured}>
            <Plug className={`h-4 w-4 mr-2 ${busy === 'test' ? 'animate-pulse' : ''}`} />
            Test connection
          </Button>
          <Button onClick={onSync} disabled={!!busy || !status?.configured}>
            <RefreshCw className={`h-4 w-4 mr-2 ${busy === 'sync' ? 'animate-spin' : ''}`} />
            Sync attendance
          </Button>
          <Button variant="ghost" onClick={loadStatus} disabled={!!busy}>
            Refresh status
          </Button>
        </div>
      </Card>

      {lastResult?.data && (
        <Card className="p-4">
          <h4 className="font-semibold mb-2 dark:text-white">
            Last {lastResult.type === 'sync' ? 'sync' : 'test'} result
          </h4>
          <pre className="text-xs overflow-auto max-h-64 bg-gray-50 dark:bg-gray-900 p-3 rounded border dark:border-gray-700 dark:text-gray-200">
            {JSON.stringify(lastResult.data, null, 2)}
          </pre>
        </Card>
      )}
    </div>
  );
};

export default EtimeofficeTab;
