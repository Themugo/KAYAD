# 04 — Brevo sender and delivery results

**Real Brevo delivery: BLOCKED.** Needs the owner's Brevo API key, a verified sender/domain (SPF, DKIM, DMARC for the sending domain) and `BREVO_FROM_EMAIL`. Without both `BREVO_API_KEY` and `BREVO_FROM_EMAIL` the gateway skips e-mail (by design, fail-closed) — this is the single most likely reason real e-mails do not arrive.

| Claim | Evidence class | Result |
|---|---|---|
| Payload built correctly (to, subject, html) and provider failure handled | local disposable, loopback Brevo STUB | VERIFIED (journeys 39, 40, 42) |
| Provider accepted message | real Brevo | BLOCKED |
| Mailbox delivery / bounce / spam placement | real mailbox | BLOCKED |
| Brevo delivery webhooks update status | existing webhook route | NOT TESTED against Brevo |

Owner checks: verify sender in Brevo; set `BREVO_API_KEY`, `BREVO_FROM_EMAIL` (and webhook secret if used) in Render; send a test through Admin → Communications; confirm in Brevo logs; apply migration `20261129120000` on hosted (receipt e-mails stay off until then — hosted has the control row, enablement state unverified).
