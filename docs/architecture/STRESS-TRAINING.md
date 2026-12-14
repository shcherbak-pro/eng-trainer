# Word and Sentence Stress Training

Stress Training is the fourth activity in v3 Pronunciation. Learners can read an example, answer a written question, hear an ordinary local reading, repeat it and optionally record the complete sentence. Practice opens by default. The guide, written questions and listening are available before recognition-model installation.

## Word Stress pilot

The eight lesson IDs distinguish dictionary senses. The heavier, underlined letter group is the spelling cue for the syllable with primary stress. Learn gives the syllable number and labels its spelling cue. It also lists the cues for the unstressed syllables. Learn and Practise explain that exact sound boundaries can fall elsewhere. Practise associates this explanation with the written question before any answer is selected. Capitals in the spelling column indicate the written exercise key.

| Lesson ID | Spelling guide and broad US IPA | Meaning in this example | Complete reference sentence |
| --- | --- | --- | --- |
| `record-noun` | **REC**·ord /ˈrɛkɚd/ | a saved account · запис | We kept a record of the call. |
| `record-verb` | re·**CORD** /rɪˈkɔrd/ | capture sound · записувати | May I record our conversation? |
| `present-noun` | **PRES**·ent /ˈprɛzənt/ | a gift · подарунок | We wrapped the present for our neighbor. |
| `present-verb` | pre·**SENT** /prɪˈzɛnt/ | show or explain to an audience · представляти | I will present our findings on Friday. |
| `object-noun` | **OB**·ject /ˈɑbdʒɛkt/ | a physical thing · предмет | A metal object fell out of the bag. |
| `object-verb` | ob·**JECT** /əbˈdʒɛkt/ | voice opposition · заперечувати | I object to the proposed delay. |
| `agenda` | a·**GEN**·da /əˈdʒɛndə/ | plan of topics · порядок денний | Here is the agenda for today. |
| `meeting` | **MEET**·ing /ˈmitɪŋ/ | gathering for discussion · зустріч, нарада | A short written update can save a long meeting. |

Primary stress is marked with /ˈ/ immediately before the stressed syllable. The IPA is broad and rhotic. /r/ represents the English approximant, /ɚ/ a reduced r-colored vowel, /ɛ/ the DRESS vowel and /i/ the FLEECE vowel. Length marks are omitted. In many US readings the /t/ in *meeting* sounds like a flap. The unstressed ending of *present* can have a syllabic consonant. The noun *object* illustrates that a syllable without primary stress can retain a full vowel. The spelling chunks join to the written word. They are cues for rehearsal and do not describe a unique acoustic boundary. These three noun/verb pairs have a lexical contrast. Learners should check other words individually.

### Source checks and rights

