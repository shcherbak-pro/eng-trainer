# ENG-V3-UX-01 · Pronunciation UI and persistent layout

## Review target

The working tree is `.worktrees/eng-v3-ux-01` on `feature/eng-v3-ux-01-pronunciation-simplification`. Its parent is merged main `89c68e14e277ddc36a2f4db0b289b89509e90823`. The Stress Training RC1 independent review closed F1 and F2. PR #21 passed Linux CI on head `7023e30607c0d25fbf553e0209433e040d90a635` and merged on 11 December 2026. Deployment 8481945417 succeeded at the same main SHA and the published v3 route returned HTTP 200. [PR #21](https://github.com/shcherbak-pro/eng-trainer/pull/21) · [Linux PR checks](https://github.com/shcherbak-pro/eng-trainer/actions/runs/48859990941) · [Merged deployment](https://github.com/shcherbak-pro/eng-trainer/actions/runs/48865301897)

## Learner workflow

Practice now opens at the topic and reference. Each training activity keeps its lesson, step, relevant choices and playback in the exercise. Optional teaching notes, voice settings, results, timing and technical detail use native disclosures. A visible layout menu acts on the named activity, including panels that will become available later. The current device, active recording controls, model prerequisites and actionable errors remain accessible in the compact layout.

Word Stress and Sentence Stress have independent layouts. The ordinary local voice still reads the whole sentence. Word Stress distinguishes spelling cues from exact sound boundaries. Rhythm keeps its separate hide-text exercise control. The learner can review recognized words, signal energy and eligible attempt comparisons after recording. Layout toggles neither reveal an answer nor acquire a microphone.

The panel inventory, defaults, key names, cross-tab behavior, reset semantics and rollback contract are documented in the architecture note. [Pronunciation UX](../architecture/PRONUNCIATION-UX.md)

## Evidence

Raw evidence is local and excluded from Git. The before audit records each activity, the recording lifecycle and the design decisions made before implementation. Both engines use a compiled site on loopback, the pinned model and synthetic microphone input. The layout probe defers the transcript reply to hold recognition on screen. The existing speech acceptance harness separately exercises real Worker inference. [Before audit](../evidence/eng-v3-ux-01/before-audit.md) · [Baseline release record](../evidence/eng-v3-ux-01/baseline-release.json)

## Before and after

At 320 px the starting Practice target moved from 4,507 to 654 px down the document in Chromium and from 4,511 to 652 px in Firefox. The target now appears in the first 800 px viewport. Both engines rendered all 17 matched screens within the viewport width. The table uses the height of the Pronunciation feature in Chromium at 320 px, excluding surrounding app navigation.

| View | Before | After |
| --- | ---: | ---: |
| Practice | 5,754 px | 1,665 px |
| Phonetic Learn | 6,330 px | 2,289 px |
| Rhythm | 5,528 px | 1,509 px |
| Word Stress Learn | 5,540 px | 1,726 px |
| Sentence Stress Learn | 5,430 px | 1,612 px |
| Practice with a transcript | 8,029 px | 2,008 px |

[Paired screenshot and measurement inventory](../evidence/eng-v3-ux-01/screen-comparison.json) Â· [Desktop before](../evidence/eng-v3-ux-01/before/chromium-practice-1280.png) Â· [Desktop after](../evidence/eng-v3-ux-01/release-layout/chromium-practice-1280.png) Â· [Mobile before](../evidence/eng-v3-ux-01/before/chromium-practice-320.png) Â· [Mobile after](../evidence/eng-v3-ux-01/release-layout/chromium-practice-320.png)

## Browser verification

Chromium 159.0.8154.6 and Firefox 159.0 each passed 23 layout assertions in a persistent disposable profile. Enter opened voice settings. Space closed them and removed the slider from the accessible tree. Collapsing the panel from another tab returned focus from its slider to its summary. Completing recognition preserved focus and kept transcript and timing closed. These runs also exercised Learn, Listen, written Practise and the separate stress layouts.

Closing and relaunching each browser at the same loopback origin kept normally open Word Stress notes closed and the saved Sentence Stress panels open. A new recording result respected the collapsed Practice layout. Both traces contain exactly the two explicit bulk layout writes during recording and zero recording-generated writes across storage, IndexedDB and the model cache. [Chromium profile and write trace](../evidence/eng-v3-ux-01/release-layout/chromium.json) Â· [Firefox profile and write trace](../evidence/eng-v3-ux-01/release-layout/firefox.json)

