import { useMemo, useRef, useState, useEffect } from 'react';

/**
 * Lightweight windowed list — renders only visible rows (+ overscan).
 * Avoids installing react-window; keeps existing UI markup via renderRow.
 *
 * @param {object} props
 * @param {array} props.items
 * @param {number} [props.itemHeight=48]
 * @param {number} [props.height=400]
 * @param {number} [props.overscan=8]
 * @param {(item, index) => ReactNode} props.renderRow
 * @param {string} [props.className]
 */
export default function VirtualList({
  items = [],
  itemHeight = 48,
  height = 400,
  overscan = 8,
  renderRow,
  className = '',
}) {
  const scrollerRef = useRef(null);
  const [scrollTop, setScrollTop] = useState(0);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return undefined;
    const onScroll = () => setScrollTop(el.scrollTop);
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  const total = items.length;
  const viewportCount = Math.ceil(height / itemHeight);
  const start = Math.max(0, Math.floor(scrollTop / itemHeight) - overscan);
  const end = Math.min(total, start + viewportCount + overscan * 2);
  const slice = useMemo(() => items.slice(start, end), [items, start, end]);
  const offsetY = start * itemHeight;

  return (
    <div
      ref={scrollerRef}
      className={className}
      style={{ height, overflowY: 'auto', position: 'relative' }}
    >
      <div style={{ height: total * itemHeight, position: 'relative' }}>
        <div style={{ transform: `translateY(${offsetY}px)` }}>
          {slice.map((item, i) => renderRow(item, start + i))}
        </div>
      </div>
    </div>
  );
}
