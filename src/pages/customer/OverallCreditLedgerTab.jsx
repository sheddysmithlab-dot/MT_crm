import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { Download, Search, IndianRupee, X, Trash2, AlertTriangle } from 'lucide-react';
import { dbOperations } from '@/lib/db';
import Button from '@/components/ui/Button';
import { toast } from 'sonner';
import { broadcastDataChange } from '@/utils/dataSync';
import useDeleteHistoryStore from '@/store/deleteHistoryStore';

const currentYear = new Date().getFullYear();

const toAmount = (value) => parseFloat(value || 0) || 0;

const formatAmount = (value) =>
  toAmount(value).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const getEntryDate = (entry) => entry.entry_date || entry.date || entry.created_at || '';

const formatDate = (dateValue) => {
  if (!dateValue) return '-';
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleDateString('en-GB');
};

const escapeHtml = (value) =>
  String(value ?? '-')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const getRelationLabel = (yearlyTransaction) => {
  if (yearlyTransaction >= 1000000) return 'High';
  if (yearlyTransaction >= 500000) return 'Very Good';
  if (yearlyTransaction >= 200000) return 'Good';
  if (yearlyTransaction >= 50000) return 'Ok';
  if (yearlyTransaction > 0) return 'Poor';
  return 'Bad';
};

const workOf = (entry) =>
  String(entry?.description || entry?.particulars || entry?.notes || '')
    .replace(/\s+/g, ' ')
    .trim();

