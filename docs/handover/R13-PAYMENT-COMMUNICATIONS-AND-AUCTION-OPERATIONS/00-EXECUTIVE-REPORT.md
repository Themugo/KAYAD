# 00 — Executive report: R13 (payment & communication certification)

**Decision: CONDITIONAL GO** for merging the code; **NO production release gate passed yet** (see Q17/Q18). Local and disposable-database evidence is strong. Provider sandbox, Brevo delivery, hosted-copy migration rehearsal and staging evidence do not exist yet.

## Delivered
1. Payment communication contract implemented and journey-proven: verified-only, idempotent receipts; dealer e-mail + durable in-system notice; buyer in-system (+ verified e-mail); no KAYARD SMS; failure-safe. Found and fixed a real defect (receipt sent before verification) and an e-mail HTML pass-through bug.
2. Hosted migration reconciliation: read-only matrix and plan — **not** a completed reconciliation; no rehearsal (BLOCKED).
3. Journey runner: limiter isolation (test-only) and Journey 18 corrected; full suite 51/51.
4. Dealer balance payment methods (Paybill/Till/Bank/Cash) with permissions, audit, tenant isolation, winner-only buyer view.
5. Admin auction e-mail delivery operations: filters, masked recipients, idempotent single/batch retry, audit.

## The 18 questions
| # | Answer | Evidence class |
|---|---|---|
| 1 Daraja sandbox accepts a test payment? | **Not tested — BLOCKED** (no credentials) | — |
| 2 Result verified and persisted? | Yes for **simulated** callbacks through the real handler | disposable DB |
| 3 Buyer gets Safaricom SMS? | **Not tested** (M-Pesa's job; KAYARD sends none, verified) | — |
| 4 Dealer gets verified e-mail? | Yes to the loopback **stub**; real Brevo BLOCKED | disposable DB + stub |
| 5 Dealer durable in-system notice? | Yes | disposable DB |
| 6 Buyer in-system confirmation? | Yes | disposable DB |
| 7 Receipts idempotent? | Yes (duplicate + concurrent callbacks, retries) | disposable DB |
| 8 Brevo accepts and delivers? | **No evidence — BLOCKED** | — |
| 9 Pending migrations fully reconciled? | **No** — read-only matrix + plan only | hosted read-only |
| 10 Chain rehearsed on a hosted-copy? | **No — BLOCKED** (221 apply cleanly from empty only) | disposable DB |
| 11 Journey 18 corrected? | Yes (69 checks) | disposable DB |
| 12 Suite free of accumulated rate-limit failures? | Yes, 51/51 on two consecutive fresh-stack runs (see 10) | disposable DB |
| 13 Dealers configure Paybill/Till/Bank/Cash? | Yes (API journey + component tests); no browser pass | disposable DB |
| 14 Buyers see only enabled methods of the right dealer? | Yes, winner-only | disposable DB |
| 15 Admins inspect and safely retry failed auction e-mails? | Yes (to the stub) | disposable DB |
| 16 Auction and payment regression-tested? | Yes locally (backend + frontend + journeys); 2 load-flaky tests pass alone | local |
| 17 Needs owner approval? | Daraja credentials; Brevo key/sender/domain; hosted migrations; production application; "other devices" diagnosis data | — |
| 18 Next production release gate? | (1) Merge PR, (2) rehearse migrations on a hosted copy, (3) Daraja sandbox + Brevo real-send acceptance per 01/03/04, (4) owner-approved migration apply, (5) post-deploy smoke | — |

## Still open from before
Site not opening on other devices: still needs the exact URL, the error, `nslookup kayad.space`, `curl -I https://kayad.space`, and Vercel Domains status.
