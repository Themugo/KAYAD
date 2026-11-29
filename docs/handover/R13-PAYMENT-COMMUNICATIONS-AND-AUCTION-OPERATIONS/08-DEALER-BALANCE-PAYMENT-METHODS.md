# 08 — Dealer balance payment methods

**What it is.** The dealer's OWN receiving methods for a balance a buyer pays directly: Paybill, Till, Bank, Cash. It is separate from KAYARD M-Pesa (STK) and from the KAYARD payout/settlement details (`/api/dealer/settlement`). It never initiates, verifies or settles money and never supplies an amount.

**Data.** `dealer_balance_payment_methods` (migration `20261129130000`, owner-run): one row per dealer and method, `enabled`, whitelisted `details` JSON, `instructions`, `updated_by`; RLS enabled, service-role only.

**API.**
* `GET /api/dealer/balance-payment-methods`, `PUT /api/dealer/balance-payment-methods/:type` — guard: signed-in + `dealerOrgAccess("canEditSettings")` (owner, or team member holding that permission; the dealership is resolved server-side from active membership, never from body/query/headers).
* `GET /api/auctions/:id/balance-payment-methods` — only the auction's winner while the outcome is `payment_due`/`payment_received`; returns only **enabled and complete** methods of the **organising** dealer, plus a "not KAYARD M-Pesa" notice.

**Rules enforced.** Per-method validation (Paybill/Till 5–7 digits, bank account 6–20 digits, required fields); cannot enable an incomplete method (422); unknown fields dropped; `<>` and control characters stripped; responses `no-store`; every change audited (`DEALER_BALANCE_METHOD_UPDATED`, actor, method, changed field names — never values).

**UI.** Dealer: `/dealer/payment-methods` (linked from Auction money) with enable toggle, save, incomplete warning and "What buyers see" preview. Buyer: winner-only "Pay the dealer directly" card on the auction page.

**Journey 41 — 22 checks PASS** (disposable DB, real API): defaults; no-store; validation; enable; manager with permission allowed; staff without permission 403; buyer 403; dealer B isolation; spoofed `dealerId`/`x-dealer-id`/`x-dealer-org` ineffective; audit exists and contains no account numbers; winner sees only enabled+complete methods; disabled disappears at once; non-winner 403; closes after settlement; amounts untouched.

**Not done / limits.** KAYARD does not verify payments made through these methods; the dealer records settlement through existing flows. Buyer view is limited to auction winners; non-auction purchase balances are not wired (no such balance flow exists today). Browser screenshots were not taken (see 10).
