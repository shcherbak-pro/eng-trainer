# ENG-V3-03D-01-RC1 independent re-review

The candidate is unstaged on `feature/eng-v3-03d-01-speech-timing` in `.worktrees/eng-v3-03d-01`. Its HEAD and the verified remote main are `9faae2f61954d18ffe20192fac974061aac11027`. The earlier **CHANGES_REQUIRED** review, its diagnostic fixtures and the original handoff remain available in their original locations. [Independent review](../reviews/ENG-V3-03D-01-ASTRA.md) · [Measurement contract](../architecture/SPEECH-TIMING.md) · [RC1 evidence](../evidence/eng-v3-03d-01/rc1/)

## Findings

| Finding | Correction and regression evidence |
| --- | --- |
| F1 · P1 · Recording identity | Record captures the canonical Practice identity and revision even for an isolated word or verb. A change runs the existing synchronous cancel and clear operations before the page presents the revised result area. The session aborts acquisition, stops a late grant and drops a cancelled recognition generation. The phrase-only timing scope still controls analysis. Mounted tests cover changed text under the same ID, equal text under a new ID, both directions across timing eligibility and revisits. Astra’s actual session fixture covers the completed word, pending permission and reply after Stop. Browser checks also exercise activity changes and disposal. |
| F2 · P2 · Exact energy cutoff | For a window of length n, the first pass totals differences from its first sample. The second accumulates the square of n times each centered sample. The RMS of these scaled samples divided by n gives the centered RMS without rounding a fractional mean first. A value at or above 0.010 is higher energy. Astra’s 25-sample distribution passes both with zero offset and with 1/32 added. The regression also checks an order permutation, a negative offset, a distinct four-level full window, a below-cutoff scale and an unpadded 25-sample tail after a complete window. These are linear passes over the original PCM. |
| F3 · P2 · Invalid measurements | The session reconstructs a plain report from contiguous, alternating sample runs. It checks the clock, final sample count, internal window boundaries and exact agreement of all scalar summaries. Numeric pace requires finite positive WPM. Tests cover NaN, infinity, impossible duration relationships, negative or invented gaps, wrong sample clock or length and throwing accessors. Invalid timing leaves a successful transcript available. A subsequent eligible attempt still compares with the last valid eligible summary. |
| F4 · P2 · Storage observation | After fixture setup and model installation, the observer starts before the first microphone request. The only allowed prefix consists of one `eng-trainer-v3/settings.put` for `referenceVoice` and one for `referenceRate`, in order with the selected values. Readback verifies that both stored values changed to the selected voice and rate. The entire trace must equal this prefix through the last attempt and track release, including pinned Worker runs, Phonetic Speak, short input, cancellation and failed recognition. Isolated controls perform real writes before and after the marker and must be rejected. The separate mounted-revision sequence requires an empty trace from model readiness through disposal. |

The timing policy continues to use nonoverlapping 20 ms windows and enclosed low-energy gaps of at least 200 ms. Pace uses recognized words over the first-to-last higher-energy span, including internal gaps, subject to the original transcript and minimum-duration rules. The recording duration remains the original sample count divided by sample rate. Energy can come from noise, breathing or hum, and quiet speech can fall below the cutoff. Synthetic tests establish sample arithmetic and lifecycle behavior. Human speech discrimination, pronunciation and fluency assessment remain unvalidated. [Definitions and engineering tolerances](../architecture/SPEECH-TIMING.md)

## Verification on Windows

Local verification used Node 22.24.0, the existing locked root and v1 dependencies and the existing product selections, worker settings, assertions and time budgets. The first implementation passed Astra’s exact cutoff fixture. A permuted 25-sample fixture then failed at each of three DC offsets. That failing test is retained. The final implementation keeps the window-length factor until the last division and was submitted to the complete verification sequence again. [Permutation regression before correction](../evidence/eng-v3-03d-01/rc1/permuted-cutoff-before.log) Each command has its own output and exit record.

