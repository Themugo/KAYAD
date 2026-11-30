-- R16 (2/2): Garage service request -> estimate -> job card -> completion, on top of the EXISTING service_jobs /
-- service_job_events tables (created in 20260920220000, previously unused by any API). ADDITIVE and idempotent.
--
-- Every state transition is a SECURITY DEFINER function that takes the acting user id, recomputes that user's standing
-- from the database (kayad_org_context: owner / confirmed active member), row-locks the job and writes an event in the same
-- transaction. The API (service_role) is the only caller. There is no frontend-only status.
--
-- Job status machine (service_jobs.status):
--   requested -> garage_accepted | declined | clarification_requested | cancelled
--   clarification_requested -> requested (customer reply) | declined | cancelled
--   garage_accepted -> quoted (estimate sent) | cancelled
--   quoted -> accepted (customer accepts estimate) | garage_accepted (customer rejects / garage revises) | cancelled
--   accepted -> scheduled | in_progress (job card started) | cancelled (garage only)
--   in_progress -> completed
-- Payments are NOT part of this workflow: estimates are quotations, not payment requests.

ALTER TABLE public.service_jobs
  ADD COLUMN IF NOT EXISTS category_code TEXT,
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS symptoms TEXT,
  ADD COLUMN IF NOT EXISTS vehicle_description TEXT,
  ADD COLUMN IF NOT EXISTS decision_note TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES public.users(id),
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS accepted_estimate_id UUID;
ALTER TABLE public.service_jobs DROP CONSTRAINT IF EXISTS service_jobs_status_check;
ALTER TABLE public.service_jobs ADD CONSTRAINT service_jobs_status_check CHECK (status IN
  ('requested', 'quoted', 'accepted', 'scheduled', 'in_progress', 'completed', 'cancelled', 'disputed', 'refunded',
   'garage_accepted', 'declined', 'clarification_requested'));
CREATE INDEX IF NOT EXISTS idx_service_jobs_provider_status ON public.service_jobs (provider_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_service_jobs_requester ON public.service_jobs (requester_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.garage_estimates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES public.service_jobs(id) ON DELETE CASCADE,
  version INT NOT NULL CHECK (version >= 1),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'accepted', 'rejected', 'superseded', 'expired')),
  currency TEXT NOT NULL DEFAULT 'KES',
  subtotal NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  tax_bps INT NOT NULL DEFAULT 0 CHECK (tax_bps BETWEEN 0 AND 3000),     -- rate in basis points, set by the garage; no tax rule is assumed by the platform
  tax_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  total NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (total >= 0),
  notes TEXT CHECK (notes IS NULL OR char_length(notes) <= 2000),
  valid_until TIMESTAMPTZ,
  created_by UUID REFERENCES public.users(id),
  sent_at TIMESTAMPTZ, decided_at TIMESTAMPTZ, decision_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (job_id, version),
  CONSTRAINT garage_estimates_total_ck CHECK (total = subtotal + tax_amount)
);
-- one OPEN (draft or sent) estimate per job
CREATE UNIQUE INDEX IF NOT EXISTS uq_garage_estimates_one_open ON public.garage_estimates (job_id) WHERE status IN ('draft', 'sent');

CREATE TABLE IF NOT EXISTS public.garage_estimate_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  estimate_id UUID NOT NULL REFERENCES public.garage_estimates(id) ON DELETE CASCADE,
  position INT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('labour', 'part', 'material', 'other')),
  description TEXT NOT NULL CHECK (char_length(description) BETWEEN 2 AND 300),
  quantity NUMERIC(10, 2) NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(14, 2) NOT NULL CHECK (unit_price >= 0),
  line_total NUMERIC(14, 2) NOT NULL,
  CONSTRAINT garage_estimate_items_line_ck CHECK (line_total = round(quantity * unit_price, 2))   -- decimal arithmetic only, never floating point
);
CREATE INDEX IF NOT EXISTS idx_garage_estimate_items_estimate ON public.garage_estimate_items (estimate_id, position);

