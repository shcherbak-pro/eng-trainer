# Archive verification record

10 December 2026, Europe/Kyiv. Candidate branch: `feature/eng-v3-03c-research-closure`. Base: `bf8638bb148b0839cf767e67ea5ad23afbcbcb27`, verified against remote `main` by `git ls-remote` and GitHub's branch API. The separate main checkout was not reset or changed.

All commands below operated in the new archival worktree. The original research worktrees were read-only inputs. No acoustic evaluation, inference campaign, model selection, tuning, training, model/dataset download, microphone use, staging, commit, push, merge or deployment was performed. Node 24.18.0 / npm 11.17.0 were used.

| Check | Result | Local receipt under `.local/research-closure/` |
|---|---|---|
| Original 03C-01 core unit suite | 7 passed, 0 failed, 0 skipped | `tests-03c-01.log` |
| Original 03C-02 unit suite | 43 passed, 0 failed, 0 skipped, including stored filterbank comparison | `tests-03c-02.log`, `test-inputs.json` |
| Copied historical source | 76 files, 445,785 bytes match original SHA-256 | Repository `source-inventory.json`; `archive-final.json` |
| Frozen instrument | 03C-01 core and all 31 frozen 03C-02 code files match | `archive-final.json` and archived protocols |
| Preserved acoustic models | Both distinct models, including both local A copies, match frozen byte counts/SHA-256 | `preserved-model-locks.json` |
| Root/v1 dependency preparation | Offline `npm ci` using existing copied local cache; no root lock change | Existing package locks; build logs |
| Required `npm run build` | Passed | `build-root.log` |
| `npm run build:v1`, `npm run build:v3` | Passed | `build-v1.log`, `build-v3.log` |
| Canonical text inputs and stable build lock | Eight source inputs equal Git blobs; all 33 release files exact | `artifacts-built-complete.json` |
| `npm run assemble` | Passed locally, using previously installed pinned Moonshine assets | `assemble.log`, `moonshine-reuse.json` |
| `npm run check:products`, `npm run check:site` | Passed; site has only declared product files/assets | `check-products.log`, `check-site.log` |
| Research exclusion | No research source references in production entry/config; no research paths/markers in built or assembled artifacts | `archive-final.json`, `artifacts-assembled.json` |
| Full original-worktree preservation | 227,828 files / 16,405,069,888 bytes unchanged; zero added, changed or missing files; original Git states unchanged | `preservation-before.json`, `preservation-after.json`, compressed companions and `preservation-confirmation.json` |
| Exact candidate, empty index | Candidate inventory and local envelope, verified with `--check` | Repository `candidate-inventory.json`, local `candidate-envelope.json` |

The two existing-file edits are `.gitattributes` (retain frozen bytes) and `.gitignore` (keep local evidence/handoffs/reviews out of Git). All other candidate paths are new research scripts/documents/metadata/notices. Production source, root dependency manifests/locks, product configuration, release lock and workflows have no diff from the base. Unit tests were not added to the production test/build commands.

## Investigated 03C-02 build-artifact discrepancy

Astra had found 23 of 33 exact release artifacts in the existing 03C-02 worktree. Read-only comparison confirms five mismatched text files and five absent v1 outputs. The original 03C-01 archived artifacts still match 33/33. The clean archive now independently reproduces 33/33 without editing the release lock or either original worktree.

| Old 03C-02 artifact | Finding |
|---|---|
| `favicon.svg` | 258 rather than 254 bytes; CRLF-to-LF normalization exactly explains difference |
| `fonts/FONTLOG-EngTrainerSans.txt` | 5,185 rather than 5,078 bytes; CRLF-to-LF equality |
| `fonts/OFL-EngTrainerSans.txt` | 4,579 rather than 4,486 bytes; CRLF-to-LF equality |
| `fonts/OFL-Literata.txt` | 4,482 rather than 4,389 bytes; CRLF-to-LF equality |
| `index.html` | 1,321 rather than 1,290 bytes; line-ending normalization plus trailing line whitespace explains difference; line-ending normalization alone does not |
| Five `v1/` lock entries | Absent: `assets/index-Bod3ovET.css`, `assets/index-C0A337ei.js`, `data/materials.json`, `favicon.svg`, `index.html` |

All eight old release-sensitive source inputs equal canonical committed bytes after CRLF normalization. The clean worktree's versions match the actual Git blobs without normalization. The evidence is consistent with Windows checkout/rendered HTML whitespace and a missing v1 build, rather than a research change to product logic or lost canonical release bytes. The earlier 03C-02 artifact set remains an imperfect build snapshot; it has not been silently repaired. Detailed path/hash comparisons are in `build-discrepancy.json`.

## Historical integrity, new local builds and live status are separate claims

1. **Preserved historical artifacts:** original 03C-01 33/33 lock match; original 03C-02 23/33 exact with the documented discrepancy. Preservation means retaining those bytes, including the discrepancy.
2. **New local reproduction:** archive `dist/` plus `v1/dist/` match all 33 stable lock paths, sizes and hashes. Fresh `dist-v3/` and assembled `site-dist/` pass the unchanged product gates. This is a local build, not evidence of a new deployment.
3. **Actual public observation:** at 10 December 2026, 10:06:06 Europe/Kyiv (08:06:06 UTC), remote main was the base commit; GitHub's latest Pages deployment `8331291241` reported success for that commit at 6 December, 21:24:41 Europe/Kyiv (19:24:41 UTC). [Deployment job](https://github.com/shcherbak-pro/eng-trainer/actions/runs/47690772393/job/146213993311). All 33 public stable HTTP bodies matched the lock. The public v3 entry matched the fresh local entry: 2,407 bytes, SHA-256 `3c98c65c82f203a9f66489dc081391760acb031314b0365ff24f3624eb8404c3`. This observation did not download live model weights or verify every live v3 byte; it is not a full live-v3/model integrity claim. Receipt: `live-status.json`.

No learner database, model cache, backup/recovery flow or rollback setting was exercised or changed. Existing product gates validate their static boundaries in the assembled candidate. Public v3 and Moonshine remain as deployed. C15 remains unresolved.

## Review limits

Original inference results and detailed reviews are local-only, not duplicated in Git. The closure uses their retained independent checks and hashes, and does not claim an additional confirmatory evaluation. Freeze/single-run evidence remains a local record rather than an independent execution audit. Licence conclusions cover the enumerated source/text payload only. Native resource measurements do not certify browser compliance; R2–R5 remain unmeasured for both 03C-02 arms.

Local logs also preserve unsuccessful preliminary tooling attempts. In particular, `artifacts-built.json` is an incomplete initial receipt from a Git-output buffer limit; `artifacts-built-complete.json` records the successful full check after increasing the archive helper's buffer. Neither the frozen research instrument nor production build was changed to obtain that success.
