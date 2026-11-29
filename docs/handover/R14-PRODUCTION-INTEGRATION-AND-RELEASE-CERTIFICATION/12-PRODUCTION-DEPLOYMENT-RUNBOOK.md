# 12 — Production deployment runbook (NOT executed; needs explicit owner approval at each gate)

## 10.1 Pre-deployment checklist
- [ ] Release source: merged commit on `main` (record SHA) and the R14 ZIP SHA-256 from `16`.
- [ ] Hosted DB: backup taken, restore tested; migration plan from `09` approved; rehearsal output reviewed.
- [ ] Render env: `NODE_ENV=production`, `FRONTEND_URL`, CORS origins, cookie settings (HTTPS, `SameSite`), `JWT_SECRET`, Supabase URL + **service role** key, `REDIS_URL`, Cloudinary, `BREVO_API_KEY`, `BREVO_FROM_EMAIL`, `BREVO_FROM_NAME`, `BREVO_WEBHOOK_TOKEN`; M-Pesa: `MPESA_ENV`, key, secret, shortcode, passkey, `MPESA_CALLBACK_URL`, optional `MPESA_EXTRA_IPS`.
- [ ] Vercel: `VITE_API_URL` points to the API; domain `kayad.space` status healthy (the "other devices" issue is unresolved — see 14).
- [ ] Hosted `platform_config.daraja` checked (DB overrides env).
- [ ] Monitoring: Render logs, Supabase advisors, Brevo logs, Uptime check on `/api/health`.

## 10.2 Deployment sequence
1. Freeze: note SHA, ZIP hash.
2. Confirm backup + restore path. 3. Confirm env (names only, never values in chat).
4. Apply **only approved** migration groups from `09`, one at a time, running each group's probe; stop at the first failure.
5. `NOTIFY pgrst, 'reload schema'`; verify `08` probes return 0 missing; run Supabase advisors.
6. Deploy backend (Render auto-deploy from `main`); `curl -s https://api.kayad.space/api/health`; also `curl -s -o NUL -w "%{http_code}" https://api.kayad.space/api/dealer/auction-refunds` → **401** means the new build is live (404 = old).
7. Deploy frontend (Vercel); open `/`, `/dealer/payment-methods`, `/admin/communications`.
8. Callback reachability: `curl -i -X POST <callback URL>` → JSON rejection from the IP allow-list (not 404).
9. Brevo: send a test from Admin → Communications to a controlled address; confirm in Brevo logs.
10. Notifications: create a controlled in-app event; confirm bell.
11. Dealer payment methods: owner saves a method; buyer-side check with a controlled winner account.
12. Auction ops: open a test auction as a dealer in a **non-public** state; verify refund desk/fees pages load.
13. Smoke: login, browse, dealer dashboard, one test (KES 1) sandbox/live payment only with owner approval.
14. Monitor 60 minutes: error rate, `communication_deliveries` failed/dead_letter counts (Admin panel), payment rows stuck `pending`.

## 10.4 Owner sign-offs: see `14-OWNER-APPROVAL-AND-RELEASE-GATES.md`.
