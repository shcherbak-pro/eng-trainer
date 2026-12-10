# Phonetic Training — ENG-V3-03C-03

## Product boundary

Phonetic Training is a second activity inside v3 Pronunciation. Pronunciation Practice remains the default. Learn presents minimal pairs; Listen asks which reference word was intended; Speak uses the existing recognition and text comparison. None measures phonemes, acoustic similarity or pronunciation quality. The two NO-GO acoustic research milestones remain closed. No research code is imported.

The entry point remains the experimental-only dynamic import of `PronunciationPage.svelte`. The new content does not enter the learning catalog. Existing entry IDs, spoken-target revisions, packs, manifests, storage schemas and backup formats are untouched. No history, totals, proficiency estimate or adaptive-learning record is saved.

## Ownership and reuse

| Module | Responsibility |
| --- | --- |
| `phonetic/exercises.ts` | Six independently identified lessons; words, IPA, Ukrainian senses, examples, guidance, accent and attribution |
| `phonetic/listening.ts` | Per-lesson shuffled blocks of four alternatives, two of each; transient component-lifetime state |
| `phonetic/PhoneticTraining.svelte` | Learn/Listen/Speak navigation, lesson choice, chosen word, concealed listening answer and reference playback feedback |
| `ReferenceControls.svelte` | Extracted existing voice/speed controls, using the same settings records and limits |
| `PronunciationPage.svelte` | Owns the single reference service and single practice session; renders the existing microphone, recording, outcome and comparison UI for Speak |
| `referenceSpeech.ts` | Existing eligible-local-English voice selection; optional completion callback distinguishes ended/failed/cancelled playback |

The child reports a mode and selected word to the page. Every lesson, word, mode or activity transition cancels the session, clears its outcome and stops playback. The page uses the selected phonetic text only in the existing `RecognitionComparison`. `session.record({ oneWord: true })` still sends no reference text to Moonshine. Capture, levels, preprocessing, model management, Worker protocol and alignment algorithms are unchanged.

Learn and Listen work in every model state, including absent and unsupported. Opening the page still checks existing storage facts, as before; it does not install or load a model. Only the existing confirmed installation flow downloads the pinned Moonshine files. Only a ready session offers Record. The explicit Record click stops reference playback before requesting the microphone; the session also retains its existing stop-playback safeguard.

## Listening semantics and failure handling

An intended alternative is drawn on the first Play click, never on replay. Each lesson has its own shuffled four-item bag. Finished blocks contain two draws of each alternative; abandoning a trial can leave a partial block, and a new activity session starts fresh. This is educational balancing, not a concealed statistical experiment.

The answer is held only in component memory. Before selection, neither text, accessible names nor DOM attributes identify it. Both choices stay in fixed order. Guidance is displayed after selection (or a no-result skip) and in Learn/Speak. Choices are disabled until synthesis reports completion. Matching the intended word is called “Correct identification”; another choice is “Different selection,” followed by the intended word and contrast explanation. There is no percentage or score.

The service still selects only voices whose browser metadata says `localService === true` and whose language is English. The selected voice is explicitly assigned to the utterance. A missing saved voice is unavailable, without fallback. No remote voice or remote processing is substituted.

The source and compiled-build gates permit exactly the Wiktionary entry base and CC BY-SA licence address used by the lesson's attribution links, alongside the existing report link, only in the lazy Pronunciation chunk. They do not permit arbitrary addresses on those hosts. `phoneticSourceUrl` accepts only the twelve reviewed entry paths and five translation paths, with the sole optional action `history`. Tests check all published destinations and reject unrelated paths, path extensions, fragments, queries and traversal. Compiled negative cases also reject unauthorized translation actions, extended paths and attribution addresses outside the feature. These are user-followed navigation links; CSP, fetch inventory and same-origin processing restrictions are unchanged.

Synthesis completion is not evidence of phonetic fidelity. The browser cannot verify that a device voice realizes this contrast or the lesson's accent. The UI states this limitation and offers “Audio unclear — skip,” which produces no listening result and suggests another voice/speed or Learn. A synthesis error, synchronous exception, cancellation, voice change or speed change cannot unlock an answer using stale completion. If a browser never signals completion, the choices remain disabled; Stop, unclear skip, retry and navigation remain available.

Page hiding stops reference playback, resets the listening trial and invokes the existing session cancellation. Component disposal invalidates pending callbacks and releases the session and reference service. Late recognition is discarded by the existing session generation guard. Switching back to Practice preserves its lesson position but clears the previous outcome.

