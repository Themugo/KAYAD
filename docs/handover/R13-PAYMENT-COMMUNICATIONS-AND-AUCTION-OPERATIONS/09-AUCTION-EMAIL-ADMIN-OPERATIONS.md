# 09 — Auction e-mail admin operations

Built on the **existing** `communication_deliveries` ledger and `deliver()` gateway (no second delivery system).

**API (all `no-store` for reads).**
* `GET /api/communications/admin/ops/deliveries` — filters: `status` (failed, pending, retrying, delivered, sent, bounced, rejected, dead_letter), `auctionId` (UUID, matches `metadata.carId`), `eventType`, `from`, `to`, `channel` (default email), `limit/offset`. Defaults to `auction.*` events. Unknown filters are refused (400), not ignored.
* `GET /api/communications/admin/ops/summary` — counts per status.
* `POST /api/communications/admin/ops/deliveries/:id/retry` and `POST …/retry-batch` (≤ 50 ids, de-duplicated).

**Status mapping.** `pending` = queued/sending; `retrying` = failed with a scheduled retry; `delivered` = delivered/read; `rejected` = failed whose provider error says reject/invalid/400 (heuristic — provider error text, stated plainly); `dead_letter` = exhausted retries.

**Permissions.** Read: same permission set as existing recipient-read (`communications.recipient.read`); retry: `communications.delivery.retry` (platform/support staff). Moderator and ordinary users get 403. Enforced server-side; the UI merely hides actions.

**Privacy.** Recipients are masked server-side (`bu***@e***.com`); no raw address in list, audit or UI.

**Idempotent retry.** Only `failed`/`dead_letter` rows are retryable; the row is **claimed with a conditional UPDATE** (`status in (failed, dead_letter)` → `sending`), so concurrent clicks send once; delivered/sent rows are a no-op (`already_delivered`). Dead-letter rows restart their retry counter. Audit: `COMMUNICATION_DELIVERY_RETRIED` / `…BATCH_RETRIED` with actor, event, channel, auction id (no recipient).

**Journey 42 — 20 checks PASS** (masked list, every filter, bad filters 400, summary, permissions, single retry sends once, repeat no-op, 3 concurrent retries send exactly once, batch with duplicates/delivered/over-50, malformed id, audit w/o address, superadmin read).

**UI.** "Auction e-mail delivery operations" panel at the bottom of Admin → Communications (filters, multi-select retry, per-row retry, result summary). Unit-tested; no browser screenshot.

**Limit.** Retrying through the Brevo STUB proves our state handling, not real delivery (see 04).
