-- R16 (1/2): garage staff roles, and individual professional profiles / qualifications / verification.
-- ADDITIVE and idempotent. Never touches historical migrations or rows. Rollback notes at the end of the file.
--
-- Identity layers (kept apart on purpose):
--   users                      personal account
--   professional_profiles      the PERSON'S professional identity (one per user per profession)
--   professional_qualifications credentials belong to the profile, never copied into a business
--   inspection_providers       the BUSINESS (two canonical models)
--   inspection_staff           MEMBERSHIP of a person in a business (access_role = what they may do THERE)

-- ---------------------------------------------------------------------------------------------------------------------
-- 1. Garage access roles (membership attribute, never users.role)
-- ---------------------------------------------------------------------------------------------------------------------
ALTER TABLE inspection_staff DROP CONSTRAINT IF EXISTS chk_inspection_staff_access_role;
ALTER TABLE inspection_staff ADD CONSTRAINT chk_inspection_staff_access_role CHECK (access_role IN
  ('org_admin', 'operations_manager', 'branch_manager', 'inspector', 'technician', 'finance', 'report_reviewer',
   'garage_admin', 'service_adviser', 'mechanic', 'recovery_operator'));
ALTER TABLE inspection_staff DROP CONSTRAINT IF EXISTS chk_inspection_staff_role_scope;
ALTER TABLE inspection_staff ADD CONSTRAINT chk_inspection_staff_role_scope CHECK (
  (access_role IN ('org_admin', 'operations_manager', 'finance', 'garage_admin') AND branch_id IS NULL)
  OR (access_role = 'branch_manager' AND branch_id IS NOT NULL)
  OR access_role IN ('inspector', 'technician', 'report_reviewer', 'service_adviser', 'mechanic', 'recovery_operator'));

-- Garage roles exist ONLY inside Garage & Automotive Services Businesses (an inspection business can never hold them).
CREATE OR REPLACE FUNCTION public.kayad_garage_role_model_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.access_role IN ('garage_admin', 'service_adviser', 'mechanic', 'recovery_operator')
     AND NOT EXISTS (SELECT 1 FROM inspection_providers p WHERE p.id = NEW.provider_id AND p.business_type = 'garage_business') THEN
    RAISE EXCEPTION 'garage roles are available only to Garage & Automotive Services Businesses' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_inspection_staff_garage_role_model ON inspection_staff;
CREATE TRIGGER trg_inspection_staff_garage_role_model BEFORE INSERT OR UPDATE OF access_role, provider_id ON inspection_staff
  FOR EACH ROW EXECUTE FUNCTION public.kayad_garage_role_model_guard();

-- The three authority primitives of the organisation model, extended (same semantics, plus the garage roles).
CREATE OR REPLACE FUNCTION public.kayad_org_role_rank(p_role TEXT) RETURNS INT
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_role WHEN 'owner' THEN 100 WHEN 'org_admin' THEN 80 WHEN 'garage_admin' THEN 80 WHEN 'operations_manager' THEN 60
                     WHEN 'branch_manager' THEN 50 WHEN 'service_adviser' THEN 40 WHEN 'finance' THEN 30 WHEN 'report_reviewer' THEN 30
                     WHEN 'inspector' THEN 20 WHEN 'technician' THEN 20 WHEN 'mechanic' THEN 20 WHEN 'recovery_operator' THEN 20 ELSE 0 END
$$;

CREATE OR REPLACE FUNCTION public.kayad__org_valid_scope(p_role TEXT, p_branch UUID, p_provider UUID) RETURNS VOID
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF p_role NOT IN ('org_admin', 'operations_manager', 'branch_manager', 'inspector', 'technician', 'finance', 'report_reviewer',
                    'garage_admin', 'service_adviser', 'mechanic', 'recovery_operator') THEN
    PERFORM kayad__org_fail('ORG_INVALID', 'unknown access role');
  END IF;
  IF p_role IN ('org_admin', 'operations_manager', 'finance', 'garage_admin') AND p_branch IS NOT NULL THEN
    PERFORM kayad__org_fail('ORG_INVALID', p_role || ' is organization-wide and cannot be tied to a branch');
  END IF;
  IF p_role = 'branch_manager' AND p_branch IS NULL THEN
    PERFORM kayad__org_fail('ORG_INVALID', 'a branch manager must be assigned to a branch');
  END IF;
  IF p_role IN ('garage_admin', 'service_adviser', 'mechanic', 'recovery_operator')
     AND NOT EXISTS (SELECT 1 FROM inspection_providers p WHERE p.id = p_provider AND p.business_type = 'garage_business') THEN
    PERFORM kayad__org_fail('ORG_INVALID', p_role || ' is available only to Garage & Automotive Services Businesses');
  END IF;
  IF p_branch IS NOT NULL AND NOT EXISTS (SELECT 1 FROM inspection_branches b WHERE b.id = p_branch AND b.provider_id = p_provider AND b.status = 'active') THEN
    PERFORM kayad__org_fail('ORG_BRANCH_NOT_FOUND', 'branch not found in this organization or not active');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.kayad__org_can_manage_member(p_is_owner BOOLEAN, p_actor_role TEXT, p_actor_branch UUID,
  p_cur_role TEXT, p_cur_branch UUID, p_new_role TEXT, p_new_branch UUID) RETURNS BOOLEAN
LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF p_is_owner THEN RETURN true; END IF;
  IF p_actor_role IN ('org_admin', 'garage_admin') THEN
    -- an administrator can never create, change or remove another administrator or the owner (rank < 80 on both sides)
    RETURN kayad_org_role_rank(p_cur_role) < 80 AND kayad_org_role_rank(p_new_role) < 80;
  END IF;
  IF p_actor_role = 'branch_manager' THEN
    RETURN p_actor_branch IS NOT NULL
       AND p_cur_role IN ('inspector', 'technician') AND p_cur_branch IS NOT DISTINCT FROM p_actor_branch
       AND p_new_role IN ('inspector', 'technician') AND p_new_branch IS NOT DISTINCT FROM p_actor_branch;
  END IF;
  RETURN false;
END $$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 2. Professional profiles (the person), qualifications (credentials of the person), append-only event history
-- ---------------------------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.professional_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  profession TEXT NOT NULL CHECK (profession IN ('inspector', 'mechanic')),
  headline TEXT CHECK (headline IS NULL OR char_length(headline) <= 160),
  bio TEXT CHECK (bio IS NULL OR char_length(bio) <= 4000),
  years_experience INT CHECK (years_experience IS NULL OR (years_experience >= 0 AND years_experience <= 70)),
  specialisations TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN
    ('draft', 'submitted', 'under_review', 'more_information_required', 'approved', 'rejected', 'expired', 'suspended', 'revoked')),
  submitted_at TIMESTAMPTZ, decided_at TIMESTAMPTZ, decided_by UUID REFERENCES public.users(id), decision_reason TEXT,
  expires_at TIMESTAMPTZ,
  legacy_application_id UUID,          -- link (not a copy) to inspector_applications for people who also have a legacy application
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, profession)
);
CREATE INDEX IF NOT EXISTS idx_professional_profiles_queue ON public.professional_profiles (profession, status, submitted_at);

CREATE TABLE IF NOT EXISTS public.professional_qualifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.professional_profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 2 AND 200),
  issuer TEXT NOT NULL CHECK (char_length(issuer) BETWEEN 2 AND 200),
  certificate_number TEXT CHECK (certificate_number IS NULL OR char_length(certificate_number) <= 100),
  issued_on DATE, expires_on DATE,
  document_ref TEXT CHECK (document_ref IS NULL OR char_length(document_ref) <= 500),   -- reference into the existing upload system; never a raw file
  status TEXT NOT NULL DEFAULT 'declared' CHECK (status IN ('declared', 'verified', 'rejected', 'expired')),   -- 'declared' = self-declared, NOT verified
  reviewed_by UUID REFERENCES public.users(id), reviewed_at TIMESTAMPTZ, review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (expires_on IS NULL OR issued_on IS NULL OR expires_on >= issued_on)
);
CREATE INDEX IF NOT EXISTS idx_professional_qualifications_profile ON public.professional_qualifications (profile_id, status);

