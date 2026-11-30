/*
# Auto Services: two canonical business models (additive, reversible, NOT APPLIED to hosted)

inspection_providers.business_type was free text. Only two values are canonical:
  inspection_company  (Vehicle Inspection Business)
  garage_business     (Garage & Automotive Services Business)
Legacy individual_inspector / individual_mechanic map onto them. The ORIGINAL value is preserved in
legacy_business_type. Any other non-null value is NOT guessed: it is moved to legacy_business_type, business_type is set
to NULL and the row is flagged for explicit admin review (business_type_review_required = true).
No row is deleted; ids, ownership, staff, bookings and payments are untouched.

Rollback: DROP TRIGGER inspection_providers_model_lock ON inspection_providers; ALTER TABLE inspection_providers DROP CONSTRAINT inspection_providers_business_type_canonical;
and restore business_type from legacy_business_type where it is not null (columns are retained).
*/
ALTER TABLE inspection_providers
  ADD COLUMN IF NOT EXISTS legacy_business_type TEXT,
  ADD COLUMN IF NOT EXISTS business_type_review_required BOOLEAN NOT NULL DEFAULT false;

UPDATE inspection_providers
   SET legacy_business_type = COALESCE(legacy_business_type, business_type),
       business_type = CASE business_type
         WHEN 'individual_inspector' THEN 'inspection_company'
         WHEN 'individual_mechanic'  THEN 'garage_business'
         ELSE NULL END,
       business_type_review_required = (business_type NOT IN ('individual_inspector','individual_mechanic'))
 WHERE business_type IS NOT NULL
   AND business_type NOT IN ('inspection_company','garage_business');

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inspection_providers_business_type_canonical') THEN
    ALTER TABLE inspection_providers
      ADD CONSTRAINT inspection_providers_business_type_canonical
      CHECK (business_type IS NULL OR business_type IN ('inspection_company','garage_business'));
  END IF;
END $$;

-- A business keeps its model. Re-applying (or any update) cannot flip a canonical business between the two models;
-- only an unclassified/legacy value may be set to a canonical one. A model change is a deliberate operator action
-- (drop this trigger for the maintenance window), never an application side effect.
CREATE OR REPLACE FUNCTION kayad_inspection_provider_model_lock() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
  IF OLD.business_type IN ('inspection_company','garage_business') AND NEW.business_type IS DISTINCT FROM OLD.business_type THEN
    RAISE EXCEPTION 'A business cannot change its business model' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $f$;
DROP TRIGGER IF EXISTS inspection_providers_model_lock ON inspection_providers;
CREATE TRIGGER inspection_providers_model_lock BEFORE UPDATE OF business_type ON inspection_providers
  FOR EACH ROW EXECUTE FUNCTION kayad_inspection_provider_model_lock();

CREATE INDEX IF NOT EXISTS inspection_providers_review_required_idx
  ON inspection_providers (id) WHERE business_type_review_required;

NOTIFY pgrst, 'reload schema';
