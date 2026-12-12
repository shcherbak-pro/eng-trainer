# ENG-V3-03D-04-RC1 · Educational quality and layout protection

## Review target

The [independent review](../reviews/ENG-V3-03D-04-ASTRA.md) of the original 18-file candidate concluded **READY_FOR_DRAFT_PR / LINUX_CI_REQUIRED**. This follow-up addresses its four P3 findings. That verdict applies to the archived original. RC1 needs focused independent review.

Work remains unstaged on `feature/eng-v3-03d-04-connected-speech` in `.worktrees/eng-v3-03d-04`. HEAD is `84242cd198a588aa48dc21e296c7b9f0d3e62566`, tree `0dce2634f3f0ab73565560ec383d005deb25ad35`. The [public baseline check](../evidence/eng-v3-03d-04/baseline.json) comes from the original implementation. RC1 ran locally.

- [Final candidate](../evidence/eng-v3-03d-04/rc1/changed-files.json) lists sizes, SHA-256 and Git blob IDs for all 19 paths, including this handoff, the original handoff and the exact [layout acceptance script](../../scripts/acceptance/pronunciation-layout.mjs). The [combined inventory](../evidence/eng-v3-03d-04/rc1/candidate-inventory.json) includes the corresponding released files and compiled outputs.
- [RC1 delta](../evidence/eng-v3-03d-04/rc1/delta.json) contains eleven modified candidate paths and this new handoff. Seven reviewed files are unchanged. The [full working tree](../evidence/eng-v3-03d-04/rc1/worktree-inventory.json) separates Astra’s unchanged, untracked review from the 19 candidate paths. The index is empty.
- [Browser input hashes](../evidence/eng-v3-03d-04/rc1/browser-inputs.json) identify the files used by both runs. The layout script is 28,093 bytes, SHA-256 `13ba3691e1ad561537e6b0cf18e4e6581e42e925f8920261efc3686e865e2a49`. The [tested code](../evidence/eng-v3-03d-04/rc1/tested-code.json) and [final inventory check](../evidence/eng-v3-03d-04/rc1/inventory.mjs) bind every implementation, test and acceptance file to the verified build.

## Findings

### F1 · Meaningful retries

[Connected Speech](../../src/features/pronunciation/connected/ConnectedSpeech.svelte) now uses the correct choice to reveal the marking, cue and Continue action. The explanation, technique and sources then follow the saved panel preferences. A wrong choice leaves the selected button pressed with neutral retry feedback. Bulk expansion cannot reveal the solution. Learn, Listen and Echo, and Speak remain independently selectable. Leaving Practise clears the response.

The [page tests](../../src/features/pronunciation/PronunciationPractice.test.ts) exercise both distractors, collapse and expansion, the correct answer, focus after Continue, re-entry and step navigation without a model. In each browser the layout probe tried both wrong choices before the right one in every lesson at 1,280 and 320 px. Each engine covered 40 incorrect decisions and 20 keyboard progressions. [Chromium retry at 320 px](../evidence/eng-v3-03d-04/rc1/browser-layout/chromium-retry-320.png) · [Firefox solution at 1,280 px](../evidence/eng-v3-03d-04/rc1/browser-layout/firefox-solution-1280.png) · [Firefox accessibility tree during retry](../evidence/eng-v3-03d-04/rc1/browser-layout/firefox-retry.yml)

### F2 · Effective scope protection

The previous registry check could pass a working alias. [Gate 8](../../scripts/product-gates.mjs) now parses the compiled Pronunciation module using the project’s existing TypeScript dependency. It checks that the Stress section selects the two Stress scopes and every other activity passes through unchanged. It follows the scope value into hydration, the disclosure context, bulk change and reset. The check uses the identifiers found in the syntax tree. It never runs the bundle. A compiler change that restructures this assignment may require review of the invariant. Namespace, receiver, cross-product backup and recovery checks remain in place.

| Case | Release lock | Effective storage gate |
| --- | --- | --- |
| Original bundle and matching site | Passed | Passed before and after |
| Astra’s alias copied to both build and site | Passed | Passed before RC1 and rejected after RC1 |
| Ordinary RC1 build and site | Passed | Passed |
| In-memory source mutation built and assembled by the project | Passed | Rejected by `experimental-backup` alone |

