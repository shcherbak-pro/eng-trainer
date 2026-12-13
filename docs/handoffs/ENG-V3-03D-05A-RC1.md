# ENG-V3-03D-05A-RC1 · Audio privacy and lifecycle regression protection

**Ready for focused independent review.** Changes are unstaged on `feature/eng-v3-03d-05a-self-listening` in `.worktrees/eng-v3-03d-05a`. The baseline is `771ec41ba0bb105513939574a8b071042920facf`, tree `a200954ce9b927e619a9136e546c515d8972160e`. No commit, publication or deployment was made. Complete standard Linux CI is still required on the subsequently approved commit.

The two P3 findings concerned missing checks. RC1 changes the product guards, negative controls, regression tests and documentation. Learner behavior, production APIs, all six layout scopes, audio handling, model, storage, database and backup formats are unchanged. No new production defect was found.

## Preservation and candidate boundary

Before editing the candidate, I verified the branch, HEAD, tree, empty index, all 22 original files by byte count, SHA-256 and Git blob ID, all 348 recorded evidence hashes, and the evidence manifest itself. I made and read back a local archive of those 371 files plus Astra's review document and all 838 files in the independent review folder. All 1,210 entries matched. New records are confined to the `rc1/` subdirectory. The independent review files and original evidence were left in place.

- The [RC1 evidence directory](../evidence/eng-v3-03d-05a/rc1/) is ignored by Git. All local evidence names below are relative to it. The complete original snapshot is `reviewed.zip` with SHA-256 `2df1e9cdff30ff79c9d17abc1a68d691a4c2f67335a247181acacd6d04c09300`. See `preserved.json` and `preservation.json` for the before and after checks.
- The original [candidate inventory](../evidence/eng-v3-03d-05a/changed-files.json) has SHA-256 `4b472e36ebd9b28eb65c57c2a9fad4d60f6d49e66fabe0607b53b06686292e75`. Its [evidence manifest](../evidence/eng-v3-03d-05a/evidence-hashes.json) has SHA-256 `a599a48b99dbe7ac3b79f1c3effe8bdeb57e3165b61afb06af7149e8b3f81d90`.
- The final [23-file inventory](../evidence/eng-v3-03d-05a/rc1/changed-files.json) includes this handoff and records byte size, SHA-256 and Git blob ID for every path. The inventory check also verifies LF text with no BOM. The [candidate record](../evidence/eng-v3-03d-05a/rc1/candidate-inventory.json) separates the 16 modifications and seven new files relative to main from the eight paths changed since review. The other 2,416 tracked files match HEAD. The independent review remains a separate untracked file. Exclude it, all evidence and the local runners from publication.
- The only differences from the 22-file implementation are the three scripts and three test files listed below, [SELF-LISTENING.md](../architecture/SELF-LISTENING.md) and this new handoff. The [original handoff](ENG-V3-03D-05A.md) and the tracked browser probes are untouched. The final local manifest `evidence-hashes.json` covers the other files under `rc1/`.

## F1 · Privacy architecture

**Addressed.** [product-gates.mjs](../../scripts/product-gates.mjs) checks the compiled Pronunciation screen inside the existing `experimental-backup` gate. [product-gates.test.mjs](../../scripts/product-gates.test.mjs) applies the stricter source rule to the twelve capture, session, playback, timing and recognition files that handle or declare PCM. It checks that set against sample and handoff references. These tests run in `npm test`. The compiled gate runs under `npm run check:products` and the deliberate faults run under `npm run check:negative`. The existing workflow and nine-gate structure are unchanged.

| Astra's compiled fault | Original nine gates | RC1 finding in the Pronunciation file |
| --- | --- | --- |
| Download via an audio blob URL | Accepted | `createObjectURL` |
| Cross-tab message | Accepted | `BroadcastChannel` |
| Beacon upload | Accepted | `sendBeacon` |
| POST containing PCM | Accepted | `fetch` |
| Sample log | Accepted | `console` |

The [negative suite](../../scripts/check-negative.mjs) reuses the five fault bodies from Astra's `persistence.mjs`. It assembles each modified build into a fresh site. Exactly one matching diagnostic must come from the intended gate alone. The local replay also ran Astra's entire original table on disposable build and site copies before and after the rule. The clean control passed all nine gates. Each of the five previously accepted faults produced one matching finding, the other eight gates passed, and the six previously rejected faults still failed. The faulty functions were parsed as inert code. No audio was sent or downloaded. `privacy-before.json` and `privacy-after.json` include source provenance, fault bodies, both artifact hashes and the full gate results.

**What the rule covers.** The parser checks identifiers and literal property access in the stated files. It permits no use of these five interfaces in the PCM source modules. The built page also contains a model installer and Worker startup code. It may check object URL support and create one JavaScript bootstrap URL, with the local binding used to start a Worker and revoke that URL. The installer's single fetch fallback may be used once with the reviewed request options. Cache management, internal message ports, the prepared PCM transfer to the pinned Worker, reference speech, Web Audio, layout preferences and separate backup and recovery operations remain available. Unit cases exercise these exceptions and reject additional uses, changed payloads and POST options.

