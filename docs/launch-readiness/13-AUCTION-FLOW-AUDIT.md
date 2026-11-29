# 13 — Auction flow audit and gap closure (2026-11-29)

Requested flow: dealer lists a car and puts it on auction → public page shows a badge, countdown and details → bidder pays a refundable commitment to the dealer's own paybill/till → email confirmation and entry to the auction room → live bidding with a notification on every bid → close: winner notified with a certificate → balance settled manually by the dealer's payment methods → losers refunded by the dealer, with notifications → KAYARD KE charges the dealer a success fee on completed sales. Private sellers: no auctions yet.

Decisions (owner): commitment by automatic STK push to the dealer's account; success fee = percentage of the final price; private sellers cannot auction for now.

## Step by step: what existed, what was missing, what changed

| # | Step | Found | Gap | Change |
|---|------|-------|-----|--------|
| 1 | Dealer lists, sets up auction | `auction_setups`, dealer-only wizard | none | — |
| 2 | Public badge / countdown | VehicleCard Live/Upcoming/Ended + countdown; `/auction` page with tabs | no explanation of the journey | Journey strip on `/auction` |
| 3 | Commitment to dealer's own till | STK push with the dealer's Daraja key (`bidSecurityService`, custody `dealer`) | needs owner config (below) | — |
| 4 | Email after paying | in-app + SMS only; **email is fail-closed per event** | email never sent | Event `auction.commitment_confirmed` (email + in-app); migration enables email for auction events |
| 5 | Join room | registration + room | — | — |
| 6 | Notification on every bid | only outbid/winning alerts | no alert to dealer/followers | `notifyAuctionBid` on manual and auto bids |
| 7 | Close → winner + certificate | outcome, certificate, WinnerModal | notification copy generic | Rewritten `emitAuctionOutcome` (winner, losers by custody, organiser, followers) |
| 8 | Balance | manual / escrow modes | — | — |
| 9 | **No-sale: commitments never released** | outcome `no_sale` skipped hold reconcile | bidders' money stuck | Reconcile holds on no-sale (and on retry) |
| 10 | **Loser refund** | KAYARD-held: wallet. Dealer-held: **nothing** | dealer-held refunds had no workflow | Bidder "Request refund" button; dealer refund desk with method + reference; notifications both ways; atomic RPCs |
| 11 | **Success fee** | none | no platform revenue | `auction_platform_fees`, % / min / max policy (default 0), accrued on completed sale, voided on default/cancel, re-opened on re-award; dealer statement; admin paid/waived/void |
| 12 | Private sellers | proposal route open | scam exposure | `403 PERSONAL_AUCTIONS_NOT_OPEN` unless `PRIVATE_SELLER_AUCTIONS_ENABLED=true` |

## Second pass: communications proven end to end (found and fixed)
The Brevo stub (loopback, records every message the backend would send) was used to prove WHO is e-mailed at each step. It found three real defects:

| Defect | Effect | Fix |
|---|---|---|
| Delivery de-duplication key was `event:carId:channel` with **no recipient** | On one auction only the FIRST user ever received "auction ended", "outbid", "bid received" and the like; every other bidder was silently skipped | Key now includes the recipient; repeatable events (outbid, bid received, refund requested/sent, commitment) carry their own event id |
| Owner notified twice (direct e-mail plus the dealership fan-out) | Dealer received two e-mails for refund requests and closed auctions | Fan-out can skip the owner; staff still get an in-app bell |
| E-mail channel needs BOTH `BREVO_API_KEY` **and** `BREVO_FROM_EMAIL` | If the sender variable is missing every gateway e-mail is skipped silently (account e-mails use another path, so sign-up still works and hides it) | Owner action below; journeys now set it |

Journey `39_auction_comms_delivery` (33 checks, including the live-room cases below): commitment confirmation to the paying bidder only and once; winner, dealer-held loser, KAYARD-held loser and organiser each e-mailed once with the right text; a bystander and a follower get no e-mail; refund request e-mails the dealer once without revealing the bidder's identity; refund recorded e-mails the bidder once with method and reference; the success fee e-mails the dealer once; with the provider down the action still succeeds and the failed e-mail is recorded for retry.
Per-bid notices are in-app only by design (dealer, staff and followers) to avoid an e-mail flood.

## Third pass: the bid and live-room flow
| Gap | Effect | Fix |
|---|---|---|
| Registered (cleared) bidders were never told when the room goes live | Only the dealer and followers heard; paying bidders could miss the start | Registrants get an in-app + e-mail "the auction is live" with the room link and closing time (every start path) |
| Outbid notice went to **every** earlier bidder on **every** new bid, and not at all for a proxy (auto) bid | Either an e-mail flood or silence | Only the bidder who just lost the lead is told, for manual and proxy bids, with the new amount and their last bid |
| Staff of the organising dealership could register and bid on its auctions | Shill bidding | Active/suspended staff are blocked at registration and at bid time (403 `AUCTION_INSIDER_BIDDER`) |
| Countdowns used the visitor's own clock | A fast or slow phone showed the wrong time left | Room payload carries `serverTime`; every countdown follows the server clock |
| No auction details on the vehicle's detail view | Buyers could not see times, commitment, who collects it | New auction panel: status, opens/closes (EAT) with countdown, commitment and collector, refundability, the four-step journey, join button |
| Public room payload hid the commitment | Visitors could not see the cost to take part | Payload shows amount/percent, collector and refundability, never the account |

## Verification
- Disposable DB: all 219 migrations apply; journey `38_auction_money_flow` 38/38 (refund request/idempotency/ownership, dealer desk isolation, fee accrual/void/re-award/settle, private-seller block, email controls).
- Backend jest (auction, bid security, communications, payment callback, private seller): 27 suites / 157 tests pass. Frontend: typecheck clean, build OK, 240 files / 2,100 tests pass.
- NOT TESTED: a real Daraja STK push and real Brevo delivery (need credentials). Visual check of the new pages in a browser.
- Pre-existing, unrelated: ~30 repo validators fail in this sandbox (need live URLs/Supabase or already failing); `validate-wave3` still lists 24 undocumented routes in dealer-platform/verification (not auction).

## Owner actions before this works live
1. Hosted Supabase is ~95 migrations behind (no registrations, holds, wallets, dealer accounts). Back up, review and apply migrations including `20261129100000_auction_flow_completion.sql`, then reload PostgREST.
2. Render env: Daraja credentials, `AUCTION_DEALER_DIRECT_COLLECTION_ENABLED=true`, `BREVO_API_KEY` **and `BREVO_FROM_EMAIL`** (a sender verified in Brevo, for example noreply@kayad.space until the new domain exists). Without the sender every e-mail except sign-up is skipped.
3. Each dealer registers a paybill/till with their own Daraja keys; an admin verifies it.
4. Set the success-fee percent/min/max in the admin platform policy (default 0% = no fee).
5. Decide the M-Pesa AccountReference default.

## New surfaces
`/dealer/auction-money` (refunds + fee statement, linked from Auction Setup); loser refund card on `/auction/:id`.