## Linguistic review and content licence

Implementation-time source review: 2026-12-10. This is a source-checked teaching collection, not an independent phonetics certification or a validated acoustic test. Independent review remains a release step.

Broad General American IPA is used consistently: `/r/` represents the English approximant (often written `/ɹ/`), `/ɛ/` represents DRESS, and `/i/` represents FLEECE. Source entries sometimes include a monosyllabic stress marker or `/iː/`; these are normalized deliberately, not copied as an inconsistent accent mixture. Local voice accents can differ and are labelled as such.

| Stable lesson ID | English / IPA | Ukrainian senses | Review points |
| --- | --- | --- | --- |
| `phonetic-ship-sheep` | ship `/ʃɪp/`; sheep `/ʃip/` | корабель; вівця | KIT versus FLEECE quality; length alone is insufficient |
| `phonetic-thin-sin` | thin `/θɪn/`; sin `/sɪn/` | тонкий; гріх | Voiceless dental versus alveolar frication; thin means thin material here |
| `phonetic-bad-bed` | bad `/bæd/`; bed `/bɛd/` | поганий; ліжко | TRAP is more open than DRESS; regional /æ/ variation acknowledged |
| `phonetic-right-light` | right `/raɪt/`; light `/laɪt/` | правильний; світло | Approximant versus lateral contact; correct/illumination senses fixed by examples |
| `phonetic-three-tree` | three `/θri/`; tree `/tri/` | три; дерево | Fricative versus stop onset before r; ordinary affricated /tr/ release acknowledged |
| `phonetic-vest-west` | vest `/vɛst/`; west `/wɛst/` | жилет; захід | Voiced labiodental fricative versus labial-velar glide; American garment meaning |

