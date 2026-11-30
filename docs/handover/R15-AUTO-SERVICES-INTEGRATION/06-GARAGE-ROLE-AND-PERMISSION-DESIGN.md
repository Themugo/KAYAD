# 06 — Garage role and permission design (DESIGN ONLY — nothing activated)

Goal: add garage-specific roles without touching inspection roles or the two-model rule.

| Role | Purpose | Proposed permissions | Never allowed |
|---|---|---|---|
| `service_adviser` | customer-facing intake | view/create service requests, draft estimates, message customers, view own bookings | edit pricing rules, payouts, staff, services, verification |
| `workshop_manager` | runs the workshop | assign technicians, approve estimates, manage job cards, branch scope | payouts, ownership, admin actions |
| `recovery_operator` | roadside/recovery dispatch | accept/decline dispatch, update job location/status, upload photos | estimates, finance, staff management |
| existing `technician` | does the work | update assigned job cards | assign others |
| existing `finance` | money view | read statements/payouts | operational edits |

## Rules
- Same `inspection_staff` membership table; add values to the `access_role` CHECK only in a **future** migration, gated to `business_type='garage_business'` (a DB constraint/trigger so inspection businesses cannot hold them).
- Branch scoping reuses `branch_manager` semantics; every role is evaluated per business (tenant) — never global.
- Invitation, acceptance and revocation use the existing two-sided affiliation flow and in-app notifications (doc 07).
- Roles must not be mapped onto `users.role`; they are membership attributes.
- Money: no role may supply an authoritative amount; amounts come from server state.

## Deferred (unfinished workflows — not invented)
Service request intake, estimates, job cards, dispatch, recovery tracking, garage payouts. These must exist before the roles can be activated. Status: DESIGNED, NOT ACTIVATED.
