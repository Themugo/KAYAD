# 13 — Production rollback and recovery

| Failure | Action |
|---|---|
| Frontend broken | Vercel → Deployments → promote the previous deployment (instant). No data effect. |
| Backend broken | Render → previous deploy → Rollback. **Check the schema first**: new code against old schema fails on missing tables; old code against NEW schema is safe because migrations are additive (new tables/columns/functions only). |
| Env var wrong | Restore the previous value in Render; redeploy. Never leave a Daraja sandbox key in production (or the reverse). |
| Migration group failed mid-way | Each group is a transaction: it rolled back; fix and retry. If a later group fails, earlier groups stay (additive). Do not `DROP` financial objects. |
| Migration applied but behaviour wrong | **Forward-fix** with a new migration. For financial tables/RPCs (G3/G4) never reverse after transactions exist: restore-from-backup only for catastrophic corruption, followed by reconciliation of everything recorded after the backup (payments from Daraja statements, bids, holds, ledger). |
| Payment callback failing | Pay attention: Safaricom retries; the handler is idempotent. Fix and let retries land; reconcile pending `payments` rows older than 10 minutes against the Daraja transaction status API (manual until a reconciler exists). |
| E-mail provider failure | Payments are unaffected. Deliveries are `failed` → retried by the 5-minute cron with backoff → `dead_letter`; use Admin → Communications → Retry after the provider recovers. |
| Queue/Redis failure | Rate limiting and idempotency degrade; restart Redis, verify `/api/health`; the DB remains the source of truth for payments. |
| Auction operations failure | Pause new auctions (do not edit published setups: they are immutable by trigger); settle via admin desk; refunds are idempotent so retrying is safe. |

Principle: additive migrations + idempotent handlers mean **roll code back, not data**.
