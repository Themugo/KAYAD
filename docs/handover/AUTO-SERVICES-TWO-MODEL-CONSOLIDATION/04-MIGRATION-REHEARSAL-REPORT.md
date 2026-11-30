# 04 — Migration rehearsal report

Environment: disposable PostgreSQL 16 built from all 222 repository migrations; journey `ci/db-journeys/44_auto_services_two_models.mjs` (Part A). Synthetic rows only. EVIDENCE TIER: local disposable. Not a hosted rehearsal.

Seeded (6 provider rows, 6 owners): individual_inspector, individual_mechanic, garage_business, inspection_company, NULL, `towing_operator` (unmappable). The canonical CHECK was dropped first to reproduce the legacy state.

| Check | Result |
|---|---|
| A1 row count before = after (6 = 6 at least) | PASS |
| A2 ids and owners identical | PASS |
| A3 individual_inspector → inspection_company, original kept | PASS |
| A4 individual_mechanic → garage_business, original kept | PASS |
| A5 canonical rows untouched | PASS |
| A6 NULL stays NULL, not flagged | PASS |
| A7 unknown value cleared, original kept, flagged | PASS |
| A8 only canonical/NULL remain | PASS |
| A9 re-run is idempotent (state hash equal) | PASS |
| A10 DB rejects a non-canonical value afterwards | PASS |

Staff/booking/payment tables were not altered by the migration (no statement touches them). A rehearsal on a restored hosted copy is NOT DONE (none exists).
