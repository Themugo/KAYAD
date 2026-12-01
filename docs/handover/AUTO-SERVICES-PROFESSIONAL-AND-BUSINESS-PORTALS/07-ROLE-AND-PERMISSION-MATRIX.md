# 07 — Role and Permission Matrix

Authority = (HTTP capability gate) ∧ (database per-row check). The UI mirrors the first only to decide what to show.

## Garage roles (new; allowed **only** in `garage_business`, DB trigger `trg_inspection_staff_garage_role_model`)
| Action | Owner | garage_admin | service_adviser | mechanic | recovery_operator | customer |
|---|---|---|---|---|---|---|
| See all jobs / dashboard totals | ✔ | ✔ | ✔ | — (assigned only) | — (assigned only) | own only |
| Accept / decline / ask question | ✔ | ✔ | ✔ | — (404) | — (404) | — |
| Prepare / send estimate | ✔ | ✔ | ✔ | — | — | — |
| See estimates and prices | ✔ | ✔ | ✔ | — | — | sent ones, own |
| Open job card, assign | ✔ | ✔ | ✔ | — | — | — |
| Start / update / complete job | ✔ | ✔ | — | assigned repair jobs | assigned recovery jobs | — |
| Post customer update | ✔ | ✔ | ✔ | assigned | assigned | — |
| Cancel accepted work | ✔ | ✔ | — | — | — | before acceptance |
| Invite / change members | ✔ | ✔ (rank < 80) | — | — | — | — |
Rank: owner 100, org_admin/garage_admin 80, service_adviser 40, mechanic/recovery_operator 20. A garage_admin cannot manage another garage_admin or promote to garage_admin (journey 49 X4).

## Inspection roles (unchanged)
owner, org_admin, operations_manager, branch_manager, inspector, technician, finance, report_reviewer. Garage roles have **no** inspection booking/report authority (unit test).

## Governance
`/api/admin/professional-verification/*` and `/api/admin/inspection-governance/*`: **admin / superadmin only** (explicit `allowRoles`; the parent admin router admits every staff role and maps "inspection" paths to `MANAGE_INSPECTIONS`, which `ghost_checker` holds — the R15 lesson, repeated here).

## Stale sessions
Standing is recomputed on **every** request. Ending a membership takes effect on the next call with the same session cookie (journey 49 X1). NOT TESTED: a banned *user* mid-session (covered by existing auth middleware, journey 16, not re-run for garage routes specifically).

## Legacy gate reconciliation
See doc 03 "Inspector access policy".

## R16B update — professional standing is a second, independent gate
Role permission (access_role) answers *what a member may do*; professional standing answers *whether the person may be assigned to professional work*. Both must hold. Owner/admin-role members without an approved profile can still manage the business; they cannot be assigned inspections or repair jobs. Admin bypass for inspector access is unchanged.
