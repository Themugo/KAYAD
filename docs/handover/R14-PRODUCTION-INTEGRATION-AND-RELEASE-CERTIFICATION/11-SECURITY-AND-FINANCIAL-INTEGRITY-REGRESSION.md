# 11 — Security and financial integrity regression

Evidence class: local (Jest/Vitest) and disposable DB journeys. No staging/production.

| Area | Evidence | Status |
|---|---|---|
| Backend security suite (`tests/security`) | 135 tests | PASS |
| Escrow/payment safety (`tests/escrow` 370, `tests/payments`, `tests/transactions`, `tests/resilience`) | per-directory Jest | PASS |
| Tenant isolation | journeys 16, 18, 19, 29, 30, 40, 41, 42, 43 (dealer A vs B on receipts, methods, commands, refunds, fees) | PASS |
| Role/permission matrix | journeys 14, 29, 35 (every write route × staff roles) — the new R13 routes were absorbed into the matrix (T1/T3/T6) | PASS |
| Staff cannot retry e-mails by calling the API | journey 42 + browser 43 | PASS |
| Rate limits unchanged in production code | `rateLimiter.js` diff: none; test-only env overrides in `run.sh` | PASS (by inspection) |
| Payment idempotency / duplicate callbacks | journey 40, 19 | PASS (simulated provider) |
| Amount mismatch rejected | journey 40 | PASS |
| Money amounts from server only | repository rule; new balance-method routes carry no amounts | PASS (inspection) |
| Daraja callback authenticity (IP allow-list in production, bypass ignored in production) | code inspection `mpesaSecurity.js`; no live test | NOT VERIFIED live |
| Secret scan of the ZIP | see `16` | recorded in ZIP verification |

Defects found in R14 and fixed: (1) manager route guard (browser); (2) flaky frontend test race; (3) visitorAnalytics time assertion made deterministic. Defect found, **not fixed**: none outstanding in this area; open risks listed in 05 (timestamp clock) and 08 (hosted drift).
