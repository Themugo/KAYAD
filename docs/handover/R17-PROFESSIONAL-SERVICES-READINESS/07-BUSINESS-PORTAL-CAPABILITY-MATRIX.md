# 07 — Business Portal Capability Matrix (R17 Phase 7)

"Complete" = implemented AND covered by an automated test or journey in this repository. Role-by-permission detail: R16 doc `07-ROLE-AND-PERMISSION-MATRIX.md` (unchanged). Workspace tabs: Service requests / My jobs (garage), Bookings / My inspections (inspection), Branches, Team, Report.

## Inspection company
| Capability | Status | Evidence |
|---|---|---|
| Business registration, verification, lifecycle | Complete | journeys 44, 45 |
| Staff invitation / membership / roles / permissions | Complete | journeys 17, 22, 49 |
| Professional (inspector) verification, standing banner | Complete | journey 51, vitest |
| Assign booking only to eligible inspector | Complete | doc 02 |
| Capacity visibility + "not accepting new work" banner | Complete (R17) | doc 04 |
| Public profile / discovery | Complete | doc 05 |
| Branches, team, report tabs | Complete (R15/R16) | journey 50 |
| Booking fulfilment → inspection report → payment settlement end-to-end | **Not certified here.** Existing services/tests exist; R17 did not re-certify a live end-to-end report flow, so it is **not claimed live** | — |
| Notifications | Partial — see doc 06 | doc 06 |

## Garage business
| Capability | Status | Evidence |
|---|---|---|
| Registration, verification, capabilities by service category | Complete | journey 49 |
| Customer service request (idempotent), estimates, job cards | Complete (R16) | journey 49, `garagePortals` |
| Mechanic assignment gate + DB guard | Complete | doc 02 |
| Zero-mechanic garage visible but refuses new repair work | Complete (R17) | doc 04 |
| Mechanic "My jobs" view | Complete | vitest |
| Service category mismatch refused | At request creation only | journey 52 G5 |
| Dispatch board, workshop scheduling, parts/stock, invoicing | **Deferred — not built** | — |
| Roadside **recovery** execution | **Deferred** (Recovery Operator role, Stage E) | — |
| **Service Adviser** role | **Deferred**: role exists in the model but cannot be assigned repairs (D9); no adviser workflow | — |

Deferred roles (Service Adviser, Recovery Operator) must not be offered as live in UI or marketing copy.
