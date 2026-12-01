# 13 — R17 Final Release Decision

## Definitions
* **GO** — every requirement is verified with evidence, including Git integration and a restored-copy rehearsal.
* **CONDITIONAL GO** — code and disposable-environment evidence complete; named, owner-actionable conditions remain; the scoped stage may proceed only after those conditions.
* **NO-GO** — a verified defect, or a stage whose prerequisites are absent.

## Decision
| Scope | Decision |
|---|---|
| Overall R17 | **CONDITIONAL GO** (not GO) |
| Stage A — merge R16 → R16B → R17 to `main` (no deploy) | **CONDITIONAL GO** — condition: owner supplies the Git evidence in doc 00 |
| Stage B — restored-copy rehearsal | **NO-GO until a snapshot and written approval exist (BLOCKED)** |
| Stage C — production schema rollout | **NO-GO now**; becomes CONDITIONAL GO only after Stage B passes |
| Stages D, E | **NOT RELEASED** (not built) |
No workflow was activated to obtain this decision.

## The 15 independent answers
1. **R16B integrated correctly?** Content: yes — the tree equals the verified R16B archive plus the R17 diff (doc 12). Git integration: **NOT VERIFIED** (no `.git` here; commands in doc 00).
2. **Gate covers every assignment path?** Yes — 10 paths audited (doc 02), DB triggers backstop direct writes; residual: legacy `vehicle_inspections` assignment is admin-only/JS-gated. One real bypass (customer `staffId`) was found and fixed.
3. **Hosted nearby function reconciled?** Yes, in the repository by a reviewed additive migration with exact-restore rollback; **not applied to hosted**. Other hosted-only objects (26 functions, 35 differing bodies): **NOT VERIFIED**.
4. **Legacy inspectors and mechanics preserved?** Inspectors: yes, via a draft-only, dry-run-default, owner-confirmed backfill; hosted has none. Mechanics: no legacy credential existed. Nobody is auto-approved.
5. **Visibility separate from capacity?** Yes — one visibility predicate, one capacity SQL function, fail-closed consumer (doc 04).
6. **Zero-professional business can stay visible?** Yes, listed with `acceptingAssignments:false`, refuses new work (409), shows its own banner.
7. **Public APIs privacy-safe?** Yes by payload negative tests (jest, journey 52 N3–N10). Business contact channels remain public by existing owner approval.
8. **Notifications correct?** For professional verification/suspension: yes, tested. **Gaps declared:** no idempotency, no expiry reminders, no capacity-change push, no failed-delivery recovery; email/SMS provider certification BLOCKED.
9. **Tenant isolation passes?** Yes — A/B inspection, garage and dealer fixtures, direct API/RPC/SQL (doc 08).
10. **Restored rehearsal passes?** **No — BLOCKED.** Disposable replay and the stand-in mechanism test pass; neither is claimed as restored-hosted certification.
11. **Six validators resolved or classified?** Yes: 3 resolved (OpenAPI), 3 classified as environmental/credential-blocked. 355/358 pass.
12. **Inspection capabilities represented correctly?** Yes (doc 07); booking→report→payment end-to-end is not claimed live.
13. **Garage capabilities correct?** Yes: requests, estimates, job cards, gated mechanic assignment, capacity gating; dispatch/scheduling/invoicing not built.
14. **Future garage roles deferred?** Yes — Service Adviser cannot be assigned repairs; Recovery Operator and recovery execution deferred (Stage E).
15. **Next rollout stage?** **Stage A** (merge, no deploy) once Git evidence is supplied; then the owner arranges the snapshot for **Stage B**.

## Owner decisions / actions required
1. Run the Git evidence block (doc 00), then merge R16 → R16B → R17 in order.
2. Provide a restorable snapshot and written approval for the restored-copy rehearsal.
3. Provide Brevo/Daraja credentials to certify communications.
4. Decide whether to add notification idempotency and expiry reminders before production.
5. Confirm the legacy backfill dry-run counts on the restored copy before any write.

## BLOCKED items
Git integration proof · restored-hosted rehearsal · live communications certification · `validate-live-runtime` · `validate-local-supabase`.
