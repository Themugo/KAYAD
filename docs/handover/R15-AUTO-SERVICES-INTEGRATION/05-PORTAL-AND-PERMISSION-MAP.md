# 05 — Portal and permission map

| Portal | Audience | Gate | Status |
|---|---|---|---|
| Personal account | any user | session | existing |
| Dealer portal (`/api/dealer-platform/*`) | dealer owner + team | dealer authorisation | existing; business owners of Auto Services get **403/404** there (journey 46 T) |
| Vehicle Inspection Business portal | inspection business owner + confirmed staff | `/api/inspection/provider/:id/*` ownership/membership | existing |
| Garage & Automotive Services portal | garage owner + confirmed staff | same provider API; capabilities limited to non-inspection categories | **services/staff/profile only** — requests, estimates, job cards, dispatch are NOT implemented (taxonomy `requestable:false`) |
| Admin governance | admin/superadmin only | `allowRoles('admin','superadmin')` (R15) | hardened |

Membership revocation: ending an `inspection_staff` row (`affiliation_status='ended'`, `is_active=false`) removes provider-scoped access on the next request (journey 46 N4/T), and the member is notified. The person's own account and any professional credential are unchanged.

Staff `access_role` ∈ org_admin, operations_manager, branch_manager, inspector, technician, finance, report_reviewer. Owner-only controls (staff management, service declaration) are refused to staff (journey 46 "Inspection A STAFF → owner-only").

**Browser status:** public discovery page browser-tested with a stubbed API (journey 48); business-portal pages (owner/staff) not browser-tested (API level only). The registration chooser is browser-tested (journey 45, 38/38) and journey 43 is the opt-in browser UI journey. Status: NOT RUN for portal UI.
