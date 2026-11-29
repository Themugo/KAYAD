# 03 — Payment e-mail and in-app communications

**Contract:** M-Pesa → customer's normal SMS. KAYARD → verified receipt by e-mail to the dealer's registered business address, a durable dealer in-system notice, and a buyer in-system notice (buyer e-mail only when the buyer's address is verified). No receipt before verified settlement; one per payment; e-mail failure never alters a valid payment; failed/cancelled/timeout payments produce no success receipt; no cross-dealer or unrelated-staff exposure.

## Receipt content (dealer e-mail, journey 40 asserts each)
KAYARD reference `KK-<10 hex>`, M-Pesa receipt number, vehicle, dealer name, amount (KES, grouped), date-time EAT, purpose, status "Paid and verified", outstanding balance. HTML values are escaped; no SMS/WhatsApp.

## Recipients
* Buyer: in-app always; e-mail only if `email_verified`.
* Dealer owner: e-mail + in-app. Dealer staff: in-app only for staff holding `canViewEarnings` (owner not duplicated via `skipOwner`); sales staff without that permission and other dealers receive nothing.
* Payment types with a dealer receipt: `purchase`, `auction_win`.

## Journey 40 — 17 checks, all PASS (local disposable DB; provider = loopback Brevo STUB; callbacks SIMULATED)
Success (7), duplicate (2), failed/cancelled (2), amount mismatch (1), provider outage and recovery (4), unverified buyer e-mail (1).

## Sandbox acceptance (owner, after credentials exist)
Pay once on Daraja sandbox → expect exactly: one `payments.success` row, one dealer e-mail, one dealer bell, one buyer bell; resend the same callback with curl → nothing new; cancel a push → no receipt.