CREATE TABLE IF NOT EXISTS public.garage_job_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL UNIQUE REFERENCES public.service_jobs(id) ON DELETE CASCADE,
  provider_id UUID NOT NULL REFERENCES public.inspection_providers(id),
  kind TEXT NOT NULL DEFAULT 'repair' CHECK (kind IN ('repair', 'recovery')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'awaiting_parts', 'quality_check', 'completed', 'cancelled')),
  assigned_staff_id UUID REFERENCES public.inspection_staff(id),
  symptoms TEXT,
  work_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  parts_used JSONB NOT NULL DEFAULT '[]'::jsonb,
  checklist JSONB NOT NULL DEFAULT '[]'::jsonb,
  internal_notes TEXT CHECK (internal_notes IS NULL OR char_length(internal_notes) <= 4000),     -- NEVER returned to the customer
  completion_note TEXT,
  created_by UUID REFERENCES public.users(id),
  started_at TIMESTAMPTZ, completed_at TIMESTAMPTZ, completed_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_garage_job_cards_provider ON public.garage_job_cards (provider_id, status);
CREATE INDEX IF NOT EXISTS idx_garage_job_cards_assignee ON public.garage_job_cards (assigned_staff_id, status);

ALTER TABLE public.garage_estimates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.garage_estimate_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.garage_job_cards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.garage_estimates, public.garage_estimate_items, public.garage_job_cards FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.garage_estimates, public.garage_estimate_items, public.garage_job_cards TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.service_jobs, public.roadside_service_requests TO service_role;
GRANT SELECT, INSERT ON public.service_job_events TO service_role;

CREATE OR REPLACE FUNCTION public.kayad__garage_fail(p_code TEXT, p_msg TEXT) RETURNS VOID
LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION '%: %', p_code, p_msg USING ERRCODE = 'P0001'; END $$;

CREATE OR REPLACE FUNCTION public.kayad__garage_event(p_job UUID, p_type TEXT, p_actor UUID, p_visibility TEXT, p_payload JSONB DEFAULT '{}') RETURNS VOID
LANGUAGE sql AS $$
  INSERT INTO service_job_events (job_id, event_type, actor_id, payload) VALUES (p_job, p_type, p_actor, coalesce(p_payload, '{}'::jsonb) || jsonb_build_object('visibility', p_visibility))
$$;

-- May this person be assigned to a job card of this kind in this garage? (confirmed, active member with a fitting role)
CREATE OR REPLACE FUNCTION public.kayad__garage_assignable(p_staff UUID, p_provider UUID, p_kind TEXT) RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM inspection_staff s JOIN users u ON u.id = s.user_id
   WHERE s.id = p_staff AND s.provider_id = p_provider AND s.affiliation_status = 'confirmed' AND s.is_active
     AND u.status = 'approved' AND COALESCE(u.is_banned, false) = false
     AND ((p_kind = 'repair' AND s.access_role IN ('mechanic', 'technician')) OR (p_kind = 'recovery' AND s.access_role = 'recovery_operator')))
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Customer creates a service request (idempotent per provider + key)
-- ---------------------------------------------------------------------------------------------------------------------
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
  IF p_category = 'roadside_recovery' THEN
    INSERT INTO roadside_service_requests (requester_id, car_id, service_type, status, location) VALUES (p_user, p_car, 'roadside_recovery', 'requested', left(p_location, 500)) RETURNING id INTO rr;
  END IF;
  INSERT INTO service_jobs (provider_id, requester_id, car_id, roadside_request_id, status, idempotency_key, category_code, title, description, symptoms, vehicle_description)
  VALUES (p_provider, p_user, p_car, rr, 'requested', p_idem, p_category, left(btrim(p_title), 200), left(btrim(p_description), 4000), left(nullif(btrim(coalesce(p_symptoms, '')), ''), 2000), left(nullif(btrim(coalesce(p_vehicle_description, '')), ''), 300))
  RETURNING * INTO j;
  PERFORM kayad__garage_event(j.id, 'request_created', p_user, 'customer', jsonb_build_object('category', p_category));
  RETURN to_jsonb(j) || jsonb_build_object('replayed', false);
END $$;

