# 06 — Migration rehearsal and owner approval

**Rehearsal on a restored copy of the hosted database: BLOCKED.** No restored hosted copy, branch or dump was available to this session, and hosted access is read-only by rule.

What WAS done (disposable DB, evidence class: local disposable):
* The full chain of **221 migrations applies cleanly from empty** to a fresh PostgreSQL 16 (+PostgREST), the stack all 51 DB journeys ran on. This proves the chain is internally consistent from zero. It does **not** prove it applies to the hosted state (which has out-of-ledger objects and ledger-name drift, see 05).

Required before production (owner):
1. Create a Supabase branch (or restore the latest backup into a scratch project).
2. Run the plan in 05 on the copy; keep the probe output.
3. Run `ci/db-journeys/run.sh` equivalents / smoke journeys against the copy.
4. **Explicit owner approval** to apply to production, with a rollback plan (backup id).
Nothing in R13 applies a migration to hosted. New R13 migrations (owner-run, idempotent, review-only): `20261129120000_payment_receipt_email_control.sql`, `20261129130000_dealer_balance_payment_methods.sql` (plus R12's `20261129100000_auction_flow_completion.sql`).
