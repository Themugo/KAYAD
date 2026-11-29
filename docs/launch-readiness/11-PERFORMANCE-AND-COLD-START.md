# 11 — Inventory speed and server wake-up audit (2026-11-29)

## Evidence
| Finding | Evidence | Status |
|---|---|---|
| Hosted DB is tiny (2 cars, 3 users, 376 kB). Slowness is NOT data volume. | read-only SQL | VERIFIED |
| `idx_cars_search_status_created` exists for the list query. | read-only SQL | VERIFIED |
| CORRECTION: the live API and Redis are in **Frankfurt**, the same region as Supabase (owner's Render dashboard screenshot). `render.yaml` said oregon, which was stale and is now fixed. Region is NOT the cause of the slowness. | owner screenshot | VERIFIED |
| Web service sleeps when idle on a free plan, and a cold start takes tens of seconds. Actual hosted plan not visible from here. | `render.yaml` sets no plan | NOT VERIFIED |
| Frontend already has stale-while-revalidate cache, in-flight dedupe, 20 s then 45 s retry, and a "server may be waking up" message. | `src/services/vehicleApi.ts` | VERIFIED |
| Before this change nothing woke the API before the first inventory call and responses were not cacheable by the CDN/browser. | code | VERIFIED |
| Advisors: 136 unindexed FKs, 49 `auth_rls_initplan`, 31 multiple permissive policies, 216 unused indexes. Not the cause at this size; revisit when data grows. | advisor output | VERIFIED |

## Changes in this release (code only, nothing applied to hosted)
1. `index.html`: fires `GET /api/health/live` as the page loads, so a sleeping API starts waking while the JS bundle downloads.
2. `GET /api/cars` list sends `Cache-Control: public, max-age=15, s-maxage=30, stale-while-revalidate=300, stale-if-error=600` for anonymous 200s only (errors and credentialed requests: `no-store`). Vercel then serves repeat visitors from the edge without touching Render. Pinned by `backend/tests/regression/publicInventoryEdgeCache.test.js`.
3. `.github/workflows/keep-warm.yml`: pings the API every 10 minutes. Inactive until the repository variable `KEEP_WARM_URL` is set (e.g. `https://api.kayad.space/api/health/live`).

Trade-off: a new listing can take up to ~30 s (edge) to appear to anonymous visitors. Sellers see their own listings through `/my-listings` (no-store).

## Owner actions (these fix the root causes)
1. **Render plan:** the owner is staying on the free plan until there are paying clients. Free instances sleep, so the keep-warm job (set `KEEP_WARM_URL`) is REQUIRED, not optional; GitHub cron can be late, so occasional cold starts will still happen. Moving to Starter later is the real fix (`plan: starter`, no code change).
2. **Region:** already Frankfurt on both sides. Nothing to do.
3. Verify after deploy: `curl -sI https://www.kayad.space/api/cars?limit=12` twice; the second should show `x-vercel-cache: HIT` (or STALE), and `curl -w "%{time_total}\n" -o /dev/null -s https://api.kayad.space/api/health/live` should be well under 1 s when warm.

## Not changed (reported)
- Inventory list does sequential DB calls (list+count in parallel, then reservations); acceptable once same-region.
- Prerendering vehicle pages is still not implemented.

## Follow-up (found by the owner's live curl after deploy 08f2f8a)
`Cache-Control` reached the browser but `X-Vercel-Cache` stayed MISS: the global CSRF middleware sets an `XSRF-TOKEN` cookie on every response, and a CDN will not cache a response that sets a cookie. Fix: the public inventory list now removes `Set-Cookie` when it is cacheable (anonymous 200). The CSRF token for writes is fetched separately via `/api/v1/auth/csrf`. Pinned by `publicInventoryEdgeCache.test.js`.
