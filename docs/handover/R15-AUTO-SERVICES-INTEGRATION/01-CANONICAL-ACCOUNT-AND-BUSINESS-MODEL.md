# 01 — Canonical account and business model

## Identity layers (kept separate)
1. **Personal account** — one unified user (`users.role = user`). Buys and sells. Never a business.
2. **Business** — a separate organisation record, with its own verification and authorisation. Exactly two Auto Services models plus the existing Dealer model:
   - **Vehicle Inspection Business** — `inspection_providers.business_type = 'inspection_company'`
   - **Garage & Automotive Services Business** — `business_type = 'garage_business'`
   - **Dealer** — a separate dealer identity (`dealer-platform`), not part of Auto Services.
3. **Membership** — a personal user attached to a business through `inspection_staff` (`access_role`, `affiliation_status`, `is_active`). Membership is a relationship, not an identity: ending it removes access to that business and does not alter the person's own account.
4. **Professional credential** — person-level: `inspector_applications` (approved) plus `users.role = ghost_checker`. Independent of any business. Business verification does not verify the employee; employee approval does not verify another business (journey 46 L13).

## Enforcement layers for "exactly two models"
| Layer | Mechanism | Test |
|---|---|---|
| Frontend | Registration chooser: Personal, Dealer, Vehicle Inspection Business, Garage & Automotive Services Business | journey 45 (chooser 38/38), vitest roles/onboarding tests |
| API | `POST /api/v1/phase22/providers/register` normalises through `businessModels.js`; anything else is a 400 | journey 44 |
| Service | `phase22Service.registerProvider`, `declareCapability` (category vs model, 403) | `tests/inspection` |
| DB | `CHECK` on `business_type` + `inspection_providers_model_lock` trigger (a business cannot change model; re-registering as the other model returns 409 with no mutation) | journey 44 C1/C2 |
| Legacy | `individual_inspector`→inspection_company, `individual_mechanic`→garage_business; original kept in `legacy_business_type`; unmappable → `business_type_review_required` | migrations `20261129140000`, `20261129150000`; journey 47 |

## Category restrictions
Inspection businesses may declare only `pre_purchase_inspection`. Garages may declare every other category (including `roadside_recovery`) but not inspection. Checked at frontend (modal), API (403), service (`modelAllowsCategory`) and DB (journey 44 / 46).
