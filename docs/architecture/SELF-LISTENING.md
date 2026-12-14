# Self-listening and reference comparison

ENG-V3-03D-05A adds one **Your recording** disclosure to the existing Pronunciation recording area. Practice remains the default. The learner can listen first, record, and then play the local reference, replay their recording or compare them in sequence. The comparison always begins with an explicit click. The app never plays back a new result automatically.

## What is kept

The page creates [one playback controller](../../src/features/pronunciation/selfListening.ts) and passes a narrow retain/discard interface to the existing [practice session](../../src/features/pronunciation/session.ts). The controller holds one private `Float32Array`. The view receives duration, playback state, distinct local voice and audio output failures and the optional [Intonation contour](INTONATION-TRAINING.md). Only the private controller holds the replay samples. Discard cancels queued analysis and releases the contour as well as the clip. There is no list of recordings. The recognizer, the reference service and the settings store cannot retrieve the retained samples.

**Before recording** the page says “Your latest recording is kept temporarily in this page so you can listen to it. It is not saved or uploaded.”

The recorder requires a mono 16,000 Hz graph and delivers 32-bit floating-point PCM. “Original” means the output of that capture pipeline. The device, driver and browser can process the input before delivery. The capture limit remains 20 seconds. A full-size buffer holds at most 320,000 samples, or 1,280,000 bytes. These limits concern the retained array. While playing, one Web Audio buffer holds the same number of samples. Temporary capture chunks, preparation, model memory and internal browser or device copies have separate lifetimes.

1. A new attempt invalidates the previous recording before microphone permission, even when the request eventually fails. The session checks its attempt generation again after the recorder stops.
2. The existing level checks reject too-short, clipped or time-limit-interrupted attempts. Lost, cancelled, incomplete, non-finite, empty, detached and oversized inputs provide no replay. A complete quiet or steady capture can still help the learner check their microphone.
3. Before recognition preparation, the controller copies only the delivered sample view into its own bounded allocation. Duration is sample count divided by 16,000. Playback preserves amplitude, silence and sample order. No gain, speed change, fade or trimming is applied. The system can resample to the hardware output rate.
4. The original remains available for signal timing. The existing word or phrase preparation creates separate PCM for the pinned Worker. Its transfer can detach that buffer without affecting replay. After measurement the session releases its raw reference before waiting for the result. A failed or empty recognition leaves a completed recording available, including when a failed Worker must be reloaded. A learner can discard the audio while retaining the text, timing and previous eligible summary.

## One audio lifecycle

[PronunciationPage](../../src/features/pronunciation/PronunciationPage.svelte) gives all lessons one coordinated facade over the existing local [ReferenceSpeech](../../src/features/pronunciation/referenceSpeech.ts). The original service retains its local-English restriction, voice and rate settings and utterance identity checks. It receives only the selected reference. A missing voice or restricted reference disables reference and comparison controls. Self-playback remains independent. Synthetic speech can differ from a human realization.

Every playback request replaces any active operation. Starting a recording stops both kinds of playback. Acquisition, recording and inference block playback. A panel operation has a unique identity, which is revoked before cancellation, disconnection and context closure. Output starts only for the current operation. The output context is opened and resumed on the user's click. A comparison also waits for an explicit successful reference end. A stale callback, cancellation, failure, interrupted output or rejected resume cannot advance it. Stopping and collapsing the panel release output resources and keep the recording. Collapsing an idle panel leaves the lesson's own reference alone.

On discard or invalidation, playback stops first. The controller fills its private mutable array with zeros and releases it. It does not overwrite another owner's input, Worker transfer or browser-managed rendering memory. The browser and operating system provide no guarantee of physical erasure. No learner audio goes to a URL, file, backup, export, log, analytics, network, persistent store or cross-tab message. No additional recorder, model or external audio dependency is used.

## Context boundaries

The page's existing recorded target and timing scope link the session generation to the current visit. Selecting another activity, lesson, variant, exercise mode or incompatible catalog target cancels the old context. Canonically equivalent catalog replacements can keep it. Re-entering an old context creates no recording.

| Layout scope | Recording context and reference | Invalidation example |
| --- | --- | --- |
| Practice | Contract-1 target, including entry ID, form, normalized text and word or phrase policy | Choose another form or topic |
| Phonetic | Selected word of the current contrast in Speak, word policy | Switch word or enter Listen |
| Rhythm | Verified lesson and full phrase in the whole-phrase stage | Return to groups. Hiding text alone keeps audio and conceals the reference. |
| Word Stress | Verified catalog sentence or original teaching sentence, lesson and situation | Switch section, lesson or step |
| Sentence Stress | Complete sentence and current situation | Change the focus situation |
| Connected Speech | Verified lesson ID and pinned phrase in Speak | Change lesson or enter written practice |

