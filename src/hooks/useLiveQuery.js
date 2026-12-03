import { useState, useEffect, useRef } from 'react';
import { subscribeToDataChanges } from '@/utils/dataSync';

/**
 * Live query without Dexie — re-runs querier on any data-sync event (and on mount).
 *
 * @param {Function} querier - async () => data
 * @param {Array} deps
 * @param {any} defaultValue
 */
export const useLiveQuery = (querier, deps = [], defaultValue = undefined) => {
  const [data, setData] = useState(defaultValue);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const querierRef = useRef(querier);
  querierRef.current = querier;

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      setLoading(true);
      setError(null);
      try {
        const result = await querierRef.current();
        if (!cancelled) {
          setData(result);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err);
          setLoading(false);
          console.error('[useLiveQuery] Error:', err);
        }
      }
    };

    run();
    const unsub = subscribeToDataChanges(() => {
      run();
    });

    return () => {
      cancelled = true;
      if (typeof unsub === 'function') unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, loading, error };
};

export const useLiveQueryPaginated = (tableName, options = {}) => {
  const { paginate } = require('@/lib/db');
  return useLiveQuery(
    () => paginate(tableName, options),
    [tableName, JSON.stringify(options)],
    { data: [], total: 0, page: 1, totalPages: 0 }
  );
};

export const useLiveSearch = (tableName, searchTerm, fields = []) => {
  const { search } = require('@/lib/db');
  return useLiveQuery(
    () => (searchTerm ? search(tableName, searchTerm, fields) : Promise.resolve([])),
    [tableName, searchTerm, JSON.stringify(fields)],
    []
  );
};

export const useLiveAggregate = (tableName, operation, field, filters = {}) => {
  const { aggregate } = require('@/lib/db');
  return useLiveQuery(
    () => aggregate[operation](tableName, field, filters),
    [tableName, operation, field, JSON.stringify(filters)],
    operation === 'groupBy' ? {} : 0
  );
};

export const useLiveCount = (tableName, filters = {}) => {
  return useLiveAggregate(tableName, 'count', null, filters);
};

export default useLiveQuery;
