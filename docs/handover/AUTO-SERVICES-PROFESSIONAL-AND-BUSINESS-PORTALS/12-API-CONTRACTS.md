# 12 — API Contracts

All 19 new operations are in `backend/openapi.yaml` (tags *Garage Operations*, *Professional Verification*) with strict request schemas (`additionalProperties: false`) and `operationId`s; `scripts/api-governance-check.js` passes. Success shape: `{ success, message, data }`; errors: `{ success:false, message, details:{ code } }` with codes `GARAGE_*` / `PROF_*` (status map in `garageService.js` / `professionalService.js`).

| Method + path | Auth | Notes |
|---|---|---|
| POST `/api/garage/requests` | user + CSRF + Idempotency-Key | 201 new / 200 replay |
| GET `/api/garage/requests/mine`, `/:jobId` | user | own only |
| POST `/api/garage/requests/:jobId/actions/:action` | user + CSRF | cancel, clarify_reply, estimate_accept, estimate_reject |
| GET `/api/garage/provider/:id/(dashboard|jobs|jobs/:jobId|staff/assignable)` | garage member | role-scoped |
| PUT `/api/garage/provider/:id/jobs/:jobId/estimate` | owner/garage_admin/service_adviser + CSRF | totals server-computed |
| POST `/api/garage/provider/:id/jobs/:jobId/actions/:action` | garage member + CSRF | 11 actions |
| GET/PUT/POST/DELETE `/api/v1/professionals/me/...` | user (+CSRF on writes) | own profiles only |
| GET/POST `/api/admin/professional-verification/...` | admin/superadmin | queue, read, decision, qualification decision |

Changed existing contracts: `GET /api/inspection/org/:id` now also returns `businessType`; member invite/change accept four new roles (`ACCESS_ROLES`); taxonomy `requestable` is now true for garage categories. Still undocumented (pre-existing debt, not introduced here): 28 older routes (doc 01 F6). NOT RUN: contract tests generated from the OpenAPI document (the repo has no such runner); request shapes are validated by Zod schemas and exercised by journey 49.

## R16B update
New 409 codes: `ORG_PROFESSIONAL_NOT_VERIFIED`, `PROF_NOT_VERIFIED`, `GARAGE_INVALID_ASSIGNEE`. `GET` organization returns `you.professional`; members list returns a `professional` standing label; garage assignable-staff returns `{staff, unverified}`. OpenAPI for these error codes: see ledger doc 17 (the 28 older undocumented routes remain a known gap).
