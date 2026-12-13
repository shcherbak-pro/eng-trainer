# Pronunciation layout

The v3 Pronunciation page starts with activity and layout selection, followed by the active lesson, reference, exercise step and answer or playback controls. Practice puts the topic and reference before model setup. The recording area follows the exercise that owns it. A learner can reach setup from Rhythm, Stress and Connected Speech through **Go to recording controls**.

## Panels

| Header or contents | Activity | Default | What remains visible when closed |
| --- | --- | --- | --- |
| Reference voice and speed | All, in modes offering playback settings | Closed | Play, Stop, unavailable-voice guidance and applicable TTS limitations |
| Sound contrast | Phonetic | Open | Word pair or listening controls. Before an answer the exercise withholds the explanation and lesson attribution together. |
| Phrase guidance | Rhythm | Closed | Phrase, translation, stage, group selection and Echo controls. The separate hide-text exercise control also conceals the phrase guidance. |
| Pronunciation notes or Situation meaning | Word Stress or Sentence Stress | Open | Target and context, step, spelling-cue qualification, relevant learn cue, ordinary synthetic-voice qualification and written choices. Practise withholds the teaching key until the answer permits feedback. |
| How the sounds connect | [Connected Speech](CONNECTED-SPEECH.md) | Closed | Complete phrase, translation and essential cue. Practise withholds marking, notes, sources and Continue until a correct answer. |
| Lesson sources or Sources and lesson licence | Stress, Phonetic or Connected Speech | Closed | Exercise and attribution header when eligible |
| [Your recording](SELF-LISTENING.md) | All six recording contexts | Closed | Duration when available. Closing stops panel playback and preserves the temporary recording. |
| Transcript and word comparison | All recording contexts with recognized words | Closed | Result available, retry and next. The header contains no recognized text or answer. Empty recognition, capture failure and repair instructions stay visible. |
| Speech Timing | Eligible phrase recordings | Closed | A short availability summary. Expanded content groups duration, pace, low-energy intervals, timeline and the previous eligible attempt. |
| Read interval times | Inside Speech Timing, when measured | Closed | Graph and signal-energy caveat when the parent is open. The interval list supplies a text equivalent for every run. |
| Model, storage and licences | All | Closed | Model status, download/load/repair controls, confirmation, cancellation and actionable errors. Expanded content includes model removal, storage estimates, notices, licence links and file checks. |
| First-use guide and technical information | All | Closed | The site-wide preview banner and the page’s on-device recognition note. Expanded content includes profile/backup guidance, device/browser limitations, reporting, build details and version links. |

The recording indicator, selected microphone, input-level meter, pending recognition, Stop and Cancel stay outside disclosures. File installation still requires the existing affirmative backup acknowledgement.

## Preference contract

A single activity owns one localStorage item. The prefix is `eng-trainer.v3.pronunciation.layout.v1.`. The six suffixes are `practice`, `phonetic`, `rhythm`, `word-stress`, `sentence-stress` and `connected-speech`. Each item uses schema version 1. For example, a learner who closes Word Stress notes can save the following value.

```json
{"version":1,"panels":{"explanation":false}}
```

Panel identifiers are `voice`, `guide`, `explanation`, `sources`, `model`, `preview`, `transcript`, `self-listening`, `timing` and `intervals`. The activity inventory restricts applicable keys. Missing fields use the defaults in the table. The same semantic preference follows each lesson in that activity. Voice and rate *values* keep their existing product setting. Whether to *show* those controls is activity-specific, so a learner can keep them open for phonetic contrasts and closed for ordinary Practice.

The reader accepts only boolean values for known panels and version 1. Other fields, malformed JSON and unknown versions fall back to validated fields or defaults. Reading or rendering performs zero writes. A summary activation saves a boolean. Expand and Collapse all apply to the named activity, including currently unavailable panels such as a future result. Reset removes that activity’s item, including malformed data. Repeating an identical saved choice avoids a duplicate write. An incompatible future schema should use a new versioned namespace.

Storage events update open same-origin tabs without writing back. A gesture reads the current activity record before applying its change. Simultaneous edits to the same record follow the browser’s last write. Separate activities use separate keys. A blocked read or failed write switches the affected activity to memory for the life of the document, including route navigation. A later document hydrates what its browser can read. Normal persistence is local to the origin and browser profile.

## Learning state and compatibility

The settings and backup contracts enumerate accepted learning records. Recovery validates each product’s database section, and v1 backup reads its two named localStorage keys. Layout stays outside these contracts. The v3 learning database, version, backups, previews and recovery operations need no new records. ENG-V3-03B can use the same profile and learning backups while ignoring these keys.

**Reset layout to defaults** affects the selected activity’s presentation only. **Reset learning progress**, reference-setting resets, model removal and backup recovery retain the independent layout preference. Clearing the site’s browser storage removes it. The persisted payload contains only schema and panel booleans. Audio, measurements, transcripts, selected answers, exercise progress and pending work live in their original transient contexts.

The compiled product gate permits one localStorage accessor and one prefix-bound get, set and remove call in the lazy Pronunciation bundle. Existing restrictions continue to cover every other token, including legacy key names. Negative controls inject an incorrect namespace, an additional write, an unrelated removal, a duplicate Connected Speech key, a conflicting registry entry and a working scope alias. The gate follows the compiled assignment into hydration, disclosure context and bulk actions. Only Stress splits one activity into two scopes. The other activities retain their own scope. The scope mutation uses a matching build and assembly so the storage gate must catch it independently. The browser observer checks the complete write sequence during synthetic recording and recognition.

## Disclosure behavior

The reusable component uses native `details` and `summary`. Pointer, Enter and Space activate the same explicit preference command. Hydration and storage events set the open state directly. Content remains mounted. A collapse that encloses keyboard focus first focuses the summary. Result callbacks have no layout or focus command. Disclosure state never participates in spoken-target selection, recording generation or the timing comparison key. Closing Your recording stops its own playback, including on a storage event. An earlier application can omit the new boolean when it rewrites the same activity. This restores the closed default for that panel.
