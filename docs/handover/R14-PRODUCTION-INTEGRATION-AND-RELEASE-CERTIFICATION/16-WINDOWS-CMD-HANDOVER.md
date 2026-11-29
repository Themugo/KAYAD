# 16 — Windows CMD handover (R14)

Repository checkout: `C:\Users\hp\Desktop\KAYARD-KE`. Run **one step at a time** and read the output before the next. Nothing here deploys, applies a migration, or touches production data. The repo enforces linear history: use a branch, a pull request and **Squash and merge**.

## Step 0 — confirm the R13 PR is merged first
```
cd /d C:\Users\hp\Desktop\KAYARD-KE
git fetch origin
git status
git log --oneline -3 origin/main
```
Expected: `origin/main` contains the R13 squash commit. If not, merge the R13 PR on GitHub (Squash and merge) first, then:
```
git checkout main
git pull
```

## Step 1 — new branch
```
git checkout -b feat/r14-release-certification
```

## Step 2 — extract the R14 ZIP over the checkout
Extract `KAYARD-KE-R14-PRODUCTION-INTEGRATION-AND-RELEASE-CERTIFICATION.zip` into a **temporary folder** (for example `C:\Users\hp\Desktop\r14-extract`), then copy the contents over the checkout (File Explorer "Replace", or):
```
robocopy C:\Users\hp\Desktop\r14-extract C:\Users\hp\Desktop\KAYARD-KE /E /XD .git node_modules
```
(robocopy exit codes 0–7 are success.) `.git` is never in the ZIP; your `.env` files are untouched because the ZIP contains none.

## Step 3 — review what changed
```
git status --short
git diff --stat
```
Code changes in R14 are small: `src/App.tsx`, `src/__tests__/context/PublishedDesignRuntime.test.tsx`, `backend/tests/regression/visitorAnalytics.test.js`, `ci/db-journeys/run.sh`, new `ci/db-journeys/43_browser_ui.mjs`, plus the R14 docs folder and screenshots.

## Step 4 — local checks (frontend)
```
npm ci
npm run typecheck
npm test
npm run build
```

## Step 5 — commit and push
```
git add -A
git status --short
git commit -m "R14: dealer team guard, flaky-test fixes, browser journey, release certification docs"
git push -u origin feat/r14-release-certification
```
Open the PR link Git prints, choose **Squash and merge**, then:
```
git checkout main
git pull
```

## Owner actions that CMD cannot do for you (see doc 14)
1. Set Daraja sandbox credentials and a public HTTPS callback URL in the **Render environment** (never in chat, never in the repo), then run the scenarios in doc 05.
2. Set `BREVO_API_KEY` and `BREVO_FROM_EMAIL` (verified sender) in Render, then run doc 06.
3. Provide a restored copy of the hosted database and rehearse doc 09 on it. Hosted is missing 40 tables and 31 functions (doc 08); **do not apply migrations to production before the rehearsal passes.**
4. Give written approval for the production migration window (doc 14).

## Still needed for "site not opening on other devices"
Send the exact URL typed, the exact error text, and the output of:
```
nslookup kayad.space
curl -I https://kayad.space
```
plus the Vercel project → Domains status. Do not include any secrets.
