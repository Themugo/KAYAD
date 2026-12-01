# 05 — Public Discovery & Privacy (R17 Phase 5)

Negative tests assert on the **serialized payload**, not just the UI.

| Surface | Allowed | Must never appear | Evidence |
|---|---|---|---|
| Nearby SQL function | allow-listed business columns + `distance_km` + `accepting_assignments` | any user, staff, credential, application, email/phone of staff | journey 52 N3, N4 |
| Search items & profile (API) | business fields, rating, price, `acceptingAssignments` boolean, fixed sentence | forbidden-key list + seeded private values (staff ids, emails, credential numbers, counts) | jest `r17CapacityAndPrivacy` "no forbidden keys and none of the seeded private values" |
| Capacity module | boolean + fixed sentence | numbers | jest "only ever publishes a boolean" |
| Non-canonical / unverified / suspended / non-ACTIVE businesses | not listed | — | jest "ineligible business not listed", journeys 44/48/52 |
| Function access | `service_role` only | anon/authenticated direct RPC | journey 52 N9 |
| Hardening | coordinates validated, radius 1–200, ≤100 rows, injection string parameterised | — | N5–N8, N10 |

**Existing, owner-approved behaviour (not changed):** the public business profile shows the *business's* contact channels (phone/email/WhatsApp/website). These are business, not personal, details. Recorded so it is not mistaken for a leak.
Browser evidence: journeys 45, 48, 50 (see doc 10 for current runs).
