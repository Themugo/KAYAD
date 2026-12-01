# 06 — Notification & Recipient Certification (R17 Phase 6)

Mechanism: `sendNotification({channels: []})` writes a durable `notifications` row (one retry via `withRetry`) and emits a socket event to the user's rooms. The unread count is served by the notification controller. Professional-verification notifications are **best-effort**: a failure never fails the admin action (tested).

| Event | Recipients | Wording / link | Status | Evidence |
|---|---|---|---|---|
| Professional submitted | approved administrators only; no applicant data in body | in-app deep link | **Implemented** | jest r17Notifications #1 |
| Approved | the professional + owner of the business where they actually perform the profession; **not** unrelated owners | in-app link | **Implemented** | #2 |
| Suspended / revoked (with reason) | the person sees the reason; business told only the change in standing | in-app link | **Implemented** | #3 |
| Suspension while holding active work | administrators additionally told to reassign; no spam when no active work | in-app link | **Implemented** | #5, #6 |
| Deep links | internal paths only, never external | — | **Implemented** | #4 |
| Delivery failure | does not throw into the admin action | — | **Implemented** | #7 |
| Persistence / unread count / realtime | durable row; unread count; socket to `userId` and `user_<id>` | — | **Implemented** (existing mechanism) | existing notification tests |
| Read state | existing mark-read API | — | Implemented (existing) | existing |
| Idempotency / de-duplication | **none in `sendNotification`** — a retried admin action can notify twice | — | **NOT IMPLEMENTED (documented gap)** | — |
| Credential-expiry reminders | — | — | **NOT IMPLEMENTED** (no scheduler) | — |
| Business told "capacity changed / now accepting" | — | — | **NOT IMPLEMENTED** (banner is pull, not push) | doc 04 |
| Failed critical delivery recovery (queue/alert) | — | — | **NOT IMPLEMENTED** (best-effort only) | — |
| Email/SMS | provider certification BLOCKED on owner credentials | — | **BLOCKED** | doc 10 |

Tenant: a recipient is chosen by role in the *affected* business only; verified by r17Notifications #2.