The [replay](../evidence/eng-v3-03d-04/rc1/mutation.mjs) extracted the original change from [Astra’s reproducer](../../.local/astra-03d-04-review/gate-scope.mjs) and applied it to the archived bundle in disposable copies. The matched mutant has SHA-256 `7c23cecf3a42d0b05d47564254cd083b3da54e57b44523b5b4b68b41f9cc4723`. The earlier [mismatched-site result](../../.local/astra-03d-04-review/gate-scope.json) is intact. [Before](../evidence/eng-v3-03d-04/rc1/astra-mutation-before.json) · [After](../evidence/eng-v3-03d-04/rc1/astra-mutation-after.json)

The [negative suite](../../scripts/check-negative.mjs) retains the registry fault under an accurate name and adds the source mutation. It requires exactly one failure in the intended gate with the scope diagnostic. [Gate unit tests](../evidence/eng-v3-03d-04/rc1/release-gates.log) include renamed local variables and redirects at individual consumers. A separate [runtime probe](../evidence/eng-v3-03d-04/rc1/alias-runtime.mjs) observed each assembled page in fresh browser contexts. In [Chromium](../evidence/eng-v3-03d-04/rc1/alias-runtime-chromium.json) and [Firefox](../evidence/eng-v3-03d-04/rc1/alias-runtime-firefox.json), RC1 used only `connected-speech` for entry, expansion, individual toggles and reset. Both the archived mutant and the rebuilt source mutant used only `rhythm` for those operations. These traces establish that the fault changes effective behavior.

### F3 · Durable citation

