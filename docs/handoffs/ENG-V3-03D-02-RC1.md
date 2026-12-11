# ENG-V3-03D-02-RC1 independent re-review

This local candidate corrects the three findings in Astra's Rhythm Training review. The branch is `feature/eng-v3-03d-02-rhythm-training` in `.worktrees/eng-v3-03d-02`. Its baseline is the deployed PR #19 merge `d0df0bc0ffb364bab18bd089cfb0438eaa886023`. [Independent review](../reviews/ENG-V3-03D-02-ASTRA.md) · [Rhythm Training architecture](../architecture/RHYTHM-TRAINING.md)

## F1 · Keyboard progression

Activating **Next lesson** now focuses the persistent **Lesson** selector in the Rhythm branch of the result handler. Focus moves synchronously when the lesson changes. The asynchronous revision check can finish after the learner has moved focus to another control. Practice and Phonetic Training continue to use their existing progression handlers.

| Real Worker keyboard scenario | Chromium and Firefox before RC1 | Chromium and Firefox on RC1 |
| --- | --- | --- |
| Starting result | Making a plan | Making a plan |
| Enter on Next lesson | Contrasting two goals, focus on the page body | Contrasting two goals, focus on the Lesson selector |
| Next Tab after the guide loads | Open the stable version | Hide phrase, translation and group text |

The same independent diagnostic and synthetic utterance ran on both assemblies. Both engines recognized “I would like to clarify the requirements before we start.” The permanent acceptance regression starts with two eligible attempts and a visible comparison, uses Enter on the result of real recognition, records focus immediately, then uses Tab. It also opens the complete-phrase recording step of the new lesson and checks the cleared recording state. The mounted regression holds the new revision digest open, checks focus, moves it elsewhere, releases the digest and verifies that focus stays where the learner moved it. [Before-and-after focus traces](../evidence/eng-v3-03d-02/rc1/keyboard.json) · [Failing mounted reproduction](../evidence/eng-v3-03d-02/rc1/before-regression.log) · [Passing regressions](../evidence/eng-v3-03d-02/rc1/rc1-regression.log)

## F2 · Sparse cut arrays

The cut validator visits every array index in order. A hole yields an undefined cut and fails integer validation before slicing. Previously a one-slot hole duplicated “one two three”. The regression covers a wholly sparse array, a hole before a valid cut, a hole after a valid cut, and the exact output of a dense array. Existing cases cover empty, repeated, reversed, fractional, nonfinite and out-of-range cuts as well as exact reconstruction with whitespace. The source containing the ten curated definitions matches the reviewed bytes. [Original resolver output](../evidence/eng-v3-03d-02/rc1/before-lessons.log) · [Corrected resolver output](../evidence/eng-v3-03d-02/rc1/after-lessons.log) · [Focused suite](../evidence/eng-v3-03d-02/rc1/rc1-focused.log)

## F3 · Lesson evidence

The corrected inventory was generated from the final experimental v3 manifest and packs with the runtime catalog and lesson resolver. The resolver check compares the generated catalog bytes to the normal site assembly, recomputes each canonical revision, checks each target and translation, and rejoins the original group slices. A separate browser check opens all ten lessons in the normal assembled site and compares the rendered text, translation, group order and selector IDs with those rows. The original inventory differed only in the translations for `trust` and `balance`.

| Lesson | Ukrainian translation from the final catalog |
| --- | --- |
| `trust` | Коли люди завчасно обмінюються інформацією, проблеми легше розв’язувати. |
| `balance` | Для мене баланс означає можливість працювати й жити в такому режимі тривалий час, а не уникати напруженої роботи. |

[Corrected ten-lesson inventory](../evidence/eng-v3-03d-02/rc1/lessons.json) · [Rendered rows and original discrepancies](../evidence/eng-v3-03d-02/rc1/lessons-rendered.json) · [Preserved original inventory](../evidence/eng-v3-03d-02/lessons.json)

## Verification

