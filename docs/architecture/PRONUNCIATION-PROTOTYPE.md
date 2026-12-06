# Pronunciation prototype (ENG-V3-02, stage A)

The experimental product has a first Pronunciation screen: the learner picks a phrase, records it, and reads what a speech recognizer heard. The recognizer is a downloaded model that runs in the browser.

This is a prototype. Since ENG-V3-PREVIEW-01 it is published as a **test preview** at `/eng-trainer/v3/`: see [The published test preview](#the-published-test-preview). No build contains a speech model, and the stable product is unchanged. How products, routes and the released-site gates work is in [Products and routes](PRODUCTS-AND-ROUTES.md). How the model's place in the browser's storage is managed (ENG-V3-R1B) is in [Model storage safety](MODEL-STORAGE-SAFETY.md).

## What it does, and what it does not

| It does | It does not |
|---|---|
| Record one phrase or one word from the microphone, after a click | Score, grade or judge pronunciation |
| Show the text to say with the transcription and the translation that the learning material has | Write a transcription that the material does not have, or look one up |
| Read the text aloud with a voice of this device, where the browser has one | Use a voice that sends the text to a server |
| Name the microphone that is recorded, and let the learner choose one | Take another microphone in place of a chosen one |
| Show the level of the sound that arrives while recording | Show that level as a mark of how the learner speaks |
| Cut the silence before and after the speech away before recognition | Change the model, the Worker or the way the recognizer decodes |
| Recognize the recording on this device | Send audio or text to any server |
| Show the recognizer's text, a separate word comparison, and offer to record again | Treat matching words as proof of correct pronunciation |
| Tell apart: no speech found, no words recognized, a technical failure, a text | Present a recognition without words as a wrong pronunciation |
| Download the model from the local prototype server, after a click and a confirmation, and only with room for it | Use a browser's own recognizer or any cloud service |
| Delete the downloaded model on request, and nothing else | Store a recording, a result or a history |
| | Mark anything as learned |

The result reads "The recognizer heard: …". A recognizer can mishear correct speech and can turn a mispronounced word into the expected one, and the screen says so.

## Running it

```text
npm run prototype:build     builds all three products and assembles them locally (.site-test/)
npm run prototype:model     once: downloads the pinned model (31.9 MB) into .local/models/
npm run prototype:serve     http://127.0.0.1:4173/eng-trainer/v3/#pronunciation
```

Open the address in a new, empty browser profile, for example:

```text
chrome --user-data-dir=<a new, empty folder> http://127.0.0.1:4173/eng-trainer/v3/#pronunciation
firefox -profile <a new, empty folder> -no-remote http://127.0.0.1:4173/eng-trainer/v3/#pronunciation
```

- `prototype:model` contacts one outside host, the Hugging Face Hub, from this computer. A browser never does: the prototype server hands out the files from `.local/models/`.
- The server answers this computer only (`127.0.0.1`). It sends static files and no policy header, as GitHub Pages does.
- `npm run dev:v3` also shows the screen, but without the page policy described below. Use the built product for anything that concerns the network boundary.

## Why real profiles are excluded

Browser storage of one origin shares one quota and one eviction exposure. A model cache of 47 MB can put the learning data of v1, v2 and v3 at risk.

- Since ENG-V3-R1A a backup file can be made, and each product can be recovered from it ([Backup and recovery](BACKUP-AND-RECOVERY.md)).
- Since ENG-V3-R1B a download starts only when the browser's estimate shows room for the model and headroom for learning data, and after a confirmation ([Model storage safety](MODEL-STORAGE-SAFETY.md)). The estimate is approximate and nothing is reserved, so a later save can still be refused for lack of room.

Neither stops a browser from removing a site's data, and the application cannot see whether a backup file exists. Until ENG-V3-PREVIEW-01 three controls kept every model away from profiles with real data: the product was not published, no build contained a model, and a download was offered on a loopback address only. The owner then approved a published test preview. What holds now:

1. **The product is published as a test preview**, at one address. Its route has `"publish": true`. Taking it down is one reviewed change: revert the commit that published it. That restores `"publish": false` together with the checks that were written for an unpublished route, and the gates then refuse a site that holds any file below `v3/`. Changing the flag alone is not enough: the tests and the negative checks are written for the committed value and stop the workflow until they are changed with it.
2. **No build contains a model file.** A gate fails on one. The model is added in one declared directory, `/eng-trainer/v3/models/<model id>/`: by the production assembly for the published site, and by the local prototype server.
3. **A download is offered in two places only**: on a loopback address (`localhost`, `127.0.0.1`, `[::1]`), and on the approved deployment, named by its scheme, host and path. On any other host or path the screen says that no download is offered.

The application cannot tell a browser profile made for testing from a personal one. So the choice is the tester's, and the screen asks for it before anything is downloaded: a separate profile for the first tests, and a backup file first where a profile holds learning data that matters.

## The published test preview

ENG-V3-PREVIEW-01 publishes the experimental product at `https://shcherbak-pro.github.io/eng-trainer/v3/`, so that testers can try the screen without a local setup. It does not change the model, the runtime, the Worker or the recognition.

**The address is public.** The entry page asks search engines not to list it, and the stable product and v1 do not link to it. Neither is access control. The screen says that the address is public.

**Where the model comes from.**

- [`scripts/prototype/fetch-model.mjs`](../../scripts/prototype/fetch-model.mjs) downloads the five pinned files from the model hub, at the pinned commit, to `.local/models/`. It follows a redirect only to the hub's own storage hosts, and keeps a file only when its size and SHA-256 are the pinned ones. The workflow runs it before the assembly.
- [`scripts/model-assets.mjs`](../../scripts/model-assets.mjs) proves each file again and copies it to `site-dist/v3/models/<model id>/`, with the model's licence notice as `LICENSE.txt`. A missing or wrong file refuses the assembly before anything is deleted.
- The gate on the released site then compares that directory with the same list: six files, each by path, size and SHA-256. Anything missing, changed or extra below `v3/` stops the upload, and so does a model file anywhere else ([Products and routes](PRODUCTS-AND-ROUTES.md#gates-on-the-released-site)).
- The files are not in Git and not in a build. A browser asks for them on the site's own origin. It never contacts the model hub, and the page policy is unchanged: `connect-src 'self'`.

**Where a download is offered.** [`downloadLocation.ts`](../../src/features/pronunciation/downloadLocation.ts) names the approved deployment: `https:`, the host `shcherbak-pro.github.io` on its default port, and a path below `/eng-trainer/v3/`. The comparison is exact. A copy of the build on another host, on another path of that host, or over plain HTTP offers no download. A product that is promoted to another route offers none either, until a new deployment is approved. The loopback address keeps working for development.

What a download needs is unchanged and does not depend on the place: the learner's confirmation, room by the browser's estimate, the lock of the model cache, and the size and SHA-256 of every file ([Model storage safety](MODEL-STORAGE-SAFETY.md)).

**Licences.** The model card of `onnx-community/moonshine-tiny-ONNX` at the pinned commit states the MIT licence, and the licence file of the Moonshine repository states it for the English Tiny model. `onnxruntime-web` is under the MIT licence too. The notices are in [`src/features/pronunciation/licences/`](../../src/features/pronunciation/licences/): the model's, the runtime's, and the runtime's third-party notices as its release 1.31.1 publishes them. The build publishes all three, and the screen links to them.

**What the tester is told.** The entry page of the experimental build shows an "Experimental v3" banner above the application, on every screen. The Pronunciation screen opens with a notice (experimental, public address, recognized on the device, a result can be empty or wrong and is not a score) and with first-use guidance: the browser profile and the backup file, the size of the download, the microphone, the tested browsers, the known limits, and the address for reporting a problem. That address is the only address of another site in the feature. It is a link that the tester follows, and nothing requests it.

**What was tested, and what was not.** The first-use flow in Chromium 159 and Firefox 159 on a Windows 11 desktop, in new browser profiles and with synthetic speech. Not Safari, not a phone or a tablet, and not a real voice.

**What stays open.** Publishing the preview resolves none of the open questions: the [observation after a reload](MODEL-STORAGE-SAFETY.md#open-observation-a-recording-after-a-reload) (C15), the cause of the owner's two empty recordings with a real voice, and the accepted limits of [speech input](#speech-input). A model in an ordinary profile is now possible on the approved deployment. Its risk is the one that [Model storage safety](MODEL-STORAGE-SAFETY.md#backup-installation-and-eviction) describes, and the screen states it before a download.

## Parts

Everything is in `src/features/pronunciation/`, which only the experimental product is built from.

| Part | Files | Role |
|---|---|---|
| Screen | `PronunciationPage.svelte`, `session.ts`, `practiceItems.ts` | States, the order of things, retry and cancel, what the reference card shows |
| Reference voice | `referenceSpeech.ts` | Listen, with a voice of this device only. See [Pronunciation practice](#pronunciation-practice-eng-v3-03a) |
| Spoken targets | `spokenTarget.js` | What an entry asks the learner to say, and the revision of that |
| Recording | `capture/capture.ts`, `capture/levels.ts`, `capture/pcm-collector.worklet.js` | Microphone and its name, the list of microphones, 16 kHz mono samples, the input level, level checks, release |
| Preparation | `capture/preprocess.ts` | Offset removal and trimming of a finished recording, before the recognizer. See [Speech input](#speech-input-eng-v3-02a-r2) |
| Model files | `models/pinned-files.json`, `models/pinned.ts`, `models/verify.ts`, `models/store.ts`, `models/install.ts` | Pinned list, SHA-256 check, model cache, installer |
| Model storage | `models/capacity.ts`, `models/exclusive.ts`, `models/management.ts` | The browser's storage estimate, room for a model, the request to keep data, one change of the cache at a time |
| Recognizer | `recognition/types.ts`, `recognition/localMl.ts`, `recognition/bootstrap.ts`, `recognition/recognizer.worker.ts`, `recognition/lockdown.ts`, `recognition/moonshine.ts`, `recognition/tokenDecoder.ts` | Provider interface, Worker start, the Worker, decoding |

### Order of things

```text
open the screen          nothing is downloaded, nothing is asked. The storage estimate and the model cache are read
click "Download"         the estimate is read again -> a question: the numbers, the backup, a confirmation
confirm                  room is asked for before each file -> pinned files -> size and SHA-256 checked -> model cache -> marker
                         Worker started -> files read from the cache and checked again -> model loaded
                         recorder script loaded
                         (all network use ends here)
click "Record"           microphone permission -> recording, at most 20 seconds. The screen names the microphone and shows the input level
click "Stop"             microphone released -> level checks -> preparation (offset, silence before and after) -> samples to the Worker -> text
click "Record again"     the same, with a new recording
leave the screen         microphone, audio context and Worker are released
```

A recording that is silent, shorter than one second (0.6 s when the text to say is one word), distorted or cut by the time limit is not recognized; the screen says why. So is a recording in which the preparation finds no speech. A result that arrives after Cancel, after a new recording started or after the screen was left is dropped.

## Speech input (ENG-V3-02A-R2)

### Why

An investigation with synthetic speech (2026-12-04) found that the model answers with no words when the speech begins later than about one second after the recording starts. Up to 1.0 s the text was right, from 1.2 s on it was empty, every time. A constant offset of 0.1 under the signal had the same effect. Silence after the speech did no harm, and neither did a low level.

A person who chooses Record and then reads the phrase begins later than one second. So the recording is prepared before it is recognized.

This does not say why the owner's two real recordings were empty: they were not kept, by the rule of the pilot, and cannot be looked at. It does not explain the open observation after a reload either. Both stay open.

### The preparation

`capture/preprocess.ts` is one pure function on the page side: 16 kHz mono floats in, the same out. It has no dependency, keeps nothing and uses no browser interface. The Worker, the model and the decoding are unchanged.

1. **Check.** The input must be a non-empty list of 32-bit floats, every value a number. Anything else is a technical failure.
2. **Offset.** The mean of the recording is subtracted.
3. **Activity.** Blocks of 20 ms, every 10 ms, are measured twice: by how far their samples move around the mean of the block, and the same for their fast changes, which is where quiet consonants such as "s", "f" and "th" show. A block is active when either measure is more than twice that of the quiet blocks of the same recording (its tenth percentile). Where the quiet blocks are digital silence, a block is active from a thousandth of the loudest lasting part on. There is no fixed threshold.
4. **Sounds.** Active blocks that are no more than 0.2 s apart are one sound. A sound counts when it has six active blocks or more, which a sound of about 50 ms has. A click is shorter.
5. **Cut.** Everything from the first to the last sound that counts is kept, with 0.3 s before and 0.3 s after (0.2 s before when the text to say is one word: [One word](#one-word)). Pauses inside are not touched, whatever their length. The cut edges fade over 5 ms.
6. **At least one second.** A short word keeps more of what follows it, then of what precedes it, until the result is one second long or the recording ends.
7. **Check of the result.** What is handed on must hold at least one sample, and every sample must lie between −1 and 1. The steps above give nothing else. It is checked all the same, and a result that fails is a technical failure.

| What it finds | What happens |
|---|---|
| Lasting sound that stands out clearly: four times the quiet level or more | The recording is cut as above |
| Sound that stands out, but less than four times: speech close to the noise | Nothing is cut. The whole recording goes to the recognizer, without its offset |
| A sound that is steady from beginning to end: silence, a hum, a fan, noise | The recognizer is not asked. "No speech was found" |
| Only sounds shorter than a word: a click, a knock | The recognizer is not asked. "No speech was found" |

**It removes silence, and nothing else.** From the level of a block and the time a sound lasts, it cannot tell a word from a breath, a cough or a chair: a quiet "No." and a breath look alike. So it does not try. Every sound that lasts as long as the shortest word is kept, however quiet it is next to the rest and however long the pause after it. No sound is weighed against another. When it is not sure, it keeps the audio.

Three things changed in ENG-V3-02A-R2-RC1, after an independent review showed that quiet words were removed:

- **No sound is passed over.** Until then, a faint sound that stood alone before the rest was taken for a breath. That removed quiet first words such as "No." and "Please.".
- **Each block is measured around its own mean.** Speech has a mean of its own, so the mean of a recording is not the level that its silent parts sit on. Measured around the recording's mean, that remainder counted as the quiet level, and quiet words stayed under the threshold.
- **Lower thresholds.** Twice the quiet level, where it was three times. A thousandth of the loudest part, where it was a fiftieth, and only next to digital silence.

The price is in [Limits](#limits): a breath or another lasting sound long before the speech is now kept too, and the recognizer may then give no words.

### What the screen says after a recording

| Result | When | Shown as |
|---|---|---|
| `heard` | The recognizer gave words | "The recognizer heard: …", with the two cautions |
| `empty` | The recognition ran to its end and gave no words | "The recognizer gave no words". It says that this is a limit of the recognizer and not a result about the pronunciation |
| `no-activity` | No sound, or no speech found. The recognizer was not asked | A notice with the reason, and "The recognizer was not asked." |
| `unable` | No usable recording: too short, too long, distorted, no microphone | A notice with the reason, as before |
| `failed` | The preparation or the recognizer failed technically | An error notice: "This is a technical problem. It is not a result about your speech." |

With a text and with a recognition without words, the screen gives three times: how long the recording was, how much of it the recognizer got, and how long the recognition took.

### The microphone

- **Its name.** While a recording runs, and after it, the screen shows the label of the track that the browser really gave.
- **A choice.** The recorder reads the browser's list of audio inputs. It opens no device for that and asks for no permission. A browser gives the names only after the microphone was allowed once, so the choice appears after the first recording. A device that is connected or removed changes the list by itself.
- **Exactly the chosen one.** A chosen microphone is asked for with `deviceId: { exact }`. When the browser cannot give it, the recording fails and the screen says that no other microphone was used. What the browser gave is compared with the choice once more. The choice is changed by the learner only. It is not stored: after a reload the browser chooses again.
- **The input level.** While recording, a bar shows the recent peak of the sound that arrives, in decibels. After two seconds without any sound the screen says that no sound is arriving. The bar is a level, not a mark, and the screen says so. It is outside the region that a screen reader announces, because it moves all the time.

There is no playback of a recording and no history of attempts.

### What was measured

Everything was measured with synthetic speech: two voices, three speeds, 1 to 22 words.

**Which speech is kept**, at signal level, in 1,989 recordings: quiet first and last words at a quarter, a tenth and a twentieth of the level of the sentence, with pauses of 0.3 to 2.5 s; quiet first and last consonants; one and two words alone; a level that changes inside a phrase; pauses of up to 8 s; sounds before the speech; silence before it; an offset and a hum. Among them are the 105 recordings of the review.

| | Before RC1 | Now |
|---|---|---|
| Recordings in which a whole word or phrase was not handed on | 333 | 4 |
| Recordings in which a word lost a part at an edge | 76 | 8 |

The twelve that are left are a last word at a twentieth of the level of the sentence, over noise nearly as loud as the word. See [Limits](#limits).

**What the recognizer answers.** The first measurement: eleven clips in 260 conditions with speech, each given to the page's own recognizer as recorded and as prepared. Chromium 159 and Firefox 159 gave the same answers.

| | As recorded | Prepared, before RC1 | Prepared, now |
|---|---|---|---|
| The clip's own words, exactly | 104 | 236 | 218 |
| No words | 150 | 15 | 35 |
| Silence of 2, 3 or 5 s before the speech: exact | 7 of 33 | 33 of 33 | 33 of 33 |
| Speech that begins within 0.3 s: exact | 22 of 22 | 22 of 22 | 22 of 22 |
| A breath before the speech, three conditions: exact | 10 of 33 | 33 of 33 | 15 of 33 |

Against the recording as it was, 119 conditions are better now, 139 the same and 2 worse. The two are under noise at 3 dB below the speech, where nothing is cut and only the offset is removed. Against the preparation before RC1, the loss is the breath: it is kept now, and the speech then begins late in what the recognizer gets.

In 853 more recordings with quiet words, short utterances and sounds before the speech, the recognizer gave the recording's own words in 393 as recorded, in 629 before RC1 and in 661 now. A quiet first word such as "No." came back in 124 of 128 recordings, where it was 88. A sentence after a breath, a click or a thud came back in 52 of 126, where it was 102.

### Limits

- **It cannot tell a word from a breath, a cough or noise.** It measures how loud a block is and how long a sound lasts. It removes silence, and everything else goes to the recognizer.
- **A lasting sound before the speech, followed by a second of silence or more**, such as a breath or a thud. It is kept, quiet or loud, because nothing tells it from a quiet word, and the recognizer then starts late again. With a breath one second or more before the speech, 0 of 24 recordings came back with their words. With a breath half a second before it, 8 of 12. A click is passed over, because it does not last: 17 of 18. This is the price of keeping a quiet first word. Before RC1 a faint breath was passed over, and so was a quiet "No.".
- **Noise that swells.** A block is active from twice the quiet blocks on. Even noise, a hum, and noise that is low in pitch down to 100 Hz stay below that, and the silence before the speech is cut. Noise that swells to five times its own level counts as sound: nothing is cut before the speech then, and late speech gives no words again. Nothing is lost in that case. Measured with synthetic noise only. A threshold that ignores such noise also ignores a quiet word.
- **A word that is hardly louder than the noise around it.** A sound counts when six blocks of it are twice as loud as the quiet blocks. A last word of 0.16 s at a twentieth of the level of the sentence, over noise nearly as loud as the word, was not handed on in 4 of 1,989 recordings, and two other words lost their last 21 to 63 ms in 8. A word nearer than 0.3 s to speech that was found is inside the margin and is kept.
- **Next to digital silence** there is no quiet level to compare with. Only there, a block is active from a thousandth of the loudest lasting part on, 60 dB below it. No microphone gives digital silence, but a browser that suppresses noise may.
- **Noise close to the level of the speech.** At 10 dB below the speech 7 of 11 were right. At 3 dB nothing is cut and the recognizer mostly gives no words. Speech that is less than twice as loud as the noise around it counts as a steady sound and is not recognized.
- **Edges under noise.** A beginning was found up to 0.14 s late, and an end up to 0.33 s early, in noise and at very low levels. The margin of 0.3 s covers all of that but 0.03 s of an end.
- **Two clicks close together at the very beginning** are a sound that lasts, and the silence after them is kept. Seen with the test's own microphone in Chromium: on an offset of 0.1, a stream that fell to zero twice within the first 0.2 s. The preparation before RC1 did the same with the same recordings. Without an offset, a fall to zero in silence is no sound at all. An offset that arrives slowly, over 0.1 s or more, is a sound that lasts as well, as it was before RC1; one that is reached with a time constant of 20 ms was cut before RC1 and is kept now. Whether a real microphone starts in any of these ways was not measured.
- **One or two words alone.** "Never." or "Six." come back without words in some recordings and with them in others that differ by 0.01 s at an edge. The audio is whole in all of them.
- **Noise that begins or ends inside the recording** is sound activity. The recognizer is asked and usually gives no words.
- **Very quiet speech is found, but the recognizer is unsure of it**, with and without the preparation. A two-word clip at a twentieth of its level, beginning 0.3 s after the recording started, gave its words in 3 of 4 recordings as recorded, in Chromium and in Firefox. Prepared it gave them in 3 of 4 and in 4 of 4. In Chromium one of the four was right as recorded and empty prepared, and one the other way round, though the recognizer got all but 0.2 s of each. Measured a second time on the same day, the counts moved by one. Longer clips at that level were right nearly every time, but not every time: an 8-word clip came back with two words changed in some Firefox runs and with its own words in others. The preparation does not raise the level.
- **A recording whose loudest sample is below 0.02** is still refused as silent before the preparation, as it was.
- **Everything was measured with synthetic speech**, played into the page. Real rooms, real microphones and the browser's own echo cancelling, noise suppression and gain control were not measured.
- A browser that reports no device for a track cannot be checked against the choice. The request is exact all the same.

### Waits that can be ended, and a recognizer that fails

Three steps wait for the browser, and the browser may never answer. Each wait can be ended at once, and ending it releases what was acquired so far. Whatever the browser delivers afterwards is released as it arrives and is never used.

| Wait | Ended by | What is released |
|---|---|---|
| Preparing: the download, the model, the recorder's script | Cancel, deleting the model, leaving the screen | The Worker and the model's memory. The audio context, also one that is still being prepared. The screen does not become ready |
| Starting a recording: the permission, the audio device | Cancel, a hidden page, leaving the screen | A microphone that the browser has handed over is stopped at once. One that arrives later is stopped as it arrives |
| Recognizing | Cancel | The result is dropped |

A retry after an ended wait is not disturbed when the ended step finishes late: the audio context is paused only when no recording uses it.

The recognizer's Worker can fail at any time after loading: it can throw, a message can be lost, or it can stop answering. For as long as a Worker lives, each of these ends it:

- The Worker is terminated, and every recognition that waits is refused with the reason.
- The recognizer tells the screen at once. A recording in progress is ended and the microphone is released.
- The screen shows the reason and offers **Load the speech model**, which starts a new Worker.
- A Worker that does not answer a recording within 120 seconds counts as failed. The time runs for every request, also one whose result was cancelled, so a retry cannot wait for ever behind a Worker that hangs.

### Model and runtime

| | |
|---|---|
| Model | Moonshine tiny, 8-bit quantized: `onnx-community/moonshine-tiny-ONNX` at commit `a6da1241cd305dcd64eab1edbd615f2bb9aabb95` (MIT) |
| Runtime | `onnxruntime-web` 1.31.1 (MIT), WebAssembly, one thread, CPU only |
| Download | 46,792,602 bytes: five model files (31.9 MB) and the runtime binary (14.8 MB) |

- The application uses ONNX Runtime Web directly. The preprocessing, the decoding loop and the token decoder are small files of this repository (`moonshine.ts`, `tokenDecoder.ts`). There is no library that fetches models by itself, so there is no default hub or CDN to switch off.
- The decoding loop gives the same text as the Transformers.js pipeline on 16 of 16 synthetic clips. The token decoder gives the same text as the publisher's tokenizer library on 34,662 comparisons with the pinned vocabulary: 1,882 texts, 12 raw token lists and each of the 32,768 tokens.
- The output is limited to 6.5 tokens per second of audio, as the model's card advises, because the model can repeat itself on short clips.
- A file is pinned by its size and SHA-256 in [`pinned-files.json`](../../src/features/pronunciation/models/pinned-files.json). The model revision must be a full commit identifier. A test fails when the pinned runtime is not the file of the installed package.

### Installation

- Only pinned files are requested, each from one fixed address of the application's own origin. A redirect is refused and not followed.
- A file is held in memory until its size and SHA-256 matched. Only then is it stored.
- The cache is `eng-trainer-v3-models`. A marker, written last, makes an installation usable. Without it, or with one entry missing, the state is "not installed".
- After a failure, a cancellation or an interruption, the files of that unfinished installation are removed. A complete older version stays until a newer one is complete.
- "Delete downloaded model" removes this cache and nothing else.
- Each file is checked again when the Worker reads it.

Since ENG-V3-R1B the installer also asks for room before each file, handles a write that the browser refuses, and holds a lock while it changes the cache. The screen shows what the cache holds and never loads an unfinished or damaged installation.

Loading and installing are two operations of the recognizer: `prepare` loads what the cache holds and never requests a model file, and `install` is the only way to the installer. The installer refuses a download that was not confirmed, and it changes nothing in a browser that has no Web Locks. See [Model storage safety](MODEL-STORAGE-SAFETY.md).

## Pronunciation practice (ENG-V3-03A)

The owner's first sessions with the published preview: phrases are recognized well, single words poorly, and the learner needs to know how a word sounds before recording it. This milestone changes the screen around the recording and the preparation of a recording of one word. The model, the Worker, the decoding, the model files, the download rules and the storage rules are unchanged.

### The reference card

The card above the Record button is the **reference**: the text to say, under the heading "Reference: the word to say" or "Reference: the phrase to say". What the recognizer answered is another card below it, under its own heading and with a dashed edge. Neither is laid over the other. ENG-V3-03B adds a third region for a written-word comparison, described below; there is no pronunciation mark or score.

The card shows what the learning material already says about the text (`practiceItems.ts`):

- **The transcription is the material's own, or there is none.** Nothing writes, completes or looks up a transcription. Where the material has none, the card says "The learning material has no transcription for this phrase."
- **RC1 excludes only known placeholders.** The built-in `logical-200` provenance, `iv200-` ID namespace and exact three-form spelling template identify that known content. Matching letters alone never reject a supplied field: imported `/pen/`, `/test/` and other same-letter IPA stay visible. Content packs and stable screens are unchanged.
- **A transcription is shown for the text it belongs to.** For the fixed beginning of a sentence or an example, the entry's transcription stands with the entry, under "From", unless the part is the whole entry without its closing ellipsis.
- **The translation** is the entry's, or the example's own where the material gives one.

What the material holds today:

| Content | Transcription |
|---|---|
| 638 phrases | 343 have one. 295 have none |
| 100 verbs of the set `essential-100` | A line for all three forms, read back form by form |
| 200 verbs of the set `logical-200` | **Placeholders**: all 600 parts repeat the spelling ("be /be/ — was/were /was/were/ — been /been/"). None is shown in v3. The stable Irregular Verbs screen still shows them: a defect of the content, not corrected here |
| 39 contextual verbs | None |
| Phrases of the workplace and personal topics | Some mix phonetic symbols with plain spelled words. They are shown as the material has them: also a defect of the content |

### Entries with several spoken forms

An irregular verb is offered as its three forms together, as before, and as each spoken form by itself: "be", "was", "were", "been". `verbFormTargets` in `spokenTarget.js` makes the targets; the kinds are `verb-base`, `verb-past-simple` and `verb-past-participle`. A form that is written and transcribed like another one is offered once ("cut"). A single form gets the part of the material's line that belongs to it; where the material does not say which transcription belongs to which of two forms, its text is shown whole.

The targets that existed before keep their kind, text and revision, and the contract number stays 1: nothing is stored under a revision yet, and the new kinds add targets without changing one.

### The reference voice

"Listen" reads the text with the browser's speech synthesis, as the Listen buttons of the other screens do, with one difference (`referenceSpeech.ts`). The Pronunciation screen says that speech is processed on this device. So the reference is read only with an English voice that the browser itself reports as running on this device (`localService`), and that voice is named on what is spoken, so the browser cannot take another one. The browser's default voice is never used unnamed, because it may be one that sends the text to a server. Where no such voice exists there is no Listen button, and the card says why. The screen names the voice and says that it is synthetic.

What is read is the learning text. No recording and no recognized text reaches that module. Listen cannot be chosen while capture starts, records or recognizes. Navigation, disposal, page hiding and Stop listening cancel playback; the session stops it before requesting the microphone.

RC1 disables playback when supplied isolated forms have the same spelling but different transcriptions. The real `iv-016-read` keeps `/riːd/`, `/red/` and its grammatical labels, while its individual and combined references explain why playback is unavailable. Other references containing a known ambiguous spelling are also withheld conservatively. Browser text-only synthesis has no verified local pronunciation-selection mechanism in this implementation; there is no phonetic substitution, remote TTS or invented IPA. This is not a general audit of pronunciation quality.

Learning-group/item/form selection, IPA, translation, Previous/Next and eligible local playback are available before installation, while loading, and with an installed but unloaded model. Only microphone recording requires readiness. Reading and playback cannot initiate installation; storage checks and explicit installation consent remain in place.

`localService` is the browser's statement and is not verified here.

### Reference settings and text feedback (ENG-V3-03B)

`referenceSpeech.ts` enumerates `speechSynthesis.getVoices()` at creation, on `voiceschanged`, on a preference change and before each playback. Every reported local English voice is eligible (`localService === true`, language `en` or an `en-`/`en_` locale). Names and locales appear in the selector; identical URI/name/locale triples are deduplicated. The default still prefers American English, then the browser's default among otherwise equal eligible voices. No unnamed browser default or remote voice is requested.

Selecting a voice persists a JSON string containing `[voiceURI, name, lang]`. A name alone cannot distinguish locales. If that exact identity is missing or is no longer reported as local English, the selector retains it with an unavailable label, playback is disabled, and the learner can choose another eligible voice or the default. A delayed matching voice becomes available when the browser announces it. A removed active voice stops playback. Changing voice or speed stops the current reading; nothing automatically starts a new one. Speed ranges from **0.5 to 1.25**, in 0.01 steps, with the existing **0.88** default. Settings remain available without a model, and are disabled while microphone capture starts, runs or is being recognized.

`src/state/referencePreferences.ts` holds pure identity/rate validation. Two optional keys, `referenceVoice` and `referenceRate`, use the existing v3 IndexedDB `settings` store, hydration, write queue, save-error retry and recovery hold. The guarded defaults and setter exist only in the v3 build; the stable default object, API and production bytes remain unchanged. No new database, object store, schema version, localStorage record or model-cache entry is introduced. Reading missing preferences uses defaults without writing them. Reset writes their defaults (`''` and `0.88`) rather than removing the records, and its description names voice and speed.

Backup validation accepts these two primitive values only in the experimental section and includes them in the existing digest and atomic recovery. Old backups without them restore with defaults. A saved voice restored on another browser stays unavailable until that browser reports the exact identity or the learner changes it. No audio or recognized result is stored with the preferences.

**Verified rollback limitation:** the previous v3 binary (`31ffcc3`) starts and leaves learner data intact, but refuses to export the v3 section after either reference preference has been persisted. It also refuses to read a backup containing these records. Its Reset does not remove them, so resetting in that binary cannot restore v3 backup access. Resetting in this version writes the default values and also leaves the records present. This affects learners who have changed these settings even if they later reset them.

**Proposed release policy, requiring explicit owner acceptance before deployment:** prefer roll-forward fixes. Any rollback release must retain compatibility with persisted `referenceVoice` and `referenceRate` records in settings, backup, recovery and reset, even if it removes the screen controls. A plain revert to an incompatible binary must not be deployed. Never delete learner data merely to make an older binary compatible. This change documents the policy; it implements no rollback mechanism.

`wordAlignment.ts` is a pure bounded comparison of **written words**. It has no access to audio, settings, model input or network. `RecognitionComparison.svelte` renders it only for a completed `heard` outcome in a ready session. The original reference and transcript remain untouched in their own cards. Each comparison row names its relation, with a symbol as an additional visual cue: matching, substituted, missing from transcript, or additional in transcript. A match is not proof of pronunciation, and a difference may be a recognition error. No number or percentage evaluates the learner.

Normalization rules:

- Unicode letters and numbers begin tokens; combining marks continue them. Punctuation and whitespace delimit words, including `/`, commas and en/em dashes. Leading/trailing quotes are delimiters.
- For comparison keys only, apply Unicode NFKC and lowercase. Straight and curly single apostrophes compare alike, as do ASCII hyphens and U+2010/U+2011 hyphens. Original token spelling is displayed.
- Internal apostrophes and hyphens remain part of a word. `don't` matches `Don’t`, but does not expand to `do not`. `well-known` matches `well‑known`, but is different from `well known`. There is no stemming, dictionary, phonetic matching or number-to-word conversion.
- Use minimum unit edit cost (matching 0; substitution, missing and additional 1). For equal costs, prefer the alignment retaining more matching words. Remaining ties prefer a diagonal pair, then a missing reference word, then an additional transcript word, walking from the beginning. Thus `go go home` versus `go home` retains the first `go`; `a b` versus `b a` deterministically shows missing `a`, matching `b`, additional `a`. Internal costs are never returned or displayed as a score.
- At most 256 words per side are aligned. Longer input gets an explicit comparison-unavailable message with the original texts retained, never a truncated verdict. An empty/punctuation-only side also gets no word verdicts. Empty recognition, no-activity, unavailable recording and technical-failure outcomes retain their existing messages and do not enter alignment. Navigation clears the old outcome; recording hides any previous comparison.

The target identity, word/phrase classification, capture policy and recognition protocol are unchanged. The alignment receives the target only after recognition; it never supplies a hint to the Worker. Model hosting, pinned files, runtime, cancellation and storage guarantees are unchanged. C15 remains unresolved; Alternative A is not implemented.

Focused verification lives in `referenceSpeech.test.ts`, `wordAlignment.test.ts`, `PronunciationPractice.test.ts`, `backup/referencePreferences.test.ts` and `scripts/acceptance/feedback.mjs`. The browser tool uses instrumented voice lists and synthetic microphone input in disposable Chromium/Firefox profiles. It loads the real pinned Worker through the normal consent flow, then controls transcript messages for deterministic UI cases and uses one real Worker smoke recording per browser. It verifies behavior, not recognition reliability. It refuses to overwrite result files and retains every captured attempt's timing and processing metadata; it writes no audio. Use `PROBE_PLAYWRIGHT` and `PLAYWRIGHT_BROWSERS_PATH` for an installed Playwright copy:

```text
node scripts/acceptance/feedback.mjs chromium --speech .local/acceptance/speech-set/thanks.wav --out <new-result.json>
node scripts/acceptance/feedback.mjs firefox --speech .local/acceptance/speech-set/thanks.wav --out <another-new-result.json>
```

Architecture and test tools are repository documentation. The local handoff and raw run files are separate review evidence, not committed documentation. The earlier recognition campaign remains historical evidence for its unchanged processing source, not evidence of improved recognition from text feedback.

### After a result

Under every result there are two ways on: "Record this word again" and "Next". The microphone, its choice and the input level are unchanged.

### One word

`session.record({ oneWord: true })` is what the screen calls when the text to say is one word. Two numbers differ then, and nothing else:

| | Phrase, as before | One word |
|---|---|---|
| Silence kept before the sound (`capture/preprocess.ts`) | 0.3 s | 0.2 s |
| Silence kept after the sound | 0.3 s | 0.3 s |
| Least length handed to the recognizer | 1 s | 1 s |
| Least length of the recording (`capture/levels.ts`) | 1 s | 0.6 s |

The recognizer learns nothing about the text: the Worker gets the same message with samples and no word of the target. Nothing is repeated or added to the audio. The policy is chosen by the text on the card and not by the recording: a recording of a phrase is prepared exactly as before, which the final-source signal-identity check shows sample for sample for 8,427 recordings. That check and its results are local-only evidence, not committed documentation or tests. The three forms of a verb together are a phrase. RC1 counts the words after the same slash normalization used for reference speech. Explicit punctuation separators such as `yes/no` and `one,two` keep the phrase capture minimum and preprocessing; contractions and genuine internal hyphens stay single words.

### What was measured for single words

Synthetic speech only: 66 words (monosyllables, quiet consonants, similar-sounding pairs, verb forms, longer words), two Windows voices, three speaking rates, 0.5 s and 2 s of silence before the word, full level and a quarter of it, with and without a noise floor. Every recording went to the page's own recognizer in Chromium 159 and Firefox 159, which gave the same answer for every recording of the final set. A recording counts as "the word" when the recognizer's words, in lower case and without punctuation, are the word that was said.

| 1,056 recordings of one word | The word | No words | Another answer |
|---|---|---|---|
| As recorded | 211 | 787 | 58 |
| Prepared as before (0.3 s before the sound) | 608 | 130 | 318 |
| Prepared as one word (0.2 s) | 676 | 41 | 339 |

- **Less silence before the word helps, down to a point.** 0.25 s: 650 the word. 0.2 s: 676. 0.15 s: 671. 0.1 s: 686. 0.05 s: 627. From 0.15 s down the cut reaches into a quiet first consonant (2, 19 and 26 recordings). 0.2 s is the shortest margin that cut into none of them.
- **More silence does not**: 0.5 s before the word 546, 0.6 s after it 578, at least two seconds 466. Bringing the level to 0.9 of full scale: 604. A least length of zero: 601.
- **Individual changes**: 108 recordings became the word and 40 stopped being it, among them "Bet." to "That." (6), "Ship." to "Chip." (4), "Gone." to "Gun." (4), "Thanks." to "Things." (3). Of the 130 that had no words, 47 became the word, 48 became another answer and 35 stayed empty. The per-recording change list is retained as local-only evidence and is not committed.
- **Slower and faster speech** (another 1,056): 472 to 527 the word, 268 to 101 without words; 107 gained, 52 lost. Here the word policy cut into the faint edge of 4 recordings (at most 0.06 s, never above 1.5 % of the loudest part), and the phrase policy into 2.
- **Short recordings**: of 364 recordings of one word that last 0.6 s to under one second, 192 were the word (52.7%), compared with 92 of 115 raw exact in the longer bin (80.0%; 93 with word policy). Different words and conditions occupy the bins; they do not establish a causal duration threshold or equal reliability. Under 0.6 s: 18 of 49. Before, all of them were refused as "shorter than one second".
- **Saying the word two or three times in one recording did not help** with these voices: the word was among the recognizer's words in 314 of 528 recordings said once, 276 said twice and 241 said three times (word policy; 270, 192 and 166 as before). The screen therefore gives no advice to repeat a word. The owner observed the opposite with a real voice; that is not reproduced and not explained.

### Limits of single words

- **About a third of the synthetic single words are still not recognized as the word.** Nine of the 66 never were: be, been, begun, bought, set, staff, taught, tin, written. The model answers a short sound with a word that sounds alike ("Set." as "Said.", "Bought." as "But.", "Be." as "B."). The nine-word observation holds for the two final policies only. Other retained preparation experiments do recognize “Taught”, “Written” and “Set”; the data does not rule out improvement through preparation. The model and thresholds are not changed in RC1.
- **Fewer empty results means more results with another word.** A learner who got "no words" before may now get a similar word. The screen says in its known limits that a single short word is recognized less often than a phrase.
- **A phrase of two or three short words is prepared as a phrase.** On 192 recordings of 12 short phrases the margins of the word policy gave 125 exact against 115, and 1 loss. That is too little to change the preparation that phrases have been measured with, so it is not changed.
- **All of it is synthetic speech.** Nothing here was measured with a real voice, a real microphone or a real room.

## Network boundary

GitHub Pages cannot send a policy header. A Worker that is loaded from an address has the policy of that address's response, so on Pages it would have none. The boundary therefore has these parts:

| Party | Mechanism | Enforced by |
|---|---|---|
| Page | A Content-Security-Policy in a meta element of the built page ([`scripts/pronunciation-policy.mjs`](../../scripts/pronunciation-policy.mjs)) | The browser |
| Worker | It is started from a `blob:` address, so it inherits the page's policy ([`bootstrap.ts`](../../src/features/pronunciation/recognition/bootstrap.ts)) | The browser, shown for Chromium 159 and Firefox 159 |
| Worker, second layer | Its first statement takes `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `WebTransport` and `importScripts` away, before the runtime library runs ([`lockdown.ts`](../../src/features/pronunciation/recognition/lockdown.ts)) | Application code. It cannot stop a dynamic `import()`. |
| Runtime library | It gets its binary and the model as verified bytes, runs on one thread and starts no helper | Application code |
| Files | Size and SHA-256 against the pinned list, before caching and before use | Application code |

Two details of the policy matter:

- **`worker-src blob:` and nothing else.** A Worker loaded from an address is refused, on the page and inside the Worker. So no code can start a Worker that the policy does not govern.
- **The blob holds one dynamic `import()`** of the real Worker module. A dynamic import is a script request, allowed by `script-src 'self'`. A static import would be a worker request, and allowing that would allow Workers loaded from an address.

The policy is written into the built page only. The development server needs inline scripts and its own WebSocket.

**What is claimed.** In Chromium 159 and Firefox 159, on a server without policy headers, the recognizer's Worker cannot reach another origin by `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource` or a dynamic `import()`, and the other origin receives nothing. For any other browser, including Safari, this is not shown and not claimed.

## Checks

| Check | Command | Runs in CI |
|---|---|---|
| Unit and integration tests of the feature, 413 | `npm run test:v3` | yes |
| Source rules: each sensitive interface in one file, the Worker's first import, the pinned runtime | `npm test` | yes |
| Page policy and the prototype tools | `npm test` | yes |
| Gates on both builds | `npm run check:products` | yes |
| Deliberate faults against the gates, 83 | `npm run check:negative` | yes |
| Browser acceptance test, 78 checks in Chromium and 79 in Firefox | `scripts/acceptance/pronunciation.mjs` | no |
| Browser acceptance test of speech input, 68 checks | `scripts/acceptance/speech-input.mjs` | no |
| Browser acceptance test of pronunciation practice, 49 checks | `scripts/acceptance/practice.mjs` | no |
| Browser acceptance test of model storage | `scripts/acceptance/model-storage.mjs`, see [Model storage safety](MODEL-STORAGE-SAFETY.md#checks) | no |

The browser acceptance test needs an installed Playwright, the local model and a synthetic speech clip:

```text
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/acceptance/make-speech.ps1 -Out .local/acceptance/clip.wav
PROBE_PLAYWRIGHT=<folder of a "playwright" package> node scripts/acceptance/pronunciation.mjs chromium --audio .local/acceptance/clip.wav --expect "I would like to clarify the requirements before we start"
```

The test of speech input needs the set of synthetic clips instead of the one clip:

```text
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/acceptance/make-speech-set.ps1 -OutDir .local/acceptance/speech-set
PROBE_PLAYWRIGHT=<folder of a "playwright" package> node scripts/acceptance/speech-input.mjs chromium --speech-set .local/acceptance/speech-set
```

It plays each case into the page as the microphone and reads the screen. Each recording also goes to the page's own recognizer as it was recorded, so the result holds "before" next to "after". It checks silence of 0.5 to 5 s before the speech, silence after it, short and long phrases, quiet speech, pauses, an offset, a hum, noise, recordings without speech, the four results, the input level, the name and the choice of a microphone with the browser's own test devices, a chosen device that does not exist, and recognition after a reload. Part W plays quiet first and last words next to a louder sentence, among them recordings of the review. It finds the samples that the recognizer got in the recording, and checks that the quiet word, the pause and the sentence are inside them. Two more parts are measurements and run only when they are named. `--only Q`: very quiet speech, the same clips four times each. `--only O`: the recording on an offset, many times, with how each one begins.

The microphone of this test is a player in the page, and in Chromium it is not a steady one: every recording begins with 20 to 40 ms of zeros, and in 8 of 20 that were kept the stream fell to zero once more between 50 ms and 0.3 s. In Firefox all 20 were on the offset from their first sample on. Only the check with an offset is touched by that, because a fall to zero is a sound there. On 2026-12-06 the check with a mains hum (S10) failed in Chromium in the same way, in four runs of four, one of them on the unchanged build of the commit before ENG-V3-03A: under a hum a fall to zero is a sound too. Firefox passed. The cause is in the test's microphone and is open. That check looks at the recording first and makes it again, at most six times, when the offset was interrupted in that stretch. Whether the words came back plays no part in that, and every attempt is in the result file.

The first test checks, in new browser profiles: the boundary on the page and inside the real Worker; the installer under a wrong hash, a redirect, a missing file, an interruption, a cancellation and a restart; a recording with the network cut and no request from the click to the text; retry; release of the microphone on stop, cancel, a hidden page and leaving the screen; that deleting the model leaves made-up v1, v2 and v3 data unchanged; that the other screens and the stable product load no speech code; and the waits and the failure of the section above, with the audio device and the recorder's script held back by the test and a Worker that throws while it recognizes. Firefox's own test device gives a steady tone, which is not given to the recognizer since ENG-V3-02A-R2. Where a check needs a recognition, the test plays the clip in Firefox too. Cancelling while the recognizer works is checked in Chromium, in Firefox in the profile that plays the clip, and in the unit tests.

The test of pronunciation practice (ENG-V3-03A) needs the same set of clips:

```text
PROBE_PLAYWRIGHT=<folder of a "playwright" package> node scripts/acceptance/practice.mjs chromium --speech-set .local/acceptance/speech-set
```

It reads the reference card of every item next to the learning material that the build serves, the forms of an irregular verb, the voice that Listen names, what the recognizer is handed for a phrase and for one word, and the ways on after a result. The speech synthesis is replaced by a record of what the page asks it to say, so nothing is played aloud.

## How the stable product stays unchanged

- The Pronunciation screen is reached through one dynamic import behind the compile-time constant `__ENG_PRONUNCIATION__`.
- A stable build also gets an empty module in place of `src/features/pronunciation/` (`vite.config.ts`). Without that, the bundler would read the guarded module before it drops it, and the Worker, the worklet and the runtime binary would be written into the stable build folder although nothing refers to them.
- The released-site lock decides: the stable site must be the 33 released files. `check:negative` shows that the gates fail when the guard, the exclusion or both are taken away.

## Open

| Topic | Needed before |
|---|---|
| The owner's decision on installing a model in an ordinary profile: how strong the backup step must be, whether the browser must have agreed to keep the data, whether headroom judged by an estimate is enough ([Model storage safety](MODEL-STORAGE-SAFETY.md#backup-installation-and-eviction)) | Any profile with real data |
| Why a recording after a reload sometimes gave no words in Chromium: unresolved ([Model storage safety](MODEL-STORAGE-SAFETY.md#open-observation-a-recording-after-a-reload)). The preparation of ENG-V3-02A-R2 does not explain it: in the one measured failure the speech began at 0.82 s, where the model answers | Any profile with real data, or an explicit acceptance of the risk |
| Why the owner's two real recordings gave no words: not established. Late speech is a measured cause of the same symptom, and it is corrected for a quiet room. Late speech after a breath or a movement gives the same symptom, and that is not corrected | A new recording with a real voice, which needs the owner's approval |
| Speech input with a real voice, a real microphone and a real room, and with the browser's own audio processing | The same |
| Single words: about a third of the synthetic recordings are not recognized as the word, and nine of 66 words never are under the two final policies ([Limits of single words](#limits-of-single-words)). Other retained preparation experiments improve some of those words; these results do not rule out preparation effects | A decision about further single-word investigation |
| Whether saying a word several times helps with a real voice, as the owner observed. With synthetic voices it did not | A recording with a real voice, which needs the owner's approval |
| The placeholders in place of transcriptions in the verb set `logical-200`, and the topic phrases that mix phonetic symbols with plain words | A correction of the content, which changes the stable product |
| Storage limits, eviction and the browser's answers on phones and on Safari | Offering the feature there |
| Memory and speed on phones and on Safari; the boundary in Safari | Stage B |
| Whether a `blob:` Worker inherits the policy in other browsers | Offering the feature there |
| Reference playback of the phrase, and which speech-synthesis voices stay on the device | The practice screen of stage B |
| A browser's own on-device recognizer as a second provider | A manual check with a real microphone |
| Comparison, feedback wording, uncertainty | V3-03 |
| Spoken hints, attempt history, the overlay's per-target effect | V3-04 |
| Level limits (silence, clipping, 20 seconds), and the numbers of the preparation | Real devices |
| A sound before the speech, noise that swells, speech close to the level of the noise ([Limits](#limits)). Telling such sounds from words is not possible by their level. Ways that do not need it: a second attempt from the next sound on when the recognizer gave no words, a trained detector of speech, another model | A decision of the owner |

### RC1 steady-hum verification and the existing quiet-floor limitation

Local-only evidence, retained outside Git, records the original Chromium speech-input run as 67/68. Astra reproduced failures on the baseline and candidate and isolated 0.972–0.998 s of trailing digital silence in failing captures. That tail makes the tenth-percentile quiet reference zero; hum then counts as lasting sound. Removing only the tail, with startup samples unchanged, restores the leading cut in both versions. The finite test source explains this fixture shape; the detector itself has a pre-existing sensitivity to silence mixed with hum. Similar real-stream dropouts were not measured. No production preprocessing change addresses it here.

The committed S10 acceptance tool (`scripts/acceptance/speech-input.mjs --only H`, also used by part S) uses an independent 50 Hz oscillator active through Stop. It qualifies the captured PCM by leading/trailing tone, quiet floor, digital tail, speech span and margins, allows at most three fixture attempts, retains every attempt, and reports fixture exhaustion. Selection never depends on recognition success. A separate local-only signal diagnostic, not committed, preserves the original failures and measures adding/removing only digital silence. Unique result paths refuse overwrites. The local handoff records the earlier overwritten intermediate practice results as unavailable evidence; the handoff, review reports and raw results are not committed.