**Limits.** The gate checks syntax and local uses. It cannot prove where every value came from or where it ultimately goes. Dynamically constructed names, indirect helpers, another chunk, a different API or an unintended payload on an authorized channel can require runtime observation or review. A change to bundling, name shadowing or a legitimate new capability can require an explicit update to these rules. The source inventory and runtime checks are complementary. The compiled gate alone cannot establish the lifetime or identity of a particular buffer.

## F2 · Lifecycle regression protection

**Addressed.** The tracked v3 suite adds seven cases, counting both modes of the overlap probe. The tests adapt S5, S6 and C1 from Astra's `listening-probe.test.ts` and the speaking-lesson case from `overlap-probe.test.ts`. Both independent files remain byte-identical. The existing tests for a new lesson interrupting playback, denial while busy, stale callbacks and the cross-tab browser checks remain in place.

| Tracked file and behavior | Removed safeguard | Specific failure in the disposable copy |
| --- | --- | --- |
| [session.test.ts](../../src/features/pronunciation/session.test.ts) · S6 rejects the current request with `RecognitionCancelled` | Cancellation keeps completed audio | Session returned to ready with two seconds still retained |
| Same file · S5 checks unchanged storage and later observes an absent model | Installed-to-absent transition skips discard | The model was absent but two seconds remained |
| [selfListening.test.ts](../../src/features/pronunciation/selfListening.test.ts) · C1 verifies the exact private view and zeroing | Private `fill(0)` removed | Zero matching buffers cleared instead of one |
| Same file · a lesson is already speaking when direct playback or comparison begins | Initial lesson voice stop removed | Direct playback started while the lesson was still speaking |
| [PronunciationPractice.test.ts](../../src/features/pronunciation/PronunciationPractice.test.ts) · closing and reopening the active disclosure | Collapse skips stop | Source stop was called zero times |
| Same file · playback during recognition | Recognition phase removed from the permission guard | The lesson voice request returned true while recognition was active |

C1 observes a full 320,000-sample view at a nonzero offset in a larger allocation. The test overwrites and transfers the parent, checks bit patterns at playback, then observes exactly one 1,280,000-byte private buffer cleared at offset zero. The transferred input and rendered output remain intact. The existing session test also checks that discard and cancel leave both the capture and prepared recognizer input intact. These are application-level ownership claims. They imply no physical erasure guarantee.

The collapse test starts real controller playback against a fake Web Audio output, checks stop and close, reopens the disclosure and plays again. During recognition the lesson's button is disabled and the panel's actions are absent. The test observes the controller returned by the real page factory and calls its existing public methods directly. Ready-state playback works again. No production hook or new API was added.

**Mutation method.** `isolated.mjs` reads Astra's original 15 replacement definitions as syntax and edits a disposable source copy one fault at a time. It runs the same 12 tracked files under the repository's product runner and Vitest configuration. The unmodified control passed all 305 tests. All 15 mutations failed existing or newly tracked assertions, including the nine already covered. For each of the six newly covered faults the intended assertion alone failed and 304 tests passed. `replay-mutations.json` and the corresponding `replay-*.log` files record the changed source hashes, assertion names, messages, exit codes and configuration hashes.

The earlier `lifecycle-mutations.json` copy used a dependency junction. Vite denied access to an ONNX WASM file outside that test root. All those results were excluded. The corrected copy used the actual dependencies inside the disposable root. No permissions, timeout, worker, test configuration, assertion or product-selection workaround was used.

## Verification and provenance

The checks ran serially on Windows with Node 22.24.0, npm 10.9.9 and the locked dependencies. The product runner selected experimental v3. The original Vitest and Vite settings, workflow, package files, lazy navigation test and product runner match the baseline. All application tests outside the three identified files match the reviewed implementation. See [verification.json](../evidence/eng-v3-03d-05a/rc1/verification.json) for the command records and results, and `rc-*.log` and `after-*.log` for the underlying output.

| Check | Evidence |
| --- | --- |
| Focused v3 and gate tests | Fresh. 305 passed in 12 files and 44 gate tests passed. |
| Repository scripts | Fresh. All 159 passed using the exact Node test list from the package script. This count includes the 44 gate tests. |
| Complete v3 application | Fresh. 1,251 passed, 19 skipped under normal product selection. The unchanged lazy Pronunciation navigation case in `App.product.test.ts` passed in 1,774 ms. This was the only full RC1 v3 run. |
| Type checks | Fresh. Both projects reported zero errors and zero warnings. |
| Production checks | Fresh. Three builds, pinned model verification, production and test assembly and site checks passed. The five locked model files were reused locally after hash verification. Assembly checked those files and the licence. |
| Negative controls and gates | Fresh. All 117 earlier case names and outcomes preserved. Five additional cases passed for a total of 122. All nine gates, including namespace isolation, and the local promotion and rollback rehearsal passed. |
| Stable lock | Fresh. All 33 frozen paths, byte counts and hashes match in production and test assemblies. |
| Spoken targets | Fresh. 2,682 identities and revisions, 2,047 distinct canonical inputs, all ten Connected Speech lessons. Full revision digest on each side was `7e769773fe59ed976246bad8f27598491d65b5172983ac9553a0f26dcde22934`. |
| Stable application and v1 | Reused. Astra's full stable Windows run passed 356 of 356. The original v1 run passed 68 of 68. The changed v3 cases use the existing experimental-only suite selection. Stable and v1 source and selected application tests are unchanged. |

