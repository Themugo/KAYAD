# 09 — Staff, roles and permissions

Existing (unchanged): access roles `org_admin, operations_manager, branch_manager, inspector, technician, finance, report_reviewer`; implicit owner; two-sided consent; one live membership per person per organisation; branch scope rules; invitation expiry; suspension/removal; actions via service-role-only SQL functions that check the actor in the database and write audit rows.
Added: model-limited capabilities and a model lock; no change to membership or permission logic.
Tests run: capability cross-tenant denial (journey 44 C5). Existing org suites (invitation reuse, privilege escalation) are in the pre-existing test base and passed in the regression runs; they were not rewritten. Gap: missing garage roles (doc 07).
