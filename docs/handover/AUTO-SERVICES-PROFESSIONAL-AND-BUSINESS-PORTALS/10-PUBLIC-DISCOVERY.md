# 10 — Public Discovery

* Discovery of businesses is unchanged from R15 (`/api/inspection/providers`): only `ACTIVE`+`verified` businesses, canonical model label, allow-listed fields, no user ids/emails/phones (journeys 44, 46 L10, 48).
* R16 makes garage categories **requestable**: `requestable: true` in the taxonomy for the 11 non-inspection categories (`pre_purchase_inspection` stays `bookable`). The provider profile page shows "Request a service" only for a **verified garage** and only for categories that garage has **verified** capabilities for.
* **Individual professionals are intentionally not publicly listed.** There is no public inspector/mechanic directory: exposing a person's name, qualifications or employer publicly is a privacy and safety decision that needs owner sign-off. A verified professional is visible to the business that confirms them and to administrators.
* The legacy public list `/api/inspector-applications/active` remains as in R15 (inspection businesses only, no personal identifiers).

## R16B update (approved decision 2)
* One eligibility predicate (`isEligibleProviderRow`: active + verified + lifecycle ACTIVE + canonical business type) now guards discovery, profile, branches, slots and reviews. Individual professionals remain unpublished (`r16bPublicDiscovery.test.js`).
* **Future opt-in professional directory — preconditions (not built):** explicit revocable consent with timestamp and wording version; `directory_visibility` default hidden; verified+current profile only; field allow-list excluding contact/ID/employer unless separately consented; admin takedown; audit trail; no search-engine indexing by default; owner-approved privacy notice and retention rule.
* Residual risk: a business may be listed with no eligible professionals; capacity is enforced at assignment. Owner decision in doc 19.
