# 18 — Final acceptance report

## Verdict: **CONDITIONAL GO to merge; NO-GO to claim the whole Auto Services ecosystem consolidated.**
The two-model architecture is enforced and verified for registration, validation, capability limits, data mapping and public classification. The brief's full scope (portals for both models, garage workflows, new garage roles, full tenant-isolation and browser certification of portals, notifications) is only partly met; gaps are listed below and in doc 16.

## Acceptance checklist
| Criterion | Status |
|---|---|
| Exactly two business registration options visible | VERIFIED (browser, 9 widths) |
| Inspector / mechanic / roadside not account types | VERIFIED (UI, API 400, DB CHECK) |
| Categories/specialisations separate from identity | VERIFIED (capability model + partition test) |
| Personal accounts remain customer foundation | VERIFIED (unchanged; personal account step first) |
| Inspection portal coherent | PARTIAL (existing org workspace; not re-audited) |
| Garage portal coherent | PARTIAL (same workspace; request/job/estimate/dispatch not implemented; roles missing) |
| Staff under organisation permissions | PARTIAL (existing, unchanged) |
| Customer-to-provider journeys end to end | PARTIAL (inspection only; not re-run in browser; garage journeys not implemented) |
| Discovery/profile by model | PARTIAL (classification + filter in API; no UI filter) |
| Legacy mapped and reconciled | VERIFIED on disposable DB; hosted has 0 provider rows; hosted rehearsal NOT DONE |
| No orphaned/duplicate organisations | VERIFIED for registration path (journey 44) |
| Server-side permissions / cross-tenant | PARTIAL (capability declaration verified; wider matrix pre-existing only) |
| Frontend / backend / typecheck / build / journeys | PASS (single run) |
| Responsive checks | PASS for the chooser only |
| Repeated full regression | NOT DONE |

## Defects found and fixed during this work
1. Live registration endpoint accepted any `businessType` (fixed).
2. Re-applying could flip a verified business between models (fixed, DB trigger + 409).

## Blockers / next actions
| Blocker | Severity | Evidence | Next action |
|---|---|---|---|
| Hosted DB far behind repo (R14 doc 08); migration 20261129140000 unapplied | High | read-only probes | rehearse + owner-approved window |
| Garage roles (service adviser, recovery operator, workshop manager) absent | Medium | doc 07 | owner decision |
| Legacy `/api/inspector-applications` not reconciled | Medium | doc 15 | decide retire/keep |
| Portals/notifications/tenant matrix not re-certified; no 3× regression | Medium | docs 06–14 | next round |
| Garage request/dispatch/payment workflows not built | Info | doc 07 | product decision |
