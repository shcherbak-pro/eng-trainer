# ENG-V3-03D-05A · Self-listening and reference comparison

## Review boundary

This is an unstaged implementation in `.worktrees/eng-v3-03d-05a` on `feature/eng-v3-03d-05a-self-listening`. It starts from the actual [PR #23](https://github.com/shcherbak-pro/eng-trainer/pull/23) merge on main, `771ec41ba0bb105513939574a8b071042920facf`. The PR head was `15626dfba7de2632d9904718b526ad8331aa8be7`. Both trees were `a200954ce9b927e619a9136e546c515d8972160e`. The remote ref, GitHub merge record and local Git tree agreed before implementation. [Workflow 49027138141](https://github.com/shcherbak-pro/eng-trainer/actions/runs/49027138141) and Pages deployment 8502229678 succeeded on that merge. The live v3 entry referenced `index-Dn4iUdtt.js`, and `PronunciationPage-RG7jB8_i.js` matched SHA-256 `4534ac884b9e03cf73381a79ac0486a8ce59e68b69a6a37316545ce562a14d68`.

**Independent review is required before staging or publication.** Standard Linux CI must run on the subsequently reviewed commit. The previous milestone's workflows do not qualify this change.

## Learner experience and ownership

[Architecture and lifetime contract](../architecture/SELF-LISTENING.md) · [Layout](../architecture/PRONUNCIATION-UX.md)

Practice is still the default. Each of the six recording contexts uses the existing local speech service, recorder and session. The learner sees the temporary retention notice before recording. The closed-by-default **Your recording** panel shows captured duration, lets the learner play either source or hear the reference followed by their own recording, and offers Stop, Record again and Discard. No result starts playback. When the panel is open, the repeat control appears inside it. Discard keeps the transcript and descriptive timing. The learner decides what they hear. No waveform, automated phonetic judgment or history was added.

The session gives the output controller a private copy of valid mono 16 kHz Float32 capture before preparation. Playback keeps both edges, signal amplitude and playback rate. The maximum retained allocation is 1,280,000 bytes. Playing temporarily adds a Web Audio buffer of the same sample count. This bound excludes the existing transient capture, preparation, browser and model allocations. Cancellation, hidden pages, pagehide including a cached page, disposal, reset, observed model removal, replacement and incompatible exercise changes invalidate the audio. Explicit discard stops playback and zeroes the private array. Browser or physical memory erasure cannot be guaranteed.

Valid quiet captures, empty recognition and technical recognition failures can still be replayed. Interrupted, clipped, too short, out-of-bounds and invalid captures cannot. A separately revocable attempt number prevents a late stop from restoring hidden audio even when Practice finishes pending text recognition. Returning from a whole Rhythm phrase to thought groups now invalidates the incompatible recording. Equivalent catalog updates, ordinary panel changes and Rhythm's hide-text option preserve a valid context.

## Evidence map

The local [evidence directory](../evidence/eng-v3-03d-05a/) is excluded from Git. Paths below are relative to that directory.

| Evidence | What to inspect |
| --- | --- |
| `baseline.json`, `public.txt`, `prior-assemblies.json` | GitHub and public checks, source inventories for the three earlier browser builds |
| `changed-files.json`, `candidate-inventory.json` | All 22 paths including this handoff, byte lengths, raw SHA-256, Git blob IDs and unstaged status |
| `tested-code.json`, `release-inventory.json` | Exact tested code and build, stable files, protected paths and pinned artifacts |
| `browser-summary.json`, `verify-listen/{chromium,firefox}.json` | Per-attempt capture and playback hashes, prepared and transferred hashes, duration, layout and storage traces, cleanup and screenshots |
| `final-layout/{chromium,firefox}.json` | Keyboard behavior, concealment, restart, controls during recognition, earlier build compatibility |
| `spoken-targets.json`, `targets.log`, `lessons.json` | Canonical target identities, hashes and Connected Speech reference validation |
| `stale-corrected.log`, `stale-corrected.log.json` | Isolated negative mutation and unchanged test/configuration hashes |
| `verification.json`, `verify-*`, `standard-*`, `release-*`, `final-*` | Individual commands, timestamps, versions, logs and exit codes |
| `memory.json` | Instrumented output boundaries, private buffer size and zeroing on release |
| `evidence-hashes.json` | Byte length and SHA-256 for each other file in the local evidence directory |

The exact inventory compares every other tracked file to its original Git blob, verifies LF for candidate text, and checks the assembled trees by path, size and SHA-256. The new files and modifications remain in the worktree. No release files, settings, database or recovery code, target definitions, model, microphone pipeline, preparation, timing calculation, lexical alignment, CI configuration, test budget or dependency version changed.

## Browser verification

The compiled loopback site used the existing synthetic ENG-V3-03B `clarify.wav` fixture (SHA-256 `de860e43b8c3d779982df8e2800aa0d39dceac142576f2c8097e4efc928e6b49`). No real microphone was used. The speech-synthesis stub provided a local English voice and controlled callbacks. Web Audio rendering, capture worklet, transfer and the pinned Moonshine Worker were real. This checks the samples submitted for playback and inference, without assessing a person's pronunciation, hardware output fidelity or the quality of a real synthetic voice.

Chromium 159.0.8154.6 and Firefox 159.0 each passed ten full recording cycles, 45 named checks plus exact assertions, with 14 screenshots per engine. The browser profiles used 94-character paths. The table shows sample counts from one actual capture per scope, including the separate recording after reopening. Each cell gives original samples followed by the number sent for recognition.

| Context | Chromium | Firefox |
| --- | --- | --- |
| Practice | 118,784 → 63,360 | 118,400 → 63,360 |
| Phonetic Training | 119,040 → 61,920 | 118,400 → 61,760 |
| Rhythm Training | 118,912 → 63,360 | 118,400 → 63,360 |
| Word Stress | 118,912 → 63,360 | 118,400 → 63,360 |
| Sentence Stress | 118,912 → 63,360 | 118,400 → 63,360 |
| Connected Speech | 118,912 → 63,360 | 118,400 → 63,360 |
| Practice after relaunch | 119,040 → 63,520 | 118,400 → 63,360 |

The browser probe validated the full raw sample count and SHA-256 at both direct and sequential playback, unit rate, zero detune and duration from samples. The expected recognition bytes came from applying the unchanged policy to that same worklet stream. The submitted Worker buffer detached on transfer. Separate captures can differ by one or more worklet frames.

Both engines exercised a pending permission cancellation and late grant, interruption in both directions, stop and failed voice callbacks, panel collapse, cross-tab updates, hidden document and persisted pagehide events, an in-memory learning backup, explicit discard, navigation between contexts and model removal. The tests checked the backup's JSON before file save and blocked the download. Neither audio nor layout appeared in it. Recording and playback produced zero observed storage writes and no network requests. The probe rejects an injected session-storage write. Explicit confirmation installed seven model-cache entries. Explicit removal deleted the same seven entries and the cache. Each observed layout gesture made only the expected scoped change. Restart used an actual browser close and relaunch on the same origin and short disposable profile. Saved panel choices survived. No audio survived reload or reopening. A new recording respected collapsed result panels.

The new panel adds one boolean to each existing version-1 layout record. A same-origin Connected Speech tab ignored the new field. Its explicit rewrite of that activity dropped the unknown field and the newer tab returned to the closed default. The old tab preserved the other known choices and unrelated activity records. The replay itself never crossed tabs. The separate layout run also loaded UX-01 and ENG-V3-03B on that origin. These checks reused existing earlier assemblies after verifying their complete archived inventories of 44, 44 and 39 files for Connected Speech, UX-01 and ENG-V3-03B respectively. Pinned model files came from the prior local cache and were reverified against the manifest. No earlier green test result substitutes for a candidate run.

[Chromium desktop](../evidence/eng-v3-03d-05a/verify-listen/chromium-practice-1280.png) · [Chromium 320 px](../evidence/eng-v3-03d-05a/verify-listen/chromium-practice-320.png) · [Firefox desktop](../evidence/eng-v3-03d-05a/verify-listen/firefox-connected-speech-1280.png) · [Firefox 320 px](../evidence/eng-v3-03d-05a/verify-listen/firefox-connected-speech-320.png)

## Standard verification

| Check | Local result |
| --- | --- |
| Focused v3 regression | 298 of 298 passed across 12 files |
| Repository scripts | 157 passed, including the added namespace binding regression |
| v3 suite | 1,244 passed on the repeat under the same settings. The first run passed 1,243 and timed out in lazy navigation. |
| Stable suite | **Full Windows suite failed twice.** The first run passed 355 of 356. The second passed 352 of 356. |
| v1 suite | 68 passed |
| Type checks | Both projects reported zero errors and zero warnings. The root check covers the shared v2 and v3 sources. |
| Production builds and assembly | Stable, experimental and v1 builds passed. Five pinned model files verified, plus the licence at assembly. Production and test site checks passed. |
| Negative checks and product gates | 117 negative checks including all 115 existing cases and two replay storage faults. All nine gates passed. |
| Promotion and rollback | Passed locally. All 33 frozen stable files match the release lock. The 44-file experimental build matches the one tested in both browsers. |
| Spoken targets | All 2,682 identities and revision hashes match, covering 2,047 distinct canonical inputs. The aggregate SHA-256 on both sides is `7e769773fe59ed976246bad8f27598491d65b5172983ac9553a0f26dcde22934`. |

**Open Windows test failures.** The first stable run timed out in `App.test.ts:185`. On the one complete repeat, the same case, `App.test.ts:226`, `App.home.test.ts:230` and `retainedLearning.test.ts:70` exceeded the original 5,000 ms. The repeat also logged Svelte's `lifecycle_double_unmount` warning during application startup. In the first v3 run, `App.product.test.ts:187` exhausted the existing wait for lazy navigation. The full v3 repeat passed. The source and budgets for these cases are unchanged.

I ran those three complete stable files together once with the default configuration. All 42 tests passed. `windows.json` verifies the affected test files and configuration against the baseline. `windows-focused.log` records the diagnostic. Both full Windows failures stand. The cause of the timeouts remains unconfirmed. The candidate needs independent review and a complete standard Linux run on the reviewed commit before release.

### Gate and cleanup checks

The initial assembly exposed a layout gate bug. This build's minifier chose `$r` for the versioned prefix. The earlier regular expression matched the suffix `r`. This caused four negative-control failures, two rehearsal failures and the backup isolation gate failure in `standard-*`. The prefix match now recognizes the entire JavaScript identifier. The new test accepts correct bindings with leading or internal dollar signs and rejects suffix aliases for each of the three storage operations. `identifier/red.log` and `identifier/green.log` show the regression before and after the correction. The correction changed only `scripts/product-gates.mjs` and its test. `identifier/delta.json` verifies that all 44 v3 build files and the browser inputs stayed identical. The namespace, whitelist and permitted operation counts remain unchanged.

The two added release controls inject a database recording writer and session-storage serialization. In the separate stale-restoration mutation, replacing the revocable retention permission with the current attempt number restored two seconds of audio when a hidden capture finished late. The standard session regression rejected that mutation. Exactly one test failed and the other 52 passed. An instrumented Web Audio boundary observed source stop, disconnect and context closure before each full-size private buffer was cleared on replacement, discard and disposal. The original input remained intact.

The tests used Node 22.24.0 and npm 10.9.9 on Windows. The product suites ran serially with the tracked configuration, package locks, product selection, workers, timeouts and assertions. The v3 suite includes the original layout-isolation regression. The root and v1 `npm ci` logs each report seven existing audit findings (one moderate, four high and two critical). Dependencies were left at the locked versions.

## Earlier runs and limitations

- The initial focused run caught 12 failures from extra controls before a valid capture. The empty state now shows a short explanation. The next type check caught circular inference and an unsupported array method in the new test doubles. The fixes kept the original assertions and compiler target. Original logs remain under `initial-*` and `second-*`.
- The initial browser probe double-installed a storage observer. The following run reached the explicit Delete model step, where the original zero-write check correctly rejected the model-cache deletions. The final probe installs the observer once per document and checks that separate operation against the seven original keys and the named cache. The zero-write requirement for recording and playback is unchanged. Both exploratory traces remain under `probe-*` and `capture-*`. The early layout runs used an intermediate build. The final runs supersede them.
- The first isolated stale-restoration control omitted the content-quality inputs and failed during content generation. `stale.log` preserves the error. The corrected copy includes those tracked inputs. Its test and product configuration match the worktree.
- Windows is the local test environment. The historical Windows suite timeouts in Home statistics and lazy Pronunciation navigation remain unresolved. The historical model cache-write failure also remains open. Earlier evidence strongly supports the Windows path-length hypothesis without proving causality. The short profile paths here do not establish a fix. No OS setting was changed.
- ENG-QA-01, C15, the separate UX-01 layout selector P3, both residual compiled-gate bypass shapes (a second assignment or a Disclosure alias) and the minor Closing wording ambiguity remain open. The existing v3 layout-isolation regression remains active. Prior HTTP 403 and bot-protection limitations on pronunciation sources stand. No curriculum or pronunciation citation changed.
- Both acoustic-research NO-GO verdicts and the Data Readiness Gate remain in force. No shadowing, intonation training, audio uploads, persistent audio storage or learner recording history are authorized by this change.

**ENG-V3-03D-05A — IMPLEMENTED / READY FOR INDEPENDENT REVIEW**
