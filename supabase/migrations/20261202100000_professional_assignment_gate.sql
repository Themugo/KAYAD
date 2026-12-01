-- R16B (owner decision 1): professional verification gates inspector and mechanic assignment, enforced in the database.
--   * Pending professionals may create profiles, submit credentials, receive invitations and JOIN a business with restricted access
--     (membership rows are unchanged), but cannot be assigned inspection or repair work and cannot execute it.
--   * Suspended, revoked, expired (status or expires_at in the past) and never-approved profiles block assignment AND execution.
--   * No legacy-role fallback: a legacy `ghost_checker` role alone no longer qualifies; it needs an approved professional profile.
--   * Managers/owners/advisers keep their business roles; recovery operators are not a verified profession and are unchanged.
-- Additive and idempotent (CREATE OR REPLACE of four functions + one new helper). No table, column or row is changed.
-- Rollback: restore the previous definitions of kayad_org_booking_assign / kayad_org_booking_access (20261020180000),
--           kayad__garage_assignable and kayad_garage_job_act (20261201110000); DROP FUNCTION kayad_professional_valid(uuid, text).
-- Do NOT apply to hosted until the hosted-copy rehearsal passes and the owner approves in writing (see docs).

CREATE OR REPLACE FUNCTION public.kayad_professional_valid(p_user UUID, p_profession TEXT) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM professional_profiles p
                  WHERE p.user_id = p_user AND p.profession = p_profession AND p.status = 'approved'
                    AND (p.expires_at IS NULL OR p.expires_at > now()))
$$;

CREATE OR REPLACE FUNCTION public.kayad__garage_assignable(p_staff UUID, p_provider UUID, p_kind TEXT) RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM inspection_staff s JOIN users u ON u.id = s.user_id
   WHERE s.id = p_staff AND s.provider_id = p_provider AND s.affiliation_status = 'confirmed' AND s.is_active
     AND u.status = 'approved' AND COALESCE(u.is_banned, false) = false
     AND ((p_kind = 'repair' AND s.access_role IN ('mechanic', 'technician') AND kayad_professional_valid(s.user_id, 'mechanic'))
          OR (p_kind = 'recovery' AND s.access_role = 'recovery_operator')))
$$;

