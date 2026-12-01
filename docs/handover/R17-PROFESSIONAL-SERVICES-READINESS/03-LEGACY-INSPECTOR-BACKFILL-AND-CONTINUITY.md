# 03 — Legacy Inspector Backfill & Credential Continuity (R17 Phase 3)

## Backfill (`scripts/sql/r16b-optional-backfill-legacy-inspectors.sql`)
Rewritten in R17 to meet "no auto-approval, no invented qualifications".
* **Default is dry run** (`ROLLBACK`). Writing requires `-v commit=yes` **and** `-v confirm=I_HAVE_WRITTEN_OWNER_APPROVAL`.
* Creates **draft** profile shells only, linked to the legacy application; never `approved`; never copies or invents qualifications; never touches an existing profile (any status); no users, memberships, roles or businesses created; idempotent.
* Report 1 lists candidates (approved, unbanned `ghost_checker` accounts with no inspector profile, with legacy application id and active memberships). Report 2 lists excluded accounts with the reason (`banned`, `account not approved`, `already has an inspector profile`). Report 3 is the persisted mapping (append-only `professional_events` rows of type `backfill_legacy_inspector`). **Legacy mechanics:** there was no legacy mechanic credential role to migrate (mechanic profiles are new in R16), so nothing is backfilled for them; existing mechanic memberships simply need an approved profile before assignment.
* After running, nobody is assignable until an administrator approves them in the normal queue.
* Hosted had 0 `ghost_checker` users → expected no-op; **re-count on a restored copy first.**
* **Correction notice:** R16B docs `13` and `20` describe the backfill as creating *approved* profiles. That was the R16B draft and is superseded by this script.

## Credential continuity
A professional profile is keyed to the **user**, not to a business, so history and standing survive moving between businesses.

| Flow | Behaviour | Evidence |
|---|---|---|
| Join a business | membership confirmed; assignable iff profile valid + role performs the profession | journeys 49, 51, 52 |
| Leave / membership revoked | immediate loss of access to assigned work (P7); profile untouched | journey 52 P7 |
| Revoke / suspend profile | stops assignment and execution; history intact; shown in attention list | P3–P4, D6–D7 |
| Expiry | evaluated at access time (no scheduler) | journey 51 I8, 52 P6 |
| Renewal | re-approval restores eligibility; **no dedicated renew-after-expiry assertion — PARTIAL** | I4/I8 |
| Move to a second business | profile carries; new business sees the same standing | **PARTIAL** (logic is user-keyed; no explicit two-business journey) |
| Expiry reminder notifications | **NOT IMPLEMENTED** (see doc 06) | — |
