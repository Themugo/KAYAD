# 07 — Payment communication and receipt verification (R14 re-verification)

R14 did not change receipt logic. It re-ran the R13 evidence in the final tree (three full journey runs, see 02).

| Contract point | Evidence | Class |
|---|---|---|
| Receipt only after verified settlement | journey 40: failed (1032) and amount-mismatch callbacks produce no receipt, no dealer notice | disposable DB (simulated callbacks) |
| Payment committed before receipt; e-mail failure cannot reverse payment | journey 40 outage: payment stays `success`, dealer bell durable, 2 failed e-mails recorded, one e-mail per recipient after recovery | disposable DB + Brevo stub |
| One receipt per payment (duplicates, concurrent) | journey 40: 1 + 1 + 3 callbacks → no new e-mail/delivery row/notice | disposable DB |
| Dealer e-mail to the registered address with required fields | journey 40 asserts ref `KK-…`, M-Pesa receipt, vehicle, dealer, amount, EAT time, purpose, status, balance | stub (content), real Brevo BLOCKED |
| Dealer durable bell; finance staff bell; others nothing | journey 40 | disposable DB |
| Buyer in-app; e-mail only if verified | journey 40 | disposable DB |
| No KAYARD payment SMS | journey 40: 0 sms/whatsapp rows | disposable DB |
| Tenant isolation (Dealer B nothing) | journey 40 | disposable DB |
| Safaricom customer SMS | not KAYARD's; not observable here | BLOCKED |

Not covered: `payment.failed` e-mail (disabled by default, see 06), refunds/reversals receipts, receipts for `inspection`/`package_upgrade` types (no dealer receipt by design — only `purchase` and `auction_win`).
