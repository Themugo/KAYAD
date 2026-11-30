# 09 — Database rehearsal report

| Rehearsal | Status | Detail |
|---|---|---|
| Full chain on a fresh disposable DB (223 migrations) | PASS | `run.sh` migrates every file; journeys run on it |
| R15 migration rehearsal (journey 47) | PASS 8/8 | evidence-only mapping; unevidenced NULL rows flagged not changed; rows already typed untouched; idempotent re-run; no verification/status change; no rows deleted |
| Prior R14 chain rehearsal | PASS 10/10 (R14 baseline) | re-run as part of regression |
| Restored copy of the hosted database | **BLOCKED** | no snapshot supplied |
| Hosted migration application | NOT DONE | forbidden without owner approval |

Hosted is far behind the repository (40 tables / 31 functions / 32 columns absent per R14 doc 08), so a restored-copy rehearsal is mandatory before any production window. Do not apply migrations to production before it passes and the owner approves in writing.