| Check | Result |
| --- | --- |
| Focused v3 regressions | 197/197 across nine files, including lifecycle. The permuted boundary now passes at all three offsets. |
| Astra’s independent diagnostic on RC1 | 10/10. Its original source and configuration were used read-only. All 2,682 spoken targets and all revision hashes matched the baseline. |
| Type checks | Root and v1 both reported zero errors and zero warnings. |
| Stable | 155/155 script checks. App suite 350 passed, 6 failed, 812 skipped. |
| Experimental v3 | 1,147 passed, 2 failed, 19 skipped. Home statistics timed out and lazy Pronunciation entry exhausted its original 200-poll wait. |
| Frozen v1 | 68/68 passed. |
| Builds and assembly | Stable, experimental v3 and v1 built. The pinned verifier checked five Moonshine files by size and SHA-256. Release assembly included those files and their licence. Both the release and test site passed site checks. |
| Release gates | 109/109 negative controls and 9/9 final product gates. Promotion and rollback both passed the local rehearsal. All 33 frozen release files matched the release lock byte for byte. |
| Browser acceptance | Chromium 159.0.8154.6 passed 176/176. Firefox 159.0 passed 178/178, including its finite-source control. Each observed exactly two preference writes and zero subsequent attempt writes. All six mounted catalog transitions per engine cleared the old outcome. |
| Browser presentation | Inspected both engines at desktop and 320 px mobile widths. The narrow card stacks the measurements, wraps the denominator explanation, and keeps all three comparison columns readable. The interval disclosure opens with Enter and the accessibility trees expose all bounds and energy labels. Both engines passed the overflow checks. |
| Standard Linux CI | Pending on the exact independently reviewed commit. Required before release. |

Both real Workers returned “I would like to clarify the requirements before we start.” Chromium captured 119,040 original samples and Firefox captured 118,400. For each browser, independently preparing its own raw samples yielded exactly the 63,360 samples handed to its Worker by SHA-256. All 44 v3 build files matched the release and test assemblies. The browser request lists include the final release feature chunk `PronunciationPage-Dr5sfbw5.js`. [Chromium checks](../evidence/eng-v3-03d-01/rc1/rc1-final-chromium.json) · [Firefox checks](../evidence/eng-v3-03d-01/rc1/rc1-final-firefox.json)

[Chromium desktop](../evidence/eng-v3-03d-01/rc1/rc1-final-chromium.json.timing-desktop.png) · [Firefox mobile](../evidence/eng-v3-03d-01/rc1/rc1-final-firefox.json.timing-mobile.png) · [Firefox accessibility tree](../evidence/eng-v3-03d-01/rc1/rc1-final-firefox.json.timing.aria.yml)

[Focused output](../evidence/eng-v3-03d-01/rc1/rc1-final-focused.log) · [Astra fixture output](../evidence/eng-v3-03d-01/rc1/rc1-final-independent.log) · [Stable suite](../evidence/eng-v3-03d-01/rc1/rc1-final-stable.log) · [V3 suite](../evidence/eng-v3-03d-01/rc1/rc1-final-v3.log) · [Promotion and rollback](../evidence/eng-v3-03d-01/rc1/rc1-final-rehearsal.log) · [Product gates](../evidence/eng-v3-03d-01/rc1/rc1-final-products.log)

For reproduction, use Node 22 and the repository lockfiles. The focused and independent commands use `ENG_PRODUCT=experimental-v3`. After the ordinary builds, pinned-model verification and `npm run assemble:test`, run each browser with the same synthetic `clarify.wav`, an installed Playwright package selected through `PROBE_PLAYWRIGHT`, and a fresh output path. The Firefox run uses the matching Playwright browser installation.

```text
node node_modules/vitest/vitest.mjs run speechTiming session PronunciationPractice phonetic spokenTarget wordAlignment lifecycle
node node_modules/vitest/vitest.mjs run --config .local/astra-review/vitest.config.ts
node scripts/acceptance/feedback.mjs chromium --phonetic --timing --speech <clarify.wav> --out <fresh-chromium.json>
node scripts/acceptance/feedback.mjs firefox --phonetic --timing --speech <clarify.wav> --out <fresh-firefox.json>
```

### Windows failures retained

| Full-suite failure | Earlier evidence with the same test |
| --- | --- |
| Stable pack failure, retry and IndexedDB recovery at `App.test.ts:185` · 5,000 ms | Original Speech Timing stable run and the prior controlled baseline. |
| Stable statistics on Home only at `App.home.test.ts:180` · 5,000 ms | ENG-V3-03C-03 `rc1/complete-after-base.log`. |
| Stable retained collection order after deletion, answers and reload in the all scope at `retainedLearning.test.ts:70` · 5,000 ms | ENG-V3-03C-03 `ci22-test-stable.log`. |
| Stable retained collection order in the topic scope · `TypeError: from_html is not a function` while rendering CollectionFilter | Same case and exception in ENG-V3-03C-03 `ci22-test-stable.log`. |
| Stable Learn again then Undo and reload at `learnAgainUndo.test.ts:153` · 5,000 ms | ENG-V3-03C-03 `rc1/final-02-test-stable.log`. |
| Stable Learn again, answer another card, then Undo at `learnAgainUndo.test.ts:192` · expected learned phrase `p2`, received `p1` | Same assertion and values in ENG-V3-03C-03 `rc1/final-02-test-stable.log`. |
| V3 Home statistics after Learn, Learn again, Undo, Reset and reload at `App.home.test.ts:230` · 10,000 ms | ENG-V3-03C-03 `ci22-test-v3.log`. |
| V3 lazy Pronunciation entry at `App.product.test.ts:180` · screen wait expired | Original Speech Timing v3 run and ENG-V3-03C-03 `ci22-test-v3.log`. |

