/*
# R15: classify providers created by the legacy inspector-application approval (additive, idempotent, NOT APPLIED to hosted)

Before R15, approving a row in inspector_applications created/updated an inspection_providers row WITHOUT a business_type
(an unclassified, verified, ACTIVE, publicly listed business). This maps ONLY rows with positive evidence:
  business_type IS NULL AND an APPROVED inspector_applications row exists for the same user_id
  -> business_type = 'inspection_company' (a one-person Vehicle Inspection Business), original marker kept in legacy_business_type.
Every other NULL-typed provider that is already live (status active) is NOT guessed; it is flagged business_type_review_required.
Nothing is deleted; ids, owners, staff, bookings, payments and the applications themselves are untouched.
Requires 20261129140000 (legacy_business_type, business_type_review_required, model lock).
Rollback: UPDATE inspection_providers SET business_type=NULL, legacy_business_type=NULL
          WHERE legacy_business_type='inspector_application';  (the model lock allows only NULL -> canonical, so drop the
          trigger inspection_providers_model_lock for the maintenance window first).
*/
UPDATE inspection_providers p
   SET legacy_business_type = COALESCE(p.legacy_business_type, 'inspector_application'),
       business_type = 'inspection_company'
 WHERE p.business_type IS NULL
   AND p.user_id IS NOT NULL
   AND EXISTS (SELECT 1 FROM inspector_applications a WHERE a.user_id = p.user_id AND a.status = 'approved');

UPDATE inspection_providers
   SET business_type_review_required = true
 WHERE business_type IS NULL AND status = 'active' AND business_type_review_required = false;

NOTIFY pgrst, 'reload schema';
