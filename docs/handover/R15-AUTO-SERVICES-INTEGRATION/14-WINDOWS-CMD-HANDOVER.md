# 14 — Windows CMD handover (R15)
Run ONE step at a time. Nothing here deploys, applies a migration or touches production data.

1. Check provenance: `cd /d C:\Users\hp\Desktop\KAYARD-KE` then `git remote -v`, `git fetch origin`, `git log --oneline -5 origin/main`
2. Clean branch from main: `git checkout main` · `git pull` · `git checkout -b feat/r15-auto-services-integration` (if checkout complains of local changes, stop and send the message).
3. Extract the R15 ZIP to a temp folder (e.g. `C:\Users\hp\Desktop\r15-extract`), then: `robocopy C:\Users\hp\Desktop\r15-extract C:\Users\hp\Desktop\KAYARD-KE /E /XD .git node_modules` (exit codes 0–7 = success)
4. Review: `git status --short` · `git diff --stat`
5. Checks: `npm ci` · `npm run typecheck` · `npm test` · `npm run build`
6. Commit/push (only when you are satisfied): `git add -A` · `git commit -m "R15: auto services integration, inspector reconciliation, governance gate, notifications"` · `git push -u origin feat/r15-auto-services-integration` → open PR → **Squash and merge**.
