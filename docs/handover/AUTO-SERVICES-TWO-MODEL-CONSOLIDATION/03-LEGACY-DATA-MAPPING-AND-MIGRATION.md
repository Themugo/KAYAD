# 03 — Legacy data mapping and migration

Migration: `supabase/migrations/20261129140000_auto_services_two_canonical_models.sql` (additive; NOT applied to hosted).

| Legacy `business_type` | Becomes | Original kept in | Review flag |
|---|---|---|---|
| `individual_inspector` | `inspection_company` | `legacy_business_type` | no |
| `individual_mechanic` | `garage_business` | `legacy_business_type` | no |
| `inspection_company`, `garage_business` | unchanged | — | no |
| NULL | stays NULL | — | no (nothing to map) |
| any other value | NULL (not guessed) | `legacy_business_type` | **yes** (`business_type_review_required`) |

Preserved: primary ids, `user_id` ownership, staff, branches, bookings, payments, verification state. Nothing deleted. Nothing is silently converted into an organisation for an individual: a legacy individual row already IS a business row owned by that user; only its label is mapped.
Added: columns `legacy_business_type`, `business_type_review_required`, CHECK `inspection_providers_business_type_canonical`, trigger `inspection_providers_model_lock`, partial index on review flag.
Rollback (non-destructive): drop the trigger and CHECK; restore `business_type` from `legacy_business_type`. Columns are retained.
Hosted: 0 provider rows (read-only SELECT, 2026-11-29), so the mapping has no hosted data to move today. The hosted schema still lacks the org/branch migration `20261020180000` and many others (R14 doc 08): this migration must be applied only inside the ordered, rehearsed sequence (R14 doc 09).
