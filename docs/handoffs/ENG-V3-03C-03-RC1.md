# ENG-V3-03C-03-RC1 — Independent review corrections

**Status: BLOCKED — F2 verification remains unresolved.** F1, F3 and F4 corrections pass focused and complete browser verification. F2's unnecessary dependency initialization and double-unmount defects are corrected, but the complete stable command still fails. This handoff does not claim ready-for-review status or permission to publish.

| Finding | Disposition |
| --- | --- |
| F1, Firefox acceptance harness | Corrected and verified in complete Chromium/Firefox acceptance; failed attempts retained |
| F2, stable timeout and lifecycle | Confirmed isolation/lifecycle fixes; remaining complete-suite failures prevent closure |
| F3, published attribution | Corrected, all five exact translation pages and contributor histories published; positive/negative gates pass |
| F4, mode-specific copy | Corrected; Learn/Listen/Speak cancellation and word/phrase empty recognition regressions pass |

## Candidate and preservation

Base `1176bfac1154ab568bc37df561065de8c7f08dfa`; branch `feature/eng-v3-03c-03-phonetic-training`; worktree `.worktrees/eng-v3-03c-03`. This corrects [Astra's CHANGES_REQUIRED review](../reviews/ENG-V3-03C-03-ASTRA.md) without reopening either acoustic research milestone. The approved single-session/local-speech architecture remains in place.

Before editing, all 17 candidate files and all 73 inventoried evidence files matched their original byte counts and SHA-256 hashes. The original candidate files were copied byte-for-byte to `docs/evidence/eng-v3-03c-03/rc1/original-candidate/`. The original snapshot, manifest, handoff and review remain untouched. `preservation-before.json` records the review and its 38 root-level diagnostic files, including both baseline archives. The reviewer's comparison trees are read-only references; new diagnostic trees live separately in `.local/rc1-diagnostics/`. All new evidence is under `docs/evidence/eng-v3-03c-03/rc1/`.

## F1 — Synthetic capture infrastructure

**Confirmed defect:** the original finite source started before the collector connected. With delayed handoff, Firefox could drain that source below the unchanged 54,240-sample precondition while its track remained live. Astra reproduced this in baseline Practice, candidate Practice and Speak, with successful explicit Stop and real Worker submission. This is distinct from C15.

`scripts/acceptance/synthetic-capture.mjs` now starts its finite source only after the production recorder has resumed its context, assigned its message handler and connected the collector graph. It retains the intended speech, its half-second leading/trailing context and original count threshold, and supplies two additional seconds of trailing samples as in Astra's extended-fixture control. It requires actual collector delivery before the speech begins, plus source completion and the full sample threshold. Fixture completion, graph connection, first collector time, source start/end, raw count and source exhaustion are observable. No counts are fabricated; no timeout or production capture/preprocessing code changes.

The complete acceptance harness still clicks the actual Record and Stop controls. Both engines run a delayed 0.46-second handoff with the corrected producer and real pinned Worker. Firefox also deliberately reproduces the old finite-source shortfall, reports it, clicks Stop and verifies real Worker submission. Another regression ends the source before the planned capture window and requires an explicit failed precondition. Final cleanup stops tracks, prevents pending permission continuations from creating new graphs, closes producer/collector contexts and closes the test context/browser even on failure.

The first RC1 browser attempt (`browser-01-*`, with its exact harness sources saved alongside it) passed Chromium's 134 checks. Firefox reproduced the legacy shortfall at 50,688 actual samples and finalized through the real Worker, but the first corrected producer delivered zero blocks: its all-zero loop did not provide a usable collector handshake. The wait failed at the unchanged 30 seconds and cleanup passed. The final implementation removes that silent-source dependency and starts the mixed speech/context buffer at graph connection, verifies its leading context, and detects early exhaustion. This failure remains recorded.

The original failed Firefox acceptance and every RC1 attempt remain preserved. Real-worker cases establish transport/finalization, not pronunciation accuracy. Controlled transcript cases still test lexical UI behavior only.

**Final F1 verification:** `browser-02-chromium.json` passes all 134 checks; `browser-02-firefox.json` passes all 136. Firefox reproduces the legacy shortfall at 50,688 samples and then the corrected delayed handoff captures 86,272 samples against the unchanged 54,240 requirement (Chromium: 86,400). Its first collector block arrives 16 ms after graph connection, within the leading context. Both engines submit real PCM through Stop to the pinned Worker and return recognized text. Unexpected early exhaustion fails explicitly. Final track, producer-context and collector-context cleanup passes in both engines. Exact final harness sources are archived in `browser-02-source/`.

## F2 — Stable test cost and fixture lifecycle

**Confirmed unnecessary initialization:** the stable runner discovers the v3 tests, evaluates their static imports and executes suite registration before product-specific skipping. Traces of the original candidate show three evaluations of the expanded `PronunciationPage.svelte` graph; baseline has two. The added phonetic content/deck module is also evaluated. None is needed for the stable product's tests.

The three Pronunciation component suites now load their component, Svelte runtime and catalog data in `beforeAll` inside the existing `describeExperimental` suites. The new content/deck suite also defers its subject imports. Catalog/group construction moves into that setup. Every existing test and assertion remains; discovery, worker counts, timeouts, retry policy and product selection are unchanged. The corrected stable trace no longer evaluates the Pronunciation component graph.

The before/after diagnostics instrument disposable copies, not production source. They measure full-suite transform/setup/collection, module evaluation, Home import/mount/startup and two reloads, actual IndexedDB transaction completion, and host CPU/memory observations. Separate one-pass `vitest list --filesOnly` and `vitest list` probes measure discovery and collection wall time. The original matched Astra runs remain the primary reproduction of the 5,186/5,401 ms candidate failures against 3,702/4,028 ms baseline passes.

**Confirmed lifecycle defect:** the old Learn Again/Undo fixture registered cleanup after explicit reload closure and called asynchronous Svelte unmount without awaiting it. The diagnostic logs emitted `lifecycle_double_unmount` warnings on both baseline and candidate. Cleanup now unregisters the old fixture, drains pending persistence, awaits unmount, removes hosts afterwards, and returns one shared promise for repeat calls. Existing reload coverage now asserts idempotent closure and the remaining cleanup registration. Home reload/teardown also awaits persistence and unmount. The three touched Pronunciation fixtures await unmount as well.

**Not established:** the historical `node.remove is not a function` rejection did not reproduce in the bounded matched probes. Fixing the demonstrable lifecycle defects does not prove that rejection's complete causal chain. Other historical failures must be classified individually, not relabelled as environmental.

### Diagnostic attempts and interpretation

- `phases-before-*`: initial setup failed because a source-copy filter excluded the baseline tree. No valid comparison resulted.
- `phases-before-02-*`: valid baseline/original-candidate pair with matching instrumentation and unmodified test budgets.
- `phases-after-*`: invalid post-correction comparison; Git's ownership check stopped the complete RC1 overlay, but the initial driver continued. All output remains preserved and is excluded from after conclusions.
- `phases-after-02-*`: corrected post-change pair, reversed order (RC1 then baseline), with validated overlay and fresh Vitest caches. Preparation now stops on errors. Reviewer trees remain unchanged.

The valid before pair measured the Home test at 3,361 ms baseline and 4,714 ms original candidate. Candidate imports plus reload imports took about 2,108 ms versus 1,354 ms baseline; startup/restoration waits about 821 ms versus 544 ms. IndexedDB transaction totals were about 307 ms versus 243 ms, with nine transactions and none pending at the measured test end on both arms. This supports additional loading/scheduling cost, not a changed Home/IndexedDB algorithm. The corrected candidate measured 3,478 ms, with about 1,316 ms of imports and no eager Pronunciation component evaluation. This is evidence for removing the unnecessary test work, not proof that it alone explains every timing difference.

| Valid application-stage probe | Home ms | Pass / fail / product-scoped skips | Eager Pronunciation evaluations | Double-unmount warnings |
| --- | ---: | --- | ---: | ---: |
| Before: baseline | 3,361 | 355 / 1 / 771 | 2 | 9 |
| Before: original candidate | 4,714 | 355 / 1 / 785 | 3 | 9 |
| After: RC1 | 3,478 | 352 / 4 / 791 | 0 | 0 |
| After: baseline | 3,374 | 355 / 1 / 771 | 2 | 9 |

The baseline failure in both application-stage baseline probes was pack-recovery timeout. The after candidate also failed Home-only statistics, initial screen rendering and retained all-order restoration. These failures remain failures even though the target Home case passed that probe. See `phase-summary.json` for individual durations, phase traces and transaction totals. The corrected Home probe had nine completed transactions, none pending, totaling 237 ms. Aggregate collection time fell from 58.34 s in the before candidate to 50.21 s after, but these sums reflect parallel suites and cannot establish a single causal effect.

Separate discovery/collection wall times (baseline / original candidate / RC1) were 1.223 / 1.306 / 1.390 s and 16.623 / 21.153 / 22.321 s respectively. Collection wall time did **not** improve in that one-pass probe. `vitest list` suppresses the module console tracing, so its zero counters are not evidence of zero initialization; the full-run module traces establish the 2/3/0 result above.

The skip-count difference represents added v3-only cases under the unchanged product selection; those cases run in the complete v3 suite. No retry, timeout, worker-count or skip-policy adjustment was made.

The final uninstrumented complete `npm test` command still failed the target Home test at **5,627 ms**, plus pack recovery (6,411 ms), retained all-order restoration, ordinary Learn Again/Undo/reload, and the following Undo test's `['p1']` versus expected `['p2']` assertion. The assertion follows a timeout, but its causal chain is not established. This prevents treating F2 as fully resolved. Neither the earlier 3,478 ms pass nor a later passing diagnostic erases these failures.

### Final bounded complete-command comparison

`complete-after-*` runs the exact package-script source-check list followed by the complete application suite, once per arm, baseline then RC1. Both source-check stages pass 155/155. This supplements the application-stage probes above; no successful run was sought through repeated attempts.

| Arm | Source stage | Application wall time | Application pass / fail / product skips | Home result | Eager component / double-unmount counts |
| --- | ---: | ---: | --- | --- | --- |
| Baseline | 193.3 s | 77.23 s | 347 / 9 / 771 | FAIL, 5,474 ms | 2 / 9 |
| RC1 | 171.2 s | 79.41 s | 350 / 6 / 791 | FAIL, 5,098 ms | 0 / 0 |

Other Node workloads were observed concurrently (`complete-host-context.json`: 14 processes, four associated with this task). Host CPU/memory observations are in `complete-after-host.json`. This limits a causal timing comparison; it neither proves the cause of these failures nor explains earlier runs retrospectively. The target Home timeout is now also observed on baseline, without invalidating Astra's earlier candidate-associated results.

Both Home probes timed out with one pending IndexedDB transaction at the measurement point; completed transaction totals were 891 ms baseline and 60 ms RC1. These incomplete-test observations do not establish a database leak or performance regression. The Learn Again fixture had **zero pending opens at every traced teardown** on both arms. Its baseline retained two cleanup registrations after reload versus one after the RC1 correction. The earlier wrong-card assertion was not reproduced, and the hypothesis of a late pending fixture open was not confirmed. No speculative lifecycle correction was added. The historical `node.remove` rejection remains unreproduced and unexplained.

Every failed test in this final comparison is listed below; full names, durations and phases are in `complete-summary.json`, with full errors and the additional baseline hook timeout in the logs.

| Test / failure | Baseline ms | RC1 ms |
| --- | ---: | ---: |
| Shared header on every screen, one h1 | 24,127 timeout | Passed |
| Statistics on Home only | 5,512 timeout | 5,102 timeout |
| Home Learn / Learn Again / Undo / Reset / reload | 5,474 timeout | 5,098 timeout |
| Pack failure, IndexedDB preservation and retry | 15,043 timeout **and 10,000 ms teardown-hook timeout** | 10,592 timeout |
| Built-in content base path and index | 1,638, `from_svg is not a function` | 6,081 timeout |
| Preserved v1 link | 5,093 timeout | Passed |
| Render every catalog screen | 6,010 timeout | 5,284 timeout |
| Flashcards initial card and progress | 5,103 timeout | Passed |
| Flashcard flip, translation and example | 1,858, `from_html is not a function` | Passed |
| Distinct “consequently” learning identities across views/reload | Passed | 5,682 timeout |

The two Svelte module-function errors are observed baseline failures in this probe, not a proven explanation for `node.remove`. Pack-recovery timeout is repeatedly confirmed on baseline. Home and several other timeouts now occur on both arms. The uninstrumented RC1 wrong-card assertion and ordinary Undo timeout remain unresolved historical failures; passing those cases in this comparison does not erase them. **F2 cannot be closed from this evidence.** Further root-cause work is needed before ready status; test budgets, assertions and coverage have not been weakened.

## F3 — Published attribution

The native “Sources and lesson licence” disclosure explicitly credits **Wiktionary contributors and Eng Trainer lesson authors**, links the English entries, and includes the exact separate translation sources for **sin, bed, right, light and three** from `translation-review.json`. Each source has a named contributor-history link. The notice identifies CC BY-SA 4.0, the scope of the complete lesson text, normalized IPA, selected Ukrainian senses, omitted stress marks and original guidance/examples.

The existing two allowed URL literals are retained. An exact reviewed-path builder accepts only the twelve entry paths and five translation paths, optionally with `?action=history`. Source/content tests check positive destinations and reject unauthorized paths, extensions, queries and traversal. Existing placement negatives remain, with additional compiled negatives for unauthorized translation paths/actions. Browser checks inspect all lesson anchors and accessible attribution text. No network permission, CSP, fetch capability or audio-processing permission changes. [Architecture and full source list](../architecture/PHONETIC-TRAINING.md).

## F4 — Mode-specific copy

Learn/Speak Stop now says “Playback stopped.” Listen retains the replay/answer guidance. Empty recognition describes the selected target as a word or phrase through the existing `saying` value. Speak and individual-word Practice say “word”; phrase Practice says “phrase.” Unit and browser regressions cover these states. Feedback remains descriptive and lexical.

## Final verification

The actual `.github/workflows` workflow was inspected. Its Node 22 commands were run locally using Node 22.24.0/npm 10.9.9, unchanged test limits and worker configuration. No staging, commit, push, merge or deployment was performed.

| Verification | Result / evidence in `docs/evidence/eng-v3-03c-03/rc1/` |
| --- | --- |
| Focused content, Pronunciation, feedback and lifecycle tests | PASS, 112 tests in `focused-01.log`; a redundant newly added lifecycle case was subsequently folded into existing reload coverage, covered by the final full v3 suite |
| Root Svelte/TypeScript check | PASS, zero errors/warnings, `final-01-check.log` |
| Initial stable command | FAIL, source gate 154/155: obsolete hard-coded phrase-copy expectation; corrected to the shared word/phrase interpolation; `final-01-test-stable.log` preserved |
| Final complete stable command | **FAIL**, source checks 155/155 pass; application 351 pass, 5 fail, 791 product-scoped skips; `final-02-test-stable.log` |
| Final bounded complete-command baseline/RC1 comparison | **FAIL**, baseline 9 failed tests plus a hook timeout; RC1 6 failed tests; source checks pass on both; `complete-summary.json`, `complete-after-*.log` |
| Complete v3 suite | PASS, 1,128 pass / 19 existing product skips; `final-01-test-v3.log` |
| v1 type check / complete suite | PASS / 68 tests pass; `final-01-check-v1.log`, `final-01-test-v1.log` |
| All three builds | PASS; `final-01-build-stable.log`, `final-01-build-v3.log`, `final-01-build-v1.log` |
| Existing pinned Moonshine model verification | PASS; `final-01-model-verify.log`; no added model |
| Site assembly, site checks, assembly tests | PASS; `final-01-assemble.log`, `final-01-check-site.log`, `final-01-assemble-test.log` |
| Source/network boundary and negative checks | PASS, 109 negative cases; `final-01-check-negative.log` |
| Promotion/rollback rehearsal | PASS, local only; `final-01-rehearse-promotion.log` |
| Final product gates | PASS, all nine gates, including all 33 byte-identical stable release files; `final-01-check-products.log` |
| Initial RC1 complete browser attempt | Chromium 134 checks PASS; Firefox FAIL on silent-source handshake, with cleanup passing; `browser-01-*` retained |
| Final complete supported-browser acceptance | PASS, Chromium 134/134, Firefox 136/136; `browser-02-*.json` and logs |
| Contributor-history destinations | All five exact translation-history URLs returned 200 and the corresponding revision-history title; `history-link-check.json` |
| Rendered UI and accessibility inspection | `ui-inspection.md`, final browser screenshots and ARIA snapshots |

The builds and release gates cover the final production changes; subsequent harness-only changes do not alter release artifacts. Browser fixtures use synthetic speech and controlled recognition messages, with explicit real pinned Worker cases. No personal audio is in the evidence.

## Inventory and preservation

The exact candidate-relative-to-base file inventory, byte counts and SHA-256 hashes are in [RC1 review snapshot](../evidence/eng-v3-03c-03/rc1/review-snapshot.json). Its `rc1Delta` separately identifies files changed from the preserved original 17-file candidate. The protected Astra review is explicitly excluded from implementation ownership. The [RC1 evidence manifest](../evidence/eng-v3-03c-03/rc1/manifest.sha256.json) inventories all new local evidence, including diagnostic driver sources and both browser harness versions; it excludes only itself.

[Final preservation results](../evidence/eng-v3-03c-03/rc1/preservation-after.json) verify the 17 archived original candidate files, all 73 original evidence files, the original evidence manifest, the original handoff, Astra's review and all 38 inventoried root diagnostic files. The original review snapshot is among those preserved evidence files. Reviewer comparison trees and research worktrees were not modified. HEAD and branch remain the requested baseline/branch, with no changes staged. All 33 stable release files pass the byte lock, public v3 stays enabled, and production capture, preprocessing, Moonshine, Worker protocol, storage/backup formats and deployment configuration remain unchanged.

## Release limitations

- Standard Linux CI on the reviewed changes remains mandatory before deployment; Windows diagnostics cannot substitute for it.
- Local synthetic voices are not acoustically certified. Reference identification and text recognition do not assess phonemes.
- C15 remains unresolved. Both acoustic research NO-GO verdicts and the Data Readiness Gate remain in force. Original research worktrees are untouched.
- No additional model, scoring, learner-audio retention, persistent phonetic history, schema or backup-format change.
- Public routes and deployment configuration stay unchanged. The 33-file released-site lock remains authoritative.
- ENG-V3-03B rollback compatibility remains mandatory: prefer roll-forward; any rollback must understand persisted reference preferences, exports, recovery and reset. Do not delete learner data to permit an incompatible rollback.