-- ---------------------------------------------------------------------------------------------------------------------
-- Estimate: save draft (items validated, totals computed in decimal arithmetic by the database)
-- ---------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.kayad_garage_estimate_save(p_actor UUID, p_job UUID, p_items JSONB, p_tax_bps INT, p_notes TEXT, p_valid_until TIMESTAMPTZ) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE j service_jobs; prov inspection_providers; c RECORD; open_est garage_estimates; est_id UUID; ver INT; it JSONB; pos INT := 0;
        q NUMERIC; up NUMERIC; lt NUMERIC(14, 2); sub NUMERIC(14, 2) := 0; tax NUMERIC(14, 2); k TEXT; d TEXT; out_est garage_estimates; BEGIN
  SELECT * INTO j FROM service_jobs WHERE id = p_job FOR UPDATE;
  IF NOT FOUND THEN PERFORM kayad__garage_fail('GARAGE_NOT_FOUND', 'service request not found'); END IF;
  SELECT * INTO c FROM kayad_org_context(j.provider_id, p_actor) LIMIT 1;
  IF NOT FOUND THEN PERFORM kayad__garage_fail('GARAGE_NOT_FOUND', 'service request not found'); END IF;
  IF NOT (c.is_owner OR c.access_role IN ('garage_admin', 'service_adviser')) THEN PERFORM kayad__garage_fail('GARAGE_FORBIDDEN', 'your role cannot prepare estimates'); END IF;
  SELECT * INTO prov FROM inspection_providers WHERE id = j.provider_id;
  IF prov.lifecycle_stage <> 'ACTIVE' OR prov.verification_status <> 'verified' THEN PERFORM kayad__garage_fail('GARAGE_FORBIDDEN', 'this business is not currently active'); END IF;
  IF j.status NOT IN ('garage_accepted', 'quoted') THEN PERFORM kayad__garage_fail('GARAGE_INVALID_STATE', 'accept the request before preparing an estimate'); END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 OR jsonb_array_length(p_items) > 60 THEN PERFORM kayad__garage_fail('GARAGE_INVALID', 'an estimate needs between 1 and 60 line items'); END IF;
  IF p_tax_bps IS NULL OR p_tax_bps < 0 OR p_tax_bps > 3000 THEN PERFORM kayad__garage_fail('GARAGE_INVALID', 'tax rate must be between 0 and 30%'); END IF;
  SELECT * INTO open_est FROM garage_estimates WHERE job_id = p_job AND status IN ('draft', 'sent') FOR UPDATE;
  IF FOUND AND open_est.status = 'sent' THEN
    UPDATE garage_estimates SET status = 'superseded', updated_at = now() WHERE id = open_est.id;     -- revising a sent estimate withdraws it
    UPDATE service_jobs SET status = 'garage_accepted', quoted_amount = NULL, updated_at = now() WHERE id = p_job;
    PERFORM kayad__garage_event(p_job, 'estimate_withdrawn', p_actor, 'customer', jsonb_build_object('version', open_est.version));
    open_est := NULL;
  END IF;
  IF open_est.id IS NOT NULL THEN
    est_id := open_est.id; DELETE FROM garage_estimate_items WHERE estimate_id = est_id;
  ELSE
    SELECT coalesce(max(version), 0) + 1 INTO ver FROM garage_estimates WHERE job_id = p_job;
    INSERT INTO garage_estimates (job_id, version, status, created_by, tax_bps, notes, valid_until) VALUES (p_job, ver, 'draft', p_actor, p_tax_bps, left(p_notes, 2000), p_valid_until) RETURNING id INTO est_id;
  END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    pos := pos + 1;
    k := it->>'kind'; d := btrim(coalesce(it->>'description', ''));
    IF k IS NULL OR k NOT IN ('labour', 'part', 'material', 'other') THEN PERFORM kayad__garage_fail('GARAGE_INVALID', 'line ' || pos || ': kind must be labour, part, material or other'); END IF;
    IF char_length(d) < 2 OR char_length(d) > 300 THEN PERFORM kayad__garage_fail('GARAGE_INVALID', 'line ' || pos || ': description is required'); END IF;
    BEGIN q := (it->>'quantity')::numeric; up := (it->>'unitPrice')::numeric;
    EXCEPTION WHEN others THEN PERFORM kayad__garage_fail('GARAGE_INVALID', 'line ' || pos || ': quantity and unit price must be numbers'); END;
    IF q IS NULL OR q <= 0 OR q > 100000 OR up IS NULL OR up < 0 OR up > 100000000 OR q <> round(q, 2) OR up <> round(up, 2) THEN
      PERFORM kayad__garage_fail('GARAGE_INVALID', 'line ' || pos || ': quantity must be positive and prices non-negative, with at most 2 decimals');
    END IF;
    lt := round(q * up, 2); sub := sub + lt;
    INSERT INTO garage_estimate_items (estimate_id, position, kind, description, quantity, unit_price, line_total) VALUES (est_id, pos, k, d, q, up, lt);
  END LOOP;
  tax := round(sub * p_tax_bps / 10000.0, 2);
  UPDATE garage_estimates SET subtotal = sub, tax_bps = p_tax_bps, tax_amount = tax, total = sub + tax, notes = left(p_notes, 2000), valid_until = p_valid_until, updated_at = now()
   WHERE id = est_id RETURNING * INTO out_est;
  PERFORM kayad__garage_event(p_job, 'estimate_saved', p_actor, 'internal', jsonb_build_object('version', out_est.version, 'total', out_est.total));
  RETURN to_jsonb(out_est) || jsonb_build_object('items', (SELECT coalesce(jsonb_agg(to_jsonb(i) ORDER BY i.position), '[]'::jsonb) FROM garage_estimate_items i WHERE i.estimate_id = est_id));
