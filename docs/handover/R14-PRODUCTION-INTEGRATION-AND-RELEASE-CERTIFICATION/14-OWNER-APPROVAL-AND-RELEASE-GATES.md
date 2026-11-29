# 14 — Owner approval and release gates

| # | Gate | Owner action | Status |
|---|---|---|---|
| 1 | R13 PR merged to `main` | Squash and merge, report the result | OPEN (not reported) |
| 2 | R14 changes committed via PR | Run `16` steps | OPEN |
| 3 | Daraja sandbox credentials + callback URL | Provide via Render env (never in chat) and tell me when set | OPEN — blocks sandbox certification |
| 4 | Brevo key, verified sender/domain (SPF/DKIM/DMARC), two controlled mailboxes | Configure and tell me when ready | OPEN — blocks Brevo certification |
| 5 | Restorable hosted copy (branch/backup restore) | Create per `09` | OPEN — blocks rehearsal |
| 6 | Rehearsal reviewed | After 5 | OPEN |
| 7 | Migration execution approval (security, payment, auction groups separately) | Explicit written approval | OPEN |
| 8 | Deployment approval | After 1–7 | OPEN |
| 9 | Customer-facing activation | After smoke | OPEN |
| 10 | Site not opening on other devices | Send: exact URL typed, error text, `nslookup kayad.space`, `curl -I https://kayad.space`, Vercel → Domains status | OPEN (unanswered since earlier) |
| 11 | Decide payment-failed e-mail (off by default) and success-fee rate | Business decision | OPEN |
