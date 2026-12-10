# Reproducing the archival checks

These checks reproduce archive integrity, original unit tests and application build isolation. They do not repeat acoustic evaluation or validate a new model. Run in the archival worktree, never in either preserved original. Node 24.18.0 and Windows PowerShell were used; the frozen research guides record their historical runtime versions and commands.

## Source verification without artifacts

```powershell
node scripts/research-archive/verify-archive.mjs
node --test scripts/phonetic-assessment/core.test.mjs
```

The first command is designed for this unstaged review candidate. It checks the source inventory, frozen core/31-code-file hashes, empty index, allowed changed/untracked paths and production isolation against the base commit. It needs Git and Node, no model/runtime package. Its candidate-state check is not a generic post-merge policy.

The seven 03C-01 core tests use synthetic arrays and require no model, audio, browser or installed research dependency.

## Full original 03C-02 unit suite: local prerequisites

The frozen 43-test suite imports model vocabularies from fixed local paths. A source-only clone lacks those files. The filterbank reference comparison also needs its stored WAVs and reference matrices; absent reference fixtures can cause a skip, which is not a full reproduction. Do not patch the tests or download anything to make this archive look self-contained.

With the preserved original 03C-02 worktree available:

```powershell
node scripts/research-archive/prepare-local-tests.mjs
Push-Location scripts/phonetic-contrast
node --test
Pop-Location
```

The preparation helper copies 13 existing local files into the archive's ignored `.local/phonetic-contrast/`: Arm A's `vocab.json`, Arm B's `tokens.txt`, `fbank-reference/inputs.txt`, the five listed WAVs and five reference matrices. Vocabulary digests are checked against the model lock; every copied artifact is hashed in a local receipt. It does not copy weights or downloaded Python source, install a runtime, use a microphone or run inference. An alternative preserved root may be supplied as its only argument, with the same relative layout. It refuses differing destination files.

This closure obtained **7/7 and 43/43 passing tests, zero skips**. No `npm ci` in either research package is needed for these unit tests. Those separate locks remain available for historical reproduction of the original tools, not as root application dependencies.

## Application/release reproduction

The archive was created from verified remote main using a checkout with `core.autocrlf=false`. The eight release-sensitive text inputs match their committed Git blob bytes; their LF content must remain canonical. Research files were then copied byte-for-byte and protected with `-text` attributes. Do not normalize the frozen research files or repair the old worktrees.

The existing local npm cache was copied into this worktree. The commands used were:

```powershell
npm ci --offline --cache .local/npm-cache --no-audit --no-fund
npm ci --prefix v1 --offline --cache .local/npm-cache --no-audit --no-fund
npm run build
npm run build:v1
npm run build:v3
node scripts/research-archive/verify-artifacts.mjs
```

These are the unchanged approved application build scripts. `verify-artifacts` reads built files, the existing 33-file lock and canonical source blobs. Missing local cache/packages should be reported as a prerequisite, not worked around by changing lockfiles. On this Windows host, esbuild needed permitted local child-process execution.

For assembly, the five already installed Moonshine files from `../eng-v3-03b/.local/models/moonshine-tiny-q8-a6da1241cd30/` were copied into the same ignored relative directory here and checked against the unchanged product asset manifest. The existing assembler supplies the licence notice. No model was downloaded. With those prerequisites present:

```powershell
npm run assemble
npm run check:products
npm run check:site
node scripts/research-archive/verify-artifacts.mjs
```

Assembly writes local `site-dist/`; it does not deploy. The product gate checks that output contains only declared products/assets, including v3 and its pinned Moonshine files. The archive helper additionally scans output paths and text bundles for research markers. Neither command asserts the current live deployment state. The separate read-only live receipt is described in [VERIFICATION.md](VERIFICATION.md).

## Preservation and exact candidate inventory

`preserve-local.mjs before|after` hashes all files in the two original worktrees into local-only compressed inventories and compares them. It refuses existing receipt names, so do not rerun it over the retained receipts. Read the existing before/after pair for review. The original worktrees are read-only inputs; no cleanup, move, archive rewrite or cache deletion is part of the procedure.

`inventory-candidate.mjs` creates the exact review manifest after all candidate edits. Once present, run it with `--check`; this compares every candidate path, size and SHA-256 and verifies the local envelope that binds the manifest itself. No staging is involved. Keep this manifest stable during review; any later authorized amendment needs a separately preserved review snapshot.

## Reproducing historical numbers without inventing a new experiment

Full historical reproduction needs more than Git: the two local model files and vocabularies; pinned source/licence records; actual dataset archive/audio bytes; the original selection manifests and ratings; caches/score rows; frozen limits; runtime packages; and original result/log folders. Their locations are in the [preservation guide](README.md). Model revisions and file digests are in the frozen `model-lock.json` files; dataset revisions/splits and code hashes are in the protocol and local evidence inventories.

Prefer read-only recomputation from saved rows/posteriors when separately reviewing numerical results. The original Opus/Astra scripts and their run records remain in local evidence folders. Astra's existing recomputation is the source of the closure's verified numerical corrections; it is not rerun here. The 03C-01 boundary script depends on its original starting snapshot and fixed historical deployment URLs; the archive-specific helpers avoid pretending those assumptions apply to a fresh checkout.

The historical setup/generator/fitting/freeze/evaluation instructions remain unchanged for engineering understanding. **Do not run them under this closure.** Existing held-out evaluator guards intentionally refuse replacement results. Do not delete the guard/result, change the instrument, create a new "held-out" run on spent data, or move original artifacts to bypass it. Any separately authorized forensic reconstruction must use an additional scratch copy, preserve inputs/results and be labelled diagnostic reproduction, never new confirmatory evidence. SAPI-generated audio can differ across voice installations; preserve the actual original bytes rather than claiming regeneration is identical.
