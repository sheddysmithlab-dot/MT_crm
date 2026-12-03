import { useEffect, useRef } from 'react';

/**
 * Silent background refresh when the tab regains focus / becomes visible.
 *
 * Replaces the per-page `visibilitychange` + `focus` listeners that used to fire a
 * forced API reload (and a spinner) every time the user alt-tabbed back. Now:
 *  - at most once per `minGapMs` (default 60s) — quick tab switches do nothing;
 *  - never runs while the tab is hidden;
 *  - the callback is expected to be *silent* (no loading state; swap data only when
 *    it changed). Use `enabled` to pause while nothing is selected.
 *
 * @param {() => void|Promise<void>} refresh
 * @param {{ enabled?: boolean, minGapMs?: number, deps?: any[] }} options
 */
export default function useBackgroundRefresh(refresh, { enabled = true, minGapMs = 60_000, deps = [] } = {}) {
  const lastRunRef = useRef(Date.now());
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    // A fresh selection/period just loaded its own data — start the gap from now.
    lastRunRef.current = Date.now();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    if (!enabled) return undefined;
    let inFlight = false;
    const run = () => {
      if (document.hidden || inFlight) return;
      if (Date.now() - lastRunRef.current < minGapMs) return;
      inFlight = true;
      lastRunRef.current = Date.now();
      Promise.resolve()
        .then(() => refreshRef.current?.())
        .catch(() => {})
        .finally(() => {
          inFlight = false;
        });
    };
    const onVisibility = () => {
      if (!document.hidden) run();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', run);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', run);
    };
  }, [enabled, minGapMs]);
}

/** Cheap structural equality for "did the fetched list actually change?" checks. */
export function sameData(a, b) {
  if (a === b) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}
