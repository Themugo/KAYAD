# 06 — Brevo sender and delivery certification

**Verdict: BLOCKED for everything that needs Brevo.** No API key, verified sender or controlled recipient mailbox was provided. No message was sent to Brevo by this session. Stub results are labelled as stub.

## Code facts (names are the repo's own)
`BREVO_API_KEY` and `BREVO_FROM_EMAIL` are **both required** or the e-mail channel is skipped (fail-closed). Optional: `BREVO_FROM_NAME`, `BREVO_REPLY_TO`, `BREVO_WEBHOOK_TOKEN` (delivery-event webhook). Event controls (`communication_event_controls`) must also be enabled per event; Admin → Communications shows them (screenshot `ci/db-journeys/out/browser/admin-email-ops-1280.png`).

**Observed in the admin controls list on the disposable DB (migration defaults):** `payment.receipt_issued` and `payment.success` Enabled; **`payment.failed` and `payment.succeeded` Disabled ("Suppressed at launch")**, `auction.bid_received` Disabled by design. So a *payment-failed e-mail* is OFF by default — the in-app failure notice still goes out. Decide whether to enable it (prompt §7.3 lists "payment failure notice where required").

## Checklist to certify (owner + me)
| Item | Status |
|---|---|
| API key authentication | BLOCKED |
| Verified sender + display name | BLOCKED |
| SPF / DKIM / DMARC for the sending domain (`kayad.space` or the new domain) | BLOCKED (DNS check: `nslookup -type=txt kayad.space`, `…_dmarc.kayad.space`, Brevo's DKIM selector) |
| Provider message id stored on `communication_deliveries.provider_message_id` | stub only |
| Delivery webhook updates status (`BREVO_WEBHOOK_TOKEN`) | NOT TESTED |
| Controlled mailbox actually receives; HTML renders; plain-text fallback; links work | BLOCKED |
| Invalid recipient / rejected sender / auth failure / rate limit / timeout / temp error / permanent bounce | stub-simulated failure + recovery: PASS (journeys 40, 42); real provider: BLOCKED |
| Retry, dead-letter, admin visibility, admin retry | PASS against the stub (journey 42) and in the real browser (journey 43) |
| Retry never resends delivered mail / never duplicates receipts | PASS (stub) |

## E-mail scenarios (prompt §7.3)
Payment receipt dealer/buyer, auction commitment/won/lost/outbid/refund/fee/sold/started: **PASS against the stub** (journeys 39, 40). Registration, e-mail verification: PASS against stub (journeys 20, 21). Dealer staff invitation and expiry: PASS against stub (journey 21/22). Auction **registration** confirmation, **ending** notice, dealer onboarding notices: not individually asserted in a journey → NOT VERIFIED. **Real Brevo for any of them: BLOCKED.**

## Owner procedure
1. Brevo → Senders & Domains: authenticate the domain (SPF, DKIM), add DMARC TXT.
2. Render env: `BREVO_API_KEY`, `BREVO_FROM_EMAIL`, `BREVO_FROM_NAME`; redeploy.
3. Give me two controlled addresses you own (not customers). I will give the exact test steps; after you send them from Admin → Communications and report the Brevo log lines, I will complete this document.
