import { useCallback, useEffect, useState } from 'react';
import { Lock, Unlock } from 'lucide-react';
import { toast } from 'sonner';
import ConfirmModal from '@/components/ui/ConfirmModal';
import { useAuthStore } from '@/store/authManagementStore';
import {
  canManageAccountLocks,
  listLockedPeriods,
  lockPartyMonth,
  monthLabel,
  periodOf,
  unlockPartyMonth,
} from '@/utils/accountPeriodLock';

export function usePartyPeriodLock(partyType, partyId, period) {
  const p = periodOf(period);
  const [lockedPeriods, setLockedPeriods] = useState([]);
  const [loading, setLoading] = useState(false);
  const locked = Boolean(p) && lockedPeriods.includes(p);

  const refresh = useCallback(async () => {
    if (!partyType || !partyId) {
      setLockedPeriods([]);
      return [];
    }
    const next = await listLockedPeriods(partyType, partyId);
    setLockedPeriods(next);
    return next;
  }, [partyType, partyId]);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!partyType || !partyId) {
        if (alive) setLockedPeriods([]);
        return;
      }
      const next = await listLockedPeriods(partyType, partyId);
      if (alive) setLockedPeriods(next);
    })();
    return () => {
      alive = false;
    };
  }, [partyType, partyId]);

  const isDateLocked = useCallback(
    (dateValue) => lockedPeriods.includes(periodOf(dateValue)),
    [lockedPeriods]
  );

  return { locked, lockedPeriods, loading, setLoading, refresh, isDateLocked, period: p };
}

export default function AccountPeriodLockButton({
  partyType,
  partyId,
  partyName = '',
  period,
  onChange,
  className = 'ml-auto',
}) {
  const { user } = useAuthStore();
  const { locked, loading, setLoading, refresh, period: p } = usePartyPeriodLock(
    partyType,
    partyId,
    period
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const canToggle = canManageAccountLocks();
  const label = monthLabel(p);
  const disabled = !partyId || !p || loading;

  const handleClick = () => {
    if (!partyId) {
      toast.error('Select an account first');
      return;
    }
    if (!p) {
      toast.error('Select a month first');
      return;
    }
    if (!canToggle) {
      toast.error('Data Lock permission required — ask Admin to grant Lock / Unlock Account Months');
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirm = async () => {
    setConfirmOpen(false);
    setLoading(true);
    try {
      if (locked) {
        await unlockPartyMonth({ partyType, partyId, period: p });
        toast.success(`${partyName || 'Account'} — ${label} unlocked`);
      } else {
        await lockPartyMonth({
          partyType,
          partyId,
          period: p,
          partyName,
          userId: user?.id || '',
        });
        toast.success(`${partyName || 'Account'} — ${label} locked. Data is now read-only.`);
      }
      await refresh();
      if (onChange) onChange();
    } catch (err) {
      toast.error(err?.message || 'Could not change account lock');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        disabled={disabled}
        title={
          locked
            ? `${label} is locked. Click to unlock.`
            : `Lock ${label} — freeze this account for the month`
        }
        className={`${className} inline-flex h-10 w-10 items-center justify-center rounded-full border shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
          locked
            ? 'bg-red-600 text-white border-red-600 hover:bg-red-700'
            : 'bg-white text-gray-500 border-gray-300 hover:bg-gray-50 dark:bg-dark-card dark:text-dark-text-secondary dark:border-gray-600'
        }`}
      >
        {locked ? <Lock className="h-5 w-5" /> : <Unlock className="h-5 w-5" />}
      </button>

      {locked && partyId ? (
        <div className="w-full basis-full mt-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-200">
          <Lock className="inline h-4 w-4 mr-1" />
          <strong>{label}</strong> is locked for {partyName || 'this account'}. Ledger is
          static — job sheet / voucher / receipt / manual entry cannot change this month.
        </div>
      ) : null}

      <ConfirmModal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleConfirm}
        title={locked ? `Unlock ${label}?` : `Lock ${label}?`}
        message={
          locked
            ? `${partyName || 'This account'} ${label} will become editable again.`
            : `${partyName || 'This account'} ${label} will freeze. No flow can add, edit, or delete entries for this month until you unlock.`
        }
      />
    </>
  );
}
