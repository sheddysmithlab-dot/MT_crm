# Performance Baseline — Malwa CRM

Measured before / during the performance optimization program (Aug 2026).

## Architecture under test

```
Browser → Hostinger static SPA → api-bridge.php → VPS FastAPI :8015 → Hostinger MySQL
```

## How to re-measure

### API timing (after deploy)

1. Call any authenticated endpoint and read response header `X-Response-Time-Ms`.
2. Or `GET /api/health/perf` (authenticated) for recent slow samples + pool/redis status.
3. Server logs emit `slow_request` when duration ≥ `PERF_SLOW_MS` (default 800ms).

### Frontend

1. Chrome DevTools → Network: note JS transfer size of initial `/assets/index-*.js` and TTFB of `/api/*`.
2. Lighthouse (mobile + desktop) on `/login` and `/dashboard`.
3. After login cold start: time until Dexie hydrate completes (`pullAllFromApiNow` / soft refresh).

### Database

```sql
EXPLAIN SELECT id FROM jobs WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT 100;
EXPLAIN SELECT id FROM customers WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT 100;
EXPLAIN SELECT id FROM inspections WHERE deleted_at IS NULL ORDER BY updated_at DESC LIMIT 100;
```

Enable Hostinger MySQL slow query log (ops panel) with `long_query_time=1` when investigating.

## Pre-optimization observations (code audit)

| Area | Finding | Impact |
|------|---------|--------|
| PHP bridge | Health probe on **every** `/api` request | +200ms–several seconds per call |
| Bridge headers | Stripped `Accept-Encoding` | No Gzip to browser via bridge |
| Frontend | Eager imports of all pages in `App.jsx` | Large initial JS |
| Vite | No `manualChunks` | Monolithic vendor graph |
| `.htaccess` | No immutable cache on `/assets/*` | Repeat visits re-download |
| FastAPI | No GZip middleware | Large JSON payloads |
| SQLAlchemy | Default pool only | Remote MySQL stalls under concurrency |
| Auth | `db.get(User)` every request | Extra RTT to Hostinger MySQL |
| Redis | Not present | No shared hot-read cache |
| Hydrate | 25+ sequential table pulls | Slow cold login |

## Target after optimizations

| Metric | Target |
|--------|--------|
| Bridge backend pick | Cached ~60s; probe only on miss/failure |
| Static assets | `Cache-Control: immutable` 1y for hashed assets |
| Initial JS | Split routes + vendor chunks (react / charts / pdf / motion) |
| API JSON | Gzip when client accepts |
| Auth lookup | In-process TTL cache ~45s |
| Masters / perms | Redis TTL with write invalidation |

Record after-deploy numbers in [performance-changelog.md](./performance-changelog.md).
