# 00 — R16B Baseline Reconciliation (R17 Phase 0)

**Status: Git integration NOT VERIFIED from this environment. Archive/working-tree integrity VERIFIED.**

This workspace has **no `.git` directory** (it is an extracted copy of the R16B archive plus R17 changes). Therefore the following cannot be proven here and are *not claimed*: current branch, HEAD, `origin/main`, whether the R16 PR was merged, whether the R16B commit/PR exists, working-tree cleanliness.

## What was verified
| Item | Result |
|---|---|
| R16B archive | `KAYARD-KE-R16B-professional-gate-20261130.zip`, 5,611 files, 229,949,734 bytes, SHA-256 `16015b2e1bce28d0cac2e294a1b02970048bedb2b4bf0bc4acd2d7b5fb35da8f` (as delivered) |
| This tree = R16B + R17 | R16B migrations present unchanged (`20261201100000`, `20261201110000`, `20261202100000`); one new migration `20261203100000`. No R16B migration was edited. |
| Files changed after R16B | listed in `12-CHANGE-LEDGER.md` |
| Extraction over a working tree | **Not performed.** R17 was built in a separate copy. |

## What the owner must supply (Windows CMD, in the repo folder, one block)
```
git status -sb
git branch -vv
git log --oneline -8
git fetch origin
git log --oneline origin/main -8
gh pr list --state all --limit 8
```
Decision rule: if `origin/main` contains the R16 merge (`feat/r16-portals`) and the R16B branch/PR is merged or open with the R16B commit, the baseline is integrated and R17 can be applied on a **new branch** from up-to-date `main`. If not, stop: merge R16, then R16B, first. The R17 ZIP deliberately does not contain `.git`.

## Verdict
Baseline content: consistent. Baseline Git integration: **NOT VERIFIED** (missing evidence = the output of the commands above).
