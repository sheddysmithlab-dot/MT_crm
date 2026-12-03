# Performance Changelog — Malwa CRM

Each entry: problem → root cause → solution → expected gain → files.

---

## 2026-08-03 — Phase 0: Timing + baseline docs

1. **Problem:** No way to measure API latency in production.  
2. **Root cause:** No timing middleware / perf endpoint.  
3. **Solution:** `PerformanceMiddleware` adds `X-Response-Time-Ms`, logs slow requests, `/api/health/perf`.  
4. **Expected gain:** Enables before/after measurement for all later phases.  
5. **Files:** `backend/app/core/perf_middleware.py`, `backend/app/main.py`, `backend/app/api/routes/health.py`, `docs/performance-baseline.md`

---

## 2026-08-03 — Phase 1.1: API bridge backend cache + compression

1. **Problem:** Every `/api/*` call health-checked the VPS (2–4s timeouts).  
2. **Root cause:** `mt_crm_pick_backend()` ran unconditionally.  
3. **Solution:** File-cache chosen backend for 60s; re-probe only on miss or proxy failure. Forward `Accept-Encoding` and use `CURLOPT_ENCODING` so curl negotiates gzip transparently.  
4. **Expected gain:** −200ms to −several seconds per API call.  
5. **Files:** `public/api-bridge.php`

---

## 2026-08-03 — Phase 1.2: Static asset cache headers

1. **Problem:** Hashed JS/CSS re-downloaded on every visit.  
2. **Root cause:** No `Cache-Control` for `/assets/*`.  
3. **Solution:** Immutable 1-year cache for assets; no-cache for `index.html`.  
4. **Expected gain:** Near-instant repeat visits for static shell.  
5. **Files:** `public/.htaccess`

---

## 2026-08-03 — Phase 1.3–1.4: Route lazy load + Vite chunks

1. **Problem:** Large initial bundle; all pages loaded eagerly.  
2. **Root cause:** Static imports in `App.jsx`; no `manualChunks`.  
3. **Solution:** `React.lazy` + `Suspense` for pages; split react/charts/pdf/motion vendors.  
4. **Expected gain:** Faster FCP/TTI; pages load on demand.  
5. **Files:** `src/App.jsx`, `vite.config.js`

---

## 2026-08-03 — Phase 1.5–1.6: GZip, pool, auth TTL

1. **Problem:** Uncompressed JSON; untuned pool; auth DB hit every request.  
2. **Root cause:** Missing middleware/pool settings; no user cache.  
3. **Solution:** `GZipMiddleware`; pool_size/max_overflow/timeout; 45s user TTL cache.  
4. **Expected gain:** Smaller payloads; fewer MySQL stalls; fewer auth round-trips.  
5. **Files:** `backend/app/main.py`, `backend/app/db/session.py`, `backend/app/core/config.py`, `backend/app/api/deps.py`

---

## 2026-08-03 — Phase 2: Redis + caches + aggregates

1. **Problem:** Hot reads (perms, settings, masters, dashboard) always hit MySQL.  
2. **Root cause:** No cache layer.  
3. **Solution:** Redis in docker-compose; cache helper with graceful fallback; dashboard summary + slim list + batch hydrate.  
4. **Expected gain:** Sub-ms hot reads; fewer cold-sync round trips.  
5. **Files:** `docker-compose.yml`, `backend/app/core/cache.py`, `backend/app/api/routes/dashboard.py`, sync/resources updates, `backend/requirements.txt`

---

## 2026-08-03 — Phase 3: Additive indexes

1. **Problem:** List queries filter `deleted_at` then sort `updated_at`.  
2. **Root cause:** Possible missing composite indexes on Hostinger.  
3. **Solution:** Safe `CREATE INDEX IF NOT EXISTS` script for composites.  
4. **Expected gain:** Faster list/pagination EXPLAIN plans.  
5. **Files:** `backend/sql/perf_additive_indexes.sql`

---

## 2026-08-03 — Phase 4: UI debounce, images, security, monitoring

1. **Problem:** Live search thrash; large images; missing headers; no slow logs.  
2. **Root cause:** No shared debounce/image helpers; CSP/headers absent.  
3. **Solution:** `useDebouncedValue`, `imageOptimize.js`, security headers middleware, perf endpoint.  
4. **Expected gain:** Smoother lists; smaller uploads; hardened responses.  
5. **Files:** `src/hooks/useDebouncedValue.js`, `src/utils/imageOptimize.js`, middleware, auth rate limit
