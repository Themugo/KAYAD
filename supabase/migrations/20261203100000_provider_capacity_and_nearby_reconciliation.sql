-- ============================================================
-- KAYARD KE R17 — provider capacity, nearby-provider reconciliation, assignments needing attention.
-- ADDITIVE and IDEMPOTENT (CREATE OR REPLACE only; no table, column or row is touched).
-- Depends on: 20261202100000 (kayad_professional_valid), 20261201100000, R15 two-model migrations.
--
-- 1. kayad_provider_capacity(provider)  — THE canonical operational-capacity number: how many members of a business could be
--    assigned work RIGHT NOW (confirmed, active, available, approved & unbanned account, role performs the profession for that
--    business model, APPROVED + UNEXPIRED professional profile, branch active). Business visibility never reads this; operational
--    availability always does (owner policy, R17 phase 4). Mirrors kayad_org_booking_assign / kayad__garage_assignable.
-- 2. kayad_find_nearby_inspection_providers(...) — reconciles a function that existed ONLY on the hosted database
--    (hosted ledger 20260922*, body captured read-only on 2026-11-30, preserved in docs/handover/R17-.../01-*.md and in the rollback).
--    Same signature and return type; same row fields (additive key accepting_assignments). Tightened: eligibility now equals the
--    application predicate (status active + verified + lifecycle ACTIVE + canonical model), coordinates validated, radius bounded,
--    result size bounded. Still SECURITY DEFINER, fixed search_path, service_role-only execute. Returns businesses only.
-- 3. kayad_assignments_needing_attention() — active work whose assignee is no longer eligible (admin visibility; read-only).
-- ============================================================

CREATE OR REPLACE FUNCTION public.kayad_provider_capacity(p_provider UUID) RETURNS INT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT count(*)::int
    FROM inspection_providers p
    JOIN inspection_staff s ON s.provider_id = p.id
    JOIN users u ON u.id = s.user_id
   WHERE p.id = p_provider
     AND s.affiliation_status = 'confirmed' AND s.is_active AND COALESCE(s.is_available, true)
     AND u.status = 'approved' AND COALESCE(u.is_banned, false) = false
     AND (s.branch_id IS NULL OR EXISTS (SELECT 1 FROM inspection_branches b WHERE b.id = s.branch_id AND b.status = 'active'))
     AND ((p.business_type = 'inspection_company' AND s.access_role IN ('inspector', 'technician') AND kayad_professional_valid(s.user_id, 'inspector'))
       OR (p.business_type = 'garage_business'    AND s.access_role IN ('mechanic', 'technician')  AND kayad_professional_valid(s.user_id, 'mechanic')))
