# 09 — Restored Database Rehearsal (R17 Phase 9)

Three different things are kept separate:

| Kind | What it proves | Status |
|---|---|---|
| **A. Hosted read-only verification** | catalogue facts: ledger, function bodies, row counts (doc 01) | DONE, read-only |
| **B. Disposable rehearsal** | the migration chain applies from scratch; forward/rollback/re-apply; data preserved; tenant/eligibility behaviour | DONE — `r16_full_rehearsal.sh` (incl. M4), journeys |
| **C. Restored-copy rehearsal** | the chain applies to a **copy of real hosted data** and the object diff (27 hosted-only functions, 35 differing bodies) is resolved | **BLOCKED — no snapshot/restore was supplied and no written owner approval exists** |

**Mechanism test** (`r17_snapshot_mechanism_test.sh`): builds a stand-in "snapshot" at the hosted ledger point (20260922), replays the 104 later migrations, and compares fingerprints of snapshot tables before/after. This proves the **procedure**, **not** hosted compatibility. It must not be cited as C.

**To unblock C (owner action):** (1) take a restorable snapshot/branch of hosted production; (2) give written approval to rehearse on the copy; (3) run `ci/db-journeys/r17_snapshot_rehearsal.sh` against the copy (never production); (4) review the function diff and the backfill dry-run counts.
No migration was run against production or hosted at any point.
