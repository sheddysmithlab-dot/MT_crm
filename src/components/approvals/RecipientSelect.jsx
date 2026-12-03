import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronsUpDown, Search, Users } from 'lucide-react';
import { dbOperations } from '@/lib/db';

/**
 * Single / multi recipient picker with tick selection.
 * @param {object} props
 * @param {Array<{id:string,name?:string,branch_id?:string,branch_name?:string}>} props.value
 * @param {(rows: Array) => void} props.onChange
 * @param {'single'|'multi'} [props.mode]
 * @param {(mode: 'single'|'multi') => void} [props.onModeChange]
 * @param {string} [props.excludeUserId] — hide self
 * @param {string} [props.className]
 */
export default function RecipientSelect({
  value = [],
  onChange,
  mode = 'multi',
  onModeChange,
  excludeUserId = '',
  className = '',
}) {
  const [people, setPeople] = useState([]);
  const [branches, setBranches] = useState([]);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      try {
        const [profiles, br] = await Promise.all([
          dbOperations.getAll('profiles'),
          dbOperations.getAll('branches'),
        ]);
        if (!alive) return;
        setPeople(Array.isArray(profiles) ? profiles : []);
        setBranches(Array.isArray(br) ? br : []);
      } catch (err) {
        console.error(err);
        if (alive) {
          setPeople([]);
          setBranches([]);
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const branchName = (id) => {
    if (!id) return '';
    const b = branches.find((x) => String(x.id) === String(id));
    return b?.name || b?.code || '';
  };

  const options = useMemo(() => {
    const rows = (people || [])
      .filter((p) => p && p.id)
      .filter((p) => String(p.id) !== String(excludeUserId || ''))
      .filter((p) => {
        const st = String(p.status || 'Active').toLowerCase();
        return st === 'active' || st === '';
      })
      .map((p) => ({
        id: String(p.id),
        name: p.name || p.username || p.email || 'User',
        role: p.role || '',
        email: p.email || p.username || '',
        branch_id: p.branch_id || null,
        branch_name: branchName(p.branch_id) || '',
      }));
    rows.sort((a, b) => a.name.localeCompare(b.name));
    const needle = q.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((r) =>
      [r.name, r.role, r.email, r.branch_name].join(' ').toLowerCase().includes(needle)
    );
  }, [people, branches, q, excludeUserId]);

  const selectedIds = useMemo(() => new Set((value || []).map((v) => String(v.id))), [value]);

  const toggle = (row) => {
    const id = String(row.id);
    if (mode === 'single') {
      onChange?.([{ ...row }]);
      setOpen(false);
      return;
    }
    if (selectedIds.has(id)) {
      onChange?.((value || []).filter((v) => String(v.id) !== id));
    } else {
      onChange?.([...(value || []), { ...row }]);
    }
  };

  const label =
    (value || []).length === 0
      ? 'Select who should receive…'
      : (value || []).map((v) => v.name || v.id).join(', ');

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-semibold text-gray-600 flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5" />
          Send to * (User ID + Branch)
        </label>
        <div className="inline-flex rounded-lg border border-gray-200 dark:border-gray-600 overflow-hidden text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              onModeChange?.('single');
              if ((value || []).length > 1) onChange?.((value || []).slice(0, 1));
            }}
            className={`px-3 py-1.5 ${
              mode === 'single'
                ? 'bg-brand-red text-white'
                : 'bg-white dark:bg-gray-900 text-gray-600 hover:bg-gray-50'
            }`}
          >
            Single
          </button>
          <button
            type="button"
            onClick={() => onModeChange?.('multi')}
            className={`px-3 py-1.5 ${
              mode === 'multi'
                ? 'bg-brand-red text-white'
                : 'bg-white dark:bg-gray-900 text-gray-600 hover:bg-gray-50'
            }`}
          >
            Multiple
          </button>
        </div>
      </div>

      <div className="relative">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm text-left"
        >
          <span className={`truncate ${!(value || []).length ? 'text-gray-400' : ''}`}>{label}</span>
          <ChevronsUpDown className="h-4 w-4 text-gray-400 shrink-0" />
        </button>

        {open && (
          <div className="absolute z-30 mt-1 w-full rounded-xl border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-900 shadow-lg overflow-hidden">
            <div className="p-2 border-b border-gray-100 dark:border-gray-700">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
                <input
                  autoFocus
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search name, role, branch…"
                  className="w-full pl-8 pr-2 py-1.5 rounded-md border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-800 text-xs"
                />
              </div>
            </div>
            <div className="max-h-56 overflow-y-auto">
              {loading && <p className="p-3 text-xs text-gray-500">Loading users…</p>}
              {!loading && options.length === 0 && (
                <p className="p-3 text-xs text-gray-500">No users found</p>
              )}
              {options.map((row) => {
                const checked = selectedIds.has(String(row.id));
                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => toggle(row)}
                    className={`w-full flex items-start gap-2 px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-gray-800 ${
                      checked ? 'bg-red-50/80 dark:bg-red-950/20' : ''
                    }`}
                  >
                    <span
                      className={`mt-0.5 h-4 w-4 rounded border flex items-center justify-center shrink-0 ${
                        checked
                          ? 'bg-brand-red border-brand-red text-white'
                          : 'border-gray-300 dark:border-gray-500'
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold text-gray-900 dark:text-gray-100 block truncate">
                        {row.name}
                      </span>
                      <span className="text-[11px] text-gray-500 block truncate">
                        {[row.role, row.branch_name || 'No branch', row.email].filter(Boolean).join(' · ')}
                      </span>
                      <span className="text-[10px] text-gray-400 font-mono">ID: {row.id.slice(0, 8)}…</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="p-2 border-t border-gray-100 dark:border-gray-700 flex justify-end">
              <button
                type="button"
                className="text-xs font-semibold text-brand-red px-2 py-1"
                onClick={() => setOpen(false)}
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>

      {(value || []).length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {(value || []).map((v) => (
            <span
              key={v.id}
              className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              {v.name}
              {v.branch_name ? ` · ${v.branch_name}` : ''}
              <button
                type="button"
                className="ml-0.5 text-slate-400 hover:text-red-600"
                onClick={() => onChange?.((value || []).filter((x) => String(x.id) !== String(v.id)))}
                aria-label="Remove"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
