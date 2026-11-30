# 16 — Responsive UI Certification

**Scope:** local headless Chromium, API stubbed (doc 15). Not real devices.

## Matrix executed
Widths **320, 360, 390, 430, 768, 1024, 1280, 1440 px** × six scenarios = 48 combinations. Each combination makes 4 checks (role-specific content/controls correct; no horizontal overflow; every button/select/input/textarea at least 40 px high; no uncaught page errors) = 192, plus 2 further checks (dev-server start; keyboard tab-list navigation and visible focus at 390 px) = **194 PASS**.

| Scenario (view / role) | What the probe asserts |
|---|---|
| Organisation workspace / owner (garage) | tabs are exactly Service requests, Branches, Team, Report |
| Organisation workspace / mechanic | mechanic sees the restricted tab set ("My jobs" view), not owner tabs |
| Customer "My service requests" / opens a request | estimate total KES 9,473.33 shown, "Accept estimate" present, no internal notes text |
| Request-service form | labels Service, Short title, What do you need? present; no price field is offered to the customer |
| Professional portal | "More information needed" status, "Please add a scan" prompt, "Declared by you — not yet verified" wording; uploaded file not shown as verified |
| Admin professional verification queue | Review opens the applicant's qualification file (cert-123.pdf); every Reject button is disabled when the review opens (no reason entered yet) |

Screenshots are written by the script at 320, 768 and 1440 px to its output directory (not committed to the repo).

## Results
| Criterion | Result |
|---|---|
| No horizontal page overflow (documentElement scrollWidth − clientWidth ≤ 1) | PASS (48/48) |
| Controls ≥ 40 px high | PASS (48/48) |
| No uncaught page errors | PASS (48/48) |
| Role-specific content correct | PASS (48/48) |
| Keyboard tab-list navigation + visible focus (390 px) | PASS |

## Limits
* Colour contrast and dark theme: the generated dark-theme layer was regenerated (`scripts/generate-dark-theme.mjs`) and its theme tests pass (6/6); no automated contrast audit was run — **NOT RUN**.
* Screen readers, high-zoom, landscape phone rotations, slow-network behaviour: **NOT RUN**.
* Real devices: **NOT RUN**.
