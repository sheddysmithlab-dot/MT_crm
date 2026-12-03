import { useCallback, useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, Maximize2 } from 'lucide-react';

/**
 * Mobile: shrink wide docs/tables to full screen width (ok if small).
 * Pinch or +/- to zoom. Desktop: no transform.
 */
export default function FitZoomPane({ children, className = '', minScale = 0.3, maxScale = 2.5 }) {
  const outerRef = useRef(null);
  const innerRef = useRef(null);
  const fitRef = useRef(1);
  const userScaleRef = useRef(null); // null = auto-fit
  const [scale, setScale] = useState(1);
  const [spacerH, setSpacerH] = useState(0);
  const [showControls, setShowControls] = useState(false);
  const pointersRef = useRef(new Map());
  const pinchStartRef = useRef({ dist: 0, scale: 1 });

  const applyScale = useCallback(
    (next) => {
      const clamped = Math.min(maxScale, Math.max(minScale, next));
      setScale(clamped);
      requestAnimationFrame(() => {
        const inner = innerRef.current;
        if (!inner) return;
        const h = inner.offsetHeight;
        setSpacerH(Math.max(0, h * clamped));
      });
    },
    [maxScale, minScale]
  );

  const measureFit = useCallback(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const desktop = window.matchMedia('(min-width: 768px)').matches;
    setShowControls(!desktop);
    if (desktop) {
      userScaleRef.current = null;
      setScale(1);
      setSpacerH(0);
      return;
    }

    const prev = inner.style.transform;
    const prevW = inner.style.width;
    inner.style.transform = 'none';
    inner.style.width = 'max-content';
    const natural = Math.max(inner.scrollWidth, inner.offsetWidth, 1);
    inner.style.transform = prev;
    inner.style.width = prevW;

    const available = Math.max(outer.clientWidth, 1);
    const fit = Math.min(1, available / natural);
    fitRef.current = fit;
    applyScale(userScaleRef.current == null ? fit : userScaleRef.current);
  }, [applyScale]);

  useEffect(() => {
    measureFit();
    const ro = new ResizeObserver(() => measureFit());
    if (outerRef.current) ro.observe(outerRef.current);
    if (innerRef.current) ro.observe(innerRef.current);
    window.addEventListener('resize', measureFit);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measureFit);
    };
  }, [measureFit, children]);

  useEffect(() => {
    const outer = outerRef.current;
    if (!outer) return;

    const onPointerDown = (e) => {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointersRef.current.size === 2) {
        const pts = [...pointersRef.current.values()];
        pinchStartRef.current = {
          dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
          scale: userScaleRef.current ?? fitRef.current,
        };
      }
    };

    const onPointerMove = (e) => {
      if (!pointersRef.current.has(e.pointerId)) return;
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointersRef.current.size !== 2) return;
      const pts = [...pointersRef.current.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinchStartRef.current.dist < 10) return;
      const next = pinchStartRef.current.scale * (dist / pinchStartRef.current.dist);
      userScaleRef.current = next;
      applyScale(next);
    };

    const onPointerUp = (e) => {
      pointersRef.current.delete(e.pointerId);
    };

    outer.addEventListener('pointerdown', onPointerDown, { passive: true });
    outer.addEventListener('pointermove', onPointerMove, { passive: true });
    outer.addEventListener('pointerup', onPointerUp, { passive: true });
    outer.addEventListener('pointercancel', onPointerUp, { passive: true });

    return () => {
      outer.removeEventListener('pointerdown', onPointerDown);
      outer.removeEventListener('pointermove', onPointerMove);
      outer.removeEventListener('pointerup', onPointerUp);
      outer.removeEventListener('pointercancel', onPointerUp);
    };
  }, [applyScale]);

  const zoomBy = (delta) => {
    const base = userScaleRef.current ?? scale;
    const next = base + delta;
    userScaleRef.current = next;
    applyScale(next);
  };

  const resetFit = () => {
    userScaleRef.current = null;
    applyScale(fitRef.current);
  };

  return (
    <div className={`jobs-fit-zoom relative ${className}`}>
      {showControls && scale < 0.98 && (
        <div className="flex items-center justify-end gap-1 mb-1 sticky top-0 z-10 pointer-events-auto">
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => zoomBy(-0.15)}
            className="mobile-icon-btn !w-9 !h-9 !min-w-9 !min-h-9"
          >
            <ZoomOut className="h-4 w-4 text-gray-600" />
          </button>
          <button
            type="button"
            aria-label="Fit to screen"
            onClick={resetFit}
            className="h-9 px-2.5 rounded-xl bg-white border border-gray-200 shadow-sm flex items-center justify-center gap-1 touch-manipulation text-[10px] font-bold text-gray-600"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Fit
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => zoomBy(0.15)}
            className="mobile-icon-btn !w-9 !h-9 !min-w-9 !min-h-9"
          >
            <ZoomIn className="h-4 w-4 text-gray-600" />
          </button>
        </div>
      )}

      <div
        ref={outerRef}
        className="w-full max-w-full overflow-auto"
        style={{
          WebkitOverflowScrolling: 'touch',
          touchAction: 'pan-x pan-y',
          overscrollBehavior: 'contain',
        }}
      >
        <div style={{ height: spacerH || undefined, width: '100%', position: 'relative' }}>
          <div
            ref={innerRef}
            className="jobs-fit-zoom__inner"
            style={{
              transform: scale === 1 ? undefined : `scale(${scale})`,
              transformOrigin: 'top left',
              width: scale < 0.999 ? `${100 / scale}%` : '100%',
              position: spacerH ? 'absolute' : 'relative',
              top: 0,
              left: 0,
            }}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
