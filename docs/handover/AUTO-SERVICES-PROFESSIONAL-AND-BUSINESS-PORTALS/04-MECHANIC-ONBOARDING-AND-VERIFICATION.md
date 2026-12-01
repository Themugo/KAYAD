# 04 — Mechanic Professional Onboarding and Verification

Before R16 there was **no** mechanic onboarding. Now a signed-in person can create a `mechanic` professional profile (same engine as inspectors, state machine in doc 03).

Flow (all verified by journey 49 V1–V16 against a real database):
1. `PUT /api/v1/professionals/me/mechanic` creates a draft (headline, bio, years, specialisations).
2. `POST …/qualifications` declares a qualification — stored as `declared`, shown to the person as "Declared by you — not yet verified".
3. `POST …/submit` → `submitted`; the profile is then **frozen** for edits (409).
4. Governance (`/api/admin/professional-verification`, admin/superadmin only): `start_review` → verify qualification(s) → `approve` (or `request_info` with a reason, which re-opens editing).
5. **Approval grants no business access**: no membership, no organisation, `users.role` unchanged (V13). To work in a garage the person must be invited (or request affiliation) and be **confirmed by the garage**; the garage role `mechanic` is a *membership* attribute.

Evidence handling: `document_ref` is a reference into the existing upload system (never a raw file). It is returned to **administrators only**; the person sees `hasDocument: true` (V6, V8). A document URL is never exposed to other tenants or customers.

Limits: one profile per person per profession (`UNIQUE(user_id, profession)`); ≤ 25 qualifications per profile; expiry is evaluated when read (`inspectorStanding`) — there is **no scheduled job** that flips `approved → expired` automatically (NOT IMPLEMENTED; governance can mark `expire`).

## R16B update (approved decision 1)
Mechanics are now gated like inspectors: only an approved, unexpired `mechanic` profile makes a member assignable to a garage job (`GARAGE_INVALID_ASSIGNEE`); an unassigned or blocked mechanic receives a uniform not-found. Suspended, revoked or expired standing blocks assignment at once because expiry is evaluated on every call. See doc 20.