CREATE OR REPLACE FUNCTION public.kayad_org_booking_assign(p_actor UUID, p_booking UUID, p_staff UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE bk inspection_bookings; acc JSONB; st inspection_staff; prov RECORD; urole TEXT; prev TEXT;
BEGIN
  SELECT * INTO bk FROM inspection_bookings WHERE id = p_booking FOR UPDATE;
  IF NOT FOUND THEN PERFORM kayad__org_fail('ORG_NOT_FOUND', 'booking not found'); END IF;
  acc := kayad_org_booking_access(p_booking, p_actor);
  IF acc IS NULL OR NOT (acc->>'can_manage')::boolean THEN PERFORM kayad__org_fail('ORG_NOT_FOUND', 'booking not found'); END IF;
  IF bk.status NOT IN ('booked', 'confirmed', 'inspector_assigned') THEN PERFORM kayad__org_fail('ORG_BOOKING_STATE', 'an inspector cannot be assigned at this stage'); END IF;
  SELECT * INTO st FROM inspection_staff WHERE id = p_staff FOR SHARE;
  IF NOT FOUND OR st.provider_id <> bk.provider_id THEN PERFORM kayad__org_fail('ORG_INVALID_INSPECTOR', 'that person is not a member of this organization'); END IF;
  SELECT lifecycle_stage, status, verification_status INTO prov FROM inspection_providers WHERE id = bk.provider_id FOR SHARE;
  IF prov.lifecycle_stage <> 'ACTIVE' OR prov.status <> 'active' OR prov.verification_status <> 'verified' THEN PERFORM kayad__org_fail('ORG_PROVIDER_NOT_ACTIVE', 'this business is not currently eligible to take jobs'); END IF;
  IF st.affiliation_status <> 'confirmed' OR NOT st.is_active THEN PERFORM kayad__org_fail('ORG_INVALID_INSPECTOR', 'inspector membership is not active'); END IF;
  IF st.access_role NOT IN ('inspector', 'technician') THEN PERFORM kayad__org_fail('ORG_INVALID_INSPECTOR', 'this member does not perform inspections'); END IF;
  IF NOT COALESCE(st.is_available, true) THEN PERFORM kayad__org_fail('ORG_INVALID_INSPECTOR', 'inspector is marked unavailable'); END IF;
  IF st.user_id IS NULL THEN PERFORM kayad__org_fail('ORG_INVALID_INSPECTOR', 'inspector has no linked user account'); END IF;
  SELECT role INTO urole FROM users WHERE id = st.user_id AND status = 'approved' AND COALESCE(is_banned, false) = false;
  IF urole IS NULL THEN PERFORM kayad__org_fail('ORG_INVALID_INSPECTOR', 'inspector account is not authorized to inspect'); END IF;
  -- R16B: assignment to inspection work requires an APPROVED, UNEXPIRED professional inspector profile (no legacy-role fallback).
  IF NOT kayad_professional_valid(st.user_id, 'inspector') THEN PERFORM kayad__org_fail('ORG_PROFESSIONAL_NOT_VERIFIED', 'this person does not hold an approved, current inspector profile'); END IF;
  IF st.branch_id IS NOT NULL AND (bk.branch_id IS DISTINCT FROM st.branch_id) THEN PERFORM kayad__org_fail('ORG_BRANCH_MISMATCH', 'this inspector belongs to a different branch than the booking'); END IF;
  IF st.branch_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM inspection_branches WHERE id = st.branch_id AND status = 'active') THEN PERFORM kayad__org_fail('ORG_BRANCH_NOT_FOUND', 'the inspector''s branch is not active'); END IF;
  prev := bk.status;
  UPDATE inspection_bookings SET assigned_staff_id = p_staff, status = 'inspector_assigned', status_changed_at = now(), updated_at = now() WHERE id = p_booking RETURNING * INTO bk;
  PERFORM kayad__org_audit('booking', p_booking, prev, 'inspector_assigned', p_actor, 'inspector assigned', p_booking, p_staff);
  RETURN to_jsonb(bk);
END $$;

CREATE OR REPLACE FUNCTION public.kayad_org_booking_access(p_booking UUID, p_user UUID) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE b RECORD; c RECORD; in_scope BOOLEAN; v BOOLEAN := false; m BOOLEAN := false; x BOOLEAN := false; r BOOLEAN := false;
BEGIN
  SELECT id, provider_id, branch_id, assigned_staff_id INTO b FROM inspection_bookings WHERE id = p_booking;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO c FROM kayad_org_context(b.provider_id, p_user) LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  in_scope := c.branch_id IS NULL OR b.branch_id IS NOT DISTINCT FROM c.branch_id;
  IF c.is_owner OR c.access_role IN ('org_admin', 'operations_manager') THEN v := true; m := true; x := true; r := true;
  ELSIF c.access_role = 'branch_manager' THEN IF in_scope THEN v := true; m := true; x := true; r := true; END IF;
  ELSIF c.access_role = 'report_reviewer' THEN IF in_scope THEN v := true; r := true; END IF;
  ELSIF c.access_role IN ('inspector', 'technician') THEN
    -- R16B: a member always sees their own assigned booking, but may EXECUTE it only while their inspector profile is approved and current.
    IF b.assigned_staff_id IS NOT NULL AND b.assigned_staff_id = c.staff_id THEN v := true; x := kayad_professional_valid(p_user, 'inspector'); END IF;
  END IF;   -- finance: no operational booking access
  IF NOT (v OR m OR x OR r) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('provider_id', b.provider_id, 'branch_id', b.branch_id, 'role', c.access_role,
                            'staff_id', c.staff_id, 'can_view', v, 'can_manage', m, 'can_execute', x, 'can_review', r);