| Check | Evidence and outcome |
| --- | --- |
| Final RC1 root and v1 type checks | Both passed with zero errors and zero warnings. |
| Final RC1 regressions and v3 suite | Both correction regressions passed after failing on the original. 235/235 focused tests and 1,172 selected v3 tests passed. The full v3 suite recorded 19 product skips. |
| Independent fixtures | All 13 preserved recording-context diagnostics passed, including 2,682 target identities and revision hashes. Both of Astra’s mounted catalog/playback diagnostics also passed. |
| Final RC1 stable scripts and v1 suite | All 155 stable script checks passed. V1 passed 68/68. |
| Final RC1 browser acceptance | Chromium passed 235/235 and Firefox passed 237/237, including 39 Rhythm Training checks per engine. Both real Worker PCM comparisons matched all 63,360 prepared samples in that engine’s capture. |
| Final RC1 release checks | All three builds, pinned model verification, both site assemblies and site checks, 109 negative cases, promotion/rollback rehearsal and all nine product gates passed. Both site assemblies matched all 33 stable release files and all 44 compiled v3 files. All 143 protected files matched their baseline Git blobs. |
| Reused stable Windows application suite | 355 passed, one failed and 831 were skipped by product selection. The 5,000 ms timeout at `src/app/App.test.ts:185` occurred during IndexedDB pack recovery. Its test name and first error match seven earlier Windows logs. It remains failed under ENG-QA-01. |
| Standard Linux CI | Required on the exact independently approved commit before release. |

Only the earlier stable application suite result is reused as a product-suite outcome. RC1 changes the experimental guide, its cut helper, regressions and evidence. The final stable build and lock checks authenticate the frozen product. The local workflow ran its product suites sequentially with the repository's selectors and time budgets. The final supported-browser checks covered normal Practice and Phonetic Training, concealment, keyboard progression, desktop and 320 px layouts, playback interruption, late microphone grants and replies, comparison isolation and prepared PCM byte equivalence. Both engines independently reproduced the prepared audio bytes delivered to the Worker. The storage trace contained only the two intended committed preference writes. Both injected unexpected-write controls were rejected. The local runner used byte-identical copies of Astra’s keyboard and lesson probes in separate before/after directories so each could write its normal output. [Command records and browser results](../evidence/eng-v3-03d-02/rc1/verification.json) · [Original failed stable run](../evidence/eng-v3-03d-02/verify-stable.log) · [Historical timeout matches](../evidence/eng-v3-03d-02/final-windows-failures.json)

## Candidate and preservation

The full candidate contains fourteen files relative to the baseline. Since independent review, production edits are confined to `PronunciationPage.svelte` and `rhythm/lessons.ts`. Regression changes are in `PronunciationPractice.test.ts`, `rhythm/lessons.test.ts` and `scripts/acceptance/rhythm-training.mjs`. This handoff is the sixth path in the review delta. The candidate inventory gives exact paths, byte counts and SHA-256 hashes, including the handoff itself. The review, snapshots, diagnostics and raw evidence stay local. The Git index is empty. [Full candidate and RC1 delta](../evidence/eng-v3-03d-02/rc1/candidate.json) · [RC1 evidence manifest](../evidence/eng-v3-03d-02/rc1/manifest.sha256.json)

Before editing, the 13 original candidate files and every one of the 184 original manifest entries were verified and copied byte for byte. The original manifest, independent review and diagnostic sources and outputs were also copied. Final preservation checks rehashed the saved files and verified the original evidence and independent sources in place. [Original snapshot hashes](../evidence/eng-v3-03d-02/rc1/preserved.json) · [Final preservation check](../evidence/eng-v3-03d-02/rc1/preservation-check.log) · [Release-lock and protected-source hashes](../evidence/eng-v3-03d-02/rc1/release.json)

Browser input was synthetic and the Worker was real. These results exercise keyboard navigation, state transitions and audio transport. Human learning efficacy remains unmeasured. ENG-V3-03B rollback compatibility, both acoustic-research NO-GO decisions, the Data Readiness Gate and unresolved C15 carry forward.

**ENG-V3-03D-02-RC1 — READY FOR INDEPENDENT REVIEW**
