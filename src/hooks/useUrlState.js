import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * `useState`-like hook whose value lives in the URL query string (and is mirrored
 * to sessionStorage per path), so a reload / back button / shared link reopens the
 * page exactly where the user was (selected employee, month, mode, filters…).
 *
 *   const [empId, setEmpId] = useUrlState('emp', '');
 *
 * - Values are strings; pass `{ parse, serialize }` for other types.
 * - Setting the default value removes the key from the URL (keeps links clean).
 * - Updates use `replace` so they do not pollute browser history.
 * - If the URL has no value but sessionStorage remembers one for this path, that
 *   remembered value is restored on first render (tab navigation inside the app
 *   drops query strings, this brings the last selection back).
 */
export default function useUrlState(key, defaultValue = '', { parse, serialize, remember = true } = {}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const pathKey = typeof window !== 'undefined' ? `crm:url:${window.location.pathname}:${key}` : null;

  const raw = searchParams.get(key);
  const remembered = useMemo(() => {
    if (raw !== null || !remember || !pathKey) return null;
    try {
      return sessionStorage.getItem(pathKey);
    } catch {
      return null;
    }
  }, [raw, remember, pathKey]);

  const effectiveRaw = raw !== null ? raw : remembered;
  const value = useMemo(() => {
    if (effectiveRaw === null || effectiveRaw === undefined) return defaultValue;
    return parse ? parse(effectiveRaw) : effectiveRaw;
  }, [effectiveRaw, defaultValue, parse]);

  // Restore remembered value into the URL once so the state is visible/shareable.
  const restoredRef = useRef(false);
  useEffect(() => {
    if (restoredRef.current || raw !== null || remembered === null) return;
    restoredRef.current = true;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set(key, remembered);
        return next;
      },
      { replace: true }
    );
  }, [raw, remembered, key, setSearchParams]);

  const setValue = useCallback(
    (next) => {
      const resolved = typeof next === 'function' ? next(value) : next;
      const str = resolved === null || resolved === undefined ? '' : serialize ? serialize(resolved) : String(resolved);
      const defStr = defaultValue === null || defaultValue === undefined ? '' : serialize ? serialize(defaultValue) : String(defaultValue);
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          if (!str || str === defStr) params.delete(key);
          else params.set(key, str);
          return params;
        },
        { replace: true }
      );
      if (remember && pathKey) {
        try {
          if (!str || str === defStr) sessionStorage.removeItem(pathKey);
          else sessionStorage.setItem(pathKey, str);
        } catch {
          /* ignore quota / private mode */
        }
      }
    },
    [key, value, defaultValue, serialize, setSearchParams, remember, pathKey]
  );

  return [value, setValue];
}
