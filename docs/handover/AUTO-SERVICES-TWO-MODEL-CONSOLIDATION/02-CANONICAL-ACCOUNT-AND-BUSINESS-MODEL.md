# 02 — Canonical account and business model

## Layers (each is a different thing)
1. **Personal user** (`users`, role `user`): identity, login, customer. Never duplicated.
2. **Business organisation** (`inspection_providers`): one per owner; has ONE canonical model.
3. **Canonical model** (`inspection_providers.business_type`): `inspection_company` = Vehicle Inspection Business; `garage_business` = Garage & Automotive Services Business. Source of truth: `backend/inspection/config/businessModels.js`; DB `CHECK` + lock trigger.
4. **Service category / specialisation** (`provider_service_capabilities`): what the business declares; verified by KAYARD KE per service. Not an account type.
5. **Branch** (`inspection_branches`), **membership** (`inspection_staff` with `access_role`), **permission** (role rules in `organizationService`).

```
users ──owns──> inspection_providers (business_type ∈ {inspection_company, garage_business})
                   ├─ inspection_branches (1..n)
                   ├─ inspection_staff ── user (personal account) with access_role (+ optional branch)
                   └─ provider_service_capabilities (category, status declared→verified→revoked)
customer (users) ── bookings ──> inspection_providers (pre-purchase inspection only)
```

## Rules (enforced where stated)
- Only the two models can register: `normalizeBusinessType` (live endpoint, 400 otherwise) + DB CHECK (VERIFIED, journey 44 B4/B5/A10).
- Legacy `individual_inspector` → inspection_company, `individual_mechanic` → garage_business (compatibility only; original kept in `legacy_business_type`).
- A business cannot change model (trigger, journey 44 B8/B9).
- Inspection business declares **only** `pre_purchase_inspection`; garage declares **everything else** (incl. roadside_recovery), never inspection (server 403, journey 44 C1–C4). The category sets partition the taxonomy exactly (unit test).
- Staff are personal users with an explicit membership; the owner is `inspection_providers.user_id`.
- Unclassified legacy rows are not restricted by the capability rule and are flagged for review (`business_type_review_required`).
- Public listing requires status `active` + verified + `ACTIVE` (unchanged).

## Decision: independent inspectors and mechanics
They are **not** an account type. A solo inspector registers a one-person Vehicle Inspection Business (owner = only inspector). A solo mechanic registers a Garage & Automotive Services Business. An employee does not register a business: they create a personal account and the business adds them (existing two-sided affiliation). No organisation is ever created silently.
