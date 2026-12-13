# Listening-only Shadowing in Pronunciation

ENG-V3-03D-05B-03 · Experimental v3 · Candidate for independent review

## Decision

Offer **Echo** and **Shadowing** on complete phrase targets. Echo stays selected on entry. In Shadowing the learner wears headphones, speaks along with one named local English voice, stops, then decides whether to listen to the recording. The page explains that the microphone may pick up the reference. Echo remains the route to recognition feedback.

The earlier feasibility experiment found that the reference alone could produce the full expected transcript in both tested browsers. A successful transcript cannot identify the speaker. The owner found simultaneous practice useful with headphones and heard only their own voice on replay. That observation covers one setup. A separate silent-input replay remains outstanding. Neither the pilot nor the synthetic browser tests establish acoustic isolation. The design makes no assessment of pronunciation, fluency, timing, similarity or speaker identity.

## Where the method is available

[PronunciationPage](../../src/features/pronunciation/PronunciationPage.svelte) uses the same resolved target and whole-phrase eligibility as existing practice. No new activity, lesson, target, persisted method or panel key is introduced.

| Existing layout scope | When Shadowing is available |
| --- | --- |
| Practice | Multiword targets in phrase groups, using the selected spoken form |
| Rhythm Training | Verified whole phrase after the group steps |
| Word Stress | Complete reference sentence in Speak |
| Sentence Stress | Complete reference sentence in Speak |
| Connected Speech | Verified phrase in Speak |
| Phonetic Training | Never |

Single words, word groups outside phrase practice, verbs, group drills and written exercises keep their existing flows. Written answers stay concealed. A hidden Rhythm guide stays hidden. Changing the lesson, target revision, spoken form, situation, stage or activity invalidates the old attempt. Normal Next and Next lesson controls continue to advance the existing lesson. An equivalent catalog refresh preserves the target identity.

Choosing Shadowing clears the ordinary outcome, timing and previous recording, stops any preview and prepares the capture worklet. Only a trusted click or keyboard activation on **Start Shadowing** or **Record again** can request input. The permission prompt belongs to the browser. The learner may preview first and change the existing voice, speed and microphone choices. A specific microphone must match the device returned by the browser. A missing or unnamed local voice prevents capture. There is no fallback to a network voice.

[ShadowingControls](../../src/features/pronunciation/ShadowingControls.svelte) keeps the existing privacy notice, input and reference state, limit, Stop, Cancel and errors outside optional panels. Escape cancels a busy attempt. After Stop the existing **Your recording** panel keeps its saved state. Its controls play the reference, play the original recording, compare in that order, stop output, repeat or discard. The learner opens a closed panel. No automatic replay occurs.

## One narrow exception to playback exclusion

[The coordinator](../../src/features/pronunciation/shadowing.ts) owns one attempt object with an AbortController, one recorder request, a pinned voice identity, the granted capture and its timers. Object identity is the authority for every deferred completion. The page creates two instances of the existing recorder to keep the Shadowing worklet independent of Echo model preparation. Inactive preparation can hold a suspended context. Only one stream may be live. Both use the existing mono capture graph and collector. There is no microphone monitor routed to speakers.

- During ordinary startup, capture and recognition, lesson preview and private playback remain excluded. While the Shadowing attempt exists, the same guard refuses all ordinary reference, recording and comparison starts, including before permission and during Stop.
- Only the coordinator can request the concurrent utterance. It calls [the local voice service](../../src/features/pronunciation/referenceSpeech.ts) directly after input advances. Lessons get the guarded service. The voice service checks the selected identity again at dispatch and ties start and completion to the current utterance.
- Before either capture request, preview and replay are stopped. If the browser still reports queued or speaking synthesis, the microphone stays off. The learner must click again. No queued callback can initiate recording.
- Model setup, installation, removal and active Echo work cannot start a simultaneous attempt. Returning to Echo revokes the attempt and clears the slot. The previous Echo model, if already loaded, can still serve a subsequent ordinary attempt.

| Phase or event | Contract |
| --- | --- |
| Preparing | Worklet preparation has a 10 s deadline. Failure closes the context and offers Retry. No device request occurs. |
| Permission | Explicit Start creates the identity. Permission and recorder startup together have 20 s. The recorder stops all tracks from any late grant. |
| Input | Every 50 ms check visibility, eligibility, live unmuted input, elapsed time and frame progress. No first frame or no further progress for 1.5 s discards the attempt. |
| Starting | The first positive increase in recorded duration issues exactly one reference. Require the current utterance's start callback within 4 s. Refusal, error or completion before start discards the attempt. |
| Speaking | Stop may retain a valid clip. Normal reference completion enters the tail phase and leaves the microphone active. A missing completion cannot extend the recording limit. |
| Tail | The learner finishes and presses Stop. No second utterance and no automatic Stop on a normal reference end. |
| Stopping | Stop before reference start acts as Cancel. Otherwise stop output and release input, allow at most 2 s for the PCM result and recheck ownership and context. Cancel can still revoke it. |
| Cutoff | From live capture, the elapsed-time watchdog and the 320,000-sample limit independently discard the attempt. A returned buffer at the cap is also rejected. |
| Cancel or failure | Revoke identity before aborting, clear timers, detach the mute handler, cancel capture, stop speech, drop audio. A stale callback cannot start, retain or cancel anything in a newer attempt. |

Timers are browser deadlines subject to event-loop scheduling. Sample counts measure delivered worklet input. Synthesis events give browser state only and cannot measure acoustic onset or intelligibility.

## Data flow and cleanup

The coordinator accepts no recognizer, timing pipeline, result callback, persistence service or transport. Entering the screen still checks the existing model installation state. No model download, Worker initialization, inference or sample transfer is required by Shadowing. Ordinary model controls stay separate. Entering Shadowing clears prior recognized words, lexical comparison and Speech Timing. No text, metrics or score is derived for the learner.

A deliberate Stop may hand one finite mono Float32 clip at 16,000 Hz to [Self-listening](../../src/features/pronunciation/selfListening.ts). It must be at least one second and strictly below the 20 s cutoff. The existing level check rejects excessive clipping. Quiet input remains replayable for a silent leakage check. This is a validity check, with no recognition preprocessing, normalization or trimming. Self-listening makes its own bounded copy. The coordinator clears its returned buffer on every completion path. Web Audio receives the same samples for explicit playback at normal speed. The cap is 320,000 samples per capture, with one completed slot and transient working copies for capture and playback.

Replacement, Discard, cancellation, failure and context changes invalidate the recording. Changes to microphone choice, voice identity or rate invalidate simultaneous audio. Hiding the page, pagehide, navigation, model removal and disposal release the relevant resources. Leaving the method closes its recorder. Ordinary panel collapse stops that panel's output and keeps a valid slot until a discard boundary. No callback restores a prior method or starts a new recording. Browser permission may outlive a stream and can be revoked in site settings.

No audio enters a database, preferences, cache, export, backup, telemetry, log, cross-tab channel or network request. A learner's deliberate panel and voice setting changes still use the existing settings contracts. Logical release and best-effort overwriting do not guarantee physical erasure by the browser, OS or device.

## Verification and release limits

See the [candidate handoff](../handoffs/ENG-V3-03D-05B-03.md) for browser observations, source and runtime mutation controls, evidence locations, rollback and the owner-only checks required before a release recommendation. The experimental browser launcher and research harness are outside the product.