The recording ends on explicit discard, attempt cancellation or replacement, exercise reset, observed model removal, hidden document, `pagehide` including a cached page, navigation or disposal. Practice can still finish a pending textual response after hiding. The independent permission to retain its capture is revoked immediately so even a delayed recorder stop cannot refill the slot. A different tab's model-cache removal becomes visible through the existing storage refresh. This release adds no cross-tab audio channel.

## Layout, accessibility and educational limits

[SelfListening.svelte](../../src/features/pronunciation/SelfListening.svelte) uses the existing native disclosure and [six version-1 layout records](PRONUNCIATION-UX.md). The only additional preference is a boolean `self-listening` in each activity's panel set. It defaults closed. Reset, Expand all and Collapse all work before a recording exists. Nothing about capture or playback opens a panel or writes a preference. Storage events synchronize layout alone. An older Connected Speech tab ignores the unknown field when reading. If that tab rewrites the same record, it drops the new field and the newer tab reverts to closed. Known choices and other activity records survive a normal toggle. A deliberate scoped reset still clears that scope.

The learner can operate the disclosure and buttons by keyboard. Cancel stays available while a microphone grant is pending. Discard focuses the persistent summary. Recording controls, errors and model prerequisites stay outside optional disclosures. A new attempt cannot move focus into a result. No playback control reveals a Phonetic answer, hidden Rhythm text, Stress answer or Connected Speech solution.

The learner makes the listening comparison. Recognition still reports observed words and can be wrong. [Speech Timing](SPEECH-TIMING.md) still describes signal energy, intervals and recognized-word pace. No sound alignment, acoustic assessment, pronunciation or fluency score, simultaneous shadowing, waveform or recording history is introduced.

## Privacy checks in CI

The playback controller and the session have no reason to transfer PCM to another tab, make requests, log samples or prepare a download. Two checks use the TypeScript parser to review code as data.

- The [repository tests](../../scripts/product-gates.test.mjs) in `npm test` check 12 source modules that handle or declare PCM, including the capture worklet, preparation, timing, playback and recognition. They flag direct references to `createObjectURL`, `BroadcastChannel`, `sendBeacon`, `fetch` and `console`. None of those modules gets an exception. A separate inventory check flags changes to the set of files that mention sample buffers or the PCM handoff.
- The [experimental-backup gate](../../scripts/product-gates.mjs) in `npm run check:products` checks the compiled Pronunciation page for the same interfaces. This bundle also contains the model installer and the Worker bootstrap. The installer may take the browser's fetch function as its fallback and use that binding once with the reviewed GET options. The bootstrap may check object URL support and create one JavaScript blob URL used to start the Worker and revoke the URL. The check follows local identifiers without requiring a particular minified spelling. The model cache and existing backup, recovery and layout checks remain separate. The worklet port, Worker message transfer and local Web Audio output are still available.
- The [negative suite](../../scripts/check-negative.mjs) appends one compiled fault at a time and assembles a matching site. Each of the five new controls requires one specific interface finding from the storage gate alone. A release-lock failure invalidates the control.
- The standard v3 tests exercise permission and recognition races, loss of the model on storage refresh, private array clearing, playback in both directions, panel collapse and the page's recognition guard. The guard is exercised through the real controller because the page already prevents these clicks during recognition.

These are checks of known code shapes. They recognize identifiers and literal bracket access. Computed names, indirect calls through other modules, a changed payload on a permitted channel or a new interface can escape this check. A change to bundling or local bindings can also require a review of the permitted forms. Browser observation and code review remain necessary. The checks establish neither exhaustive information flow coverage nor physical erasure.

The browser runs observed `pagehide` and exercised a synthetic persisted event. Neither browser actually restored a document from the back-forward cache. A real restoration remains unverified. See the [RC1 verification record](../handoffs/ENG-V3-03D-05A-RC1.md).

## Verification

The standard v3 suite exercises the controller, recording generation, result lifetimes, six layout scopes and concealment. The [compiled browser probe](../../scripts/acceptance/self-listening.mjs) requires the authorized synthetic fixture and a prior assembled Connected Speech worktree. It compares the real worklet stream to the Web Audio source buffer and independently prepares the same input for comparison with the real Worker's transfer. It uses a controlled local speech-synthesis stub for ordering and failures. It observes storage, export and request boundaries and closes and reopens a persistent test profile. This verifies the submitted samples and lifecycle. Voice quality, hardware fidelity and actual human speech are outside the evidence. See the [verification handoff](../handoffs/ENG-V3-03D-05A.md).
