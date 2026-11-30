# 16 — Remaining gaps and dependencies

| # | Gap | Severity | Next action |
|---|---|---|---|
| 1 | Hosted DB lacks org/branch/staff-role migrations and 40 tables/31 functions (R14 doc 08); new migration depends on `inspection_providers` only but the model lock is meaningless without the rest | High | Ordered, rehearsed migration (R14 doc 09), owner approval |
| 2 | Garage roles `service_adviser`, `recovery_operator`, `workshop_manager` not implemented | Medium | Owner decision; migration + permission tests |
| 3 | Garage/roadside request, job card, estimate, dispatch workflows not implemented | Info/Medium | Product decision; not claimed live |
| 4 | Legacy `/api/inspector-applications` flow not reconciled with the two-model design | Medium | Decide retire vs keep; audit |
| 5 | Provider/portal screens, notifications, full tenant-isolation matrix not browser/E2E re-certified | Medium | Next round |
| 6 | Frontend model filter UI in discovery | Low | Add |
| 7 | Rehearsal on a restored hosted copy | High | Owner provides copy |
| 8 | The "supplied screenshot" was not available | Info | Re-send if a visual comparison is wanted |
