# 02 — Payment state and idempotency audit

Code audited: `backend/services/paymentCallback.service.js` (`handleMpesaCallback`), `paymentFinancialLifecycle.service.js` (`recordWebhookReceipt`), `receiptService.js`, `paymentService.js`.

## State machine (observed, verified by journey 40 + existing 05/19)
`pending` → `success` | `failed`. A callback first records a webhook receipt (dedupe by payload hash, `webhook_events.dedupe_key`), then **atomically claims** the payment (`processed false→true`); a second concurrent callback cannot claim. Amount from the callback is verified against the server-held amount; mismatch → `failed`, no settlement. Per-type settlement (purchase, auction_win, bid, inspection, package_upgrade). On failure after claim, the claim is released so a provider retry can complete.

## Defects found and fixed in R13
| # | Defect | Fix |
|---|---|---|
| 1 | The buyer receipt was sent at the **start** of callback processing, before verification/settlement — a receipt could go out for a payment that later failed. | Receipt is issued only after `markWebhookProcessed` / finalisation. |
| 2 | Receipt used SMS/WhatsApp channels in addition to M-Pesa's own SMS (duplicate SMS to the customer). | KAYARD sends no payment SMS. |
| 3 | The dealer received no verified payment e-mail or notice. | Dealer e-mail (registered address) + durable in-system notice for `purchase`/`auction_win`. |
| 4 | `emitCommunication` silently dropped the `html` body, so receipt e-mails were plain text. | `html` now forwarded to the gateway. |
| 5 | `payment.receipt_issued` e-mail was fail-closed OFF. | Migration `20261129120000` (owner-run). |

## Idempotency
Delivery idempotency key = `eventType:eventIdentity:userId:channel` with eventIdentity `receipt-<paymentId>` (buyer) and `receipt-<paymentId>-dealer`. Duplicate and concurrent callbacks (1 + 1 different merchant id + 3 parallel) produce **no** extra e-mail, delivery row, or notification (journey 40 "DUPLICATE" checks).

## Email failure vs payment
Receipts run in a try/catch after finalisation. With the provider down: payment stays `success`, dealer in-system notice exists, two failed e-mail deliveries are recorded; a retry after recovery sends exactly one e-mail per recipient; a second retry sends nothing.

## Not tested
Real Daraja callbacks (BLOCKED), callback signature/IP allow-listing against Safaricom (not tested), production load.