const CustomerLedgerPopup = ({ row, entries, onClose }) => {
  const lines = useMemo(() => {
    const list = (entries || [])
      .filter((entry) => String(entry.customer_id) === String(row.id))
      .slice()
      .sort((a, b) => {
        const da = String(getEntryDate(a));
        const db = String(getEntryDate(b));
        if (da !== db) return da.localeCompare(db);
        return new Date(a.created_at || 0) - new Date(b.created_at || 0);
      });
    let running = toAmount(row.opening);
    return list.map((entry) => {
      running += toAmount(entry.debit) - toAmount(entry.credit);
      return { ...entry, balance: running };
    }).reverse();
  }, [row, entries]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-dark-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-gray-200 px-4 py-3 dark:border-gray-700">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold text-gray-900 dark:text-white">{row.name}</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {[row.company !== '-' ? row.company : null, row.phone !== '-' ? row.phone : null]
                .filter(Boolean)
                .join(' · ') || 'Customer Ledger'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 border-b border-gray-100 px-4 py-3 sm:grid-cols-4 dark:border-gray-800">
          <div>
            <p className="text-[11px] text-gray-500">Opening</p>
            <p className="text-sm font-semibold">₹ {formatAmount(row.opening)}</p>
          </div>
          <div>
            <p className="text-[11px] text-gray-500">Debit</p>
            <p className="text-sm font-semibold text-red-600">₹ {formatAmount(row.debit)}</p>
          </div>
          <div>
            <p className="text-[11px] text-gray-500">Credit</p>
            <p className="text-sm font-semibold text-green-600">₹ {formatAmount(row.credit)}</p>
          </div>
          <div>
            <p className="text-[11px] text-gray-500">Net Balance</p>
            <p className={`text-sm font-bold ${row.netBalance > 0 ? 'text-red-600' : row.netBalance < 0 ? 'text-green-600' : ''}`}>
              ₹ {formatAmount(Math.abs(row.netBalance))}
              {row.netBalance > 0 ? ' (Dr)' : row.netBalance < 0 ? ' (Cr)' : ''}
            </p>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          {lines.length === 0 ? (
            <p className="p-8 text-center text-sm text-gray-500">No ledger entries found.</p>
          ) : (
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-gray-50 text-left dark:bg-gray-800">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Vehicle No</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">Challan / Receipt</th>
                  <th className="px-3 py-2">Work</th>
                  <th className="px-3 py-2 text-right">Debit</th>
                  <th className="px-3 py-2 text-right">Credit</th>
                  <th className="px-3 py-2 text-right">Balance</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((entry) => (
                  <tr key={entry.id} className="border-t border-gray-100 dark:border-gray-800">
                    <td className="whitespace-nowrap px-3 py-1.5">{formatDate(getEntryDate(entry))}</td>
                    <td className="px-3 py-1.5 font-medium">{entry.vehicle_no || '-'}</td>
                    <td className="px-3 py-1.5">{entry.type || entry.reference_type || 'Entry'}</td>
                    <td className="px-3 py-1.5">{entry.challan_no || entry.ref_no || entry.reference_id || '-'}</td>
                    <td className="max-w-[220px] px-3 py-1.5">{workOf(entry) || '-'}</td>
                    <td className="px-3 py-1.5 text-right text-red-600">
                      {toAmount(entry.debit) > 0 ? `₹ ${formatAmount(entry.debit)}` : '-'}
                    </td>
                    <td className="px-3 py-1.5 text-right text-green-600">
                      {toAmount(entry.credit) > 0 ? `₹ ${formatAmount(entry.credit)}` : '-'}
                    </td>
                    <td className={`px-3 py-1.5 text-right font-semibold ${entry.balance > 0 ? 'text-red-600' : entry.balance < 0 ? 'text-green-600' : ''}`}>
                      ₹ {formatAmount(Math.abs(entry.balance))}
                      {entry.balance > 0 ? ' Dr' : entry.balance < 0 ? ' Cr' : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};

const PAYMENT_MODES = ['Cash', 'Cheque', 'NEFT', 'UPI', 'Bank Transfer', 'Other'];

const SettlementModal = ({ row, onClose, onSuccess }) => {
  const today = new Date().toISOString().split('T')[0];
  const [form, setForm] = useState({
    date: today,
    amount: '',
    paymentMode: 'Cash',
    remarks: '',
  });
  const [saving, setSaving] = useState(false);

  const netBalance = toAmount(row?.netBalance);
  const enteredAmount = parseFloat(form.amount);
  const signedEntered = Number.isFinite(enteredAmount) ? enteredAmount : 0;
  const remaining = netBalance - signedEntered;

  const handleChange = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const makeSettlementId = () => {
    // Must fit crm_customer_ledger_entries.id VARCHAR(36) — long settle_* ids truncate & collide.
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`.slice(0, 36);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    const amount = parseFloat(form.amount);
    if (!Number.isFinite(amount) || amount === 0) {
      toast.error('Enter a non-zero settlement amount (negative allowed to null credit)');
      return;
    }
    if (!form.date) {
      toast.error('Please select a date');
      return;
    }

    setSaving(true);
    try {
      const entryId = makeSettlementId();
      const absAmount = Math.abs(amount);
      // Positive → customer payment (credit). Negative → adjustment debit to null excess credit.
      const isCreditPayment = amount > 0;
      const description = isCreditPayment
        ? `Settlement - ${form.paymentMode}${form.remarks ? ` | ${form.remarks}` : ''}`
        : `Settlement adjust (-) - ${form.paymentMode}${form.remarks ? ` | ${form.remarks}` : ''}`;

      await dbOperations.insert('customer_ledger_entries', {
        id: entryId,
        customer_id: String(row.id),
        entry_date: form.date,
        debit: isCreditPayment ? 0 : absAmount,
        credit: isCreditPayment ? absAmount : 0,
        type: 'payment',
        reference_type: 'settlement',
        description,
        payment_mode: form.paymentMode,
        created_at: new Date().toISOString(),
      });

      if ((window.__MALWA_LEGACY_CDRIVE_SYNC__ && window.electron?.fs?.writeFile)) {
        const updatedLedger = await dbOperations.getAll('customer_ledger_entries');
        await window.electron.fs.writeFile(
          'C:/malwa-crm/Data_base/customer/Ledger.json',
          JSON.stringify(updatedLedger, null, 2)
        );
      }

      toast.success(
        isCreditPayment
          ? `Payment of ₹${formatAmount(absAmount)} recorded for ${row.name}`
          : `Adjustment −₹${formatAmount(absAmount)} recorded for ${row.name}`
      );
      onSuccess();
      onClose();
    } catch (error) {
      console.error('Settlement save error:', error);
      toast.error('Failed to save settlement: ' + error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl dark:bg-gray-900">

        {/* ── Header ── */}
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-gray-700">
          <div className="flex items-center gap-2">
            <IndianRupee className="h-5 w-5 text-brand-red" />
            <h2 className="text-base font-bold text-gray-900 dark:text-white">Settlement Payment</h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* ── Customer Info ── */}
        <div className="mx-5 mt-4 rounded-xl bg-gray-50 px-4 py-3 dark:bg-gray-800 flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-gray-400 dark:text-gray-500">Customer</p>
            <p className="font-bold text-gray-900 dark:text-white">{row.name}</p>
            {row.phone !== '-' && (
              <p className="text-xs text-gray-500 dark:text-gray-400">{row.phone}</p>
            )}
          </div>
          {/* Static Net Balance badge */}
          <div className="shrink-0 text-right">
            <p className="text-[10px] uppercase tracking-wider text-gray-400 dark:text-gray-500 mb-0.5">Net Balance</p>
            <div className={`rounded-lg px-3 py-1.5 border ${netBalance > 0 ? 'border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-900/20' : 'border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-900/20'}`}>
              <p className={`text-lg font-extrabold leading-none ${netBalance > 0 ? 'text-red-600' : 'text-green-600'}`}>
                ₹ {formatAmount(Math.abs(netBalance))}
              </p>
              <p className={`text-[10px] font-semibold text-center mt-0.5 ${netBalance > 0 ? 'text-red-400' : 'text-green-400'}`}>
                {netBalance > 0 ? 'Debit (Dr)' : 'Credit (Cr)'}
              </p>
            </div>
          </div>
        </div>

        {/* ── Amount Row: Net Balance (static) | Settlement Amount (editable) ── */}
        <div className="mx-5 mt-4 grid grid-cols-2 gap-3">
          {/* Left — static Net Balance */}
          <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 px-4 py-3 dark:border-gray-600 dark:bg-gray-800/50">
            <p className="text-[10px] uppercase tracking-wider text-gray-400 mb-1">Outstanding Balance</p>
            <p className={`text-2xl font-extrabold ${netBalance > 0 ? 'text-red-600' : 'text-green-600'}`}>
              ₹ {formatAmount(Math.abs(netBalance))}
            </p>
            <p className="text-[10px] text-gray-400 mt-1 italic">Read-only</p>
          </div>

          {/* Right — editable Settlement Amount */}
          <div className="rounded-xl border-2 border-brand-red bg-red-50 px-4 py-3 dark:bg-red-900/10 dark:border-red-700">
            <p className="text-[10px] uppercase tracking-wider text-brand-red font-semibold mb-1">
              Settlement Amount <span className="text-red-500 not-italic font-bold">*</span>
            </p>
            <div className="flex items-center gap-1">
              <span className="text-xl font-bold text-gray-500">₹</span>
              <input
                type="number"
                step="0.01"
                value={form.amount}
                onChange={handleChange('amount')}
                placeholder="0.00"
                autoFocus
                className="w-full bg-transparent text-2xl font-extrabold text-gray-900 dark:text-white outline-none placeholder:text-gray-300 placeholder:font-normal"
                required
              />
            </div>
            <p className="mt-1 text-[10px] text-gray-500 dark:text-gray-400">
              + payment (credit) · − adjust to null credit balance
            </p>
            {Math.abs(netBalance) > 0.009 && (
              <button
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, amount: netBalance.toFixed(2) }))}
                className="mt-1 text-[10px] text-brand-red hover:underline font-medium"
              >
                Use full balance ({netBalance > 0 ? '+' : ''}{netBalance.toFixed(2)})
              </button>
            )}
          </div>
        </div>

        {/* ── Remaining after settlement ── */}
        {Number.isFinite(enteredAmount) && enteredAmount !== 0 && (
          <div className="mx-5 mt-2 flex items-center justify-between rounded-lg bg-gray-100 dark:bg-gray-800 px-4 py-2 text-xs">
            <span className="text-gray-500 dark:text-gray-400">Balance after settlement:</span>
            <span className={`font-bold ${remaining > 0.009 ? 'text-red-600' : remaining < -0.009 ? 'text-green-600' : 'text-green-600'}`}>
              ₹ {formatAmount(Math.abs(remaining))}
              {remaining > 0.009 ? ' (Dr remaining)' : remaining < -0.009 ? ' (Cr remaining)' : ' ✓ Fully settled'}
            </span>
          </div>
        )}

        {/* ── Form fields ── */}
        <form onSubmit={handleSubmit} className="space-y-3 px-5 py-4">
          {/* Date + Mode side by side */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wide">
                Payment Date <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                value={form.date}
                onChange={handleChange('date')}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-red focus:ring-1 focus:ring-brand-red dark:border-gray-600 dark:bg-gray-800 dark:text-white"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wide">
                Payment Mode
              </label>
              <select
                value={form.paymentMode}
                onChange={handleChange('paymentMode')}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-red focus:ring-1 focus:ring-brand-red dark:border-gray-600 dark:bg-gray-800 dark:text-white"
              >
                {PAYMENT_MODES.map((mode) => (
                  <option key={mode} value={mode}>{mode}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Remarks */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-400 uppercase tracking-wide">
              Remarks / Notes
            </label>
            <textarea
              value={form.remarks}
              onChange={handleChange('remarks')}
              placeholder="Optional note..."
              rows={2}
              className="w-full resize-none rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-red focus:ring-1 focus:ring-brand-red dark:border-gray-600 dark:bg-gray-800 dark:text-white"
            />
          </div>

          {/* Actions */}
          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-gray-300 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 rounded-xl bg-brand-red py-2.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Payment'}
            </button>
          </div>
        </form>

      </div>
    </div>
  );
};

const DELETE_CONFIRM_WORD = 'DELETE';

const DeleteLedgerModal = ({ rows, ledgerEntries, onClose, onDeleted }) => {
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [progress, setProgress] = useState('');
  const canDelete = confirmText.trim().toUpperCase() === DELETE_CONFIRM_WORD && !deleting;

  const rowIds = useMemo(() => new Set(rows.map((r) => String(r.id))), [rows]);
  const cachedEntries = useMemo(
    () => ledgerEntries.filter((entry) => rowIds.has(String(entry.customer_id))),
    [ledgerEntries, rowIds]
  );
  const totalNet = rows.reduce((sum, r) => sum + toAmount(r.netBalance), 0);
  const isSingle = rows.length === 1;

  const handleDelete = async () => {
    if (!canDelete) return;
    setDeleting(true);
    const { addDeletedItem } = useDeleteHistoryStore.getState();
    const failedByCustomer = new Map();
    const markFailed = (customerId, count = 1) =>
      failedByCustomer.set(String(customerId), (failedByCustomer.get(String(customerId)) || 0) + count);

    try {
      // Cached list can be stale — merge with what MySQL actually has for these customers
      let targets = cachedEntries;
      try {
        const serverEntries = (await dbOperations.getAll('customer_ledger_entries', { forceRefresh: true }))
          .filter((entry) => rowIds.has(String(entry.customer_id)));
        const byId = new Map([...cachedEntries, ...serverEntries].map((entry) => [String(entry.id), entry]));
        targets = [...byId.values()];
      } catch (err) {
        console.warn('Fresh ledger fetch failed, using cached entries:', err);
      }

      for (let i = 0; i < targets.length; i += 1) {
        const entry = targets[i];
        setProgress(`${i + 1} / ${targets.length}`);
        try {
          await dbOperations.delete('customer_ledger_entries', entry.id);
          addDeletedItem('customer_ledger_entries', entry, {
            customerId: entry.customer_id,
            source: 'overall-credit-ledger',
          });
        } catch (err) {
          markFailed(entry.customer_id);
          console.error('Ledger entry delete failed:', entry.id, err);
        }
      }

      for (const row of rows) {
        if (Math.abs(toAmount(row.opening)) <= 0.009) continue;
        try {
          await dbOperations.update('customers', row.id, { opening_balance: 0 });
        } catch (err) {
          markFailed(row.id);
          console.error('Opening balance reset failed:', row.id, err);
        }
      }

      try {
        const remaining = (await dbOperations.getAll('customer_ledger_entries', { forceRefresh: true }))
          .filter((entry) => rowIds.has(String(entry.customer_id)));
        for (const entry of remaining) {
          if (!failedByCustomer.has(String(entry.customer_id))) markFailed(entry.customer_id);
        }
        await dbOperations.getAll('customers', { forceRefresh: true });
      } catch (err) {
        console.warn('Post-delete verification skipped:', err);
      }

      for (const row of rows) {
        broadcastDataChange('customer_ledger_entries', 'delete', { customer_id: row.id });
      }

      if ((window.__MALWA_LEGACY_CDRIVE_SYNC__ && window.electron?.fs?.writeFile)) {
        const updatedLedger = await dbOperations.getAll('customer_ledger_entries');
        await window.electron.fs.writeFile(
          'C:/malwa-crm/Data_base/customer/Ledger.json',
          JSON.stringify(updatedLedger, null, 2)
        );
      }

      const clearedIds = rows.map((r) => String(r.id)).filter((id) => !failedByCustomer.has(id));
      if (clearedIds.length) onDeleted?.(clearedIds);

      if (failedByCustomer.size > 0) {
        const failedNames = rows
          .filter((r) => failedByCustomer.has(String(r.id)))
          .map((r) => r.name)
          .join(', ');
        toast.error(
          `${failedByCustomer.size} customer(s) fully clear nahi hue: ${failedNames}. Connection check karke dobara try karein.`
        );
      } else {
        toast.success(
          isSingle
            ? `${rows[0].name} ledger cleared from database — balance ₹ 0.00`
            : `${rows.length} customers ka ledger database se clear — balance ₹ 0.00`
        );
        onClose();
      }
    } finally {
      setDeleting(false);
      setProgress('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl dark:bg-gray-900">
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4 dark:border-gray-700">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-red-600" />
            <h2 className="text-base font-bold text-gray-900 dark:text-white">
              {isSingle ? 'Delete Customer Ledger' : `Delete ${rows.length} Customer Ledgers`}
            </h2>
          </div>
          <button
            onClick={onClose}
            disabled={deleting}
            className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3 px-5 py-4 text-sm">
          {isSingle ? (
            <div className="rounded-xl bg-gray-50 px-4 py-3 dark:bg-gray-800">
              <p className="font-bold text-gray-900 dark:text-white">{rows[0].name}</p>
              {rows[0].phone !== '-' && <p className="text-xs text-gray-500 dark:text-gray-400">{rows[0].phone}</p>}
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                <span className="text-gray-500">Ledger entries:</span>
                <span className="text-right font-semibold dark:text-white">{cachedEntries.length}</span>
                <span className="text-gray-500">Opening balance:</span>
                <span className="text-right font-semibold dark:text-white">₹ {formatAmount(rows[0].opening)}</span>
                <span className="text-gray-500">Net balance:</span>
                <span className={`text-right font-bold ${rows[0].netBalance > 0 ? 'text-red-600' : 'text-green-600'}`}>
                  ₹ {formatAmount(Math.abs(rows[0].netBalance))}
                </span>
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-gray-50 px-4 py-3 dark:bg-gray-800">
              <div className="max-h-44 overflow-y-auto divide-y divide-gray-200 dark:divide-gray-700">
                {rows.map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-3 py-1.5 text-xs">
                    <span className="font-semibold text-gray-900 dark:text-white truncate">{r.name}</span>
                    <span className={`shrink-0 font-bold ${r.netBalance > 0 ? 'text-red-600' : 'text-green-600'}`}>
                      ₹ {formatAmount(Math.abs(r.netBalance))}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 border-t border-gray-200 pt-2 text-xs dark:border-gray-700">
                <span className="text-gray-500">Customers:</span>
                <span className="text-right font-semibold dark:text-white">{rows.length}</span>
                <span className="text-gray-500">Ledger entries:</span>
                <span className="text-right font-semibold dark:text-white">{cachedEntries.length}</span>
                <span className="text-gray-500">Total net balance:</span>
                <span className={`text-right font-bold ${totalNet > 0 ? 'text-red-600' : 'text-green-600'}`}>
                  ₹ {formatAmount(Math.abs(totalNet))}
                </span>
              </div>
            </div>
          )}

          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300">
            {isSingle ? 'Is customer' : `In ${rows.length} customers`} ki saari ledger entries (debit, credit, settlements)
            permanently delete ho jayengi aur opening balance 0 ho jayega. Account ₹ 0.00 ho jayega. Customer ka
            naam/details delete nahi honge.
          </p>

          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-400">
              Confirm karne ke liye <span className="font-bold text-red-600">{DELETE_CONFIRM_WORD}</span> type karein
            </label>
            <input
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              autoFocus
              disabled={deleting}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-red-600 focus:ring-1 focus:ring-red-600 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
            />
          </div>

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={deleting}
              className="flex-1 rounded-xl border border-gray-300 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDelete}
              disabled={!canDelete}
              className="flex-1 rounded-xl bg-red-600 py-2.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {deleting
                ? `Deleting${progress ? ` ${progress}` : '...'}`
                : isSingle ? 'Delete Ledger' : `Delete ${rows.length} Ledgers`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const OverallCreditLedgerTab = () => {
  const [searchTerm, setSearchTerm] = useState('');
  const [settlementRow, setSettlementRow] = useState(null);
  const [ledgerRow, setLedgerRow] = useState(null);
  const [deleteRows, setDeleteRows] = useState(null);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const selectAllRef = useRef(null);

  // Live queries read the IndexedDB cache; pull MySQL once on open so balances match the database
  useEffect(() => {
    Promise.all([
      dbOperations.getAll('customers', { forceRefresh: true }),
      dbOperations.getAll('customer_ledger_entries', { forceRefresh: true }),
    ]).catch((err) => console.warn('Overall credit ledger refresh failed:', err));
  }, []);

  const { data: customers = [] } = useLiveQuery(
    () => dbOperations.getAll('customers'),
    []
  );

  const { data: ledgerEntries = [] } = useLiveQuery(
    () => dbOperations.getAll('customer_ledger_entries'),
    []
  );

  const rows = useMemo(() => {
    return customers
      .filter((customer) => customer.type === 'customer' || !customer.type)
      .map((customer) => {
        const entries = ledgerEntries.filter((entry) => String(entry.customer_id) === String(customer.id));
        const debit = entries.reduce((sum, entry) => sum + toAmount(entry.debit), 0);
        const credit = entries.reduce((sum, entry) => sum + toAmount(entry.credit), 0);
        const opening = toAmount(customer.opening_balance);
        const netBalance = opening + debit - credit;
        const yearlyTransaction = entries
          .filter((entry) => {
            const date = new Date(getEntryDate(entry));
            return !Number.isNaN(date.getTime()) && date.getFullYear() === currentYear;
          })
          .reduce((sum, entry) => sum + toAmount(entry.debit), 0);
        const lastTransactionDate = entries.reduce((latest, entry) => {
          const dateText = getEntryDate(entry);
          if (!dateText) return latest;
          return !latest || String(dateText) > String(latest) ? dateText : latest;
        }, '');

        return {
          id: customer.id,
          name: customer.name || '-',
          phone: customer.phone || '-',
          company: customer.company || '-',
          opening,
          debit,
          credit,
          netBalance,
          yearlyTransaction,
          relation: getRelationLabel(yearlyTransaction),
          lastTransactionDate,
        };
      })
      .filter((row) => Math.abs(row.netBalance) > 0.009)
      .sort((a, b) => Math.abs(b.netBalance) - Math.abs(a.netBalance));
  }, [customers, ledgerEntries]);

  const filteredRows = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return rows;

    return rows.filter((row) =>
      [row.name, row.phone, row.company, row.relation].some((value) =>
        String(value || '').toLowerCase().includes(term)
      )
    );
  }, [rows, searchTerm]);

  const selectedRows = useMemo(
    () => rows.filter((row) => selectedIds.has(String(row.id))),
    [rows, selectedIds]
  );
  const visibleSelectedCount = filteredRows.filter((row) => selectedIds.has(String(row.id))).length;
  const allVisibleSelected = filteredRows.length > 0 && visibleSelectedCount === filteredRows.length;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = visibleSelectedCount > 0 && !allVisibleSelected;
    }
  }, [visibleSelectedCount, allVisibleSelected]);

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
        filteredRows.forEach((row) => next.delete(String(row.id)));
      } else {
        filteredRows.forEach((row) => next.add(String(row.id)));
      }
      return next;
    });
  };

  const handleDeleted = (clearedIds) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      clearedIds.forEach((id) => next.delete(String(id)));
      return next;
    });
  };

  const totals = useMemo(() => {
    return filteredRows.reduce(
      (sum, row) => ({
        opening: sum.opening + row.opening,
        debit: sum.debit + row.debit,
        credit: sum.credit + row.credit,
        netBalance: sum.netBalance + row.netBalance,
        yearlyTransaction: sum.yearlyTransaction + row.yearlyTransaction,
      }),
      { opening: 0, debit: 0, credit: 0, netBalance: 0, yearlyTransaction: 0 }
    );
  }, [filteredRows]);

  const handleExportLedger = () => {
    if (filteredRows.length === 0) {
      toast.error('No overall credit ledger data to export');
      return;
    }

    const tableRows = filteredRows.map((row) => `
      <tr>
        <td>${escapeHtml(row.name)}</td>
        <td>${escapeHtml(row.company)}</td>
        <td>${escapeHtml(row.phone)}</td>
        <td>${escapeHtml(formatAmount(row.netBalance))}</td>
        <td>${escapeHtml(formatDate(row.lastTransactionDate))}</td>
      </tr>
    `).join('');

    const excelContent = `
      <html>
        <head>
          <meta charset="UTF-8" />
          <style>
            table { border-collapse: collapse; mso-width-source: auto; }
            th, td { border: 1px solid #999; padding: 6px 10px; white-space: nowrap; width: auto; }
            th { font-weight: 700; background: #f2f2f2; }
            td:nth-child(4), th:nth-child(4) { text-align: right; }
          </style>
        </head>
        <body>
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Company</th>
                <th>Phone</th>
                <th>Net Balance</th>
                <th>Last Date</th>
              </tr>
            </thead>
            <tbody>${tableRows}</tbody>
          </table>
        </body>
      </html>
    `;

    const blob = new Blob([excelContent], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `overall_credit_ledger_${new Date().toISOString().split('T')[0]}.xls`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success('Overall credit ledger exported');
  };

  return (
    <>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="rounded border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800">
            <p className="text-xs text-gray-500 dark:text-gray-400">Opening Balance</p>
            <p className="text-lg font-bold dark:text-dark-text">₹ {formatAmount(totals.opening)}</p>
          </div>
          <div className="rounded border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800">
            <p className="text-xs text-gray-500 dark:text-gray-400">Total Debit</p>
            <p className="text-lg font-bold text-red-600">₹ {formatAmount(totals.debit)}</p>
          </div>
          <div className="rounded border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800">
            <p className="text-xs text-gray-500 dark:text-gray-400">Total Credit</p>
            <p className="text-lg font-bold text-green-600">₹ {formatAmount(totals.credit)}</p>
          </div>
          <div className="rounded border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-gray-800">
            <p className="text-xs text-gray-500 dark:text-gray-400">Net Balance</p>
            <p className={`text-lg font-bold ${totals.netBalance > 0 ? 'text-red-600' : totals.netBalance < 0 ? 'text-green-600' : 'dark:text-dark-text'}`}>
              ₹ {formatAmount(Math.abs(totals.netBalance))}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 items-center gap-2 rounded border border-gray-200 px-3 py-2 dark:border-gray-700">
            <Search className="h-4 w-4 text-gray-400" />
            <input
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search customer, phone, company..."
              className="w-full bg-transparent text-sm outline-none dark:text-dark-text"
            />
          </div>
          <div className="flex items-center gap-2">
            {selectedRows.length > 0 && (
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
                  onClick={() => setDeleteRows(selectedRows)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Selected ({selectedRows.length})
                </button>
              </>
            )}
            <Button onClick={handleExportLedger} variant="secondary" size="sm">
              <Download className="h-4 w-4 mr-2" />
              Export Excel
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs leading-tight dark:text-dark-text-secondary">
            <thead className="bg-gray-50 text-left dark:bg-gray-700">
              <tr>
                <th className="px-2 py-2">Name</th>
                <th className="px-2 py-2">Company</th>
                <th className="px-2 py-2">Phone</th>
                <th className="px-2 py-2 text-right">Yearly Transaction</th>
                <th className="px-2 py-2">Relation</th>
                <th className="px-2 py-2 text-right">Debit</th>
                <th className="px-2 py-2 text-right">Credit</th>
                <th className="px-2 py-2 text-right">Net Balance</th>
                <th className="px-2 py-2">Last Date</th>
                <th className="px-2 py-2 text-center">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleAllVisible}
                      disabled={filteredRows.length === 0}
                      title="Select all"
                      className="h-3.5 w-3.5 cursor-pointer accent-red-600"
                    />
                    Action
                  </label>
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.length > 0 ? filteredRows.map((row) => (
                <tr
                  key={row.id}
                  className={`border-b dark:border-gray-700 ${
                    selectedIds.has(String(row.id))
                      ? 'bg-red-50 dark:bg-red-900/20'
                      : 'even:bg-gray-50 dark:even:bg-gray-800/50'
                  }`}
                >
                  <td className="px-2 py-1 font-medium align-middle dark:text-dark-text">
                    <button
                      type="button"
                      onClick={() => setLedgerRow(row)}
                      className="text-left font-medium text-brand-red hover:underline"
                      title="Open customer ledger"
                    >
                      {row.name}
                    </button>
                  </td>
                  <td className="px-2 py-1 align-middle">{row.company}</td>
                  <td className="px-2 py-1 align-middle">{row.phone}</td>
                  <td className="px-2 py-1 text-right align-middle">₹ {formatAmount(row.yearlyTransaction)}</td>
                  <td className="px-2 py-1 align-middle">{row.relation}</td>
                  <td className="px-2 py-1 text-right align-middle text-red-600">₹ {formatAmount(row.debit)}</td>
                  <td className="px-2 py-1 text-right align-middle text-green-600">₹ {formatAmount(row.credit)}</td>
                  <td className={`px-2 py-1 text-right align-middle font-semibold ${row.netBalance > 0 ? 'text-red-600' : row.netBalance < 0 ? 'text-green-600' : ''}`}>
                    ₹ {formatAmount(Math.abs(row.netBalance))}
                  </td>
                  <td className="px-2 py-1 align-middle">
                    {formatDate(row.lastTransactionDate)}
                  </td>
                  <td className="px-2 py-1 text-center align-middle">
                    <div className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(String(row.id))}
                        onChange={() => toggleRow(row.id)}
                        title="Select for bulk delete"
                        className="h-3.5 w-3.5 cursor-pointer accent-red-600"
                      />
                      <button
                        onClick={() => setSettlementRow(row)}
                        className="inline-flex items-center gap-1 rounded-md bg-brand-red px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700 transition-colors"
                      >
                        <IndianRupee className="h-3 w-3" />
                        Settle
                      </button>
                      <button
                        onClick={() => setDeleteRows([row])}
                        title="Delete full ledger (balance → 0.00)"
                        className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-white px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors dark:border-red-800 dark:bg-transparent dark:hover:bg-red-900/20"
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan="10" className="p-8 text-center text-gray-500 dark:text-dark-text-secondary">
                    No credit ledger data found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {ledgerRow && (
        <CustomerLedgerPopup
          row={ledgerRow}
          entries={ledgerEntries}
          onClose={() => setLedgerRow(null)}
        />
      )}

      {settlementRow && (
        <SettlementModal
          row={settlementRow}
          onClose={() => setSettlementRow(null)}
          onSuccess={() => setSettlementRow(null)}
        />
      )}

      {deleteRows && deleteRows.length > 0 && (
        <DeleteLedgerModal
          rows={deleteRows}
          ledgerEntries={ledgerEntries}
          onClose={() => setDeleteRows(null)}
          onDeleted={handleDeleted}
        />
      )}
    </>
  );
};

export default OverallCreditLedgerTab;
