# 12 — Rollout and rollback plan

## Preconditions (all owner-side)
1. Git: R14 + Auto Services + R15 on `main` through PRs (Squash and merge).
2. Restored copy of the hosted DB available; rehearsal of **all pending migrations** (doc 09) passes on it.
3. Written owner approval for the migration window.
4. Daraja sandbox and Brevo certification (credentials only in Render env, never in chat/repo).

## Order
1. Code merge to `main` (no schema dependency for the admin gate, notifications, or listing changes except `business_type` column, which requires migrations `…140000` and `…150000`).
2. Apply pending migrations in filename order on the rehearsal copy → verify → apply in the approved window.
3. Deploy API (Render), then web (Vercel). Reload PostgREST (`NOTIFY pgrst, 'reload schema'`).
4. Smoke: register one inspection and one garage business (sandbox), admin decision, owner notification, public discovery filter.

## Rollback
- Code: revert the squash commit; redeploy previous builds.
- Data: migrations are forward-only and evidence-only; the R15 migration is reversible via its header SQL. Do not drop columns/constraints in an emergency — disable by code revert.
- Never restore over production without the owner.

## Not ready for rollout
Garage request/estimate/job-card/dispatch workflows; garage roles; accept/role-change/publication notifications; portal UI browser certification.
