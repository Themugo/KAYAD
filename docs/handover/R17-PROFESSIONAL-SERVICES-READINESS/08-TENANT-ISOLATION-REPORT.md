# 08 — Tenant Isolation Report (R17 Phase 8)

Tested through direct API/RPC calls as each actor, not through the UI. Fixtures: Inspection A/B, Garage A/B, Dealer A/B (journey 52).

| Check | Result | Id |
|---|---|---|
| Owner of A cannot see or manage B's inspection data | PASS | T1 |
| Owner of A cannot assign B's staff to A, nor A's staff to B | PASS | T2, T3 |
| Eligible inspector of B has no access to A's bookings | PASS | T4 |
| Dealers (A, B) have no org context in any inspection/garage business | PASS | T5 |
| Dealers cannot reach inspection bookings | PASS | T6 |
| Owner of garage B cannot act on garage A's job | PASS | G3 |
| Assigning a member of another business is refused (RPC and direct update) | PASS | D3 |
| Direct writes cannot bypass eligibility (triggers) | PASS | D1–D9 |
| Anonymous/authenticated cannot call R17 functions | PASS | N9 |
| Earlier suites: personal/dealer isolation, storefront isolation | PASS (existing journeys 16, 37, 46) | — |

Residual: dealer cannot hold a provider business by constraint (CHECK + lock trigger, N2b). Legacy `vehicle_inspections` assignment is admin-only (doc 02, path 4).
Current-run results for journey 52 are in doc 10.
