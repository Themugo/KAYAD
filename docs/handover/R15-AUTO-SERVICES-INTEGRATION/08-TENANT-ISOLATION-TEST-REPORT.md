# 08 — Tenant isolation test report

Journey `ci/db-journeys/46_r15_legacy_inspector_and_tenant_isolation.mjs` — **45/45 PASS** (disposable DB).
Six tenants: Dealer A/B, Inspection A/B, Garage A/B, each with owner (and staff where relevant). For every ordered pair of other-tenant identities the probes `GET capabilities/staff/dashboard/bookings` and `POST capabilities/staff` against the victim's provider id are refused (no 2xx, no data), including staff-of-A vs owner-only controls on A.
Additional results:
- Own-tenant positive control: owner reads own services (200).
- Dealer surface (`/api/dealer-platform/inventory|team`) refuses business owners.
- Membership list uses the real `/api/inspection/org/me/memberships` and returns 200 for the member (no vacuous 404 pass).
- **Real defect found and fixed:** an approved inspector (`ghost_checker`) could read admin governance → `allowRoles('admin','superadmin')`.
- Notification targeting N1–N5 (doc 07; N1–N7).
Evidence tier: disposable/local only; not hosted.
