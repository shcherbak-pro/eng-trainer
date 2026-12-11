# Rhythm Training and echo practice

Rhythm Training is the third activity inside v3 Pronunciation. Practice opens by default. The learner listens to a complete phrase, echoes suggested thought groups one by one, then listens to and repeats the whole phrase. Recording is optional and requires an explicit click. Group echoes use no microphone.

## Pilot lessons

The ten lesson definitions in `rhythm/lessons.ts` contain a stable lesson ID, catalog entry ID, expected spoken-target revision, title, split positions and a short teaching cue. All ten refer to existing contract-1 phrase targets of kind `text`. The screen reads the spoken text and Ukrainian translation from the selected Practice item. Slashes below mark suggested group boundaries for this inventory.

| Lesson and ID | Catalog entry | Revision | Suggested groups |
| --- | --- | --- | --- |
| Welcoming a group (`welcome`) | `presentation-phrase-001` | `fc323b247dac` | Good morning everyone, / thank you for joining. |
| Asking about lunch (`lunch`) | `small-talk-coffee-04` | `18f07447eec7` | That looks good. / What did you order? |
| Inviting someone along (`weekend`) | `small-talk-weekend-05` | `c5d10779517e` | I'm thinking of going for a walk later. / Would you like to join me? |
| Clarifying a point (`clarify`) | `presentation-phrase-025` | `030b5ca22fb5` | Before we go further, / let me clarify one thing. |
| Connecting cause and result (`trust`) | `topic-teamwork-004-when-people-communicate-earl` | `74f871d2d40b` | When people communicate early, / problems are easier to solve. |
| Making a plan (`walk`) | `conditionals-first-01` | `8e2dbd1c8fc2` | If I finish work early, / I'll go for a walk. |
| Contrasting two goals (`contrast`) | `presentation-phrase-050` | `94ab1ece46be` | The goal is measurable improvement, / not perfect automation. |
| Saying goodbye (`farewell`) | `small-talk-event-06` | `b73ad3168990` | It was great talking to you. / Enjoy the rest of the event. |
| Closing a presentation (`feedback`) | `presentation-phrase-080` | `fb1ebaaa96ab` | Thanks again, / and I’m looking forward to your feedback. |
| Giving a personal view (`balance`) | `topic-work-life-balance-015-for-me-balance-is-about-sust` | `ca69ed105133` | For me, / balance is about sustainability, / not avoiding hard work. |

A cut is the zero-based index of the first non-whitespace word of the next group. For example, a cut of 3 in the greeting puts “thank” at the start of group two. The resolver slices the original string at those positions, retaining separators with the preceding group. Joining the untrimmed slices with the empty string reproduces every character of the target. Display and synthesis trim the edges of an individual group. Punctuation inside it stays intact. Invalid, repeated or unordered cuts yield no groups.

Only a unique phrase-group item with the expected entry ID, kind and a translation can qualify. A linked word cannot supply a missing lesson. The page uses the existing `targetRevision` to verify the selected item's canonical SHA-256 revision before enabling the guide. A missing, changed or unverifiable reference leaves the lesson selector available. A request counter prevents an older asynchronous verification from installing a lesson after another selection. A catalog refresh with equivalent text and playback permissions keeps the current step, playback and recording. If revised homograph guidance makes the reference ambiguous, synthesis stops and the sequence discards the remaining groups. The unit fixtures verify unique definitions, pinned revisions, exact reconstruction and the intended group texts against generated v3 content.

## Playback and learner controls

The guide uses the page's existing `ReferenceSpeech` instance and `ReferenceControls` for complete phrases and individual groups. The service explicitly selects an eligible local English voice and applies the shared speed setting. A saved voice that becomes unavailable follows the existing reference policy. In the absence of eligible playback, learners can still read and practise the written guidance.

The opening step plays the complete phrase on request. The group step shows which group is selected. After playback, Replay identifies whether it will repeat the selected group or the complete phrase. Previous and Next let the learner choose how much time to spend with it. The completion message invites an echo only after synthesis reports that the utterance ended. An optional sequential preview starts at the first group and starts each subsequent group on completion of the preceding utterance. Stop, a new selection, a changed voice or rate, leaving the activity and disposal interrupt playback. No step starts a microphone or times a learner's echo. At the final step the learner can play the complete phrase again and move focus to the normal recording or model controls.

Concealment removes the complete reference, translation, group text and lesson-specific cue from the rendered guide. The ordered group labels, selected state and controls remain available. The whole-phrase lexical comparison returns when guidance is shown. A completed learner transcript and its numerical timing report remain available for review. Restart clears the attempt and comparison, restores text and returns to the opening step.

## Recording ownership and limits

The page owns one reference service and one practice session across all three activities. Its existing Record handler stops reference playback and requests a normal phrase recording. During acquisition, recording and recognition, playback controls are disabled. Selecting another lesson or activity cancels the current attempt, clears its outcome and eligible comparison, and stops playback. A rhythm activity scope includes the lesson ID and canonical target revision. The RC2 recording guard checks the actual target, policy and scope together. Acquisitions and Worker replies remain bound to the existing session generation. A hidden Rhythm Training page clears its recording state and stops playback. Disposing the page releases the session and model.

The final review uses the same Worker, lexical alignment, sample clock, energy classifier, pause definition, recognized-word pace eligibility and latest-two comparison as Speech Timing. A group is a suggested unit of meaning. A speaker may connect groups, repeat them differently or choose other boundaries. Separately synthesized groups can sound different from the complete utterance. Synthesis completion is the device's signal to continue. The application does not measure a learner's group timing or match words to audio intervals. There is no rhythm, fluency, stress or pronunciation score. [Speech Timing](SPEECH-TIMING.md) · [Phonetic Training](PHONETIC-TRAINING.md)

Lesson choice, guide position, concealment, reference playback and attempt comparisons are transient. The only preferences used here are the existing reference voice and speed. No new learning entries, histories, audio assets, model, backup fields or storage writes are introduced. ENG-V3-03B rollback compatibility, both acoustic NO-GO decisions, the Data Readiness Gate and unresolved C15 continue to apply.