CREATE TABLE IF NOT EXISTS public.professional_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.professional_profiles(id) ON DELETE CASCADE,
  qualification_id UUID REFERENCES public.professional_qualifications(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL, from_status TEXT, to_status TEXT, actor_id UUID REFERENCES public.users(id), reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_professional_events_profile ON public.professional_events (profile_id, created_at);
CREATE OR REPLACE FUNCTION public.kayad_append_only_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '42501'; END $$;
DROP TRIGGER IF EXISTS trg_professional_events_append_only ON public.professional_events;
CREATE TRIGGER trg_professional_events_append_only BEFORE UPDATE OR DELETE ON public.professional_events
  FOR EACH ROW EXECUTE FUNCTION public.kayad_append_only_guard();

-- Server-only tables: the API (service_role) is the only reader/writer; no direct browser access.
ALTER TABLE public.professional_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.professional_qualifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.professional_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.professional_profiles, public.professional_qualifications, public.professional_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.professional_profiles, public.professional_qualifications TO service_role;
GRANT SELECT, INSERT ON public.professional_events TO service_role;

-- ---------------------------------------------------------------------------------------------------------------------
-- 3. Professional lifecycle (server-enforced state machine; every transition writes an event in the same transaction)
-- ---------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.kayad__prof_fail(p_code TEXT, p_msg TEXT) RETURNS VOID
LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION '%: %', p_code, p_msg USING ERRCODE = 'P0001'; END $$;

-- Owner submits (or resubmits / renews). draft | more_information_required | rejected | approved(renewal) | expired -> submitted
CREATE OR REPLACE FUNCTION public.kayad_professional_submit(p_user UUID, p_profile UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE pr professional_profiles; usable INT; BEGIN
  SELECT * INTO pr FROM professional_profiles WHERE id = p_profile FOR UPDATE;
  IF NOT FOUND OR pr.user_id <> p_user THEN PERFORM kayad__prof_fail('PROF_NOT_FOUND', 'professional profile not found'); END IF;
  IF pr.status NOT IN ('draft', 'more_information_required', 'rejected', 'approved', 'expired') THEN
    PERFORM kayad__prof_fail('PROF_INVALID_TRANSITION', 'a profile that is ' || pr.status || ' cannot be submitted');
  END IF;
  IF coalesce(btrim(pr.headline), '') = '' THEN PERFORM kayad__prof_fail('PROF_INCOMPLETE', 'add a professional headline before submitting'); END IF;
  SELECT count(*) INTO usable FROM professional_qualifications WHERE profile_id = p_profile AND status IN ('declared', 'verified');
  IF usable = 0 THEN PERFORM kayad__prof_fail('PROF_INCOMPLETE', 'add at least one qualification before submitting'); END IF;
  UPDATE professional_qualifications SET status = 'declared', reviewed_by = NULL, reviewed_at = NULL, review_note = NULL, updated_at = now()
   WHERE profile_id = p_profile AND status = 'rejected' AND pr.status IN ('more_information_required', 'rejected');   -- rejected items must be corrected, not silently kept
  UPDATE professional_profiles SET status = 'submitted', submitted_at = now(), decided_at = NULL, decided_by = NULL, decision_reason = NULL, updated_at = now() WHERE id = p_profile RETURNING * INTO pr;
  INSERT INTO professional_events (profile_id, event_type, from_status, to_status, actor_id, reason) VALUES (p_profile, 'submitted', NULL, 'submitted', p_user, NULL);
  RETURN to_jsonb(pr);
END $$;

-- Governance decision on a profile. Only admin / superadmin accounts may call it (checked here as well as in the API).
CREATE OR REPLACE FUNCTION public.kayad_professional_decide(p_admin UUID, p_profile UUID, p_decision TEXT, p_reason TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE pr professional_profiles; prev TEXT; nxt TEXT; arole TEXT; verified INT; exp TIMESTAMPTZ; BEGIN
  SELECT role INTO arole FROM users WHERE id = p_admin AND status = 'approved' AND COALESCE(is_banned, false) = false;
  IF arole IS NULL OR arole NOT IN ('admin', 'superadmin') THEN PERFORM kayad__prof_fail('PROF_FORBIDDEN', 'only platform governance can decide a professional verification'); END IF;
  SELECT * INTO pr FROM professional_profiles WHERE id = p_profile FOR UPDATE;
  IF NOT FOUND THEN PERFORM kayad__prof_fail('PROF_NOT_FOUND', 'professional profile not found'); END IF;
  prev := pr.status;
  nxt := CASE
    WHEN p_decision = 'start_review' AND prev = 'submitted' THEN 'under_review'
    WHEN p_decision = 'request_info' AND prev IN ('submitted', 'under_review') THEN 'more_information_required'
    WHEN p_decision = 'approve' AND prev IN ('submitted', 'under_review') THEN 'approved'
    WHEN p_decision = 'reject' AND prev IN ('submitted', 'under_review') THEN 'rejected'
    WHEN p_decision = 'suspend' AND prev = 'approved' THEN 'suspended'
    WHEN p_decision = 'restore' AND prev = 'suspended' THEN 'approved'
    WHEN p_decision = 'revoke' AND prev IN ('approved', 'suspended', 'expired') THEN 'revoked'
    WHEN p_decision = 'expire' AND prev = 'approved' THEN 'expired'
    ELSE NULL END;
  IF nxt IS NULL THEN PERFORM kayad__prof_fail('PROF_INVALID_TRANSITION', p_decision || ' is not allowed while the profile is ' || prev); END IF;
  IF p_decision IN ('request_info', 'reject', 'suspend', 'revoke') AND char_length(btrim(coalesce(p_reason, ''))) < 3 THEN
    PERFORM kayad__prof_fail('PROF_REASON_REQUIRED', 'a reason is required for this decision');
  END IF;
  IF p_decision = 'approve' THEN
    SELECT count(*), min(expires_on)::timestamptz INTO verified, exp FROM professional_qualifications WHERE profile_id = p_profile AND status = 'verified';
    IF verified = 0 THEN PERFORM kayad__prof_fail('PROF_NO_VERIFIED_QUALIFICATION', 'verify at least one qualification before approving; self-declared qualifications are not verification'); END IF;
  END IF;
  UPDATE professional_profiles SET status = nxt, decided_at = now(), decided_by = p_admin, decision_reason = nullif(btrim(coalesce(p_reason, '')), ''),
         expires_at = CASE WHEN p_decision = 'approve' THEN exp WHEN p_decision = 'restore' THEN expires_at ELSE expires_at END, updated_at = now()
   WHERE id = p_profile RETURNING * INTO pr;
  INSERT INTO professional_events (profile_id, event_type, from_status, to_status, actor_id, reason) VALUES (p_profile, p_decision, prev, nxt, p_admin, left(p_reason, 1000));
  RETURN to_jsonb(pr);
END $$;

-- Per-qualification decision (verify / reject). The profile must be in review; a profile approval then relies on at least one verified item.
CREATE OR REPLACE FUNCTION public.kayad_professional_qualification_decide(p_admin UUID, p_qualification UUID, p_decision TEXT, p_note TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE q professional_qualifications; pr professional_profiles; arole TEXT; nxt TEXT; BEGIN
  SELECT role INTO arole FROM users WHERE id = p_admin AND status = 'approved' AND COALESCE(is_banned, false) = false;
  IF arole IS NULL OR arole NOT IN ('admin', 'superadmin') THEN PERFORM kayad__prof_fail('PROF_FORBIDDEN', 'only platform governance can decide a qualification'); END IF;
  SELECT * INTO q FROM professional_qualifications WHERE id = p_qualification FOR UPDATE;
  IF NOT FOUND THEN PERFORM kayad__prof_fail('PROF_NOT_FOUND', 'qualification not found'); END IF;
  SELECT * INTO pr FROM professional_profiles WHERE id = q.profile_id FOR UPDATE;
  IF pr.status NOT IN ('submitted', 'under_review') THEN PERFORM kayad__prof_fail('PROF_INVALID_TRANSITION', 'qualifications can be decided only while the profile is in review'); END IF;
  nxt := CASE p_decision WHEN 'verify' THEN 'verified' WHEN 'reject' THEN 'rejected' ELSE NULL END;
  IF nxt IS NULL THEN PERFORM kayad__prof_fail('PROF_INVALID', 'decision must be verify or reject'); END IF;
  IF nxt = 'rejected' AND char_length(btrim(coalesce(p_note, ''))) < 3 THEN PERFORM kayad__prof_fail('PROF_REASON_REQUIRED', 'a reason is required to reject a qualification'); END IF;
  IF nxt = 'verified' AND q.expires_on IS NOT NULL AND q.expires_on < current_date THEN PERFORM kayad__prof_fail('PROF_INVALID', 'an expired qualification cannot be verified'); END IF;
  UPDATE professional_qualifications SET status = nxt, reviewed_by = p_admin, reviewed_at = now(), review_note = nullif(btrim(coalesce(p_note, '')), ''), updated_at = now() WHERE id = p_qualification RETURNING * INTO q;
  INSERT INTO professional_events (profile_id, qualification_id, event_type, from_status, to_status, actor_id, reason)
  VALUES (q.profile_id, q.id, 'qualification_' || p_decision, 'declared', nxt, p_admin, left(p_note, 1000));
  RETURN to_jsonb(q);
END $$;

REVOKE ALL ON FUNCTION public.kayad_professional_submit(UUID, UUID), public.kayad_professional_decide(UUID, UUID, TEXT, TEXT),
  public.kayad_professional_qualification_decide(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayad_professional_submit(UUID, UUID), public.kayad_professional_decide(UUID, UUID, TEXT, TEXT),
  public.kayad_professional_qualification_decide(UUID, UUID, TEXT, TEXT) TO service_role;

-- Rollback (forward-recovery preferred): DROP TABLE professional_events, professional_qualifications, professional_profiles;
--   DROP TRIGGER trg_inspection_staff_garage_role_model ON inspection_staff; restore the previous access_role / role_scope CHECKs
--   (the 7 original roles) ONLY after reassigning any staff that hold a garage role; re-run the previous definitions of
--   kayad_org_role_rank / kayad__org_valid_scope / kayad__org_can_manage_member from 20261020180000.
NOTIFY pgrst, 'reload schema';
