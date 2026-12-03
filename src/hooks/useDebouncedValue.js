import { useEffect, useState } from 'react';

/**
 * Debounce a rapidly changing value (search inputs, filters).
 * @param {any} value
 * @param {number} delayMs default 300
 */
export default function useDebouncedValue(value, delayMs = 300) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);

  return debounced;
}
