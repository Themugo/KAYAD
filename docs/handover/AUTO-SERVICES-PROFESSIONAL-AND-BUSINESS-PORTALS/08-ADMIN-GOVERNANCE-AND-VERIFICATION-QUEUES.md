# 08 — Admin Governance and Verification Queues

The prompt lists seven governance queues. Status against source:

| # | Queue | Status | Where |
|---|-------|--------|-------|
| 1 | Business verification (inspection & garage) | EXISTS (R15), unchanged | `/api/admin/inspection-governance/providers` · UI `AdminProviderGovernance` |
| 2 | Business credential verification | EXISTS (R15) | `…/credentials/:id/decision` |
| 3 | Service-capability verification (incl. high-risk) | EXISTS (R15) | `…/capabilities/:id/decision` |
| 4 | Inspector professional verification | **NEW R16** | `/api/admin/professional-verification?profession=inspector` · UI "Professional verification" under Providers |
| 5 | Mechanic professional verification | **NEW R16** | same route, `profession=mechanic` |
| 6 | Professional qualification verification | **NEW R16** | `…/qualifications/:id/decision` |
| 7 | Suspensions, revocations, expiries | **NEW R16** (status filter) | `status=suspended|revoked|expired`; decisions `suspend|restore|revoke|expire` |

Rules (server-enforced): administrators only (HTTP `allowRoles('admin','superadmin')` **and** re-checked in each SQL function); no self-approval is possible for a professional (the person has no decision endpoint at all); reasons are mandatory for adverse decisions; every decision is appended to `professional_events`; approval needs a verified qualification.

Known limits (not hidden): the queue is **pull-based** — administrators are *not* notified when a profile is submitted (NOT IMPLEMENTED); there is no SLA/aging view; no bulk decisions; no reviewer assignment (any admin can act; concurrent decisions are serialised by the row lock, the second gets `PROF_INVALID_TRANSITION`). The client route stays `/admin/provider-governance` (permission `MANAGE_INSPECTIONS`), so a staff member who can open the page but is not admin/superadmin sees an access message from the server.
