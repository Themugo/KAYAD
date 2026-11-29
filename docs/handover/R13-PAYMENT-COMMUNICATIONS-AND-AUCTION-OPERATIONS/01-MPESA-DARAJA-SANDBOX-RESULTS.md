# 01 — M-Pesa Daraja sandbox results

**Status: BLOCKED — not run.** Daraja sandbox needs the owner's consumer key/secret, shortcode, passkey and a reachable HTTPS callback URL (Render). None were provided and secrets must not be pasted into chat. No result in this ZIP is Daraja evidence.

| Scenario | Evidence class | Result |
|---|---|---|
| STK push accepted by Daraja | provider sandbox | BLOCKED (no credentials) |
| Customer pays, callback arrives at Render | provider sandbox | BLOCKED |
| Customer cancels / wrong PIN / timeout | provider sandbox | BLOCKED |
| Safaricom customer SMS | provider (real handset) | BLOCKED; M-Pesa sends it, KAYARD sends none (verified in code and journey 40: no sms/whatsapp delivery rows) |
| Callback pipeline with SIMULATED provider payloads | local disposable DB, real `handleMpesaCallback` | VERIFIED (journey 40; also 05, 19) — **simulation, not Daraja** |

Owner procedure (sandbox): set `MPESA_ENV=sandbox`, the sandbox credentials and `MPESA_CALLBACK_URL=https://<render-host>/api/payments/mpesa/callback` in Render env (never in git); pay with the Daraja test number; then run the checklist in `03` §"Sandbox acceptance".
