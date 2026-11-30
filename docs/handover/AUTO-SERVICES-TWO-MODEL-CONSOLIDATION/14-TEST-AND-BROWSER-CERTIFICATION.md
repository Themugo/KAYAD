# 14 — Test and browser certification

Run 2026-11-29 on the final tree (single full pass; NOT the 3× repeat used in R14):
| Suite | Result |
|---|---|
| Typecheck (`tsc --noEmit`) | clean |
| Production build (`npm run build`) | exit 0 |
| Frontend Vitest | 245 files, 2121 passed, 1 skipped (baseline 2119 + 2 new) |
| Backend Jest, per directory | 4360 passed, 0 FAIL (baseline 4350 + 10 new) |
| DB journeys | 52/52 PASS (new: 44 two-model, 26 checks) |
| Browser journey 45 (registration chooser, 9 widths) | 38/38 PASS |
| Validators (unified onboarding, platform UX, registration) | PASS (updated to the two-model design) |
Existing tests changed (intentionally, because behaviour changed): OnboardingFlow, OnboardingInvitation, roles, providerModals (radio counts 5→4, professional intent, four→two types, diagnostics now needs the garage model). No assertion was weakened to pass; each was replaced by a stricter two-model assertion.
Browser coverage: the public registration chooser and the first step only. Business portals and customer journeys were NOT browser-tested this round. Repeated (3×) full regression was NOT done for this change.
