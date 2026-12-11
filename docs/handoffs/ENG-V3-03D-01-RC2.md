# ENG-V3-03D-01-RC2 recording context invalidation

**F1 disposition.** The page now keeps the canonical target, the actual word/phrase policy and the effective timing-scope token for each recording. The existing session generation owns that attempt’s asynchronous work. F2–F4 retain their independent CLOSED dispositions. [RC1 re-review](../reviews/ENG-V3-03D-01-RC1-ASTRA.md) · [Architecture](../architecture/SPEECH-TIMING.md)

## Reproduction and correction

On the reviewed RC1 source, two of Astra’s 13 mounted diagnostics failed. Recording NFC `Résumé.` as a word, then replacing it with the NFD spelling under the same ID, put the completed word result under a phrase label. Recording twice against NFD, switching to NFC and returning to NFD restored the old comparison without another recording. A separate Chromium run using the real pinned Worker showed the stale word duration of 7.44 s and restored the previous comparison. On RC2, the same independent diagnostic observed `outcome: none` immediately after both transitions. Both failing exit records and the original review evidence are retained. [Failing mounted tests](../evidence/eng-v3-03d-01/rc2/before-independent.log) · [Failing browser observation](../evidence/eng-v3-03d-01/rc2/before-policy-scope-browser.json) · [Corrected browser observation](../evidence/eng-v3-03d-01/rc2/final-policy-scope-browser.json)

The production correction is confined to `PronunciationPage.svelte`. The page snapshots three fields immediately before its single call to `session.record({ oneWord })`. Its reactive invalidation compares the canonical target (or the selected Phonetic word), the boolean actually supplied to Record, and the timing-scope symbol or null. That symbol already denotes eligibility and the current timed target. Field equality preserves a live attempt across equivalent catalog replacements. The snapshot survives completion or cancellation because an eligible comparison can still exist while the session is ready.

A changed field calls the existing synchronous `resetExercise()` path during the catalog update. That path cancels the session, clears its outcome and last eligible summary, and stops reference playback. For an in-flight attempt, cancellation advances the session’s existing generation, aborts pending acquisition and cancels the recognition run. A microphone grant that arrives later is released. A late completion cannot publish into the current generation. The browser fixture replaces the catalog, flushes the mounted component and reads the DOM in the same browser task.

The existing tokenizer still assigns different preparation policies to the two spellings in this fixture. Their canonical revision stays equal. The correction uses the actual selected policy for any target. Spoken-target normalization, recording preparation, capture, recognition, timing calculations and storage behavior retain the RC1 implementations.

## Regression evidence

| Context or phase | Check |
| --- | --- |
| Completed isolated word, same-ID policy change | The NFC word has a transcript and no timing panel. Switching to NFD immediately clears its transcript and duration. Both directions retain the existing word and phrase labels. |
| Completed comparison and revisit | Two eligible phrase attempts produce a comparison. Switching to NFC and back to NFD clears it. The next eligible recording starts with an empty comparison history. |
| Pending permission and active capture | A policy change returns the session to ready. A late-granted stream ends all tracks. A stream already recording releases its tracks when the policy changes. |
| After Stop and during a newer request | A controlled Worker reply for the old generation is delivered while the newer request is recognizing. The new request stays pending and later accepts its own distinct transcript. |
| Timing scope alone | A multiword target with equal ID, kind, canonical text and phrase policy moves between a phrase group and a word list. The page clears the result and comparison when its timing eligibility changes. |
| Policy alone | In a word list, the NFC/NFD switch changes the recording policy while the timing scope stays null. The mounted test requires cancellation and outcome clearing. |
| Unchanged effective context | Fresh catalog objects with equal fields leave the session alone. A partly recomposed spelling with the same target, phrase policy and timed scope keeps the microphone live and the recording completes. |
| Original F1 scenarios | Completed-result revision, revision with permission pending, and revision with recognition pending still pass. Equal text moved to a different ID clears immediately. |

[Focused tests](../evidence/eng-v3-03d-01/rc2/final-focused.log) · [Independent fixtures](../evidence/eng-v3-03d-01/rc2/final-independent.log) · [Chromium acceptance](../evidence/eng-v3-03d-01/rc2/final-chromium.json) · [Firefox acceptance](../evidence/eng-v3-03d-01/rc2/final-firefox.json)

## Verification matrix

