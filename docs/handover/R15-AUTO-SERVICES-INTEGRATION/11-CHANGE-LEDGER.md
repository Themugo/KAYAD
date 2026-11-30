# 11 — Change ledger (every file changed in R15 vs the Auto Services baseline)

Baseline: Auto Services ZIP SHA `00168762…3670`. Diff verified with `diff -rq` (excluding node_modules/dist/out/.git).

## 1. `backend/controllers/inspectorApplicationController.js` (modified)
- **Original:** public active-inspector list had no model filter and returned `userId`; approval created an untyped provider and could flip a garage owner's role.
- **Defect:** model leakage into the inspector listing; privacy exposure of the owner id; cross-model conversion.
- **New:** list selects `business_type`, filters `inspection_company`, returns `businessModel:{code,label}`, no `userId`; approval writes `business_type:'inspection_company'`; pre-mutation guard returns **409 `INSPECTOR_BUSINESS_MODEL_CONFLICT`** when the user already owns a non-inspection business.
- **Security:** removes an identifier leak; blocks cross-model conversion. **API:** list shape loses `userId` (additive `businessModel`); new 409. **DB:** none directly.
- **Tests:** journey 46 L1–L13; `tests/inspection/automotiveWiring`. **Rollback:** revert file (list regains `userId`; guard disappears).

## 2. `backend/routes/adminInspectionGovernanceRoutes.js` (modified) — SECURITY
- **Original:** inherited the admin router, which admits every STAFF_ROLE and maps any path containing "inspection" to MANAGE_INSPECTIONS (granted to `ghost_checker`).
- **Defect:** an approved inspector could read and decide provider/credential/capability governance, including their own.
- **New:** `router.use(allowRoles('admin','superadmin'))`.
- **Security:** closes a privilege escalation. **API:** non-admin staff now get 403 on `/api/admin/inspection-governance/*`. **DB:** none.
- **Tests:** journey 46 (inspector → governance refused). **Rollback:** remove the `router.use` line (re-opens the hole; not recommended).

## 3. `backend/inspection/services/providerGovernanceService.js` (modified)
- **Original:** governance decisions and staff/affiliation changes were silent.
- **Defect:** owners and members were never told of decisions, invitations or ended memberships.
- **New:** `notifyInApp` (in-app only, `channels: []`) and `ownerOf`; hooked into `adminDecideProvider`, `adminDecideCapability`, `adminDecideCredential`, `inviteStaff`, `requestAffiliation`, `endAffiliation`. Notification failure does not fail the action.
- **Security:** recipients derived server-side from the record, never the request. **API:** none. **DB:** inserts into `notifications`.
- **Tests:** journey 46 N1–N5; `tests/inspection` 111/111. **Rollback:** revert file.

## 4. `supabase/migrations/20261129150000_inspector_application_providers_classified.sql` (NEW)
Evidence-only classification of legacy untyped providers (doc 03). Forward-only, idempotent. **Rollback:** header SQL (clear the two columns for stamped rows). Tests: journey 47 (8/8). **Not applied to hosted.**

## 5. `backend/tests/inspection/automotiveWiring.test.js` (modified)
Public active-inspector test now includes garage and unclassified fixtures with stronger assertions (no `userId`, model filter). **Rollback:** revert.

## 6. `ci/db-journeys/46_r15_legacy_inspector_and_tenant_isolation.mjs` (NEW, 43 checks) and `47_r15_migration_rehearsal.mjs` (NEW, 8 checks)
Test-only. 

## 7. `ci/db-journeys/run.sh` (modified)
Registers journeys 46 and 47 after 44. **Rollback:** delete the two lines.

## 8. Docs
`docs/handover/R15-AUTO-SERVICES-INTEGRATION/` (this folder).

No frontend source, no payment, escrow, ledger or auth-core file was changed in R15.

## Follow-up changes (session 2)
- `backend/inspection/services/providerGovernanceService.js`: `acceptAffiliation` notifies the business owner; `confirmAffiliationByBusiness` notifies the requesting person (recipient from the stored row; failures never block the action). Tests: journey 46 N6, N7. Rollback: revert the two functions.
- `backend/.env.example` (NEW): variable names only, no values. Rollback: delete.
- `scripts/validate-phase40.mjs`: tolerates a missing backend template (now present). `scripts/validate-unified-personal-dashboard-consolidation.mjs`: asserts the four canonical registration types and absence of the legacy "Inspector or mechanic" type.
- `ci/db-journeys/46_...mjs`: N6, N7 added (45 checks).

## Follow-up changes (session 2, second pass)
- **Validators fixed (stale assertions, behaviour verified first):** dealer-workforce-access, polish-contract, phase5-gap-closure, public-support-surface, production-verifier-contract (+ new API-before-SPA ordering check), production-host-contract, deployment-readiness, frontend-runtime-contracts, communication-event-convergence, showroom-route-crawler-alignment (rewritten to the current `/showroom/:id` contract), write-route-coverage, admin-reviews, admin-dealer-verifications, admin-command-centre-live-sync, admin-mobile-shell-scroll, admin-navigation-page-coverage, super-admin-phase1/phase2/completion, page-journey-navigation, admin-dealer-page-journey-navigation, homepage-compact-layout, phase06-department-capabilities. No production code changed for these.
- `src/features/InspectionMarketplace/types/inspection.ts`: optional `businessModel` (nullable). `components/ProviderCard.tsx`: displays the label pill when present. Security: display only; data comes from the server allowlist. Tests: `src/__tests__/features/inspection/ProviderCardBusinessModel.test.tsx` (3), journey 48. Rollback: revert both files.
- `ci/db-journeys/48_inspection_discovery_browser.mjs` (NEW, 28 checks, opt-in, stubbed API); 45 and 48 now kill their Vite process group.
