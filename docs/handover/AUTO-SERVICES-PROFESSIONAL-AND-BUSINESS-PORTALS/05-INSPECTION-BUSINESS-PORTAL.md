# 05 — Inspection Business Portal

The Vehicle Inspection Business dashboard is the existing organisation workspace (R15/5F.16: bookings, branches, team, report) opened from "My business and affiliations". R16 changes:
* The workspace now reads `businessType` from `GET /api/inspection/org/:id` and shows the garage tabs **only** for garages; an inspection business never shows "Service requests" and a garage never shows inspection "Bookings" (frontend test + browser harness).
* Team invitations offer role lists that never mix the two models (`invitableRoles(role, businessType)`; DB trigger also refuses garage-only roles in an inspection business).
* Inspection-business roles are unchanged: owner, org_admin, operations_manager, branch_manager, inspector, technician, finance, report_reviewer.
* The "Professional profile" section in the same modal lets an inspector (or mechanic) manage their person-level profile.

Inspection businesses remain limited to `pre_purchase_inspection` (R15 `businessModels.js` + DB CHECK + lock trigger). Capability, credential and staff management routes are unchanged and re-tested for tenant isolation (journey 46 + 49).

NOT IMPLEMENTED in R16 (honest scope): showing each team member's professional verification badge on the team list; a mandatory-verification rule for assignment (owner decision F5).