END $$;

-- ---------------------------------------------------------------------------------------------------------------------
-- All other transitions
-- ---------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.kayad_garage_job_act(p_actor UUID, p_job UUID, p_action TEXT, p_payload JSONB DEFAULT '{}') RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE j service_jobs; prov inspection_providers; c RECORD; member BOOLEAN; cust BOOLEAN; mgr BOOLEAN; adv BOOLEAN; exec_ BOOLEAN;
        card garage_job_cards; est garage_estimates; note TEXT; msg TEXT; kind TEXT; assignee UUID; sched TIMESTAMPTZ; prev TEXT; x JSONB; bad INT; BEGIN
  SELECT * INTO j FROM service_jobs WHERE id = p_job FOR UPDATE;
  IF NOT FOUND THEN PERFORM kayad__garage_fail('GARAGE_NOT_FOUND', 'service request not found'); END IF;
  prev := j.status; cust := (j.requester_id = p_actor);
  SELECT * INTO prov FROM inspection_providers WHERE id = j.provider_id;
  SELECT * INTO c FROM kayad_org_context(j.provider_id, p_actor) LIMIT 1; member := FOUND;
  IF NOT cust AND NOT member THEN PERFORM kayad__garage_fail('GARAGE_NOT_FOUND', 'service request not found'); END IF;   -- identical to "no such job"
  mgr := member AND (c.is_owner OR c.access_role = 'garage_admin');
  adv := mgr OR (member AND c.access_role = 'service_adviser');
  note := nullif(btrim(coalesce(p_payload->>'note', '')), ''); msg := nullif(btrim(coalesce(p_payload->>'message', '')), '');
  IF note IS NOT NULL AND char_length(note) > 2000 THEN PERFORM kayad__garage_fail('GARAGE_INVALID', 'note is too long'); END IF;
  IF msg IS NOT NULL AND char_length(msg) > 2000 THEN PERFORM kayad__garage_fail('GARAGE_INVALID', 'message is too long'); END IF;

  -- ---------------- customer actions ----------------
  IF p_action IN ('cancel', 'clarify_reply', 'estimate_accept', 'estimate_reject') THEN
    IF NOT cust THEN PERFORM kayad__garage_fail('GARAGE_FORBIDDEN', 'only the customer can do this'); END IF;
    IF p_action = 'cancel' THEN
      IF j.status NOT IN ('requested', 'clarification_requested', 'garage_accepted', 'quoted') THEN PERFORM kayad__garage_fail('GARAGE_INVALID_STATE', 'this request can no longer be cancelled here'); END IF;
      UPDATE garage_estimates SET status = 'superseded', updated_at = now() WHERE job_id = p_job AND status IN ('draft', 'sent');
      UPDATE service_jobs SET status = 'cancelled', cancelled_at = now(), cancellation_reason = left(note, 500), updated_at = now() WHERE id = p_job RETURNING * INTO j;
      PERFORM kayad__garage_event(p_job, 'cancelled_by_customer', p_actor, 'customer', jsonb_build_object('note', note));
    ELSIF p_action = 'clarify_reply' THEN
      IF j.status <> 'clarification_requested' THEN PERFORM kayad__garage_fail('GARAGE_INVALID_STATE', 'no clarification was requested'); END IF;
      IF note IS NULL THEN PERFORM kayad__garage_fail('GARAGE_INVALID', 'write your reply'); END IF;
      UPDATE service_jobs SET status = 'requested', updated_at = now() WHERE id = p_job RETURNING * INTO j;
      PERFORM kayad__garage_event(p_job, 'clarification_provided', p_actor, 'customer', jsonb_build_object('note', note));
    ELSE
      IF j.status <> 'quoted' THEN PERFORM kayad__garage_fail('GARAGE_INVALID_STATE', 'there is no estimate awaiting your decision'); END IF;
      SELECT * INTO est FROM garage_estimates WHERE id = nullif(p_payload->>'estimateId', '')::uuid AND job_id = p_job AND status = 'sent' FOR UPDATE;
      IF NOT FOUND THEN PERFORM kayad__garage_fail('GARAGE_INVALID_STATE', 'that estimate is not open for a decision'); END IF;
      IF est.valid_until IS NOT NULL AND est.valid_until < now() THEN
        UPDATE garage_estimates SET status = 'expired', updated_at = now() WHERE id = est.id;
        UPDATE service_jobs SET status = 'garage_accepted', quoted_amount = NULL, updated_at = now() WHERE id = p_job;
        PERFORM kayad__garage_event(p_job, 'estimate_expired', p_actor, 'customer', jsonb_build_object('version', est.version));
        RETURN jsonb_build_object('ok', false, 'code', 'GARAGE_ESTIMATE_EXPIRED', 'message', 'This estimate has expired. Ask the garage for a new one.');
      END IF;
      IF p_action = 'estimate_accept' THEN
        UPDATE garage_estimates SET status = 'accepted', decided_at = now(), decision_note = left(note, 1000), updated_at = now() WHERE id = est.id;
        UPDATE service_jobs SET status = 'accepted', accepted_at = now(), accepted_estimate_id = est.id, quoted_amount = est.total, updated_at = now() WHERE id = p_job RETURNING * INTO j;
        PERFORM kayad__garage_event(p_job, 'estimate_accepted', p_actor, 'customer', jsonb_build_object('version', est.version, 'total', est.total));
      ELSE
        UPDATE garage_estimates SET status = 'rejected', decided_at = now(), decision_note = left(note, 1000), updated_at = now() WHERE id = est.id;
        UPDATE service_jobs SET status = 'garage_accepted', quoted_amount = NULL, updated_at = now() WHERE id = p_job RETURNING * INTO j;
        PERFORM kayad__garage_event(p_job, 'estimate_rejected', p_actor, 'customer', jsonb_build_object('version', est.version, 'note', note));
      END IF;
    END IF;
    RETURN jsonb_build_object('ok', true, 'job', to_jsonb(j), 'previousStatus', prev);
  END IF;

  -- ---------------- provider actions (the actor must be a CURRENT member; membership is recomputed above) ----------------
  IF NOT member THEN PERFORM kayad__garage_fail('GARAGE_NOT_FOUND', 'service request not found'); END IF;
  IF prov.business_type IS DISTINCT FROM 'garage_business' THEN PERFORM kayad__garage_fail('GARAGE_INVALID', 'not a garage'); END IF;
  IF prov.lifecycle_stage <> 'ACTIVE' OR prov.verification_status <> 'verified' THEN PERFORM kayad__garage_fail('GARAGE_FORBIDDEN', 'this business is not currently active'); END IF;
  SELECT * INTO card FROM garage_job_cards WHERE job_id = p_job FOR UPDATE;
  exec_ := mgr OR (member AND card.id IS NOT NULL AND card.assigned_staff_id IS NOT NULL AND card.assigned_staff_id = c.staff_id
                   AND ((card.kind = 'repair' AND c.access_role IN ('mechanic', 'technician')) OR (card.kind = 'recovery' AND c.access_role = 'recovery_operator')));

  -- a member who is neither an adviser/manager nor the assigned executor cannot see this job at all: uniform "not found"
  IF NOT (adv OR exec_) THEN PERFORM kayad__garage_fail('GARAGE_NOT_FOUND', 'service request not found'); END IF;

  IF p_action = 'review_accept' THEN
    IF NOT adv THEN PERFORM kayad__garage_fail('GARAGE_FORBIDDEN', 'your role cannot review customer requests'); END IF;
    IF j.status <> 'requested' THEN PERFORM kayad__garage_fail('GARAGE_INVALID_STATE', 'only a new request can be accepted'); END IF;
    UPDATE service_jobs SET status = 'garage_accepted', reviewed_by = p_actor, reviewed_at = now(), decision_note = note, updated_at = now() WHERE id = p_job RETURNING * INTO j;
    PERFORM kayad__garage_event(p_job, 'request_accepted', p_actor, 'customer', jsonb_build_object('note', note));
  ELSIF p_action = 'review_decline' THEN
    IF NOT adv THEN PERFORM kayad__garage_fail('GARAGE_FORBIDDEN', 'your role cannot review customer requests'); END IF;
    IF j.status NOT IN ('requested', 'clarification_requested') THEN PERFORM kayad__garage_fail('GARAGE_INVALID_STATE', 'this request can no longer be declined'); END IF;
    IF note IS NULL THEN PERFORM kayad__garage_fail('GARAGE_REASON_REQUIRED', 'give the customer a reason'); END IF;
    UPDATE service_jobs SET status = 'declined', reviewed_by = p_actor, reviewed_at = now(), decision_note = note, updated_at = now() WHERE id = p_job RETURNING * INTO j;
    PERFORM kayad__garage_event(p_job, 'request_declined', p_actor, 'customer', jsonb_build_object('note', note));
  ELSIF p_action = 'review_clarify' THEN
    IF NOT adv THEN PERFORM kayad__garage_fail('GARAGE_FORBIDDEN', 'your role cannot review customer requests'); END IF;
    IF j.status <> 'requested' THEN PERFORM kayad__garage_fail('GARAGE_INVALID_STATE', 'only a new request can need clarification'); END IF;
    IF note IS NULL THEN PERFORM kayad__garage_fail('GARAGE_REASON_REQUIRED', 'say what you need to know'); END IF;
    UPDATE service_jobs SET status = 'clarification_requested', reviewed_by = p_actor, reviewed_at = now(), decision_note = note, updated_at = now() WHERE id = p_job RETURNING * INTO j;
    PERFORM kayad__garage_event(p_job, 'clarification_requested', p_actor, 'customer', jsonb_build_object('note', note));
  ELSIF p_action = 'estimate_send' THEN
    IF NOT adv THEN PERFORM kayad__garage_fail('GARAGE_FORBIDDEN', 'your role cannot send estimates'); END IF;
    IF j.status <> 'garage_accepted' THEN PERFORM kayad__garage_fail('GARAGE_INVALID_STATE', 'accept the request before sending an estimate'); END IF;
    SELECT * INTO est FROM garage_estimates WHERE job_id = p_job AND status = 'draft' FOR UPDATE;
    IF NOT FOUND THEN PERFORM kayad__garage_fail('GARAGE_INVALID_STATE', 'prepare an estimate first'); END IF;
    IF est.total <= 0 THEN PERFORM kayad__garage_fail('GARAGE_INVALID', 'an estimate must have a total above zero'); END IF;
    UPDATE garage_estimates SET status = 'sent', sent_at = now(), updated_at = now() WHERE id = est.id;
    UPDATE service_jobs SET status = 'quoted', quoted_amount = est.total, updated_at = now() WHERE id = p_job RETURNING * INTO j;
    PERFORM kayad__garage_event(p_job, 'estimate_sent', p_actor, 'customer', jsonb_build_object('version', est.version, 'total', est.total));
  ELSIF p_action = 'jobcard_create' THEN
    IF NOT adv THEN PERFORM kayad__garage_fail('GARAGE_FORBIDDEN', 'your role cannot open job cards'); END IF;
    IF j.status <> 'accepted' OR j.accepted_estimate_id IS NULL THEN PERFORM kayad__garage_fail('GARAGE_INVALID_STATE', 'a job card can be opened only after the customer accepts an estimate'); END IF;
    IF card.id IS NOT NULL THEN PERFORM kayad__garage_fail('GARAGE_CONFLICT', 'this request already has a job card'); END IF;
    kind := CASE WHEN j.category_code = 'roadside_recovery' THEN 'recovery' ELSE 'repair' END;
    assignee := nullif(p_payload->>'assignedStaffId', '')::uuid;
    IF assignee IS NOT NULL AND NOT kayad__garage_assignable(assignee, j.provider_id, kind) THEN PERFORM kayad__garage_fail('GARAGE_INVALID_ASSIGNEE', 'that person cannot be assigned to this kind of job'); END IF;
    sched := nullif(p_payload->>'scheduledAt', '')::timestamptz;
    INSERT INTO garage_job_cards (job_id, provider_id, kind, assigned_staff_id, symptoms, created_by) VALUES (p_job, j.provider_id, kind, assignee, j.symptoms, p_actor) RETURNING * INTO card;
    IF sched IS NOT NULL THEN UPDATE service_jobs SET status = 'scheduled', scheduled_at = sched, updated_at = now() WHERE id = p_job RETURNING * INTO j; END IF;
    PERFORM kayad__garage_event(p_job, 'jobcard_opened', p_actor, 'customer', jsonb_build_object('kind', kind, 'scheduledAt', sched));
  ELSIF p_action = 'jobcard_assign' THEN
    IF NOT adv THEN PERFORM kayad__garage_fail('GARAGE_FORBIDDEN', 'your role cannot assign work'); END IF;
    IF card.id IS NULL OR card.status IN ('completed', 'cancelled') THEN PERFORM kayad__garage_fail('GARAGE_INVALID_STATE', 'there is no open job card to assign'); END IF;
    assignee := nullif(p_payload->>'assignedStaffId', '')::uuid;
    IF assignee IS NULL OR NOT kayad__garage_assignable(assignee, j.provider_id, card.kind) THEN PERFORM kayad__garage_fail('GARAGE_INVALID_ASSIGNEE', 'that person cannot be assigned to this kind of job'); END IF;
    UPDATE garage_job_cards SET assigned_staff_id = assignee, updated_at = now() WHERE id = card.id RETURNING * INTO card;
    PERFORM kayad__garage_event(p_job, 'jobcard_assigned', p_actor, 'internal', jsonb_build_object('staffId', assignee));
  ELSIF p_action = 'jobcard_start' THEN
    IF NOT exec_ THEN PERFORM kayad__garage_fail('GARAGE_FORBIDDEN', 'only the assigned person or a manager can start this job'); END IF;
    IF card.id IS NULL OR card.status <> 'open' OR j.status NOT IN ('accepted', 'scheduled') THEN PERFORM kayad__garage_fail('GARAGE_INVALID_STATE', 'this job cannot be started'); END IF;
    IF card.assigned_staff_id IS NULL THEN PERFORM kayad__garage_fail('GARAGE_INVALID_STATE', 'assign the job to a person first'); END IF;
    UPDATE garage_job_cards SET status = 'in_progress', started_at = now(), updated_at = now() WHERE id = card.id RETURNING * INTO card;
    UPDATE service_jobs SET status = 'in_progress', started_at = now(), updated_at = now() WHERE id = p_job RETURNING * INTO j;
    PERFORM kayad__garage_event(p_job, 'work_started', p_actor, 'customer', '{}'::jsonb);
  ELSIF p_action = 'jobcard_update' THEN
    IF NOT exec_ THEN PERFORM kayad__garage_fail('GARAGE_FORBIDDEN', 'only the assigned person or a manager can update this job'); END IF;
    IF card.id IS NULL OR card.status NOT IN ('in_progress', 'awaiting_parts', 'quality_check') THEN PERFORM kayad__garage_fail('GARAGE_INVALID_STATE', 'this job is not in progress'); END IF;
    FOREACH x IN ARRAY ARRAY[p_payload->'workItems', p_payload->'partsUsed', p_payload->'checklist'] LOOP
      IF x IS NOT NULL AND (jsonb_typeof(x) <> 'array' OR jsonb_array_length(x) > 100) THEN PERFORM kayad__garage_fail('GARAGE_INVALID', 'work items, parts and checklist must be lists of at most 100 entries'); END IF;
    END LOOP;
    IF p_payload ? 'status' AND (p_payload->>'status') NOT IN ('in_progress', 'awaiting_parts', 'quality_check') THEN PERFORM kayad__garage_fail('GARAGE_INVALID', 'invalid job status'); END IF;
    IF p_payload ? 'internalNotes' AND char_length(coalesce(p_payload->>'internalNotes', '')) > 4000 THEN PERFORM kayad__garage_fail('GARAGE_INVALID', 'internal notes are too long'); END IF;
    UPDATE garage_job_cards SET
      work_items = coalesce(p_payload->'workItems', work_items), parts_used = coalesce(p_payload->'partsUsed', parts_used), checklist = coalesce(p_payload->'checklist', checklist),
      internal_notes = CASE WHEN p_payload ? 'internalNotes' THEN nullif(btrim(p_payload->>'internalNotes'), '') ELSE internal_notes END,
      status = coalesce(p_payload->>'status', status), updated_at = now() WHERE id = card.id RETURNING * INTO card;
    PERFORM kayad__garage_event(p_job, 'jobcard_updated', p_actor, 'internal', jsonb_build_object('status', card.status));
    IF msg IS NOT NULL THEN PERFORM kayad__garage_event(p_job, 'progress_update', p_actor, 'customer', jsonb_build_object('message', msg)); END IF;
  ELSIF p_action = 'jobcard_complete' THEN
    IF NOT exec_ THEN PERFORM kayad__garage_fail('GARAGE_FORBIDDEN', 'only the assigned person or a manager can complete this job'); END IF;
    IF card.id IS NULL OR card.status NOT IN ('in_progress', 'quality_check') THEN PERFORM kayad__garage_fail('GARAGE_INVALID_STATE', 'this job is not in progress'); END IF;
    SELECT count(*) INTO bad FROM jsonb_array_elements(card.checklist) e WHERE coalesce((e->>'done')::boolean, false) = false;
    IF bad > 0 THEN PERFORM kayad__garage_fail('GARAGE_CHECKLIST_INCOMPLETE', bad || ' checklist item(s) are not done'); END IF;
    UPDATE garage_job_cards SET status = 'completed', completed_at = now(), completed_by = p_actor, completion_note = left(note, 2000), updated_at = now() WHERE id = card.id RETURNING * INTO card;
    UPDATE service_jobs SET status = 'completed', completed_at = now(), final_amount = quoted_amount, updated_at = now() WHERE id = p_job RETURNING * INTO j;
    PERFORM kayad__garage_event(p_job, 'work_completed', p_actor, 'customer', jsonb_build_object('note', note));
  ELSIF p_action = 'post_update' THEN
    IF NOT (adv OR exec_) THEN PERFORM kayad__garage_fail('GARAGE_FORBIDDEN', 'your role cannot message the customer about this job'); END IF;
    IF msg IS NULL THEN PERFORM kayad__garage_fail('GARAGE_INVALID', 'write the update'); END IF;
    IF j.status IN ('cancelled', 'declined', 'completed') THEN PERFORM kayad__garage_fail('GARAGE_INVALID_STATE', 'this request is closed'); END IF;
    PERFORM kayad__garage_event(p_job, 'progress_update', p_actor, 'customer', jsonb_build_object('message', msg));
  ELSIF p_action = 'cancel_by_garage' THEN
    IF NOT mgr THEN PERFORM kayad__garage_fail('GARAGE_FORBIDDEN', 'only the owner or an administrator can cancel accepted work'); END IF;
    IF j.status NOT IN ('garage_accepted', 'quoted', 'accepted', 'scheduled') THEN PERFORM kayad__garage_fail('GARAGE_INVALID_STATE', 'this request can no longer be cancelled'); END IF;
    IF note IS NULL THEN PERFORM kayad__garage_fail('GARAGE_REASON_REQUIRED', 'give the customer a reason'); END IF;
    UPDATE garage_estimates SET status = 'superseded', updated_at = now() WHERE job_id = p_job AND status IN ('draft', 'sent');
    UPDATE garage_job_cards SET status = 'cancelled', updated_at = now() WHERE job_id = p_job AND status NOT IN ('completed', 'cancelled');
    UPDATE service_jobs SET status = 'cancelled', cancelled_at = now(), cancellation_reason = left(note, 500), updated_at = now() WHERE id = p_job RETURNING * INTO j;
    PERFORM kayad__garage_event(p_job, 'cancelled_by_garage', p_actor, 'customer', jsonb_build_object('note', note));
  ELSE
    PERFORM kayad__garage_fail('GARAGE_INVALID', 'unknown action');
  END IF;
  RETURN jsonb_build_object('ok', true, 'job', to_jsonb(j), 'previousStatus', prev, 'cardId', card.id);
END $$;

REVOKE ALL ON FUNCTION public.kayad_garage_request_create(UUID, UUID, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT),
  public.kayad_garage_estimate_save(UUID, UUID, JSONB, INT, TEXT, TIMESTAMPTZ), public.kayad_garage_job_act(UUID, UUID, TEXT, JSONB),
  public.kayad__garage_fail(TEXT, TEXT), public.kayad__garage_event(UUID, TEXT, UUID, TEXT, JSONB), public.kayad__garage_assignable(UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayad_garage_request_create(UUID, UUID, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT),
  public.kayad_garage_estimate_save(UUID, UUID, JSONB, INT, TEXT, TIMESTAMPTZ), public.kayad_garage_job_act(UUID, UUID, TEXT, JSONB) TO service_role;

-- Rollback (forward-recovery preferred): DROP the three functions above; DROP TABLE garage_job_cards, garage_estimate_items, garage_estimates;
--   the added service_jobs columns and the widened status CHECK are harmless to leave in place.
NOTIFY pgrst, 'reload schema';