US sense, syllable count and stress were reviewed against the Cambridge Advanced Learner’s Dictionary & Thesaurus and Cambridge Academic Content Dictionary, credited to Cambridge University Press. Each row below identifies the pronunciation and meaning sources for the corresponding lessons. Baruch College’s teaching resource independently lists all three noun/verb pairs. [Cambridge symbol guide](https://dictionary.cambridge.org/help/phonetics.html) · [Baruch College, Nouns & Verbs](https://tfcs.baruch.cuny.edu/nouns-and-verbs/)

| Lessons | Pronunciation and meaning |
| --- | --- |
| Both *record* lessons | [US readings](https://dictionary.cambridge.org/pronunciation/english/record) · [Senses](https://dictionary.cambridge.org/us/dictionary/english/record) |
| Both *present* lessons | [US readings](https://dictionary.cambridge.org/pronunciation/english/present) · [Senses](https://dictionary.cambridge.org/us/dictionary/english/present) |
| Both *object* lessons | [US readings](https://dictionary.cambridge.org/pronunciation/english/object) · [Senses](https://dictionary.cambridge.org/us/dictionary/english/object) |
| *Agenda* | [US reading](https://dictionary.cambridge.org/pronunciation/english/agenda) · [Sense](https://dictionary.cambridge.org/us/dictionary/english/agenda) |
| *Meeting* | [US reading](https://dictionary.cambridge.org/pronunciation/english/meeting) · [Sense](https://dictionary.cambridge.org/us/dictionary/english/meeting) |

The dictionaries are copyrighted references consulted for lexical facts. Eng Trainer supplies its own short meanings, Ukrainian glosses, spelling cues, instructional wording and six teaching-only word examples. No permission to redistribute dictionary entries, recordings or exercises is assumed. The project includes none of those assets. The other two word examples use existing catalog targets and their translations. Catalog material continues to carry the existing v3 content notices. Feature code, catalog assets and original teaching prose receive no new licence through this activity.

## Sentence Stress pilot

Each situation asks for a distinction the speaker wants to make. The written exercise offers the target words for that lesson. Its answer applies to that particular prompt. In conversation, a speaker can emphasize a different detail or use more than one accent. Words, punctuation and spelling stay the same when learners compare two readings. The contexts and Ukrainian interpretations are original teaching material. The British Council activity documents the instructional principle. Its example, audio and exercises are not used. [British Council, Same sentence, different meaning](https://africa.teachingenglish.org.uk/classroom/pronunciation/same-sentence-different-meaning)

| Lesson ID and sentence | Suggested word | Situation and Ukrainian interpretation |
| --- | --- | --- |
| `report` · I need the report today. | I | Identify the person who needs it. Звіт потрібен саме мені. |
| | need | Correct an assumption that it is optional. Звіт справді необхідний. |
| | report | Someone offers slides. Мені потрібен саме звіт. |
| | today | Someone offers delivery tomorrow. Звіт потрібен уже сьогодні. |
| `agenda-focus` · Here is the agenda for today. | agenda | Identify the document someone mistook for minutes. Це саме порядок денний, а не протокол. |
| | today | Distinguish this agenda from yesterday’s. Це порядок денний на сьогодні. |
| `coffee` · Would you like to grab a coffee? | you | Clarify whom you are inviting. Запрошення адресоване саме тобі. |
| | coffee | A different drink was discussed. Цього разу пропоную каву. |
| `work-update` · A short written update can save a long meeting. | written | Specify the update format. Пропоную письмове повідомлення. |
| | long | Identify the kind of meeting that takes too much time. Йдеться про тривалі наради. |
| `evening-walk` · If I finish work early, I'll go for a walk. | early | Specify when work must finish. Для прогулянки важливо закінчити роботу раніше. |
| | walk | Clarify the activity after a friend expects a run. Я планую саме прогулянку. |

Four existing entry/revision pairs supply the catalog sentences. The same agenda and meeting entries also serve the two word lessons. Imported catalog replacements must resolve to the unique phrase and pass its canonical revision check. A changed or missing mapping disables that reference. The six short homograph examples and the report sentence belong exclusively to the teaching layer. They create no catalog entries or learner history. [Lesson definitions](../../src/features/pronunciation/stress/lessons.ts) and [catalog verification](../../src/features/pronunciation/stress/lessons.test.ts)

## Implementation and result ownership

`stress/lessons.ts` defines the section, stable lesson ID, primary syllable or ordered emphasis situations, and a complete-sentence source. Written choices come from syllable positions or explicitly identified words. The validator checks the whole utterance, spelling reconstruction, primary index, unique focus occurrences and context explanations. Sentence highlighting preserves punctuation and whitespace. Practise omits the IPA, visual answer and teaching cue. Selecting an answer produces written feedback. Answer feedback is transient.

`lessonReference.ts` shares Rhythm Training’s existing unique phrase lookup and canonical revision check. The parent page verifies the selected catalog reference using a request generation. Late verification cannot publish an older reference or move focus. Target identity comes from the existing revision contract for catalog sentences. Teaching-only references use the exact sentence and lesson ID. The Speech Timing scope also includes the Stress activity, section, lesson and situation. Two readings of exactly the same words therefore have independent transient comparisons. The existing recording guard still includes actual phrase policy, target and timing scope, and the session owns its attempt generation.

`StressTraining.svelte` renders the guide and forwards choices to the page. A context change cancels the shared session, clears its outcome/comparison and stops synthesis. Equivalent target updates keep the active capture. The page supplies its existing local-only reference service and voice/rate controls. Replay, cancellation, context changes and disposal invalidate old playback callbacks. Record stops reference playback before starting acquisition. Starting, recording and recognition disable playback. Page hiding cancels the current Stress attempt. Navigation and disposal release resources through the same session. The page sends the existing phrase preparation policy to recognition, and sends no exercise answer or intended stress to the Worker.

The lesson selector persists through revision verification. Enter on the recording result’s Next lesson focuses that selector. Written exercise completion can move directly to Listen and Echo, with focus on the persistent step control. Manual Stop in Stress focuses the recording heading while the Worker finishes. Learners who move on keep their focus. The guide communicates the selected syllable or word in text as well as through visual emphasis.

## What the audio can establish

Playback submits only the complete, conventionally written sentence. Context can help a device voice choose a homograph reading. Device voice accent and lexical choice can vary. Visual highlighting supplies no prosody instruction to synthesis, and a device reading does not demonstrate the requested focus. Text-based identification and learner-controlled echoing work independently of the recognition model. The lesson never asks the learner to identify a synthesized stress contrast by ear.

Optional recording uses the pinned local Moonshine Worker, existing lexical alignment and eligible Speech Timing feedback. The transcript can be wrong. The energy timeline, recognized-word pace and latest-two comparison describe a recording. The product does not map signal intervals to lexical syllables or certify a learner’s word or sentence stress. The existing storage, backup, recovery and rollback contracts continue to apply. Both acoustic-research NO-GO decisions, the Data Readiness Gate and unresolved C15 remain in force. [Speech Timing](SPEECH-TIMING.md) · [Rhythm Training](RHYTHM-TRAINING.md) · [Phonetic Training](PHONETIC-TRAINING.md)
