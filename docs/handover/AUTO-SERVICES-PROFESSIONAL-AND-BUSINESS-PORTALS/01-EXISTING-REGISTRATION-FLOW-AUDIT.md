# 01 — Existing Registration Flow Audit (R15 20261130B baseline → R16)

Status labels: PASS / FAIL / BLOCKED / NOT RUN / NOT VERIFIED. Everything below was read from source in this tree; nothing is inferred from memory.

## Canonical registration choices (unchanged)
Personal · Dealer Business · Vehicle Inspection Business · Garage & Automotive Services Business. There is **no** separate "individual inspector" or "individual mechanic" business type. R16 keeps that rule: an individual inspector or mechanic is a **person with a professional profile**, not a fourth business type.

## Journey matrix
| # | Journey | Entry point | What exists in source | Gap found by R16 audit | R16 outcome |
|---|---------|-------------|-----------------------|------------------------|-------------|
| 1 | Personal account | `/api/v1/auth/register` (`role=user`) | Unified buyer+seller account | none | unchanged |
| 2 | Dealer business | `/api/dealer-platform/...`, dealer onboarding | Separate dealer identity and verification | none in scope | unchanged |
| 3 | Vehicle Inspection Business | `/api/v1/phase22/providers/register` (`businessType=inspection_company`) | `inspection_providers` row, lifecycle, capabilities (pre-purchase only), credentials, staff/branches/dashboard | Staff could not be told apart as verified professionals | business unchanged; staff may now hold a verified professional profile (badge only; see 05) |
| 4 | Garage & Automotive Services Business | same endpoint (`businessType=garage_business`) | provider row, capabilities for 11 non-inspection categories, branches, staff | **Request → estimate → job card → completion had schema (`service_jobs`) but no API or UI.** Garage-specific roles did not exist. | implemented (06, 07) |
| 5 | Individual inspector | `/api/inspector-applications/apply` (legacy) | application → admin approval → `users.role='ghost_checker'` + a one-person inspection business | Person-level qualifications and expiry did not exist; role flag was the only evidence | `professional_profiles` + `professional_qualifications` (03) |
| 6 | Individual mechanic | none | **no onboarding at all** | no way to be verified as a mechanic | mechanic professional profile (04) |
| 7 | Employee of a business | `POST /api/inspection/affiliations` + business confirm, or invitation → accept → confirm | `inspection_staff` membership, standing recomputed per call | Garage staff roles missing; legacy `ghost_checker` gate contradicted org-staff access | policy reconciled (07 §Legacy gate) |

## Findings carried into R16 scope
1. **F1 (gap, fixed)** Garage service workflow had no API/UI.
2. **F2 (gap, fixed)** No mechanic professional onboarding or verification.
3. **F3 (contradiction, fixed with compatibility)** `workforceService.assertInspectorAccess` required `users.role='ghost_checker'` while organisation staff may be plain `user`. Policy now: suspended/revoked/expired professional profile **denies**; approved unexpired profile **allows**; otherwise legacy `ghost_checker` **allows**; a confirmed membership is required in every case.
4. **F4 (gap, fixed)** No person-level credential record independent of an employer (credentials were provider-scoped). Now `professional_qualifications`.
5. **F5 (still open — owner decision)** Whether staff assignment must *require* an approved professional profile. R16 shows verification status but does **not** make it mandatory (would lock out every existing staff member on day one).
6. **F6 (still open)** 28 older routes (dealer-platform, communications, verification) remain undocumented in OpenAPI; R16 documents all 19 operations it adds.
