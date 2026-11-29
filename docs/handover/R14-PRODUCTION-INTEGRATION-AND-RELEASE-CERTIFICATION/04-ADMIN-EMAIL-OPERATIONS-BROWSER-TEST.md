# 04 — Admin → Communications delivery operations: real-browser test

Same environment and journey as `03` (superadmin session; seeded failed / delivered / dead-letter deliveries for one auction id).

| Check | Result |
|---|---|
| Route `/admin/communications` loads; "Auction e-mail delivery operations" panel visible | PASS |
| Auction filter shows its 3 deliveries; recipients masked (`br***@e***.test`), raw address absent from the panel | PASS |
| Status filter Dead letter → only the dead-lettered row | PASS |
| Status filter Failed → only the failed row, provider error `Brevo 503` visible | PASS |
| Retry on the failed row: row leaves `failed`, **no new delivery row created**, result message shown | PASS |
| An already-sent/delivered row offers no Retry (only the dead-letter row stays retryable) | PASS |
| Dealer staff session calling the retry endpoint directly | PASS — 403 |
| No horizontal overflow at 320/360/390/430/768/1024/1280/1440 | PASS ×8 |
| Keyboard focus visible | PASS |
| Plain buyer/moderator calling the API (journey 42, API level) | PASS — 403 |
| Batch retry, duplicate/concurrent retry, batch >50, malformed id, audit rows without recipient address | PASS (journey 42, API level, not UI) |

## Gaps against the R14 checklist (prompt §4.2) — NOT implemented, therefore NOT tested
* **Delivery detail view**, **attempt history** per delivery, and **audit history** view in the UI: the panel lists and retries; audit rows are written (verified by SQL in journey 42) but there is no screen to read them. Recommended follow-up (R15): a drawer showing attempts/`last_error`/audit for a delivery.
* Batch retry via the UI: the checkboxes + "Retry selected" exist but were not clicked in the browser journey (API-verified).
* Permission variants in the browser (a support-staff session vs superadmin): only superadmin driven in the UI; permission matrix proven at API level.
