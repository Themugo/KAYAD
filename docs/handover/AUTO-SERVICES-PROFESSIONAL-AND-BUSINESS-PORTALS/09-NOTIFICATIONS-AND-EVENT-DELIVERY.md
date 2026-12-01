# 09 — Notifications and Event Delivery

Delivery uses the existing in-app channel (`sendNotification(... channels: [])`), best-effort and **never blocking**: a failed notification cannot undo or delay a state change (same pattern as R15 `notifyInApp`).

| Event | Recipient | Source |
|---|---|---|
| New service request | garage owner | `garageService.createRequest` (not sent on an idempotent replay) |
| Request accepted / declined / question | customer | provider actions |
| Estimate sent | customer | `estimate_send` |
| Job card opened, work started, work completed, progress update, cancelled by garage | customer | provider actions |
| Customer cancelled / answered / accepted / declined estimate | garage owner | customer actions |
| Professional profile decision (start review, more info, approve, reject, suspend, restore, revoke, expire) | the person | `adminDecide` |

Properties: tenant-aware (the recipient is derived server-side from the job's owner/requester, never from the request body); messages name only the recipient's own business or request and contain no internal notes; deduplication is **structural** — a transition can happen once, and the idempotent create does not re-notify.

NOT IMPLEMENTED / NOT VERIFIED: email/SMS for garage events (in-app only; Brevo/Daraja certification remains BLOCKED on owner credentials); notifying **assigned mechanics** of a new assignment (only customers and owners are notified); notifying administrators of new professional submissions; a separate delivery log for these events. Notification delivery was exercised in unit tests with the helper mocked; the in-app write itself is not asserted by journey 49 (NOT VERIFIED end-to-end).

## R16B update
Added (best-effort, in-app, `channels: []`): admins when a profile or qualification is submitted; the professional on every decision; business owners/admins on a member's decision (reason withheld); assignee on assignment. Recipients are resolved server-side. Email/SMS delivery for these is not enabled and Brevo remains BLOCKED on owner credentials.