All eight final failures match a previous same-product test name and first error line. The final run has five more stable failures and one more v3 failure than the original Speech Timing run. The initial RC1 verification of the earlier two-pass implementation recorded four stable timeouts and the v3 navigation failure. Both sets of logs are retained. The matching histories establish recurrence. The causes in these runs remain unresolved. No candidate-specific full-suite failure was established. ENG-QA-01 remains separate. [Exact failures and historical matches](../evidence/eng-v3-03d-01/rc1/windows-failures.json)

The original Firefox run with its unidentified storage write is preserved in full. Passing RC1 traces cannot identify that earlier operation. [Original Firefox failure](../evidence/eng-v3-03d-01/firefox.json)

## Inventory and preservation

Before editing, the 15 original candidate files and all 105 inventoried evidence entries were copied and compared with their recorded byte sizes and SHA-256 values. The final audit rechecked those copies, the 105 live originals, the original manifest, Astra’s review and the nine files under `.local/astra-review/`. The release preservation check also compared 109 baseline files covering the recorder, Moonshine preprocessing and Worker, Phonetic Training, model management, backups, storage, collections, flashcards, the application shell, research closures and release configuration. [Original candidate archive](../evidence/eng-v3-03d-01/rc1/original/candidate/) · [Release preservation](../evidence/eng-v3-03d-01/rc1/rc1-final-preservation.json)

RC1 edits the following paths relative to the archived candidate.

| Area | Files |
| --- | --- |
| Production | `src/features/pronunciation/PronunciationPage.svelte`, `SpeechTiming.svelte`, `speechTiming.ts`, `session.ts` in the same directory |
| Regression tests | `src/features/pronunciation/PronunciationPractice.test.ts`, `speechTiming.test.ts`, `session.test.ts` in the same directory |
| Browser harness | `scripts/acceptance/feedback.mjs`, `speech-timing.mjs`, `catalog-revision-page.mjs`, `catalog-revisions.mjs` in the same directory |
| Documentation | `docs/architecture/SPEECH-TIMING.md` and `docs/handoffs/ENG-V3-03D-01-RC1.md` |

The complete baseline-to-candidate inventory contains 18 paths. Five files carry forward byte-for-byte from the original 15-file candidate, ten were revised and three were added. The inventory contains the path, byte size and SHA-256 of every candidate file, including this handoff. Its original-candidate hash and change column identify the RC1 edits and the files carried forward. The independent review has a separate protected hash. The evidence manifest indexes every local RC1 artifact other than the manifest itself. [Exact candidate inventory](../evidence/eng-v3-03d-01/rc1/candidate.json) · [Protected originals](../evidence/eng-v3-03d-01/rc1/protected-before.json) · [Raw evidence manifest](../evidence/eng-v3-03d-01/rc1/manifest.sha256.json)

Browser acceptance uses the assembled preview. A separate test-only entry mounts the source component with a replaceable catalog on the same origin to exercise revisions during a live session. Its assets exist in browser-test memory only. The Worker PCM comparison hashes the view at transfer and independently prepares the same observed synthetic worklet samples with the baseline-preserved preprocessor. Evidence contains hashes, measurements, screenshots and controlled transcripts. Storage instrumentation observes page-realm IndexedDB object-store add, put, delete and clear, Web Storage setItem, removeItem and clear, and Cache add, addAll, put and delete. Source and asset preservation independently cover the Worker and production storage paths. The product retains no learner audio or timing history. [Verification commands, build hashes and browser results](../evidence/eng-v3-03d-01/rc1/verification.json)

ENG-V3-03B rollback compatibility, both acoustic-research NO-GO verdicts and the Data Readiness Gate continue to apply. C15 remains unresolved. Focused independent re-review is the next gate. The Git index is empty and there has been no commit, push, merge or deployment.

**ENG-V3-03D-01-RC1 — READY FOR INDEPENDENT REVIEW**
