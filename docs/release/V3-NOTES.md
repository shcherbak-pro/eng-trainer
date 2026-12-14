# English Trainer v3 candidate release notes

**Status on 14 December 2026** — feature freeze. Stable v2 remains at the main address. V3 is a separate preview. These notes describe the stabilization candidate. Publication and the change of default version require separate approval.

## What v3 adds to v2

- **Pronunciation** brings together Practice, Phonetic Training, Rhythm Training, Stress Training and Connected Speech. You can listen, repeat with Echo or speak along with a local voice in Shadowing on supported phrases.
- **Your recording** lets you replay one temporary take or compare it by ear with a reference. Intonation plots estimated pitch for eligible Echo takes. Practice includes optional illustrative examples.
- Optional panels remember six independent layouts, including separate word and sentence stress layouts.
- **Backup** checks and exports saved learning records for the three versions and can recover each version separately into an empty learning library. Its files exclude speech models, audio and optional panel layout.

## Stabilization changes

- Hidden entries stay out of the daily card. **Show hidden** lets you inspect them. Choose **Show** on an entry before marking it learned or adding it to Focus. Showing an item restores eligibility without restoring earlier marks. You can still remove marks left on hidden items by an older version.
- After a temporary reset failure, a new edit or navigation that saves the last page cancels the pending reset. The app reports that reset was not completed and keeps earlier edits for saving. Confirm again in Settings if you still want to reset.
- Input and playback errors give more specific next steps. Keyboard focus follows recording controls when they are replaced. The final Connected Speech prompt has clearer wording.
- V3 protects multi-record saves against interrupted submission and checks related records for Learn Pass changes, hiding, learning, Focus and reset. A reset is announced only after the browser commits it. A conflict leaves changes unsaved. Record them, finish other saves, close duplicate tabs, reload and reapply your changes deliberately. Continue to use one tab for learning.
- Chart timing, pitch mapping, gaps, keyboard readout and the placement of guided examples have additional regression checks. The pitch estimator and recognition model are unchanged.

## Before switching

Open the version that holds your work in the original browser profile. Keep a complete backup outside the browser before installing the model. V3 does not import or combine existing v2 records automatically. Progress, collections and settings in one version remain separate from the other. A missing device voice can require a new selection.

Browser storage can be evicted. Installing a speech model needs additional space even when the estimate looks sufficient. Recognition can return no words. Reference audio can leak into the microphone in Shadowing. Pitch can have gaps or octave errors. None of these results assesses the learner. Treat a missing or interrupted recording as a reason to check input and try another take.

See the [first-use, troubleshooting and recovery guide](V3-GUIDE.md).