Local verification uses the existing Node 22.24.0 toolchain and lockfile-installed dependencies in the isolated worktree. The root and v1 lockfiles match RC1, so this run reuses the dependencies installed from them with `npm ci --offline`. [Installation record](ENG-V3-03D-01.md#verification-environment) · [Verification input hashes](../evidence/eng-v3-03d-01/rc2/verification-inputs.json)

Product selection, assertions, worker configuration and budgets follow the repository settings. The full Windows suites are run once for this candidate. Each invocation has a separate log and exit record.

| Check | RC2 result |
| --- | --- |
| Root and v1 type checks | Both `svelte-check` runs passed with zero errors and zero warnings. |
| Focused v3 tests | 201/201 passed across nine files, including measurement, session, recording lifecycle and Phonetic Training. |
| Independent F1 diagnostics | 13/13 passed. All 2,682 existing spoken targets and revision hashes matched the baseline. The same Chromium diagnostic that previously reproduced both defects passed on RC2. |
| Stable script tests and app suite | 155/155 script tests passed. App suite had 349 passes, 7 failures and 816 product skips. |
| Experimental v3 and frozen v1 suites | V3 had 1,150 passes, 3 failures and 19 product skips. V1 passed 68/68. |
| Three builds and both assemblies | Stable, v3 and v1 builds passed. Both assemblies passed their site checks. All 44 v3 build files match both assemblies by SHA-256. The six production scripts contain none of the checked catalog-fixture markers. |
| Release lock, model and gates | All 33 stable release files match by size and SHA-256. All 109 protected source blobs match Git. Six declared model assets passed assembly verification. All 109 negative cases, all nine product gates and the promotion/rollback rehearsal passed. |
| Chromium and Firefox | Chromium 159.0.8154.6 passed 196/196. Firefox 159.0 passed 198/198. Both loaded the release feature, ran the pinned Moonshine Worker, and passed the mounted transitions and recording cleanup checks. |
| Exact-commit Linux CI | Required on the independently approved commit before release. |

The six stable and two v3 RC1 failures recurred. RC2 also timed out on the stable catalog screen traversal (5,000 ms) and v3 IndexedDB pack recovery (10,000 ms). Both additional signatures occur in the earlier ENG-V3-03C-03 Windows baseline. All ten match their historical product, test name and first error line. Their causes remain unresolved under ENG-QA-01. This verification used one full run per product. [Stable suite](../evidence/eng-v3-03d-01/rc2/final-stable.log) · [V3 suite](../evidence/eng-v3-03d-01/rc2/final-v3.log) · [Exact historical matches](../evidence/eng-v3-03d-01/rc2/windows-failures.json)

The closed centered-RMS and measurement-validation code and the closed storage observer match their reviewed RC1 hashes. The unidentified write in the original Firefox failure remains unresolved and its raw report is preserved. The unchanged independent oracle confirmed 152 cutoff classifications, the expected unpadded timeline and rejection of all 19 malformed measurement reports. Browser acceptance still verifies both committed preference writes, rejects injected writes on either side of the marker and checks for zero writes during recording and the mounted revision sequence. Each engine handed 63,360 prepared samples to the pinned Worker. Their bytes matched independent preparation of each browser’s original capture (119,168 samples in Chromium and 118,400 in Firefox). Both recognized “I would like to clarify the requirements before we start.” [Independent measurement oracle](../evidence/eng-v3-03d-01/rc2/measurements.json) · [Release and browser verification](../evidence/eng-v3-03d-01/rc2/verification.json)

The desktop cards showed the duration, pace and gaps side by side. At 320 CSS pixels the measurements stacked, and the comparison table fit the card. Both engines exposed interval times via the keyboard disclosure and labeled the table’s rows and columns. [Chromium desktop](../evidence/eng-v3-03d-01/rc2/final-chromium.json.timing-desktop.png) · [Firefox mobile](../evidence/eng-v3-03d-01/rc2/final-firefox.json.timing-mobile.png) · [Firefox accessibility tree](../evidence/eng-v3-03d-01/rc2/final-firefox.json.timing.aria.yml)

## Inventory and preservation

The baseline is `9faae2f61954d18ffe20192fac974061aac11027` on `feature/eng-v3-03d-01-speech-timing`. RC2 revises five RC1 files and adds this handoff. The full unstaged candidate has 19 files relative to the baseline. The inventory gives each path’s exact bytes, SHA-256, RC1 SHA-256 and change classification. [Candidate inventory](../evidence/eng-v3-03d-01/rc2/candidate.json)

| Relative to RC1 | Paths |
| --- | --- |
| Production | `src/features/pronunciation/PronunciationPage.svelte` |
| Mounted tests | `src/features/pronunciation/PronunciationPractice.test.ts` |
| Browser fixtures | `scripts/acceptance/catalog-revision-page.mjs` and `scripts/acceptance/catalog-revisions.mjs` |
| Documentation | `docs/architecture/SPEECH-TIMING.md` and the new `docs/handoffs/ENG-V3-03D-01-RC2.md` |

Before source edits, the 18 reviewed RC1 files and all 267 RC1 evidence entries were archived and verified by size and SHA-256. The final check verifies the copies, the live evidence, the original 105-entry evidence set, both independent reviews, both independent diagnostic directories and the RC1 manifest. The independent Vitest fixtures run directly from their original source. The independent Chromium diagnostic writes relative to its own file, so before and after runs use separate byte-identical copies. [Before](../evidence/eng-v3-03d-01/rc2/preservation-before.json) · [After](../evidence/eng-v3-03d-01/rc2/preservation-after.json) · [Release preservation](../evidence/eng-v3-03d-01/rc2/release-preservation.json) · [RC2 evidence manifest](../evidence/eng-v3-03d-01/rc2/manifest.sha256.json)

The catalog-replacement entry is built in memory by the acceptance harness. The release page and the mounted fixture use local recording and recognition. Speech timing remains a descriptive energy and transcript measurement. These synthetic checks establish lifecycle behavior and engineering equivalence. Human speech discrimination and fluency assessment remain unvalidated. Both acoustic-research NO-GO decisions, the Data Readiness Gate, ENG-V3-03B rollback compatibility and the unresolved C15 carry forward. The Git index is empty. No commit, push, merge or deployment was performed.

**ENG-V3-03D-01-RC2 — F1 CORRECTED / READY FOR INDEPENDENT REVIEW**