$$;
REVOKE ALL ON FUNCTION public.kayad_provider_capacity(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayad_provider_capacity(UUID) TO service_role;

-- Bulk form for list pages: one round trip, same calculation (it calls the single-provider function; never a second implementation).
CREATE OR REPLACE FUNCTION public.kayad_provider_capacities(p_providers UUID[]) RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(jsonb_object_agg(id::text, kayad_provider_capacity(id)), '{}'::jsonb) FROM unnest(p_providers[1:200]) AS id
$$;
REVOKE ALL ON FUNCTION public.kayad_provider_capacities(UUID[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayad_provider_capacities(UUID[]) TO service_role;

CREATE OR REPLACE FUNCTION public.kayad_find_nearby_inspection_providers(p_lat NUMERIC, p_lon NUMERIC, p_service_type TEXT DEFAULT NULL, p_radius_km NUMERIC DEFAULT 50)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_radius NUMERIC; v_out JSONB;
BEGIN
  IF p_lat IS NULL OR p_lon IS NULL OR p_lat < -90 OR p_lat > 90 OR p_lon < -180 OR p_lon > 180 THEN
    RAISE EXCEPTION 'invalid coordinates' USING ERRCODE = '22023';
  END IF;
  v_radius := least(greatest(coalesce(p_radius_km, 50), 1), 200);
  SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.distance_km), '[]'::jsonb) INTO v_out FROM (
    SELECT * FROM (
      SELECT p.id, p.company_name, p.trading_name, p.business_type, p.verification_status, p.average_rating, p.reviews_count,
             p.starting_price, p.mobile_inspection_fee, p.offers_mobile, p.has_workshop, p.service_radius_km,
             p.town, p.county, p.latitude, p.longitude,
             round((6371 * acos(least(1, greatest(-1,
               cos(radians(p_lat)) * cos(radians(p.latitude)) * cos(radians(p.longitude) - radians(p_lon))
               + sin(radians(p_lat)) * sin(radians(p.latitude)))))) ::numeric, 2) AS distance_km,
             (kayad_provider_capacity(p.id) > 0) AS accepting_assignments
        FROM inspection_providers p
       WHERE p.status = 'active' AND p.verification_status = 'verified' AND p.lifecycle_stage = 'ACTIVE'
         AND p.business_type IN ('inspection_company', 'garage_business')
         AND p.latitude IS NOT NULL AND p.longitude IS NOT NULL
         AND (p_service_type IS NULL OR p_service_type = ANY (SELECT jsonb_array_elements_text(coalesce(p.inspection_types, '[]'::jsonb))))
    ) y
    WHERE y.distance_km <= least(v_radius, coalesce(y.service_radius_km, 50))
    ORDER BY y.distance_km LIMIT 100
  ) x;
  RETURN v_out;
END $$;
REVOKE ALL ON FUNCTION public.kayad_find_nearby_inspection_providers(NUMERIC, NUMERIC, TEXT, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayad_find_nearby_inspection_providers(NUMERIC, NUMERIC, TEXT, NUMERIC) TO service_role;

-- Active work whose assignee has lost eligibility. History is NEVER rewritten: the assignment stays on record, execution is already
-- blocked by the gate (kayad_org_booking_access / kayad_garage_job_act); an admin or the business must reassign.
CREATE OR REPLACE FUNCTION public.kayad_assignments_needing_attention()
RETURNS TABLE (kind TEXT, work_id UUID, provider_id UUID, staff_id UUID, user_id UUID, profession TEXT, work_status TEXT, profile_status TEXT, profile_expires_at TIMESTAMPTZ, reason TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT 'inspection_booking'::text, b.id, b.provider_id, s.id, s.user_id, 'inspector'::text, b.status,
         coalesce(pp.status, 'none'), pp.expires_at,
         CASE WHEN pp.id IS NULL THEN 'no_profile' WHEN pp.status <> 'approved' THEN pp.status ELSE 'expired' END
    FROM inspection_bookings b
    JOIN inspection_staff s ON s.id = b.assigned_staff_id
    LEFT JOIN professional_profiles pp ON pp.user_id = s.user_id AND pp.profession = 'inspector'
   WHERE b.status IN ('inspector_assigned', 'travelling', 'inspection_started')
     AND NOT kayad_professional_valid(s.user_id, 'inspector')
  UNION ALL
  SELECT 'garage_job'::text, g.id, g.provider_id, s.id, s.user_id, 'mechanic'::text, g.status,
         coalesce(pp.status, 'none'), pp.expires_at,
         CASE WHEN pp.id IS NULL THEN 'no_profile' WHEN pp.status <> 'approved' THEN pp.status ELSE 'expired' END
    FROM garage_job_cards g
    JOIN inspection_staff s ON s.id = g.assigned_staff_id
    LEFT JOIN professional_profiles pp ON pp.user_id = s.user_id AND pp.profession = 'mechanic'
   WHERE g.kind = 'repair' AND g.status IN ('open', 'in_progress', 'awaiting_parts', 'quality_check')
     AND NOT kayad_professional_valid(s.user_id, 'mechanic')
$$;
REVOKE ALL ON FUNCTION public.kayad_assignments_needing_attention() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayad_assignments_needing_attention() TO service_role;

-- 4. kayad_garage_request_create: body identical to 20261201110000 plus ONE capacity check (after the idempotent-replay branch, so a replay still returns the original request).
CREATE OR REPLACE FUNCTION public.kayad_garage_request_create(p_user UUID, p_provider UUID, p_category TEXT, p_title TEXT, p_description TEXT,
  p_symptoms TEXT, p_car UUID, p_vehicle_description TEXT, p_idem TEXT, p_location TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE prov inspection_providers; u RECORD; ex service_jobs; j service_jobs; rr UUID; BEGIN
  SELECT id, status, is_banned INTO u FROM users WHERE id = p_user;
  IF NOT FOUND OR u.status <> 'approved' OR COALESCE(u.is_banned, false) THEN PERFORM kayad__garage_fail('GARAGE_FORBIDDEN', 'your account cannot make service requests'); END IF;
  SELECT * INTO prov FROM inspection_providers WHERE id = p_provider;
  IF NOT FOUND OR prov.business_type IS DISTINCT FROM 'garage_business' OR prov.lifecycle_stage <> 'ACTIVE' OR prov.verification_status <> 'verified' THEN
    PERFORM kayad__garage_fail('GARAGE_NOT_FOUND', 'this garage is not available');
  END IF;
  IF prov.user_id = p_user OR EXISTS (SELECT 1 FROM inspection_staff s WHERE s.provider_id = p_provider AND s.user_id = p_user AND s.affiliation_status = 'confirmed' AND s.is_active) THEN
    PERFORM kayad__garage_fail('GARAGE_FORBIDDEN', 'you cannot request a service from a business you own or work for');
  END IF;
  IF p_category IS NULL OR p_category = 'pre_purchase_inspection' OR NOT EXISTS (
       SELECT 1 FROM provider_service_capabilities c WHERE c.provider_id = p_provider AND c.category_code = p_category AND c.status = 'verified') THEN
    PERFORM kayad__garage_fail('GARAGE_CATEGORY_UNAVAILABLE', 'this garage has not been verified for that service');
  END IF;
  IF char_length(btrim(coalesce(p_title, ''))) < 3 OR char_length(btrim(coalesce(p_description, ''))) < 5 THEN PERFORM kayad__garage_fail('GARAGE_INVALID', 'describe the service you need'); END IF;
  IF p_car IS NOT NULL AND NOT EXISTS (SELECT 1 FROM cars WHERE id = p_car AND dealer_id = p_user) THEN PERFORM kayad__garage_fail('GARAGE_INVALID', 'that vehicle is not on your account'); END IF;
  IF p_category = 'roadside_recovery' AND char_length(btrim(coalesce(p_location, ''))) < 3 THEN PERFORM kayad__garage_fail('GARAGE_INVALID', 'a recovery request needs your location'); END IF;
  IF char_length(coalesce(p_idem, '')) < 8 THEN PERFORM kayad__garage_fail('GARAGE_INVALID', 'an idempotency key is required'); END IF;
  SELECT * INTO ex FROM service_jobs WHERE provider_id = p_provider AND idempotency_key = p_idem;
  IF FOUND THEN
    IF ex.requester_id <> p_user THEN PERFORM kayad__garage_fail('GARAGE_CONFLICT', 'idempotency key already used'); END IF;
    RETURN to_jsonb(ex) || jsonb_build_object('replayed', true);
  END IF;
  -- R17: a garage with no eligible mechanic stays visible but must not take repair work it cannot staff (recovery is a separate, deferred capacity).
  IF p_category <> 'roadside_recovery' AND kayad_provider_capacity(p_provider) <= 0 THEN
    PERFORM kayad__garage_fail('GARAGE_NO_CAPACITY', 'this garage has no verified mechanic available right now');
  END IF;
  IF p_category = 'roadside_recovery' THEN
    INSERT INTO roadside_service_requests (requester_id, car_id, service_type, status, location) VALUES (p_user, p_car, 'roadside_recovery', 'requested', left(p_location, 500)) RETURNING id INTO rr;
  END IF;
  INSERT INTO service_jobs (provider_id, requester_id, car_id, roadside_request_id, status, idempotency_key, category_code, title, description, symptoms, vehicle_description)
  VALUES (p_provider, p_user, p_car, rr, 'requested', p_idem, p_category, left(btrim(p_title), 200), left(btrim(p_description), 4000), left(nullif(btrim(coalesce(p_symptoms, '')), ''), 2000), left(nullif(btrim(coalesce(p_vehicle_description, '')), ''), 300))
  RETURNING * INTO j;
  PERFORM kayad__garage_event(j.id, 'request_created', p_user, 'customer', jsonb_build_object('category', p_category));
  RETURN to_jsonb(j) || jsonb_build_object('replayed', false);
END $$;
REVOKE ALL ON FUNCTION public.kayad_garage_request_create(UUID, UUID, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayad_garage_request_create(UUID, UUID, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT) TO service_role;

-- 5. DEFENCE IN DEPTH: no path -- API, internal service, background job, manual SQL, even service_role -- can SET a NEW assignee who is not eligible.
--    The functions already refuse; these triggers make a direct UPDATE/INSERT of assigned_staff_id fail too. They fire only when the assignee CHANGES to a
--    non-null value, so existing assignments are never rewritten and a lapsed assignee never blocks unrelated updates (history is kept; execution is gated elsewhere).
CREATE OR REPLACE FUNCTION public.kayad_booking_assignee_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE st inspection_staff;
BEGIN
  IF NEW.assigned_staff_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.assigned_staff_id IS NOT DISTINCT FROM NEW.assigned_staff_id THEN RETURN NEW; END IF;
  SELECT * INTO st FROM inspection_staff WHERE id = NEW.assigned_staff_id;
  IF NOT FOUND OR st.provider_id <> NEW.provider_id THEN PERFORM kayad__org_fail('ORG_INVALID_INSPECTOR', 'that person is not a member of this organization'); END IF;
  IF st.affiliation_status <> 'confirmed' OR NOT st.is_active OR st.user_id IS NULL OR st.access_role NOT IN ('inspector', 'technician') THEN
    PERFORM kayad__org_fail('ORG_INVALID_INSPECTOR', 'this member cannot be assigned inspections');
  END IF;
  IF NOT kayad_professional_valid(st.user_id, 'inspector') THEN
    PERFORM kayad__org_fail('ORG_PROFESSIONAL_NOT_VERIFIED', 'this person does not hold an approved, current inspector profile');
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.kayad_booking_assignee_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_inspection_bookings_assignee_guard ON inspection_bookings;
CREATE TRIGGER trg_inspection_bookings_assignee_guard BEFORE INSERT OR UPDATE OF assigned_staff_id ON inspection_bookings
  FOR EACH ROW EXECUTE FUNCTION public.kayad_booking_assignee_guard();

CREATE OR REPLACE FUNCTION public.kayad_garage_assignee_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.assigned_staff_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.assigned_staff_id IS NOT DISTINCT FROM NEW.assigned_staff_id THEN RETURN NEW; END IF;
  IF NOT kayad__garage_assignable(NEW.assigned_staff_id, NEW.provider_id, NEW.kind) THEN
    PERFORM kayad__garage_fail('GARAGE_INVALID_ASSIGNEE', 'that member cannot be assigned this job');
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.kayad_garage_assignee_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_garage_job_cards_assignee_guard ON garage_job_cards;
CREATE TRIGGER trg_garage_job_cards_assignee_guard BEFORE INSERT OR UPDATE OF assigned_staff_id ON garage_job_cards
  FOR EACH ROW EXECUTE FUNCTION public.kayad_garage_assignee_guard();

NOTIFY pgrst, 'reload schema';
