# 10 — Public Discovery

* Discovery of businesses is unchanged from R15 (`/api/inspection/providers`): only `ACTIVE`+`verified` businesses, canonical model label, allow-listed fields, no user ids/emails/phones (journeys 44, 46 L10, 48).
* R16 makes garage categories **requestable**: `requestable: true` in the taxonomy for the 11 non-inspection categories (`pre_purchase_inspection` stays `bookable`). The provider profile page shows "Request a service" only for a **verified garage** and only for categories that garage has **verified** capabilities for.
* **Individual professionals are intentionally not publicly listed.** There is no public inspector/mechanic directory: exposing a person's name, qualifications or employer publicly is a privacy and safety decision that needs owner sign-off. A verified professional is visible to the business that confirms them and to administrators.
* The legacy public list `/api/inspector-applications/active` remains as in R15 (inspection businesses only, no personal identifiers).
