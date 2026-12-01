# 11 — Tenant Isolation and Security

Evidence tier: **disposable local stack** (real backend + real PostgREST + disposable PostgreSQL). Hosted behaviour: NOT VERIFIED.

## Cast (journey 49)
Garage A and Garage B, each with owner, service adviser, two mechanics, recovery operator and garage admin; one Vehicle Inspection Business with an owner; customers c1 and c2; a platform admin. Journey 46 (R15) separately covers Dealer A/B, Inspection A/B and Garage A/B owners and staff.

## Attacks tested (journey 49)
| Test | Result basis |
|---|---|
| T1 Garage B owner/adviser/admin/mechanic/recovery, inspection owner, other customer, and the requesting customer *as a garage member* → every Garage A read and write | 404/403 only (IDOR, horizontal) |
| T2 Garage B owner addresses Garage A's **job id through Garage B's own URL** | 404 (job must belong to the URL organisation) |
| T3 Garage B job list never contains Garage A work | empty |
| R1/R2 vertical escalation: mechanic → review/estimate; customer → garage actions | denied (404 where the job is not theirs to see, 403 where they know it exists) |
| J1/J2 assigning a recovery operator to a repair, or a mechanic **from another garage** | 409 |
| X1 stale session: membership ended, **same cookie** | 404 on the very next call |
| X4 garage_admin promoting to garage_admin | refused (rank rule) |
| V7 customer, garage admin, garage owner, other user → admin professional queue/decision | denied |
| V6/V8 document reference | hidden from the person, visible to admin only |
| M1 garage role inserted into an inspection business | refused by DB trigger |
| G3 browser-supplied status/total/requester; E1 over-precise/negative numbers and client totals | 400 (strict schemas) + DB CHECKs |

Not covered (honest): revoked-membership **document URL** access is moot (no document download route exists in R16); rate limiting on the new routes relies on the global limiter (not specifically tested); no penetration test or fuzzing was run; hosted RLS state was not re-verified.

## R16B update
Standing is recomputed server-side on each call (never cached in the client); the gate is enforced in SQL and mirrored in JS. Rehearsal checks F6/F7 (doc 13) show cross-tenant booking access is refused both ways after the migrations. Journey 51: 37/37.
