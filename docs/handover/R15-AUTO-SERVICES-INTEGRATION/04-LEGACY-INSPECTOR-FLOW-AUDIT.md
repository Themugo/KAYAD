# 04 — Legacy `/api/inspector-applications` audit

## What the flow does
`apply` → admin `approve`/`reject`. Approval sets `users.role='ghost_checker'` and creates/updates a provider row. `workforceService.assertInspectorAccess` requires `ghost_checker` **and** a matching `staff.user_id`.

## Decision: KEEP as the professional-credential path; stop it duplicating business registration
| Aspect | Before R15 | After R15 |
|---|---|---|
| Public list of active inspectors | no model filter, exposed `userId` | `business_type='inspection_company'` only, `businessModel:{code,label}`, **no `userId`** |
| Provider created on approval | untyped (`business_type` NULL) | `business_type:'inspection_company'` |
| Approval onto a user who already owns a garage | role flipped silently | **409 `INSPECTOR_BUSINESS_MODEL_CONFLICT`, nothing mutated** |
| Existing untyped providers with approved applications | NULL | classified by migration `20261129150000` (evidence only) |
| Historical records | — | untouched: no delete, no auto-approve |
| Auth / ownership / audit | existing | unchanged and re-verified (apply = authenticated owner; approve/reject = admin) |

## Regression matrix (journey 46, all PASS on disposable DB)
existing inspector access · new inspector apply · credential apply · business associates inspector · verified professional linked to the right business · unverified blocked · no cross-business access · business vs employee verification independent (L13) · credential history across employers (L12) · garage-owner conflict (L11).

## Open findings (documented, not rewritten)
1. **Org-model staff vs `ghost_checker` gate:** staff added through `inspection_staff` may keep `users.role='user'`, while action routes call `assertInspectorAccess` (needs `ghost_checker`). Two access notions coexist.
2. Credentials are provider-scoped (`provider_credentials`); the person-level record is the application + role.
3. `assertStaffAssignable` does not check the person's professional verification.
These need an owner decision before the next rollout phase (see doc 13).