IPA and meanings were checked against the English entries and their linked translation tables by **Wiktionary contributors**: [ship](https://en.wiktionary.org/wiki/ship#English), [sheep](https://en.wiktionary.org/wiki/sheep#English), [thin](https://en.wiktionary.org/wiki/thin#English), [sin](https://en.wiktionary.org/wiki/sin#English), [bad](https://en.wiktionary.org/wiki/bad#English), [bed](https://en.wiktionary.org/wiki/bed#English), [right](https://en.wiktionary.org/wiki/right#English), [light](https://en.wiktionary.org/wiki/light#English), [three](https://en.wiktionary.org/wiki/three#English), [tree](https://en.wiktionary.org/wiki/tree#English), [vest](https://en.wiktionary.org/wiki/vest#English), [west](https://en.wiktionary.org/wiki/west#English). Ukrainian meanings were checked against each chosen sense, with stress marks omitted for ordinary orthography. Some tables reside at `/translations`, notably [sin](https://en.wiktionary.org/wiki/sin/translations) and [three](https://en.wiktionary.org/wiki/three/translations).

The separate translation sources reused for Ukrainian meanings are [sin/translations](https://en.wiktionary.org/wiki/sin/translations), [bed/translations](https://en.wiktionary.org/wiki/bed/translations), [right/translations](https://en.wiktionary.org/wiki/right/translations), [light/translations](https://en.wiktionary.org/wiki/light/translations) and [three/translations](https://en.wiktionary.org/wiki/three/translations), exactly as recorded in `translation-review.json`. The published native disclosure, “Sources and lesson licence,” links each relevant table, its English entry and each page's contributor history (`?action=history`). Link labels identify the word and whether the history belongs to its translation page.

These adapted lexical materials and the complete phonetic lesson text in `exercises.ts`, including guidance, contrast notes and examples, are provided under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), attributed to Wiktionary contributors and Eng Trainer lesson authors. This lesson-text licence does not change the licence of application code or other learning collections. Changes: accent notation normalization, selection of one Ukrainian sense, omission of stress marks, and original examples, guidance and contrast notes. The disclosure states this scope and the adaptations explicitly. No dictionary audio, illustrations or example sentences are redistributed.

Articulation guidance was checked against *Essentials of Linguistics, 2nd edition*, sections [3.3 Place and phonation](https://ecampusontario.pressbooks.pub/essentialsoflinguistics2/chapter/3-3-describing-consonants-place-and-phonation/), [3.4 Manner](https://ecampusontario.pressbooks.pub/essentialsoflinguistics2/chapter/3-4-describing-consonants-manner/) and [3.5 Vowels](https://ecampusontario.pressbooks.pub/essentialsoflinguistics2/chapter/3-5-describing-vowels/). The wording is original, simplified instruction; it does not prescribe a single tongue shape for English r. Source review extracts remain in local evidence.

Remaining linguistic limits: broad IPA abstracts from actual articulation; accent and speaker variation remain; an arbitrary installed synthetic voice has not been acoustically validated. These exercises offer teaching guidance and learner-controlled skipping, never an acoustic verdict.

## Accessibility and verification

Native buttons and selects provide keyboard activation, labelled groups and pressed states. Reference speed retains its accessible value text. Results and technical playback messages use status regions and explicit text, not color alone. Word cards stack on narrow screens. English, Ukrainian and non-translatable IPA are marked separately.

Focused tests cover fixed content identities and lexical facts, deck balancing/randomness, model-independent reference use, result concealment, correct/different selections, replay/retry/navigation, voice unavailability, unclear synthesis, preference changes, page hiding and reuse of recording/lexical feedback. Reference-service tests distinguish completion/error/cancellation and ignore stale events. Existing full application, session, capture, model, storage, backup and alignment suites remain applicable.

Browser coverage extends `scripts/acceptance/feedback.mjs` with `--phonetic`, using `scripts/acceptance/phonetic-training.mjs`. It reuses that harness's synthetic capture, ordinary model-install consent and controlled text replies, and retains its real Moonshine Worker smoke. It writes JSON checks and screenshots, never learner recordings. Run each engine separately:

```text
PROBE_PLAYWRIGHT=<installed package> node scripts/acceptance/feedback.mjs chromium --phonetic --speech <synthetic thanks.wav> --out docs/evidence/eng-v3-03c-03/chromium.json
PROBE_PLAYWRIGHT=<installed package> node scripts/acceptance/feedback.mjs firefox --phonetic --speech <synthetic thanks.wav> --out docs/evidence/eng-v3-03c-03/firefox.json
```

Build all products and run `assemble:test` first. The existing pinned model files must be available locally and pass their size/hash verification. No research pipeline is needed. Detailed results, including unsuccessful attempts, belong in the handoff and ignored local evidence.

RC1 corrects the acceptance fixture in `scripts/acceptance/synthetic-capture.mjs`: the finite source starts only after the production recorder has resumed its context, assigned its handler and connected the collector graph. The clip retains its half-second leading/trailing context and adds two seconds of trailing samples, matching the review's extended-fixture control. The original required sample count is retained; readiness also requires source completion and actual collector delivery before the speech begins. Completion, raw sample count, graph connection, first collector time, source start/end and unexpected exhaustion are observable. A failed precondition reports its state, and final cleanup stops tracks and closes both producer and collector contexts before closing the browser context. No production capture, preprocessing or Worker protocol is changed. The Firefox regression deliberately starts the old finite source before a 0.46-second handoff, observes its actual shortfall, then uses the real Stop button and pinned Worker; both engines exercise the corrected delayed handoff and unexpected-source termination. An earlier RC1 attempt using an all-zero looping source produced no Firefox collector blocks and is preserved as a failed attempt, not a passing check.

The three Pronunciation component test suites now import their component, Svelte runtime and large catalog fixtures in product-scoped `beforeAll` setup. The phonetic content/deck tests also defer their subject imports. Stable discovery still includes every test file and retains the same product-specific test selection, assertions and configuration, but does not initialize this v3 component graph. Home and Learn Again/Undo fixtures await teardown; the latter unregisters closed fixtures and returns the same cleanup promise on repeated calls. These are test infrastructure corrections. They do not alter stable production behavior or prove that every historical timeout or rejection has the same cause. See the RC1 handoff for measured phases and remaining failures.

## Release and rollback

Public v3 stays enabled. The released-site lock remains authoritative for all 33 stable files. No stable lock, runtime pin, database schema, catalog identity, reference preference format or backup/recovery rule changes.

The ENG-V3-03B rollback policy still applies: prefer roll-forward; any rollback must understand persisted `referenceVoice` and `referenceRate` records in settings, export, recovery and reset. Never deploy an incompatible old binary or delete learner data to make it fit. The route promotion/rollback rehearsal does not waive this data-compatibility policy. C15 remains unresolved.

Independent review precedes staging, commit, push, merge and deployment for this milestone. Standard Linux CI is mandatory before deployment; local Windows results cannot replace it.
