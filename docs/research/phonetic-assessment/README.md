# Phonetic research archive

**Closed; NO-GO for product integration.** Start with the [consolidated closure](../PHONETIC-ASSESSMENT-CLOSURE.md). This is an engineering archive, not an application feature or a mandate to continue the research.

The independent-review candidate is in `.worktrees/eng-v3-03c-research-closure`, branch `feature/eng-v3-03c-research-closure`, based on remote main `bf8638bb148b0839cf767e67ea5ad23afbcbcb27`. No changes are staged or committed. The original research worktrees remain separate and preserved.

## Repository deliverable

| Material | Location | Preservation policy |
|---|---|---|
| 03C-01 prototype, CLI/browser instrument, original seven tests, package lock and model manifest | `scripts/phonetic-assessment/` | Exact source copies; isolated optional package |
| 03C-02 two-arm instrument, original 43 tests, package lock, reference/mapping and model manifests | `scripts/phonetic-contrast/` | Exact source copies; isolated optional package |
| Original methodology and architecture | `docs/architecture/PHONETIC-ASSESSMENT.md`, `PHONETIC-CONTRAST-ASSESSMENT.md` | Unmodified historical documents |
| Frozen policy/protocol, including thresholds and integrity records | `protocols/` | Exact copies; do not regenerate or amend |
| Closure, prerequisites, reproduction, attribution and verification | This directory and `../PHONETIC-ASSESSMENT-CLOSURE.md` | New archival interpretation, distinct from frozen results |
| Source and review-candidate inventories | `source-inventory.json`, `candidate-inventory.json` | Sizes/SHA-256; original source paths retained |
| Compact provenance | `reproducibility.json` | Source/review/evidence hashes and pinned context, not raw results |
| Archive-only verification helpers | `scripts/research-archive/` | No runtime dependency or production import |

`source-inventory.json` binds 76 copied files (445,785 bytes). It includes both historical architecture documents, the two protocols and the Apache licence text. The 03C-01 frozen core and all 31 code files covered by the 03C-02 freeze match their original digests. `.gitattributes` disables text normalization for the copied research source/documents/protocols so a later Git operation cannot silently change the frozen bytes.

Original handoffs, reviews and evidence folders remain **local-only**, even though they are source material for the closure. Some links in the historical documents therefore resolve only in the original worktrees. Their absence from a fresh clone is deliberate; use the compact metadata and this guide to locate the private preservation set. Historical reproduction instructions include download/evaluation commands and superseded claims. They are retained as records, not commands to run under this closure.

## Local preservation set

Paths below are relative to each original worktree. Keep the directories in place; do not delete, move, overwrite or force-add them. The compact `.local/research-closure/preservation-before.json` and `preservation-after.json` in the **archive** identify each root, counts, sizes, Git state and the SHA-256 of a compressed per-file inventory. The `.json.gz` companions list every original file's path, size and SHA-256. They include dependencies, artifacts and earlier unsuccessful attempts, not just the final result.

| Original root | Local material |
|---|---|
| `../eng-v3-03c-01` | `.local/phonetic-assessment/model/` (Sonari model, vocabulary, provenance), `.local/phonetic-assessment/browsers/`, `.local/npm-cache/`, `scripts/phonetic-assessment/node_modules/`, root/v1 dependencies and build outputs |
| `../eng-v3-03c-01` | `docs/evidence/eng-v3-03c-01/` (corpus, original results/logs, browser evidence, Opus analyses/posteriors), original `docs/handoffs/` and `docs/reviews/` |
| `../eng-v3-03c-02` | `.local/phonetic-contrast/models/` (both arms and retained source records), `downloads/`, `data/`, `cache/`, `scores/`, `logs/`, `fbank-reference/`, `pyref/`, `pyref-wheels/`, `npm-cache/` under `.local/phonetic-contrast/` |
| `../eng-v3-03c-02` | `docs/evidence/eng-v3-03c-02/` (manifests, freeze, development/held-out results, resource logs and Astra checks), original `docs/handoffs/` and `docs/reviews/`, installed packages/build outputs |

The inventory covers 12,965 original 03C-01 files (2,495,265,790 bytes) and 214,863 original 03C-02 files (13,909,804,098 bytes). It describes a local preservation set, not a newly made backup or externally notarized archive. Symlinks are recorded by link target and are not followed. No browser or personal storage was opened; no microphone was used.

The archive's own `.local/research-closure/` retains check logs, detailed build/live receipts, copied test-fixture receipts and the candidate envelope. Its `.local/phonetic-contrast/` holds only local copies needed by tests. Local production Moonshine assets used for assembly were copied from the already installed 03B assets and verified against their existing manifest; no research model was copied into the candidate or production outputs.

## Focused independent review

Review the closure and mandatory gate first, then `candidate-inventory.json` for the exact candidate paths/bytes/hashes. The inventory lists itself as the sole self-hash exception; `.local/research-closure/candidate-envelope.json` binds the inventory's own bytes. Run the archive integrity check and original unit tests as described in [REPRODUCTION.md](REPRODUCTION.md), examine [VERIFICATION.md](VERIFICATION.md), and check the [licensing scope](ATTRIBUTION.md). All local-only source records are available in the preserved worktrees for read-only inspection.

Do not execute acoustic evaluation, model/data setup, fitting, freezing or historical browser benchmarks to review this archive. Do not stage, commit, push, merge or deploy until approval. The completed candidate preserves public v3, Moonshine, learner data and the 03B rollback policy. C15 remains unresolved.
