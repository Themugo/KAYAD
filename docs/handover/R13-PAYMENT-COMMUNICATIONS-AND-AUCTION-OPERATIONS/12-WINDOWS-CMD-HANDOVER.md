# 12 — Windows CMD handover (run ONE step at a time)

Your checkout: `C:\Users\hp\Desktop\KAYARD-KE`. Nothing below is run automatically. No reset --hard, clean, force push, destructive stash or rebase.

1. `cd C:\Users\hp\Desktop\KAYARD-KE`
2. `git status --short` (should be clean; if not, stop and tell me)
3. `git checkout main` then `git pull`
4. `git checkout -b feat/r13-payment-comms-auction-ops`
5. Extract the R13 ZIP into a NEW folder (e.g. `C:\Users\hp\Desktop\r13-extract`), then copy its contents over the checkout (File Explorer, "Replace"), or: `robocopy C:\Users\hp\Desktop\r13-extract C:\Users\hp\Desktop\KAYARD-KE /E /XD .git node_modules`
6. `git status --short` — compare with `docs/handover/R13-…/11-CHANGE-LEDGER.md`
7. `git add -A`
8. `git commit -m "R13: payment receipts, dealer balance methods, admin email ops, runner fixes"`
9. `git push -u origin feat/r13-payment-comms-auction-ops`
10. On GitHub open the PR → **Squash and merge** (linear history is enforced).
11. `git checkout main` then `git pull`

## After merge (owner)
* Render redeploys the API; Vercel the site. Check: `curl -s https://api.kayad.space/api/health`.
* Apply migrations only after the rehearsal in `06` and your explicit approval: in the Supabase SQL editor run `20261129100000…`, then `20261129120000…`, then `20261129130000…` (and the earlier pending chain per `05`). Do **not** replay the whole chain.
* Set `BREVO_API_KEY` and `BREVO_FROM_EMAIL` in Render (never in git).