**Initial negative-suite failure.** The first run stopped after 71 controls. The generated-directory guard refused the temporary folder `recording-createObjectURL-site`, which contained capital letters. See `rc-check-negative.log`, `negative-mixed-case.mjs` and `initial-tested-code.json`. The only subsequent script change lowercased the API name in the working directory path. The generated-directory rules, five fault bodies, expected diagnostics, production inputs, other test files and build bytes stayed identical. The final run is `after-check-negative.log`. The gate tests, rehearsal and product gates also ran again.

**Production equivalence.** The original `preserved.json` snapshot and the `initial-tested-code.json` and `initial-release-inventory.json` records establish equivalence across the rebuild. `tested-code.json` and `release-inventory.json` identify the final 18 non-documentation candidate files, 224 unchanged non-test source and public files, and all 44 v3 build artifacts after the directory correction. The artifacts match the original browser-tested inventory by path, length and hash. The Pronunciation file is `PronunciationPage-4oG6UhLK.js`, 182,502 bytes, SHA-256 `92ee3801020b56b4e48d8f3d9039049c4a3ea96aedd33209f99e7d5218e0fb1d`. Both Worker and worklet bytes match. The original and prepared PCM contracts are unchanged.

**Reused browser evidence.** No browser campaign was repeated. `reused.json` identifies the preserved JSON inputs and suite logs by their digests. The original `verify-listen` runs covered 45 checks and ten attempts in each of Chromium and Firefox. Astra's runs covered 19 steps per engine and 49 observation windows each. Both used synthetic capture, a controlled local voice, real Web Audio and the actual pinned Worker. The results include all six contexts, transfer detachment, matching captured and playback bytes, byte-identical prepared Worker inputs, stop on cross-tab collapse, refresh after model removal and no recording or playback writes or requests.

The original `final-layout` runs checked 39 conditions per browser and 20 lesson and width combinations per browser. They preserve independent layout scopes, concealed written retries, keyboard focus, reload and reopening, and a new recording under closed panels. The original mixed-version checks and prior builds cover Connected Speech, UX-01 and ENG-V3-03B. RC1 freshly checked the archived inventories of 44, 44 and 39 files respectively and ran the new compiled interface check against their Pronunciation chunks. All three passed. See `prior-assemblies.json`.

The local evidence reader initially assumed every independent interruption case included a playback hash. `reuse-first.log` records the error. The corrected check requires playback hashes in all ten original attempts in each browser and eight of the ten independent attempts, including all six lesson contexts. The independent hidden-playback and back-navigation records provide lifecycle and Worker evidence only.

## Remaining limitations

- Neither Playwright browser restored the page from the back-forward cache. The tests cover page hiding, pagehide and navigation. A synthetic persisted event cannot establish actual cache restoration. No physical microphone, speaker or platform voice was tested.
- Another tab's model removal discards the recording when the current tab observes it on the existing refresh. An older tab rewriting its own layout scope can omit the new boolean. That can close the disclosure and stop active output. The recording, known settings, progress and unrelated scopes survive that toggle.
- Both original stable Windows failures remain under the original evidence root. They passed 355 and 352 of 356 respectively. The 42-test subset and Astra's later full stable pass are separate records. The initial v3 failure in `App.product.test.ts` and the original successful repeat also remain. The unchanged 200-poll lazy navigation wait still needs attention in Linux CI. Intermittent Windows timeouts remain unexplained.
- ENG-QA-01, C15, the UX-01 layout selector P3, the Connected Speech second-assignment and Disclosure alias bypass shapes and the minor Closing wording ambiguity remain open. The existing layout-isolation regression stays active. Historical HTTP 403 and bot protection limitations on pronunciation sources remain. The model cache-write failure and the strongly supported, unconfirmed Windows path-length hypothesis remain open. No OS setting changed.
- The original dependency audit findings were not addressed in this test and guard update. ENG-V3-03B rollback compatibility, both acoustic-research NO-GO verdicts and the Data Readiness Gate remain in force. The evidence contains no learner audio. Recording history, uploads, exports, simultaneous shadowing and automatic assessment remain out of scope.

**ENG-V3-03D-05A-RC1 — READY FOR FOCUSED INDEPENDENT REVIEW**
