# 13 — R15 final readiness report

## Verdict: CONDITIONAL GO — merge to `main`. NO-GO — production migration/rollout.

## The 15 questions
1. **R14 integrated correctly?** Content: YES (R14 tree is the base of the Auto Services ZIP, which is the base of R15). Git representation: **NOT VERIFIED/BLOCKED** (no `.git`; commit `faa36da70` unconfirmed — doc 00).
2. **Exactly two models?** YES — Vehicle Inspection Business and Garage & Automotive Services Business, enforced at chooser, API, service, DB CHECK and lock trigger (docs 01, journeys 44/45).
3. **Personal identity separate from membership?** YES — membership is an `inspection_staff` row; ending it does not touch the account or credential (L12, N4).
4. **Legacy inspector reconciled?** YES for model classification, privacy, conflict guard, historical data (doc 04). Three design contradictions are documented, not rewritten.
5. **Inspector credentials retained across business changes?** YES (L12).
6. **Categories enforced?** YES at four layers.
7. **Portals correctly classified?** YES at API/permission level; UI NOT browser-tested (doc 05).
8. **Notifications targeted?** YES for the six hooked events (N1–N7); publication and customer booking events not hooked (doc 07).
9. **Discovery correct?** YES at API level; public page UI browser-tested with a stubbed API (journey 48); full-stack browser run NOT RUN.
10. **Full tenant isolation passes?** YES, six-tenant matrix 45/45 on disposable DB; one real privilege-escalation found and fixed.
11. **Garage roles safely designed?** YES — design only, not activated (doc 06).
12. **Unfinished garage workflows deferred?** YES — requests, estimates, job cards, dispatch are not built or exposed.
13. **Full migration chain passes rehearsal?** On a fresh disposable DB: YES (223 files). On a restored hosted copy: **BLOCKED**.
14. **Repeated regression passes?** YES for tsc, build, Vitest, backend, journeys (3×). **Validators: 9 remaining failures** (34 pre-existing on baseline → 9 after triage; all 9 are owner-decision, credential/infra-blocked or OpenAPI documentation debt — doc 10).
15. **Ready for the next rollout phase?** Merge: yes. Production rollout: **no**.

## Blockers to production
Restored hosted copy + rehearsal; owner written migration approval; hosted far behind repo (40 tables / 31 functions / 32 columns); Daraja sandbox and Brevo certification (owner credentials); canonical repo and R14 Git provenance; the "site not opening on other devices" diagnosis data (URL, error, `nslookup kayad.space`, `curl -I https://kayad.space`, Vercel Domains status).

## Owner decisions needed
`ghost_checker` vs org-staff access model; whether staff assignment must require professional verification; validators triage.
