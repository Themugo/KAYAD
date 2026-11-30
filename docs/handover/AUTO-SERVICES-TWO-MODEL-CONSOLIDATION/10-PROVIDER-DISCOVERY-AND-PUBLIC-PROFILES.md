# 10 — Provider discovery and public profiles

Eligibility (unchanged, server-side): status active, verified, lifecycle ACTIVE; client cannot widen it. Public items never include email, phone, user id, registration/tax numbers, documents or review notes (unit-tested for the new fields too). Added: `businessModel {code,label}` per item and `businessType` filter (canonical values only; anything else ignored). Pending/suspended providers do not appear (unit-tested). Not done: frontend filter UI by model; operating hours (field exists as `{}`); pagination/empty-state re-audit.
