# 05 — Daraja sandbox certification

**Verdict for this document: BLOCKED. No Daraja request was made by this session.** No sandbox consumer key/secret, shortcode or passkey was supplied, and no reachable HTTPS callback URL exists for the sandbox to call (the owner's API runs on Render; this workspace is outbound-only). Nothing here is provider evidence.

## Exact configuration the code reads (names are the repository's own)
| Setting | Source in code | Notes |
|---|---|---|
| `MPESA_ENV` (or `MPESA_ENVIRONMENT`) | `mpesaService.js` | `sandbox` (default) or `production`. Also selects the IP allow-list |
| `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET` | env, or DB `platform_config.daraja` (DB overrides env) | never commit |
| `MPESA_SHORTCODE`, `MPESA_PASSKEY` | same | sandbox test shortcode/passkey from the Daraja portal |
| `MPESA_CALLBACK_URL` | env; **required in production**; dev fallback `https://api.kayad.space/api/payments/callback` | must be the public HTTPS URL of a route that exists — see below |
| `MPESA_WEBHOOK_SECRET` | optional HMAC check in `mpesaSecurity.js` | Daraja does not sign callbacks; this only helps if a gateway adds a signature |
| `MPESA_EXTRA_IPS`, `MPESA_TRUSTED_PROXY_CIDRS`, `MPESA_SKIP_IP_CHECK` | IP allow-list | `MPESA_SKIP_IP_CHECK` is **ignored in production** (verified in code) |
| B2C: `MPESA_B2C_*` | `mpesaB2C.service.js` | payouts; out of scope for R14 |

## Callback routes found in code
* `POST /api/v1/payments/callback` — IP allow-list → `validateMpesaCallback` → idempotency → handler (`server.js:966`, `paymentRoutes.js:224`).
* `POST /api/bids/mpesa/callback` — IP allow-list → idempotency → `confirmBidPayment` (`bidRoutes.js`).
* Default `callbackUrl` string uses `/api/payments/callback`; whether that path is routed (alias) was **not verified** — to be confirmed with a plain `curl -i -X POST` against the deployed API (expect a JSON rejection from the IP allow-list, **not** a 404).

## Risks found while preparing (to test in the sandbox)
1. `mpesaTimestamp()` builds the STK timestamp from the **server's local clock**. Render runs in UTC; Daraja's timestamp/password pair is accepted when they agree, but a clock far from EAT has caused rejections elsewhere. Test explicitly; if rejected, format in EAT.
2. Daraja sandbox source IPs must be in `SAFARICOM_SANDBOX_IPS`; if sandbox callbacks are blocked, the handler answers 200/Rejected and logs `M-Pesa callback blocked from IP`.
3. DB-stored `platform_config.daraja` silently overrides env — check the hosted row before testing so the sandbox does not read production keys (hosted `platform_config.daraja` column exists).

## What WAS verified (not Daraja)
The callback handler with **simulated** payloads on the disposable DB: success, failure (1032), amount mismatch, duplicate and 3-way concurrent duplicates, missing-field handling covered by existing tests — journey 40 + `backend/tests` (escrow/payments/security). Evidence class: local / disposable DB. **Not Daraja.**

## Scenario table (R14 prompt §5.5)
| # | Scenario | Status |
|---|---|---|
| 1 | Successful payment | BLOCKED (provider) / simulated: PASS |
| 2 | Failed payment | BLOCKED / simulated: PASS |
| 3 | Cancelled payment | BLOCKED / simulated (ResultCode 1032): PASS |
| 4 | Timeout | NOT RUN |
| 5 | Delayed callback | NOT RUN |
| 6 | Duplicate callback | simulated: PASS; provider BLOCKED |
| 7 | Duplicate STK initiation | NOT RUN against provider (idempotency key logic covered by existing unit tests) |
| 8 | Amount mismatch | simulated: PASS |
| 9 | Incorrect transaction reference | NOT VERIFIED |
| 10 | Callback missing fields | existing unit tests only |
| 11 | Callback after internal timeout | NOT RUN |
| 12 | Reconciliation of uncertain status | NOT RUN (no STK query path exercised) |
| 13 | Concurrent duplicate callbacks | simulated: PASS |

## Owner procedure when credentials exist
1. In Render environment (not git): set `MPESA_ENV=sandbox`, key, secret, shortcode, passkey, `MPESA_CALLBACK_URL=<public https URL of /api/v1/payments/callback>`.
2. Check hosted `platform_config.daraja` is empty or sandbox-valued.
3. Pay KES 1 with a Daraja test MSISDN. Expect exactly: one `payments.success`, one dealer e-mail, one dealer bell, one buyer bell.
4. Replay the same callback payload by `curl` from an allowed IP (or temporarily via `MPESA_EXTRA_IPS`): nothing new.
5. Cancel a push: no receipt. Send me the Render log lines and I will complete this document.
