-- OPTIONAL, OWNER-DECIDED data step. NOT a migration; never auto-applied. (R17 revision of the R16B script.)
--
-- PURPOSE  Since R16B an inspector can only be assigned with an APPROVED, current professional profile. Inspectors who were approved earlier through
--          the legacy application flow hold only the `ghost_checker` role and have NO profile. This script gives each such person a DRAFT profile
--          shell, linked to their legacy application, so their history is continuous and an administrator can review them in the normal queue.
-- IT NEVER   approves anyone; invents or copies qualifications; touches an existing profile of any status; creates users, memberships or
--            businesses; changes roles; deletes anything. After it runs, every listed person is STILL not assignable until an administrator
--            approves them through the normal verification flow (professional-verification queue).
-- SAFETY   Dry-run by default (ROLLBACK). Writes only with -v commit=yes AND -v confirm=I_HAVE_WRITTEN_OWNER_APPROVAL. Idempotent: a second run finds nothing to do.
--          Hosted had 0 ghost_checker users on 2026-11-30, so it is expected to be a no-op there; re-count on the restored copy first.
--
-- USAGE    psql -v admin_email=you@example.com -f r16b-optional-backfill-legacy-inspectors.sql                       (dry run: reports only)
--          psql -v admin_email=you@example.com -v commit=yes -v confirm=I_HAVE_WRITTEN_OWNER_APPROVAL -f ...        (write)
\if :{?commit}
\else
  \set commit no
\endif
\if :{?confirm}
\else
  \set confirm none
\endif
BEGIN;
SELECT id AS admin_id FROM users WHERE email = :'admin_email' AND role IN ('admin', 'superadmin') AND status = 'approved' \gset
\if :{?admin_id}
\else
  \echo ERROR: admin_email is not an approved admin; nothing was done.
  ROLLBACK;
  \quit
\endif

\echo === REPORT 1 — candidates: ghost_checker accounts with NO inspector profile (a DRAFT shell will be created)
SELECT u.id AS user_id, u.email, (SELECT a.id FROM inspector_applications a WHERE a.user_id = u.id AND a.status = 'approved' ORDER BY a.reviewed_at DESC NULLS LAST LIMIT 1) AS legacy_application_id,
       (SELECT count(*) FROM inspection_staff s WHERE s.user_id = u.id AND s.affiliation_status = 'confirmed' AND s.is_active) AS active_memberships
  FROM users u
 WHERE u.role = 'ghost_checker' AND u.status = 'approved' AND COALESCE(u.is_banned, false) = false
   AND NOT EXISTS (SELECT 1 FROM professional_profiles p WHERE p.user_id = u.id AND p.profession = 'inspector')
 ORDER BY u.created_at;

\echo === REPORT 2 — excluded ghost_checker accounts and why (nothing is done for these)
SELECT u.id AS user_id, u.email,
       CASE WHEN COALESCE(u.is_banned, false) THEN 'banned' WHEN u.status <> 'approved' THEN 'account not approved (' || u.status || ')'
            ELSE 'already has an inspector profile (' || p.status || ')' END AS reason
  FROM users u LEFT JOIN professional_profiles p ON p.user_id = u.id AND p.profession = 'inspector'
 WHERE u.role = 'ghost_checker' AND (COALESCE(u.is_banned, false) OR u.status <> 'approved' OR p.id IS NOT NULL)
 ORDER BY u.created_at;

WITH todo AS (
  SELECT u.id AS user_id, (SELECT a.id FROM inspector_applications a WHERE a.user_id = u.id AND a.status = 'approved' ORDER BY a.reviewed_at DESC NULLS LAST LIMIT 1) AS app_id
    FROM users u
   WHERE u.role = 'ghost_checker' AND u.status = 'approved' AND COALESCE(u.is_banned, false) = false
     AND NOT EXISTS (SELECT 1 FROM professional_profiles p WHERE p.user_id = u.id AND p.profession = 'inspector')
),
ins AS (
  INSERT INTO professional_profiles (user_id, profession, headline, status, legacy_application_id)
  SELECT t.user_id, 'inspector', 'Legacy inspector - re-verification required', 'draft', t.app_id FROM todo t
  ON CONFLICT (user_id, profession) DO NOTHING
  RETURNING id
)
INSERT INTO professional_events (profile_id, event_type, from_status, to_status, actor_id, reason)
SELECT id, 'backfill_legacy_inspector', NULL, 'draft', :'admin_id'::uuid, 'draft shell created from a legacy ghost_checker account; not approved; administrator review required' FROM ins;

\echo === REPORT 3 — mapping recorded by this run (also persisted as append-only professional_events)
SELECT p.user_id, p.id AS profile_id, p.status, p.legacy_application_id
  FROM professional_events e JOIN professional_profiles p ON p.id = e.profile_id
 WHERE e.event_type = 'backfill_legacy_inspector' AND e.created_at >= now() - interval '5 minutes' ORDER BY e.created_at;

SELECT (:'commit' = 'yes' AND :'confirm' = 'I_HAVE_WRITTEN_OWNER_APPROVAL') AS do_commit \gset
\if :do_commit
  \echo COMMIT (explicit approval confirmed)
  COMMIT;
\else
  \echo DRY RUN: rolled back. To write, pass -v commit=yes -v confirm=I_HAVE_WRITTEN_OWNER_APPROVAL
  ROLLBACK;
\endif
