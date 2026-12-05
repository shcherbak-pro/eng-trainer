# Pronunciation prototype (ENG-V3-02, stage A)

The experimental product has a first Pronunciation screen: the learner picks a phrase, records it, and reads what a speech recognizer heard. The recognizer is a downloaded model that runs in the browser.

This is a prototype. Since ENG-V3-PREVIEW-01 it is published as a **test preview** at `/eng-trainer/v3/`: see [The published test preview](#the-published-test-preview). No build contains a speech model, and the stable product is unchanged. How products, routes and the released-site gates work is in [Products and routes](PRODUCTS-AND-ROUTES.md). How the model's place in the browser's storage is managed (ENG-V3-R1B) is in [Model storage safety](MODEL-STORAGE-SAFETY.md).

## What it does, and what it does not

| It does | It does not |
|---|---|
| Record one phrase from the microphone, after a click | Score, grade or judge pronunciation |
| Name the microphone that is recorded, and let the learner choose one | Take another microphone in place of a chosen one |
| Show the level of the sound that arrives while recording | Show that level as a mark of how the learner speaks |
| Cut the silence before and after the speech away before recognition | Change the model, the Worker or the way the recognizer decodes |
| Recognize the recording on this device | Send audio or text to any server |
| Show the recognizer's text, and offer to record again | Compare the text with the phrase |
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
| Screen | `PronunciationPage.svelte`, `session.ts`, `practiceItems.ts` | States, the order of things, retry and cancel |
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

A recording that is silent, shorter than one second, distorted or cut by the time limit is not recognized; the screen says why. So is a recording in which the preparation finds no speech. A result that arrives after Cancel, after a new recording started or after the screen was left is dropped.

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
5. **Cut.** Everything from the first to the last sound that counts is kept, with 0.3 s before and 0.3 s after. Pauses inside are not touched, whatever their length. The cut edges fade over 5 ms.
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
| Unit and integration tests of the feature, 349 | `npm run test:v3` | yes |
| Source rules: each sensitive interface in one file, the Worker's first import, the pinned runtime | `npm test` | yes |
| Page policy and the prototype tools | `npm test` | yes |
| Gates on both builds | `npm run check:products` | yes |
| Deliberate faults against the gates, 83 | `npm run check:negative` | yes |
| Browser acceptance test, 78 checks in Chromium and 79 in Firefox | `scripts/acceptance/pronunciation.mjs` | no |
| Browser acceptance test of speech input, 68 checks | `scripts/acceptance/speech-input.mjs` | no |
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

The microphone of this test is a player in the page, and in Chromium it is not a steady one: every recording begins with 20 to 40 ms of zeros, and in 8 of 20 that were kept the stream fell to zero once more between 50 ms and 0.3 s. In Firefox all 20 were on the offset from their first sample on. Only the check with an offset is touched by that, because a fall to zero is a sound there. That check looks at the recording first and makes it again, at most six times, when the offset was interrupted in that stretch. Whether the words came back plays no part in that, and every attempt is in the result file.

The first test checks, in new browser profiles: the boundary on the page and inside the real Worker; the installer under a wrong hash, a redirect, a missing file, an interruption, a cancellation and a restart; a recording with the network cut and no request from the click to the text; retry; release of the microphone on stop, cancel, a hidden page and leaving the screen; that deleting the model leaves made-up v1, v2 and v3 data unchanged; that the other screens and the stable product load no speech code; and the waits and the failure of the section above, with the audio device and the recorder's script held back by the test and a Worker that throws while it recognizes. Firefox's own test device gives a steady tone, which is not given to the recognizer since ENG-V3-02A-R2. Where a check needs a recognition, the test plays the clip in Firefox too. Cancelling while the recognizer works is checked in Chromium, in Firefox in the profile that plays the clip, and in the unit tests.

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
| Storage limits, eviction and the browser's answers on phones and on Safari | Offering the feature there |
| Memory and speed on phones and on Safari; the boundary in Safari | Stage B |
| Whether a `blob:` Worker inherits the policy in other browsers | Offering the feature there |
| Reference playback of the phrase, and which speech-synthesis voices stay on the device | The practice screen of stage B |
| A browser's own on-device recognizer as a second provider | A manual check with a real microphone |
| Comparison, feedback wording, uncertainty | V3-03 |
| Spoken hints, attempt history, the overlay's per-target effect | V3-04 |
| Level limits (silence, clipping, 20 seconds), and the numbers of the preparation | Real devices |
| A sound before the speech, noise that swells, speech close to the level of the noise ([Limits](#limits)). Telling such sounds from words is not possible by their level. Ways that do not need it: a second attempt from the next sound on when the recognizer gave no words, a trained detector of speech, another model | A decision of the owner |
