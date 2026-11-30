# 07 — Notifications and public discovery

## Notifications (in-app via `sendNotification({channels:[]})`, table `notifications.user_id`)
Recipient types: business owner, invited person, affected member, requesting member, other-party of an affiliation, admin (no push), customer, dealer, inspector, garage owner.

| Event | Recipient | Status |
|---|---|---|
| Provider review decision (verify / request info / reject / suspend) | business owner only | **hooked + tested (N1)** |
| Capability (service) decision | owning business only | hooked + tested (N2) |
| Credential decision | owning business | hooked (not covered by a journey) |
| Staff invitation | invited person only | hooked + tested (N3) |
| Affiliation request / end | the other party; ended member told their own record is unchanged | hooked + tested (N4) |
| Invitation accepted | business owner only | hooked + tested (N6) |
| Business confirms a join request | requesting person only | hooked + tested (N7) |
| Role change (no such operation exists in this service), publication, customer booking events | — | **NOT hooked** (gap) |
Cross-tenant leak check: no notification text names another tenant's business (N5). Email/SMS/WhatsApp providers are out of scope (Brevo/Daraja BLOCKED on owner credentials).

## Public discovery (`/api/inspection/providers`, `providerDiscoveryService`)
- Classification: public items carry `businessModel:{code,label}`; filter `businessType` accepts only the two canonical models.
- Only verified, active, published businesses appear; unverified/suspended/unpublished/empty results return no leak (journey 44/46).
- Field allowlist: no owner `userId`, contact internals or review-required flags.
- Legacy `/api/inspector-applications/active` is limited to `inspection_company` and no longer exposes `userId`.
UI: `ProviderCard` now shows the server-classified `businessModel.label` (and nothing for unclassified rows). Covered by 3 Vitest tests and browser journey 48 (stubbed API). End-to-end browser against a live backend: NOT RUN.
