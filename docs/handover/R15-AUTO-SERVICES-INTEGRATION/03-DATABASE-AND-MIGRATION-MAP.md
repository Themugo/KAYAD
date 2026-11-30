# 03 — Database and migration map

Migrations on the disposable chain: **223** files (222 at baseline). R15 adds exactly one:

`supabase/migrations/20261129150000_inspector_application_providers_classified.sql`
- Maps live `inspection_providers` rows with `business_type IS NULL` to `inspection_company`, setting `legacy_business_type='inspector_application'`, **only when** an approved `inspector_applications` row exists for the owner (evidence-based).
- Other live NULL-type rows are flagged `business_type_review_required` for a human decision. Nothing is deleted, nothing is auto-approved, no verification status changes.
- Idempotent (re-run changes nothing). Rollback: documented in the file header (clear the two columns for rows stamped by this migration).
- Depends on `20261129140000` (`legacy_business_type`, `business_type_review_required`, lock trigger).

Hosted state (read-only, earlier evidence): `inspection_providers` has 0 rows; `inspection_staff.access_role` absent; org/branch migration `20261020180000` is **not** on hosted; hosted is far behind the repo (R14 doc 08: 40 tables / 31 functions / 32 columns absent). **No hosted migration was applied.**
