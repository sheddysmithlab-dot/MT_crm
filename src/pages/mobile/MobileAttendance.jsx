import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Search, Save, Check } from 'lucide-react';
import { toast } from 'sonner';
import { dbOperations } from '@/lib/db';

const STATUSES = [
  { value: 'present', label: 'P', full: 'Present', on: 'bg-green-600 text-white border-green-600', off: 'bg-green-50 text-green-800 border-green-200' },
  { value: 'absent', label: 'A', full: 'Absent', on: 'bg-red-600 text-white border-red-600', off: 'bg-red-50 text-red-800 border-red-200' },
  { value: 'late', label: 'L', full: 'Late', on: 'bg-orange-500 text-white border-orange-500', off: 'bg-orange-50 text-orange-800 border-orange-200' },
  { value: 'half_day', label: 'H', full: 'Half', on: 'bg-amber-500 text-white border-amber-500', off: 'bg-amber-50 text-amber-900 border-amber-200' },
];

const MobileAttendance = () => {
  const navigate = useNavigate();
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [q, setQ] = useState('');
  const [employees, setEmployees] = useState([]);
  const [marks, setMarks] = useState({});
  const [existingByLabour, setExistingByLabour] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [labs, att] = await Promise.all([
          dbOperations.getAll('labour'),
          dbOperations.getAll('labour_attendance'),
        ]);
        if (cancelled) return;
        const active = (labs || []).filter((l) => !l.deleted_at && l.status !== 'deleted');
        setEmployees(active);
        const todayRows = (att || []).filter(
          (a) => String(a.attendance_date || a.date || '').slice(0, 10) === date
        );
        const map = {};
        const ids = {};
        todayRows.forEach((row) => {
          const lid = row.labour_id || row.labourId;
          if (!lid) return;
          map[lid] = row.status || 'present';
          ids[lid] = row;
        });
        setMarks(map);
        setExistingByLabour(ids);
      } catch (e) {
        console.error(e);
        toast.error('Failed to load attendance');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [date]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return employees;
    return employees.filter(
      (e) =>
        (e.name || '').toLowerCase().includes(s) ||
        (e.skill_type || e.designation || '').toLowerCase().includes(s)
    );
  }, [employees, q]);

  const counts = useMemo(() => {
    const vals = Object.values(marks);
    return {
      present: vals.filter((v) => v === 'present').length,
      absent: vals.filter((v) => v === 'absent').length,
      late: vals.filter((v) => v === 'late' || v === 'half_day').length,
    };
  }, [marks]);

  const setStatus = (labourId, status) => {
    setMarks((m) => {
      // Tap same chip again → clear
      if (m[labourId] === status) {
        const next = { ...m };
        delete next[labourId];
        return next;
      }
      return { ...m, [labourId]: status };
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      for (const emp of employees) {
        const status = marks[emp.id];
        if (!status) continue;
        const prev = existingByLabour[emp.id];
        const payload = {
          labour_id: emp.id,
          attendance_date: date,
          date,
          status,
          hours_worked: status === 'half_day' ? 4 : status === 'present' || status === 'late' ? 9 : 0,
          overtime_hours: 0,
          payment_amount: 0,
          notes: '',
        };
        if (prev?.id) {
          await dbOperations.update('labour_attendance', prev.id, { ...prev, ...payload });
        } else {
          await dbOperations.insert('labour_attendance', payload);
        }
      }
      toast.success('Attendance saved');
      const att = await dbOperations.getAll('labour_attendance');
      const todayRows = (att || []).filter(
        (a) => String(a.attendance_date || a.date || '').slice(0, 10) === date
      );
      const ids = {};
      todayRows.forEach((row) => {
        const lid = row.labour_id || row.labourId;
        if (lid) ids[lid] = row;
      });
      setExistingByLabour(ids);
    } catch (e) {
      console.error(e);
      toast.error(e?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="relative max-w-lg mx-auto space-y-4 pb-28 isolate z-10">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate('/dashboard')}
          className="min-h-[44px] min-w-[44px] rounded-xl border border-gray-200 dark:border-gray-700 flex items-center justify-center touch-manipulation bg-white dark:bg-dark-card"
          aria-label="Back"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <h1 className="text-lg font-extrabold text-gray-900 dark:text-white truncate">
            Labour Attendance
          </h1>
          <p className="text-xs text-gray-500">Tap P / A / L / H to mark</p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl bg-green-50 dark:bg-green-950/40 p-3 text-center">
          <p className="text-2xl font-black text-green-600 tabular-nums">{counts.present}</p>
          <p className="text-[10px] font-bold text-green-700">Present</p>
        </div>
        <div className="rounded-2xl bg-red-50 dark:bg-red-950/40 p-3 text-center">
          <p className="text-2xl font-black text-red-600 tabular-nums">{counts.absent}</p>
          <p className="text-[10px] font-bold text-red-700">Absent</p>
        </div>
        <div className="rounded-2xl bg-orange-50 dark:bg-orange-950/40 p-3 text-center">
          <p className="text-2xl font-black text-orange-600 tabular-nums">{counts.late}</p>
          <p className="text-[10px] font-bold text-orange-700">Late / Half</p>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-[10px] font-bold uppercase tracking-wide text-gray-500">Date</label>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="w-full min-h-[48px] rounded-xl border border-gray-300 dark:border-gray-600 dark:bg-dark-card dark:text-white px-3 text-base touch-manipulation"
        />
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search employee…"
            className="w-full min-h-[48px] rounded-xl border border-gray-300 dark:border-gray-600 dark:bg-dark-card dark:text-white pl-10 pr-3 text-base touch-manipulation"
          />
        </div>
      </div>

      <div className="space-y-2.5">
        {filtered.length === 0 && (
          <p className="text-center text-sm text-gray-500 py-8">No employees found</p>
        )}
        {filtered.map((emp) => {
          const st = marks[emp.id] || '';
          return (
            <div
              key={emp.id}
              className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-dark-card p-3 shadow-sm"
            >
              <div className="flex items-center gap-3 mb-2.5">
                <div className="h-10 w-10 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold shrink-0">
                  {(emp.name || '?').charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-gray-900 dark:text-white truncate">{emp.name}</p>
                  <p className="text-xs text-gray-500 truncate">
                    {emp.skill_type || emp.designation || 'Employee'}
                  </p>
                </div>
                {st && (
                  <span className="shrink-0 text-[10px] font-bold text-gray-500 flex items-center gap-0.5">
                    <Check className="h-3 w-3 text-green-600" />
                    {STATUSES.find((s) => s.value === st)?.full}
                  </span>
                )}
              </div>
              {/* Tap chips — reliable on mobile (native <select> often fails under overlays) */}
              <div className="flex gap-1.5" role="group" aria-label={`Status for ${emp.name}`}>
                {STATUSES.map((s) => {
                  const active = st === s.value;
                  return (
                    <button
                      key={s.value}
                      type="button"
                      onClick={() => setStatus(emp.id, s.value)}
                      className={`att-chip border touch-manipulation active:scale-95 transition-colors ${
                        active ? s.on : s.off
                      }`}
                      aria-pressed={active}
                      title={s.full}
                    >
                      {s.label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Save bar sits above footer; high z so it stays tappable */}
      <div
        className="fixed left-0 right-0 z-[45] px-3 py-2.5 bg-white/98 dark:bg-dark-card/98 border-t border-gray-200 dark:border-gray-700 backdrop-blur-md md:static md:border-0 md:bg-transparent md:backdrop-blur-none md:p-0 md:mt-4"
        style={{ bottom: 'calc(3.85rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="w-full min-h-[52px] rounded-2xl bg-brand-red text-white font-bold text-base flex items-center justify-center gap-2 touch-manipulation active:scale-[0.99] disabled:opacity-60 shadow-md"
        >
          <Save className="h-5 w-5" />
          {saving ? 'Saving…' : 'SAVE ATTENDANCE'}
        </button>
      </div>
    </div>
  );
};

export default MobileAttendance;