The [architecture note](../architecture/CONNECTED-SPEECH.md) now links to John M. Levis and Kate Challis, [Connected Speech, chapter 10](https://iastate.pressbooks.pub/teachingpronunciation/chapter/chapter-10-connected-speech/) in [Teaching Pronunciation with Confidence](https://iastate.pressbooks.pub/teachingpronunciation/), Iowa State University Digital Press, 2024. The publisher’s contents confirm the link, authors, [DOI](https://doi.org/10.31274/isudp.2024.161) and CC BY 4.0 terms with the stated exceptions. The numbered topics match the earlier copy. Section 10.1 introduces the processes. Sections 10.4 through 10.8 respectively cover linking, deletion, modification, reduction and combinations.

The web reader could access the contents but could not retrieve the chapter or EPUB. The first local HTTPS request failed during TLS setup. A direct HTTPS request with network access returned HTTP 200. I checked the title and numbered headings 10.1–10.8. The [source record](../evidence/eng-v3-03d-04/rc1/source-check.json) and [heading extraction](../evidence/eng-v3-03d-04/rc1/publisher.ps1) document the scope of verification. Astra reported 403 responses on Pressbooks, Cambridge and Groningen. The RC1 check covered the Iowa State citation only. No textbook recording, exercise or dictionary entry was imported.

### F4 · Conceptual written practice

| Lesson | Concept tested |
| --- | --- |
| Plan | Distinguish a weak vowel in “can” from restoring or lengthening the full vowel when “start” takes emphasis. |
| Agenda | Identify a relaxed vowel while retaining the American r sound in this reading of “for”. |
| Practical | Given a direct transition from /n/ to a weak vowel, distinguish two hard-to-hear t sounds from a shared t or two releases. |
| Closing | Locate the optional omission in the named pair “next steps” and distinguish the two t sounds. |
| Teamwork | Distinguish optional final /d/ loss in “and clear” from a nasal change and vowel reduction. |

The [question review](../evidence/eng-v3-03d-04/rc1/questions.json) includes all choices and rationales. [Resolved lessons](../evidence/eng-v3-03d-04/rc1/lessons.json) and the [comparison](../evidence/eng-v3-03d-04/rc1/education.json) preserve all ten IDs, catalog references, pinned revisions, English phrases, Ukrainian translations, synthesis strings and eleven boundaries. Only the five sets of questions, choices and corresponding answer text changed. The questions concern possible readings. The local voice may omit the illustrated change. Recognition and descriptive Speech Timing cannot assess the learner’s connected sounds.

## Verification

| Check | Local result |
| --- | --- |
| [Focused v3](../evidence/eng-v3-03d-04/rc1/pilot-focused.log) and [gate tests](../evidence/eng-v3-03d-04/rc1/release-gates.log) | 209 passed in nine v3 files and 41 passed in the gate suite |
| [Root type check](../evidence/eng-v3-03d-04/rc1/final-check.log) and [v1 type check](../evidence/eng-v3-03d-04/rc1/final-check-v1.log) | Zero errors and warnings |
| [Script tests and stable v2](../evidence/eng-v3-03d-04/rc1/repeat-test.log) | 156 repository checks and 356 application tests passed on the full rerun, with 877 product skips |
| [Experimental v3](../evidence/eng-v3-03d-04/rc1/repeat-test-v3.log) | 1,214 passed on the full rerun, with 19 product skips |
| [Legacy v1](../evidence/eng-v3-03d-04/rc1/final-test-v1.log) | 68 passed |
| [v2 build](../evidence/eng-v3-03d-04/rc1/release-build.log), [v3 build](../evidence/eng-v3-03d-04/rc1/release-build-v3.log), [v1 build](../evidence/eng-v3-03d-04/rc1/release-build-v1.log) and [model verification](../evidence/eng-v3-03d-04/rc1/release-prototype-model.log) | Three builds passed and all five previously cached model files passed the pinned checks |
| [Assembly](../evidence/eng-v3-03d-04/rc1/release-assemble.log), [site checks](../evidence/eng-v3-03d-04/rc1/release-check-site.log) and [test assembly](../evidence/eng-v3-03d-04/rc1/release-assemble-test.log) | Both local assemblies and their checks passed |
| [Negative checks](../evidence/eng-v3-03d-04/rc1/release-check-negative.log), [promotion and rollback](../evidence/eng-v3-03d-04/rc1/release-rehearse-promotion.log) and [product gates](../evidence/eng-v3-03d-04/rc1/final-check-products.log) | All 115 cases, including the 114 previous ones, passed. Rehearsal restored the 44-file v3 build byte for byte. All nine gates passed |
| [Chromium 159.0.8154.6](../evidence/eng-v3-03d-04/rc1/browser-chromium.log.json) and [layout](../evidence/eng-v3-03d-04/rc1/browser-layout/chromium.json) | 317/317 speech checks including 38 Connected Speech checks, 39/39 layout checks, 80 lesson, step and width combinations |
| [Firefox 159.0](../evidence/eng-v3-03d-04/rc1/browser-firefox.log.json) and [layout](../evidence/eng-v3-03d-04/rc1/browser-layout/firefox.json) | 319/319 speech checks including 38 Connected Speech checks, 39/39 layout checks, 80 lesson, step and width combinations |

The [browser comparison](../evidence/eng-v3-03d-04/rc1/review.json) cross-checks the compiled feature, version, prepared samples, keyboard progression, storage observations and cleanup. Both engines used the verified local Moonshine Worker and the existing synthetic ENG-V3-03B `clarify.wav`. The harness controlled local speech synthesis and deliberately delayed selected callbacks and recognizer replies. It did not assess a real voice’s accent or pronunciation. The test compares the 63,360 prepared samples byte for byte with the policy applied to the recorded worklet input for each capture, including the recording after restart. It does not require independent captures to have identical input timing.

In each full speech trace the only two preference writes were the intended voice and rate edits. Injected extra writes were detected. Attempts and catalog revisions wrote nothing. Checks covered late microphone grants and Worker replies, lesson and activity changes, equivalent and changed revisions, interruptions, hiding and disposal. The first recording after browser reopening generated no writes and kept both result panels collapsed. Two explicit layout actions during the second recording wrote only the Connected Speech key. Opening timing afterwards caused one more explicit layout write. All five earlier preferences survived reload, restart and recording. The same-origin probes reused the existing UX-01 and ENG-V3-03B assemblies to verify that both ignored the new key. [Chromium restart](../evidence/eng-v3-03d-04/rc1/browser-layout/chromium-connected-reopened-320.png) · [Firefox comparison](../evidence/eng-v3-03d-04/rc1/browser-layout/firefox-connected-comparison-1280.png)

[Release inventory](../evidence/eng-v3-03d-04/rc1/release-inventory.json) verifies the 33 frozen stable files, all 44 v3 build files and six declared model assets including the licence. The [target audit](../evidence/eng-v3-03d-04/rc1/targets.mjs) authenticated the earlier 44-file UX-01 assembly, recomputed the contract hashes and compared both catalogs with the original [ordered list](../evidence/eng-v3-03d-04/spoken-targets.json). [All 2,682 identities and revisions](../evidence/eng-v3-03d-04/rc1/spoken-targets.json) match. The ordered digest remains `7e769773fe59ed976246bad8f27598491d65b5172983ac9553a0f26dcde22934`. [Audit result](../evidence/eng-v3-03d-04/rc1/targets.log)

## Preservation and limitations

The [before](../evidence/eng-v3-03d-04/rc1/before.json) and [after](../evidence/eng-v3-03d-04/rc1/after.json) checks authenticated the original [18-file list](../evidence/eng-v3-03d-04/changed-files.json), the [232 evidence hashes](../evidence/eng-v3-03d-04/evidence-hashes.json), [Astra’s review](../reviews/ENG-V3-03D-04-ASTRA.md), all 5,593 entries in its [diagnostic manifest](../evidence/eng-v3-03d-04/rc1/astra-manifest.json) and the [UX-01 failure trace](../../../eng-v3-ux-01/.local/astra-ux-01-review/reset-and-menu-1797095542877.json). Original bytes are retained under [reviewed](../evidence/eng-v3-03d-04/rc1/reviewed/) with a `.snapshot` suffix, including the reviewed layout script, original handoff and compiled feature. Original evidence and independent diagnostics remain in place. The [RC1 hash manifest](../evidence/eng-v3-03d-04/rc1/evidence-hashes.json) covers local RC1 files except itself. Keep these files local because some contain absolute paths.

[Profile measurements](../evidence/eng-v3-03d-04/rc1/profiles.json) support the Windows path-length hypothesis. Three of Astra’s 127-character Chromium profiles reached a 241-character cache folder and stored no entries. A typical entry path there would be 260 characters. The fourth profile did not reach the cache. Two 113-character profiles stored seven entries each at 246 characters. Both RC1 profiles used 93 characters. Chromium stored seven entries at 226 characters. Astra also reported a similar pattern in UX-01. This correlation does not establish the cause of the historical cache-write failure. No OS settings changed.

The [original handoff](ENG-V3-03D-04.md) and [independent review](../reviews/ENG-V3-03D-04-ASTRA.md) link to the preserved Windows failures. In Astra’s [alternating comparison](../../.local/astra-03d-04-review/ab/ab.json) all six runs passed. The differences did not establish a candidate-specific slowdown. The intermittent lazy-navigation timeout remains unexplained.

On RC1’s [first pass in stable v2](../evidence/eng-v3-03d-04/rc1/final-test.log), 156 repository checks passed and 355 of 356 application tests passed. The Home statistics test at `App.home.test.ts:230` took 6,297 ms against its 5,000 ms limit. In the [first v3 run](../evidence/eng-v3-03d-04/rc1/final-test-v3.log), 1,213 of 1,214 selected tests passed. The lazy-navigation case at `App.product.test.ts:187` timed out at 5,832 ms. Each full suite ran again once, serially. All 1,214 v3 tests passed on the rerun, including navigation at 958 ms. The stable rerun passed all 156 repository checks and 356 application tests, including the Home case at 3,842 ms. Both failed runs remain in the evidence.

The [local runner](../evidence/eng-v3-03d-04/rc1/run.mjs) records arguments, Node version, times and exit codes in per-run metadata. The local Node 22.24.0 runtime, locked installs, Playwright browsers, pinned model cache, synthetic fixture and earlier assemblies were reused. RC1 used the tracked test configuration and unchanged budgets, worker defaults and product selection. No Vitest fork overrides were supplied. Browser results cover Windows desktop engines with synthetic input and resized viewports. Physical phones, microphone hardware, human speech and assistive-technology sessions remain unverified.

ENG-QA-01 and C15 remain open. The separate UX-01 selector P3 remains. Repeated Down presses in Chromium can repeat Expand all while the select is closed. Opening the menu first still works. ENG-V3-03B rollback compatibility, both acoustic-research NO-GO decisions and the Data Readiness Gate remain in force. Capture, preparation, Worker, Speech Timing, storage schemas, backups and retention are unchanged.

No staging, commit, push, merge or deployment took place. Complete standard Linux CI on the subsequently approved commit remains mandatory before release.

**ENG-V3-03D-04-RC1 — READY FOR FOCUSED INDEPENDENT REVIEW**
