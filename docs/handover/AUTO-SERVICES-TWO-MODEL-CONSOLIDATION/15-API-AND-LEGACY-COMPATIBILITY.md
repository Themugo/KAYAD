# 15 — API and legacy compatibility

| Item | Decision |
|---|---|
| `POST /api/v1/phase22/providers/register` | Canonical endpoint. Now validates `businessType` (required; 2 models; legacy mapped; else 400). Re-apply with another model → 409 |
| `providerService.createProvider` | Unrouted; same validation added for safety |
| `individual_inspector` / `individual_mechanic` | Accepted as input only, mapped; never stored |
| `providerType=individual_*` URLs | Mapped to the two models in the modal |
| `intent=provider|professional` | Opens chooser |
| `/api/inspector-applications/*` (legacy inspector application flow) | **Not changed or audited here**: still exists as a separate admin-reviewed inspector application. Needs a decision whether it is retired or kept as the "staff credential" route (doc 16) |
| `ProviderApplicationModal` / roles validators | Updated; scripts `validate-*` updated |