END $$;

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
                   AND ((card.kind = 'repair' AND c.access_role IN ('mechanic', 'technician') AND kayad_professional_valid(p_actor, 'mechanic'))   -- R16B: suspended/revoked/expired/pending mechanics cannot execute
                        OR (card.kind = 'recovery' AND c.access_role = 'recovery_operator')));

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
-- The legacy admin-approved inspector application is itself a governance vetting. So that the people it approves are not stranded by the
-- stricter assignment rule, the approval records an APPROVED inspector professional profile (audited, linked to the application).
-- It never overrides governance: a suspended or revoked profile stays suspended/revoked. Only admin / superadmin may call it.
CREATE OR REPLACE FUNCTION public.kayad_professional_grant_from_application(p_admin UUID, p_user UUID, p_application UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE arole TEXT; pr professional_profiles; prev TEXT; BEGIN
  SELECT role INTO arole FROM users WHERE id = p_admin AND status = 'approved' AND COALESCE(is_banned, false) = false;
  IF arole IS NULL OR arole NOT IN ('admin', 'superadmin') THEN PERFORM kayad__prof_fail('PROF_FORBIDDEN', 'only platform governance can approve a professional'); END IF;
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = p_user) THEN PERFORM kayad__prof_fail('PROF_NOT_FOUND', 'user not found'); END IF;
  SELECT * INTO pr FROM professional_profiles WHERE user_id = p_user AND profession = 'inspector' FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO professional_profiles (user_id, profession, headline, status, submitted_at, decided_at, decided_by, decision_reason, legacy_application_id)
    VALUES (p_user, 'inspector', 'Inspector approved with application', 'approved', now(), now(), p_admin, 'approved together with the inspector application', p_application) RETURNING * INTO pr;
    INSERT INTO professional_events (profile_id, event_type, from_status, to_status, actor_id, reason) VALUES (pr.id, 'approve_with_application', NULL, 'approved', p_admin, 'inspector application approved');
    RETURN jsonb_build_object('granted', true, 'profileId', pr.id, 'created', true);
  END IF;
  IF pr.status IN ('suspended', 'revoked') THEN
    RETURN jsonb_build_object('granted', false, 'profileId', pr.id, 'reason', 'profile_' || pr.status);   -- governance already acted; an application approval never resurrects it
  END IF;
  IF pr.status = 'approved' AND (pr.expires_at IS NULL OR pr.expires_at > now()) THEN
    UPDATE professional_profiles SET legacy_application_id = COALESCE(legacy_application_id, p_application), updated_at = now() WHERE id = pr.id;
    RETURN jsonb_build_object('granted', true, 'profileId', pr.id, 'created', false);
  END IF;
  prev := pr.status;
  UPDATE professional_profiles SET status = 'approved', submitted_at = COALESCE(submitted_at, now()), decided_at = now(), decided_by = p_admin,
         decision_reason = 'approved together with the inspector application', expires_at = NULL, legacy_application_id = COALESCE(legacy_application_id, p_application), updated_at = now()
   WHERE id = pr.id RETURNING * INTO pr;
  INSERT INTO professional_events (profile_id, event_type, from_status, to_status, actor_id, reason) VALUES (pr.id, 'approve_with_application', prev, 'approved', p_admin, 'inspector application approved');
  RETURN jsonb_build_object('granted', true, 'profileId', pr.id, 'created', false);
END $$;

DO $$ DECLARE fn TEXT; BEGIN
  FOREACH fn IN ARRAY ARRAY['kayad_professional_valid(uuid,text)', 'kayad_professional_grant_from_application(uuid,uuid,uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', fn);
  END LOOP;
END $$;
NOTIFY pgrst, 'reload schema';
