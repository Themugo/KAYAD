# 13 — Security and tenant isolation

| Test | Result |
|---|---|
| Anonymous cannot register a business | PASS (journey 44 B6) |
| Invalid / third / missing business type rejected server-side | PASS (B4, B5) |
| A business cannot flip model by re-applying | PASS (B8) — **this was a real defect found and fixed** |
| DB refuses non-canonical value and model change | PASS (A10, B9) |
| Inspection business cannot declare garage services; garage cannot declare inspection | PASS (C1–C4) |
| One business cannot declare capabilities on another | PASS (C5) |
| Owner cannot self-verify capabilities | PASS (C6) |
| Public items expose no private fields | PASS (unit) |
Not re-tested this round (pre-existing coverage only): inspector/mechanic cross-assignment access, invitation reuse, account-switch leakage, suspended-business operations. Do not read this as a full tenant-isolation certification.