The broader speech acceptance passed 279/279 in Chromium and 281/281 in Firefox. Each loaded `PronunciationPage-ByAU8KNW.js` and handed the real Worker 63,360 prepared samples matching the independent digest. The legacy trace retained exactly two deliberate voice/rate setting writes and zero attempt or catalog-revision writes. Both injected unexpected-write controls were rejected. [Chromium speech regressions](../evidence/eng-v3-ux-01/acceptance-chromium.log.json) Â· [Firefox speech regressions](../evidence/eng-v3-ux-01/acceptance-firefox.log.json)

## Test and release results

| Check | Local result |
| --- | --- |
| Type checking | Root and v1 each finished with zero errors and warnings |
| Stable | 155 repository script tests and 356 selected application tests passed |
| Experimental v3 | 1,197 selected tests passed, with 19 product skips |
| Legacy v1 | 68 tests passed |
| Recording context and catalog | 13 independent checks passed, including all 2,682 target identities and revision hashes. The earlier Rhythm and Stress context suites each passed both cases. |
| Builds and assemblies | Stable, experimental and legacy builds passed. Production and test assemblies passed their site checks. |
| Promotion and rollback | The promoted route passed the same storage isolation gate as the preview. Rollback reproduced the normal experimental build and the frozen stable site. |
| Product protection | All 33 released files matched by path, byte length and SHA-256. Nine product gates and 112 negative cases passed. |

[Stable suite](../evidence/eng-v3-ux-01/reviewed-test.log) Â· [v3 suite](../evidence/eng-v3-ux-01/reviewed-test-v3.log) Â· [v1 suite](../evidence/eng-v3-ux-01/candidate-test-v1.log) Â· [Identity and recording checks](../evidence/eng-v3-ux-01/reviewed-identities.log) Â· [Negative controls](../evidence/eng-v3-ux-01/reviewed-check-negative.log) Â· [Final rehearsal](../evidence/eng-v3-ux-01/final-rehearse-promotion.log) Â· [Final product gates](../evidence/eng-v3-ux-01/final-check-products.log)

The local inventory lists every changed path with its byte length, SHA-256 and Git-normalized blob ID. The build inventory covers both assemblies. Evidence hashes include the browser traces, screenshots and pilot failures. [Changed files](../evidence/eng-v3-ux-01/changed-files.json) Â· [Release inventory](../evidence/eng-v3-ux-01/release-inventory.json) Â· [Evidence hashes](../evidence/eng-v3-ux-01/evidence-hashes.json)

## Reproducing the checks

Use Node 22, the locked root and v1 dependencies, and a checkout with canonical Git line endings. The pinned model must pass `npm run prototype:model`. Build the three products and run `npm run assemble:test` before the browser probes. Set `PROBE_PLAYWRIGHT` to the installed Playwright package and supply the mono 16 kHz synthetic speech WAV. The layout probe accepts engine, output directory, fixture path and an optional baseline worktree. The speech regression entry is `scripts/acceptance/feedback.mjs` with `--timing --phonetic --rhythm --stress`. Use an empty output path for each run.

The local Windows checkout initially expanded line endings to CRLF. Clean files used for final verification were restored only when their normalized content hashed to the index blob. The initial stable build and negative-control failures remain in the evidence. The full v3 pilot also surfaced one overbroad test assumption about localStorage reads and three whole-suite timeouts. The updated test requires exactly one read of the Practice layout key and rejects every other key. Later Node 22 suites use at most three Vitest forks with the repositoryâ€™s timeouts. Firefox required its disposable profile to launch outside the shell sandbox. [Checkout byte verification](../evidence/eng-v3-ux-01/checkout-bytes.json)

## Release boundaries

Independent review applies to the unstaged working tree and its byte inventory. Standard Linux CI on the subsequently reviewed commit remains mandatory before release. The stable site lock, catalog identities, backup/recovery, ENG-V3-03B rollback, both acoustic-research NO-GO decisions and the Data Readiness Gate retain their existing contracts. Connected Speech is outside this release. ENG-QA-01 and C15 remain open. Browser evidence uses desktop engines at two viewport widths and synthetic speech. Physical phones, hardware microphones and assistive-technology user sessions were outside these runs.

**ENG-V3-UX-01 â€” IMPLEMENTED / READY FOR INDEPENDENT REVIEW**
