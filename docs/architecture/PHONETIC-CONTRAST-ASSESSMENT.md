# ENG-V3-03C-02: targeted phonetic contrast assessment

**Verdict: NO-GO for product integration, for both model arms and for all six declared contrasts.** Reliable on-device assessment of individual English sound contrasts was not demonstrated against the approved criteria. The frozen held-out evaluation, run once per arm, gives eleven NO-GO results and one INCONCLUSIVE. No contrast reaches GO or CONDITIONAL GO.

The result is negative in a specific way:

- **The instrument does not invent errors.** Among correct attempts it named the alternative sound in 0.2 % to 1.1 % of cases for five of the six contrasts, in both arms. It judged none of 1,100 control attempts (silence, noise, hum, clipped speech). It accepted an unrelated word as the target in at most 0.8 % of cases.
- **It lacks power.** Where recall can be measured, it flagged 32.6 % to 67.6 % of clear substitutions. The criterion is 80 %. It also left too many correct attempts without a decision: only one contrast in one arm stays inside the abstention limits.
- **The approved public data cannot measure recall for four of the six contrasts**, and it holds too few annotated learner errors for any of them. The breadth criterion (three contrasts) could therefore not be met with this data by any model.

Research dates: 9 and 10 December 2026, Europe/Kyiv. Branch `feature/eng-v3-03c-02-phonetic-contrasts`, base and remote `main` at `bf8638bb148b0839cf767e67ea5ad23afbcbcb27`. This work changes no application code, no public route and no released file. Nothing is staged or committed. Independent review is outstanding.

The commands are in [scripts/phonetic-contrast/README.md](../../scripts/phonetic-contrast/README.md). Evidence is local and ignored by Git, under `docs/evidence/eng-v3-03c-02/`; its `README.md` is the index.

## 1. Verdict per contrast and arm

Held-out set, one run per arm, limits and code frozen beforehand. The criteria A1 to A8 are listed in section 8.

| Contrast | Recall measurable | Arm A (wav2vec2, 355 MB) | Arm B (ZIPA-small, 71 MB) | What decided |
|---|---|---|---|---|
| three / tree (θ–t) | yes | **NO-GO** | **NO-GO** | Recall on substitutions 32.6 % (A) and 57.9 % (B), required 80 %. Abstention above the limits |
| bed / bird (e–ɜː) | yes | **NO-GO** | **NO-GO** | Recall 67.6 % (A) and 59.9 % (B). Abstention above the limits |
| ship / sheep (ɪ–iː) | no | **NO-GO** | **NO-GO** | Abstention: 67 % of labelled words (A), 45 % (B); limit 20 % |
| thin / sin (θ–s) | no | **NO-GO** | **NO-GO** | 22.7 % (A) and 63.6 % (B) of accented but accepted θ flagged as s; limit 10 %. Abstention |
| bad / bed (æ–e) | no | **NO-GO** | **NO-GO** | Abstention: 70 % of labelled words (A), 43 % (B) |
| right / light (r–l) | no | **INCONCLUSIVE** | **NO-GO** | A: every measurable gate passes, recall cannot be measured. B: abstention 22.8 % of labelled words |

Breadth (A8): 0 of the 3 contrasts needed, in both arms.

Three terms are used throughout:

- An **attempt** is one recording judged at one declared position.
- **Labelled words** are Speech Commands recordings. The label says which word a contributor was asked to read. It does not say that the speaker is native or that the word was pronounced well.
- **Learner speech** is speechocean762: sentences read by Mandarin-speaking learners, with phone ratings by five raters.

## 2. The question and the boundaries

The question was whether reference-conditioned acoustic likelihood comparison, at one or two declared sound positions per attempt, can tell "the expected sound" from "a named alternative" reliably enough for a learner, on the learner's own device. The free phoneme recognition of ENG-V3-03C-01 stays NO-GO and is not the decision rule here.

Kept as instructed:

- No change to public v3 or to production code. The 33 stable release files, Moonshine, preprocessing, recognition feedback, learning content, learner identities, storage contracts and the ENG-V3-03B rollback policy are untouched: the only tracked file that differs from `main` is `.gitignore`, which gained the evidence folder.
- No paid service, backend or remote audio processing. No owner microphone and no personal recording.
- No numerical pronunciation score. The three measures of section 6 exist only to choose one of three outcomes.
- No acoustic model training or fine-tuning, no FP32 wav2vec2 download, no third model arm.
- Models, datasets, binaries and raw evidence are outside Git.
- C15 remains unresolved.

## 3. The ENG-V3-03C-01 record

The earlier prototype and every historical result are preserved. `verify-preservation.mjs` compared the earlier worktree with its reviewer's final inventory at the start and at the end of this work: 756 of 756 files identical both times, the 21 review files unchanged, nothing staged there.

The independent review of ENG-V3-03C-01 suggested five amendments to its record. They are recorded here. The earlier documents and evidence are not edited.

1. The human false-positive figures of ENG-V3-03C-01 include artifacts of reference preparation. Of the 47 false positives the prototype surfaced, 19 are on `AH0` or `ER0` in a monosyllable. In the headline row (4 clips, 11 false positives), 7 are caused by the reference.
2. Of the 49 withheld human clips, 19 to 22 were withheld because ordinary English labels were not mapped. The end-to-end recall of 0 of 29 follows from the rule that one unmapped label withholds the whole utterance. It is not acoustic evidence.
3. "Cancellation while initializing" was tested only as cancellation before the Worker is created.
4. "No verified small permissive English checkpoint survived the shortlist" is a statement about that shortlist, not about what exists.
5. For `ər` and `ɜːr` references the Viterbi margin is negative by construction, because the model's own label is a single unit.

## 4. Sources and licences

| Source | Pinned at | Licence | How it was used |
|---|---|---|---|
| Arm A model: Sonari INT8 ONNX conversion of `facebook/wav2vec2-lv-60-espeak-cv-ft` | conversion `f0652c415244e59f472e23fe3c629cea1e694a11`, upstream `ae45363bf3413b374fecd9dc8bc1df0e24c3b7f4`; 355,352,992 B, SHA-256 `cd51f953…a72876` | Apache-2.0 | Copied from the ENG-V3-03C-01 worktree, digest verified. No download |
| Arm B model: `anyspeech/zipa-small-crctc-300k`, the publisher's INT8 export | `2f458a4dd4102d49d2c7e54d9ccf69c660866256`; 70,677,672 B, SHA-256 `8f050517…6e86ae` | Weights CC BY 4.0 | Downloaded |
| ZIPA code and reference output (`lingjzhu/zipa`) | `21e9e8aa4cc6c130cb05d836a1979886f9245302` | MIT | Six small files: sample clip, published decoding, inference scripts, licence. Read, not executed |
| lhotse filterbank layer (reference for arm B features) | `1de9b8ea73639c5aa19ddb2a7050f6f532721f5d` | Apache-2.0 | Two source files, run in an isolated Python environment to produce reference features |
| Speech Commands v0.02 | official archive, 2,428,923,189 B, SHA-256 `af14739e…68ff58` | CC BY 4.0 | Isolated words: 105,829 clips, 2,618 speakers |
| speechocean762 | `613968e3b0b789fc33936fb5eba1973176ba7d11` | CC BY 4.0 | Learner sentences with ratings; retrieved file by file |
| `onnxruntime-node` 1.23.2 | package lock | MIT | Inference in Node; installed offline from the earlier worktree's cache |
| PyTorch (CPU) and NumPy wheels | recorded in the ledger | BSD-3-Clause | Only for the reference filterbank |

All digests and URLs are in `model-lock.json`, in the dataset records under `data/`, and in `freeze/FROZEN.json`.

**Noncommercial material excluded.** The ZIPA publisher distributes its `ns` checkpoints under CC BY-NC-SA 4.0, because their training data carries that licence. None was downloaded. Only the CC BY 4.0 checkpoint above was used.

**Possible training overlap.** Arm A was pretrained on Libri-Light and fine-tuned on Common Voice with phonetic labels. Arm B was trained on the publisher's IPAPack++ collection. Neither model lists Speech Commands or speechocean762 among its training data. That is a statement about the published descriptions. It does not prove that no evaluation speaker also contributed to a training corpus: Speech Commands and Common Voice both collect recordings from anonymous volunteers.

**Speaker identities.** Speech Commands names each file with a contributor hash; its published testing list shares no contributor with the rest (250 against 2,368, overlap 0). speechocean762 has 250 speakers; the three parts used here share none.

**Download budget.** 3,302,793,736 B of the 5,000,000,000 B allowed (`sources/download-ledger.json`). The Speech Commands archive is 2.43 GB and the publisher offers no selective retrieval. speechocean762 was retrieved file by file (641,588,256 B of audio over the three parts). Disk space was checked before each retrieval.

## 5. Model arms

| | Arm A | Arm B |
|---|---|---|
| Model | wav2vec2 large, INT8 conversion | ZIPA-small (Zipformer, CR-CTC), INT8 |
| File | 355,352,992 B | 70,677,672 B |
| Input | 16 kHz waveform, normalized | 80 log-mel filterbank features, 25 ms window, 10 ms step |
| Output | raw logits over 392 eSpeak labels | log-probabilities over 127 IPA symbols |
| Frame | 20 ms | 20.26 ms measured; output frames = floor((T − 7) / 2) for T feature frames |
| Blank | `<pad>`, id 0 | `<blk>`, id 0 |
| Tokenization | whole phones, some composite (`ɑːɹ`, `tʃ`) | single IPA characters; a phone can take two symbols (`i` + `ː`); a leading word mark `▁` |

Inference is target-independent. `infer.mjs` reads a clip id and a file path, and stores label log-probabilities. A test checks that it imports nothing that knows a word, a phone, a contrast or a rating, and that scoring never runs a model.

### Arm B: frontend fidelity

The brief required arm B to be dropped if its filterbank frontend could not be reproduced. It was reproduced (`frontend-check.mjs`, evidence in `frontend/`):

- The JavaScript filterbank (`lib/fbank.mjs`, no dependencies) matches the publisher's own feature layer within 0.00067 on six clips (mean difference about 0.000004).
- Fed with the publisher's features, this runtime reproduces the publisher's published INT8 decoding of the sample clip exactly.
- Fed with its own features, the decoding differs in 1 of 65 symbols. This is inside the numerical sensitivity described next, which the same check measures for both arms.

### INT8 sensitivity, and what was done about it

Both models are quantized, and their outputs move slightly with things that should not matter. Among labels with a probability above 1 %, the largest change of one label log-probability was 0.88 to 0.95 between one thread and four threads, and 0.78 to 1.00 under added noise a hundred times smaller than one 16-bit step. The mean change was 0.05 to 0.09. A repeated run with one thread changes nothing.

For that reason all inference in this research uses one thread per process. The effect on outcomes was measured on 240 development clips (661 attempts, `dev/stability-<arm>.json`): four threads changed 5 outcomes in arm A and 1 in arm B; the tiny noise changed 8 and 13. Every change was between a decision and no decision. None turned "expected" into "alternative" or back. A product would have to fix the thread count or accept that about 1 % to 2 % of borderline attempts fall on the other side of a margin.

## 6. The instrument

### Three hypotheses, summed over all alignments

At a declared position of a reference, three hypotheses about the whole recording are compared:

- **expected**: the reference, with the expected sound at the position;
- **alternative**: the same reference, with the named alternative sound at the position;
- **other**: the same reference, with any other single sound at the position, or nothing.

Each hypothesis is a list of slots. A slot is a set of model labels that count as one sound, and it may be optional. For each hypothesis the CTC likelihood is summed over every alignment that fits it (`lib/ctc.mjs`). No single best path is chosen, so there is no forced alignment that could be mistaken for proof.

The builder (`lib/hypotheses.mjs`) guarantees two things before a position is judged, and refuses the position otherwise:

- everything outside the position is identical in the expected and the alternative hypothesis, so their likelihoods differ only by what is heard at the position;
- no label sequence fits two hypotheses, or fits one hypothesis in two ways. This is checked exactly, not by sampling. The three likelihoods are then parts of one probability distribution.

### Three measures, three outcomes

| Measure | Definition | Purpose |
|---|---|---|
| `contrast` | log-likelihood of expected minus alternative | What the decision is about |
| `pair` | expected or alternative, against any other sound or none | Unrelated or different sounds must not be forced into either hypothesis |
| `fit` | log-probability per reference phone that the recording is this reference with any sound at the position | Another word, or noise, must end without a decision |

The decision, in this order (`lib/decide.mjs`):

1. A signal problem (too short, too long, too quiet, clipped, a steady sound) → no decision.
2. `fit` below its limit → no decision ("not this reference").
3. `pair` below 0 → no decision ("another sound"). This limit is fixed, not fitted.
4. `contrast` at or above the expected margin → **evidence consistent with the expected sound**.
5. `contrast` at or below minus the alternative margin → **evidence favours the named alternative**.
6. Otherwise → **insufficient evidence** ("too close").

An attempt without a decision counts as a miss in recall and as an abstention. No calibration was applied and no number is shown to a learner.

### What is judged

Ten phones are judged: TH, T, S, R, L, IH, IY, EH, AE, ER. The rules (`references.mjs`) look only at the reference text and its phones:

- vowels only when stressed (stress digit 1, or the only vowel of its word), and not before R or, for some, before a nasal;
- TH not next to S, Z, T, D, TH or DH; T and S only at the start of a word; R and L only before a vowel;
- no position in 64 words that have a weak form (*the*, *and*, *was*, …).

### How the findings of the ENG-V3-03C-01 review are answered

| Finding | Answer in this instrument |
|---|---|
| F1. Corpus-specific reference conventions (stress digit 0 on monosyllables, `AH` for two vowels, non-rhotic and weak forms) | Corpus phones are used as the slots that raters scored, not as a normative accent. `AH` and unstressed vowels are never judged. A monosyllable counts as stressed whatever its digit. An r after a vowel is optional. Weak-form words are excluded |
| F2. Ordinary English labels missing | One label table per arm, written from that model's own vocabulary (`lib/phones.mjs`), covering all 39 corpus phones with broad accepted sets, including `ɐ`, `ᵻ`, `i`, `ɾ` and the r-coloured composites. A test checks that every table label exists in the vocabulary. An unmapped label can no longer withhold an utterance |
| F3. Composite and rhotic labels; wrong alignment assumptions | ER is one unit with the model's own labels (`ɚ`, `ɜː`, optional `ɹ` in arm A; two variants in arm B). There is no Viterbi alignment and no per-phone margin |
| Legitimate variants | Accepted sets include flap, retroflex and trill for R; dark l; aspirated and dental t; an affricated t before r; `e` for EH; `a` for AE; long and short i; non-rhotic *bird* |
| F4. Free decoding with sequence comparison fails | Not used for any decision |
| F5. The same posteriors carry more signal under another rule | This research is that rule, extended with the third hypothesis and the two guards |

### Tests

43 tests (`node --test`), all passing. Among them: the summed likelihood equals exhaustive enumeration on 400 random small cases; an ambiguous hypothesis is refused instead of counted twice; a sequence that fits one hypothesis fits no other; the three likelihoods sum to at most 1; unrelated speech is not forced into either sound; inference and scoring are separated.

## 7. Contrasts

### What the data holds

Before the contrasts were fixed, the development data was audited for human evidence (`audit.mjs`, `audit/contrast-evidence.json`). Two facts decided the selection.

**Annotated learner substitutions are rare.** In the 3,780 development utterances of speechocean762 (189 speakers), the number of phones annotated as pronounced like the named alternative is:

| Direction | Cases | Direction | Cases |
|---|---|---|---|
| R → L | 12 (5 speakers) | L → R | 2 |
| TH → T | 10 | T → TH | 1 |
| EH → ER | 9 | ER → EH | 4 |
| TH → S | 4 | S → TH | 0 |
| IH → IY | 3 | IY → IH | 2 |
| EH → AE | 2 | AE → EH | 0 |
| V → W | 2 | W → V | 0 |
| final D → T | 10 | final T → D | 14 |
| final Z → S | 6 | other final pairs | 0 |

Criterion A4 needs 30 annotated cases per contrast. No contrast has them, in development or in the held-out part.

**Minimal pairs are rare.** Among the 35 words of Speech Commands, only three pairs differ in one sound: *three / tree*, *bed / bird* and *go / no*. Recordings of the other word of a pair are the only public human evidence of "the alternative sound truly produced" that this research could use for criterion A3.

### The six declared contrasts

| Contrast | Class | Why |
|---|---|---|
| three / tree (θ–t) | S | On the candidate list. A minimal pair exists: recall is measurable |
| bed / bird (e–ɜː) | S | **Not on the candidate list.** The only other pedagogically relevant minimal pair with human recordings |
| ship / sheep (ɪ–iː) | F | On the candidate list. No minimal pair: only false positives and abstention are measurable |
| thin / sin (θ–s) | F | The same |
| bad / bed (æ–e) | F | The same |
| right / light (r–l) | F | The same |

Class S means that recall can be measured. Class F means that it cannot, so the contrast can end no better than INCONCLUSIVE.

**Deviations from the brief's candidate list, for the owner and the reviewer to judge:**

- *bed / bird* replaced *vest / west*. *vest / west* has 2 annotated cases and no minimal pair, so it would have been a seventh contrast that can only fail or stay inconclusive. *bed / bird* has a minimal pair, and the e–ɜː confusion is a real one for many learners. The choice was made on evidence availability before any result existed.
- Final consonant voicing was not adopted. Its 30 annotated development cases are pooled over two pairs (d–t in both directions, and z–s), and there is no minimal pair. That is not substantially better human evidence.

**Consequences known before the evaluation** (the two evidence classes are part of the frozen protocol): A4 cannot be established for any contrast, so no contrast can reach GO, and at most two can reach CONDITIONAL GO. A8 (three contrasts) cannot pass with the approved public data, whatever the model.

## 8. Data and protocol

### Parts

| | Speech Commands v0.02 | speechocean762 | Role |
|---|---|---|---|
| Development, fit part | published training list | official training split, 125 speakers | The limits are fitted here |
| Development, check part | published validation list | the 64 official-test speakers inspected in ENG-V3-03C-01 | Candidate limits are judged here; the stop rule is answered here |
| Held-out | published testing list | the other 61 official-test speakers | Opened once, after the freeze |

Development: 33,380 recordings. Held-out: 5,274 recordings (4,004 labelled words from 247 contributors, 1,220 learner sentences from 61 speakers, 50 control signals).

### Roles of an attempt

| Role | Source | Used for |
|---|---|---|
| correct | a labelled word judged against its own reference; a learner phone rated 2 by all raters | A1, A5, A7 |
| accented | a learner phone with a mean rating from 1.0 to 1.9 | A2 |
| substitution | a recording of the other word of a minimal pair, judged against this word's reference | A3 |
| annotated learner error | a learner phone rated 0.5 or lower whose annotated realisation is the alternative | A4 |
| unrelated word, wrong sentence | a recording of another word; a learner sentence judged against another sentence's reference | A6 |
| control | silence, a constant offset, white and pink noise, mains hum, a tone, clicks, noise bursts, a too-short clip, recorded background sounds, heavily clipped speech | A6 |

Synthetic speech is part of no gate. Controlled word discrimination (labelled words) and learner-error detection (annotated learner phones) are reported separately everywhere.

### Fitting rules

Only limits of the decision rule were fitted, on the fit part, by rules written before the check part was judged (`lib/fitting.mjs`):

- `fit` limit, one for words and one for sentences: the lowest value at which, with all margins at zero, at most 0.5 % of unrelated-word or wrong-sentence attempts end as "expected" and at most 0.5 % as "alternative".
- Alternative margin, per direction: the smallest margin at which at most 1 % of correct attempts are flagged, in each kind of material that has at least 100 correct attempts. The target is half of the A1 limit.
- Expected margin: where recordings of the other word exist, the smallest margin at which at most 5 % of them are accepted as expected. Elsewhere it equals the alternative margin.
- A direction with fewer than 100 correct attempts gets no margin and is never decided.

### Frozen limits

| | Arm A | Arm B |
|---|---|---|
| `fit` limit, word / sentence | −3.75 / −4.5 | −3.25 / −3.75 |
| T > TH (alternative / expected margin) | 0 / 6.15 | 0 / 3.85 |
| TH > T | 7.55 / 0 | 7.15 / 0 |
| EH > ER | 0 / 0 | 2.15 / 0 |
| ER > EH | 0 / 0 | 3.1 / 0 |
| IH > IY | 3.95 / 3.95 | 8.2 / 8.2 |
| IY > IH | 3.25 / 3.25 | 4.15 / 4.15 |
| S > TH | 0 / 0 | 0 / 0 |
| TH > S | 5.8 / 5.8 | 4.75 / 4.75 |
| AE > EH | 4.45 / 4.45 | 4.45 / 4.45 |
| EH > AE | 4.5 / 4.5 | 3.95 / 3.95 |
| L > R | 3.8 / 3.8 | 0 / 0 |
| R > L | 0 / 0 | 0.3 / 0.3 |

"X > Y" means: X is expected, Y is the named alternative.

### Acceptance criteria

A1 to A8 as proposed in the ENG-V3-03C-01 review and approved in the brief:

| | Criterion | Threshold | Minimum evidence |
|---|---|---|---|
| A1 | Correct attempts flagged as the alternative | ≤ 2 %, upper 95 % bound ≤ 5 % | 200 attempts, 30 speakers |
| A2 | Accented but accepted attempts flagged | ≤ 10 % | binding from 50 attempts |
| A3 | Clear substitutions flagged | ≥ 80 %, lower bound ≥ 70 % | 100 attempts, 30 speakers |
| A4 | Annotated learner errors flagged | ≥ 50 % | 30 cases, otherwise "not established" |
| A5 | Attempts without a decision | ≤ 20 % labelled words, ≤ 35 % learner speech | all attempts |
| A6 | Controls judged "expected"; unrelated words judged "expected" | 0; ≤ 1 % | 200 unrelated recordings |
| A7 | Fully accepted recordings with several judged positions and any flag | ≤ 5 % | as A1 |
| A8 | Contrasts with verdict GO | at least 3 | |

Verdict per contrast and arm, frozen with the rest: NO-GO if a gate fails on adequate evidence; GO if A1, A3, A4, A5 and A6 pass; CONDITIONAL GO if A1, A3, A5 and A6 pass and A4 is not established; otherwise INCONCLUSIVE. Intervals are 95 %, the wider of a speaker-resampled bootstrap (2,000 resamples, fixed seeds) and the exact binomial interval.

### The freeze

`freeze/FROZEN.json` (SHA-256 `5568b9c9…2ee535`, written 9 December 2026, 23:19 UTC) holds the model revisions, the contrasts, the label tables and rules by digest, the limits, the criteria, the verdict rule, the held-out definition and the digest of each of 31 code files. Until it existed, no code could extract, decode or score held-out audio. Afterwards `requireFrozen` compares every frozen file with its digest before any held-out step, `fit.mjs` refuses to run, and `evaluate.mjs <arm> heldout` refuses to run twice. No frozen file was amended.

The file states: no held-out audio, rating or outcome had been read when it was written. Before the freeze, held-out material was touched only as names on published lists and as speaker tables.

## 9. Development results

### The stop rule

The brief's rule: if no adequately supported contrast reaches at least 60 % recall with at most 5 % false positives in development, stop without opening the held-out set. It was answered on the check part, with the frozen limits and also with limits fitted for a 5 % target, which were used for this purpose only.

| Contrast | Arm | Limits | Recall | False positives | Level reached |
|---|---|---|---|---|---|
| three / tree | A | frozen (1 % target) | 34.2 % | 0.3 % | no |
| three / tree | A | 5 % target | 49.7 % | 1.7 % | no |
| bed / bird | A | frozen | 67.6 % | 0.4 % | yes |
| three / tree | B | frozen | 60.6 % | 0.7 % | yes |
| three / tree | B | 5 % target | 66.8 % | 1.9 % | yes |
| bed / bird | B | frozen | 66.8 % | 0.4 % | yes |
| bed / bird | B | 5 % target | 78.5 % | 1.6 % | yes |

Both arms had a contrast at the required level, so the stop rule did not apply and the held-out set was opened. The check part already predicted the outcome: with the frozen limits it gave NO-GO for every contrast in arm B, and five NO-GO and one INCONCLUSIVE in arm A. The limits were frozen as fitted. The gap to the criteria was not tuned away: the brief forbids indefinite tuning, the looser margins of the 5 % variant still do not reach 80 % recall, and the fixed `pair` limit has no labelled data to fit it on.

The full development tables are in `dev/summary-check.md`.

## 10. Held-out results

One run per arm: 35,613 attempts (A) and 35,606 (B) on 5,274 recordings.

### Gates

| Contrast | Arm | A1 correct flagged | A2 accented flagged | A3 substitutions flagged | A4 learner errors | A5 no decision: words / learners | A6 unrelated judged expected; controls | Verdict |
|---|---|---|---|---|---|---|---|---|
| three / tree | A | 0.5 % (4/834), upper 1.2 %: pass | 0.0 % (0/79): pass | 32.6 % (195/598), lower 27.4 %: **fail** | 0/6: not established | 52.0 % / 55.3 %: **fail** | 0.3 % (5/2000); 0/100: pass | **NO-GO** |
| bed / bird | A | 0.3 % (5/1602), upper 0.7 %: pass | 0.0 % (0/88): pass | 67.6 % (265/392), lower 61.6 %: **fail** | 0 cases: not established | 22.3 % / 50.8 %: **fail** | 0.1 % (6/4000); 0/200: pass | **NO-GO** |
| ship / sheep | A | 0.5 % (9/1727), upper 1.0 %: pass | 3.6 % (2/56): pass | no recordings: not established | 0 cases: not established | 67.2 % / 79.7 %: **fail** | 0.1 % (6/4000); 0/200: pass | **NO-GO** |
| thin / sin | A | 1.1 % (17/1479), upper 2.0 %: pass | 22.7 % (20/88): **fail** | no recordings: not established | 0/1: not established | 38.3 % / 38.0 %: **fail** | 0.5 % (15/3000); 0/150: pass | **NO-GO** |
| bad / bed | A | 0.6 % (9/1621), upper 1.1 %: pass | 0.0 % (0/95): pass | no recordings: not established | 0/1: not established | 69.9 % / 95.8 %: **fail** | 0.4 % (18/4000); 0/200: pass | **NO-GO** |
| right / light | A | 0.7 % (17/2366), upper 1.1 %: pass | 6.3 % (5/79): pass | no recordings: not established | 2/2: not established | 17.5 % / 24.8 %: pass | 0.1 % (7/5000); 0/250: pass | **INCONCLUSIVE** |
| three / tree | B | 1.1 % (9/834), upper 2.7 %: pass | 0.0 % (0/79): pass | 57.9 % (346/598), lower 51.8 %: **fail** | 1/6: not established | 35.5 % / 37.7 %: **fail** | 0.0 % (0/2000); 0/100: pass | **NO-GO** |
| bed / bird | B | 0.5 % (8/1602), upper 1.0 %: pass | 0.0 % (0/87): pass | 59.9 % (235/392), lower 54.0 %: **fail** | 0 cases: not established | 15.7 % / 38.5 %: **fail** | 0.8 % (30/4000); 0/200: pass | **NO-GO** |
| ship / sheep | B | 0.2 % (4/1723), upper 0.6 %: pass | 1.8 % (1/56): pass | no recordings: not established | 0 cases: not established | 44.8 % / 73.7 %: **fail** | 0.0 % (0/4000); 0/200: pass | **NO-GO** |
| thin / sin | B | 2.0 % (30/1479), upper 3.0 %: **fail** | 63.6 % (56/88): **fail** | no recordings: not established | 0/1: not established | 31.3 % / 21.1 %: **fail** | 0.1 % (4/3000); 0/150: pass | **NO-GO** |
| bad / bed | B | 0.8 % (13/1620), upper 1.8 %: pass | 3.2 % (3/94): pass | no recordings: not established | 0/1: not established | 42.7 % / 63.5 %: **fail** | 0.8 % (31/4000); 0/200: pass | **NO-GO** |
| right / light | B | 0.5 % (12/2366), upper 0.9 %: pass | 3.8 % (3/79): pass | no recordings: not established | 2/2: not established | 22.8 % / 33.3 %: **fail** | 0.1 % (7/5000); 0/250: pass | **NO-GO** |

A1 rests on 270 to 294 speakers per contrast, A3 on 212 (three / tree) and 197 (bed / bird).

| | Arm A | Arm B |
|---|---|---|
| A7: any flag in a fully accepted recording with several judged positions | 0.8 % (18/2281), upper 1.3 %: pass | 1.1 % (26/2281), upper 2.0 %: pass |
| of which labelled words | 0.7 % (15/2229) | 1.1 % (24/2229) |
| of which fully accepted learner sentences | 5.8 % (3/52) | 3.8 % (2/52) |
| A8: contrasts with verdict GO | 0 of 3 needed: **fail** | 0 of 3 needed: **fail** |
| Control attempts judged either way | 0 of 1,100 | 0 of 1,100 |
| Unrelated-word attempts judged expected / alternative | 57 / 68 of 22,000 | 72 / 60 of 22,000 |
| Wrong-sentence attempts judged expected / alternative | 3 / 2 of 1,220 | 7 / 4 of 1,220 |
| Labelled words refused by the signal guard | 23 recordings | 23 recordings |

A7 passes on labelled words. Its learner-sentence part has only 52 recordings, too few to carry a claim.

### The two contrasts with measurable recall, by direction

| Expected > alternative | Arm | Correct labelled words flagged | Learner phones rated correct, flagged | Recordings of the other word: flagged | accepted as expected | without a decision |
|---|---|---|---|---|---|---|
| T > TH (*tree* expected, *three* recorded) | A | 0.5 % (1/193) | 0.0 % (0/175) | 46.4 % (188/405) | 5.4 % (22/405) | 48.1 % |
| TH > T (*three* expected, *tree* recorded) | A | 0.5 % (2/405) | 1.6 % (1/61) | 3.6 % (7/193) | 0.5 % (1/193) | 95.9 % |
| EH > ER (*bed* expected, *bird* recorded) | A | 0.0 % (0/1025) | 0.9 % (3/321) | 58.9 % (109/185) | 0.5 % (1/185) | 40.5 % |
| ER > EH (*bird* expected, *bed* recorded) | A | 0.5 % (1/185) | 1.4 % (1/71) | 75.4 % (156/207) | 0.0 % (0/207) | 24.6 % |
| T > TH | B | 0.0 % (0/193) | 0.0 % (0/175) | 52.8 % (214/405) | 7.4 % (30/405) | 39.8 % |
| TH > T | B | 2.2 % (9/405) | 0.0 % (0/61) | 68.4 % (132/193) | 0.0 % (0/193) | 31.6 % |
| EH > ER | B | 0.0 % (0/1025) | 2.2 % (7/321) | 52.4 % (97/185) | 2.7 % (5/185) | 44.9 % |
| ER > EH | B | 0.0 % (0/185) | 1.4 % (1/71) | 66.7 % (138/207) | 0.0 % (0/207) | 33.3 % |

The tables for all twelve directions, and the counts of each reason for "no decision", are in `heldout/summary.md`.

### Development against held-out

The held-out figures confirm the development check part. Recall on substitutions: three / tree 34.2 % → 32.6 % (A) and 60.6 % → 57.9 % (B); bed / bird 67.6 % → 67.6 % (A) and 66.8 % → 59.9 % (B). False positives on correct attempts stayed at or below 1.1 % for these two contrasts. The margins fitted on the fit part held on unseen speakers; the lack of recall is not an artifact of over-fitting.

## 11. What the failures are

**Missed substitutions are abstentions, not wrong acceptances.** When a recording of the other word was not flagged, it almost always ended without a decision; it was accepted as the expected word in at most 7.4 % of cases. The instrument fails safe: it says nothing instead of confirming a wrong sound. In arm A the usual reason is "another sound" (the model prefers a label outside both sets) or, for three / tree, "too close". In arm B the reasons are spread over "too close", "another sound" and "not this reference".

**For three / tree, the models do not hear a clear θ in many recordings labelled *three*.** In the held-out recordings labelled *three*, each model's own free decoding starts with a t sound in 35 % (A) and 26 % (B) of them, and with θ in 47 % and 57 % (`audit/free-decoding-of-pair-words.json`; a description only, used by no decision). Recordings labelled *tree* start with θ in at most 1 of 193. Either many contributors pronounce *three* with a stop, or the models confuse the two; these recordings carry no expert verification and only listening can tell. The consequence is visible in the frozen limits: to keep false flags on *three* at 1 %, the fit needed a margin above 7, and with such a margin arm A flags 3.6 % of real *tree* recordings. Recall measured on these labels is therefore a lower bound of unknown slack, and the A3 result for three / tree is weaker evidence than its sample size suggests.

**For thin / sin, the flags on accented speech may be true.** Of learner θ phones that raters scored as accented but acceptable, arm B named s in 63.6 % and arm A in 22.7 %. Of θ phones rated fully correct by all raters, arm B still flagged 42.6 % (26/61) and arm A 19.7 % (12/61), while on labelled words the rate is 1.0 % or less. The learners are Mandarin speakers, for whom s in place of θ is a known pattern, and the raters scored acceptability, not phonetic identity. A plausible reading is that the instrument hears a real s-like sound that the raters accepted. That is a hypothesis. Under the approved criteria it is a failure either way: a learner would be corrected on a sound that human raters accept.

**Vowel contrasts abstain.** For ship / sheep and bad / bed, 43 % to 70 % of labelled words and 64 % to 96 % of learner attempts end without a decision. The most frequent reason is "too close": the likelihoods of the two vowels are not far enough apart to pass margins that hold false flags at 1 %. In the directions IH > IY and AE > EH, 94 % to 100 % of labelled words abstain in both arms.

**Right / light is the nearest to usable, and unproven.** Arm A passes every gate that can be measured, and flagged both annotated R → L errors in the held-out part (in development, 8 of 9 in arm A and 9 of 9 in arm B on the fit part). Two cases on unseen speakers prove nothing; the contrast is INCONCLUSIVE, not a pass.

**Failure cases for a listening audit.** Each result file lists every correct attempt that was flagged, every substitution that was accepted, and every unrelated recording that was judged: 215 entries for arm A and 254 for arm B on the held-out set.

### Limits of this evidence

- Speech Commands contributors are not known to be native speakers, and its labels are not expert-verified. "Correct" there means "labelled with this word".
- All learner speech is Mandarin-L1 and read. Nothing here is evidence about the application's own learners.
- A4 is not established for any contrast. The largest held-out count is 6 cases.
- Recall was measured only for two contrasts, on isolated words, where the substitution is a different English word spoken clearly. A learner's substitute sound is usually less distinct. A3 on this data is the easy case.
- The held-out sets have now been used once. Any later evaluation on the Speech Commands testing list or on these 61 speakers is a second look and must be reported as such.

## 12. Resources (R1 to R5)

The brief limits browser work to arms that human evaluation justifies. Neither arm passed, so **no browser prototype was built and R2 to R5 were not measured.** They are not reported as passed or failed.

| | Arm A | Arm B |
|---|---|---|
| R1 download ≤ 100 MB | **Fails on the model file alone**: 355,352,992 B | Not measured. Model 70,677,672 B. ENG-V3-03C-01 measured about 15 MB of transfer beyond its model; by that arithmetic about 86 MB. An estimate, not a result |
| R2 browser memory | Not measured here. ENG-V3-03C-01 sampled 2.76 GB for this model | Not measured |
| R3, R4, R5 | Not measured | Not measured |

Native reference only (`resources/native-timing.json`; Node 24, one thread, Intel Core Ultra 7 265H, 50 runs). It is not the browser measurement that R3 and R4 ask for.

| | Arm A | Arm B |
|---|---|---|
| Session creation | 1.6 s | 1.7 s |
| One-second word, median / 95th percentile | 120 / 144 ms | 26 / 30 ms |
| Five-second phrase, median / 95th percentile | 929 / 975 ms | 108 / 135 ms |
| Judging one position: word / 30-phone phrase, median | 1.2 / 14 ms | 0.5 / 12 ms |
| Peak process memory during held-out inference | about 935 MB | about 360 MB |

Arm B is about a fifth of the size of arm A, four to nine times faster, and no worse on the criteria that could be measured. Its frontend is plain JavaScript. If this line of work continues, arm B is the arm to carry forward and arm A can be retired.

## 13. Decisions for the owner

1. **Accept the NO-GO.** Recommended. Phonetic assessment stays out of the application. Nothing in this research supports telling a learner that a sound was wrong.
2. **Do not relax the criteria after the fact.** At a 60 % recall requirement, two contrasts in arm B would be close. Changing a threshold after seeing held-out results would need new held-out data to mean anything.
3. **A listening audit, if the direction is still wanted.** Someone with phonetic training listens to a random sample of recordings labelled *three* (about 200) and to the listed failure cases. This separates label noise from model error and says whether the three / tree recall is 58 % or materially higher. It needs no new recording.
4. **The binding constraint is evidence, not the model.** A4 and A8 cannot be met with Speech Commands and speechocean762. A further step needs learner recordings with annotated substitutions for the declared contrasts, at least 30 cases each. This research found no permissively licensed public corpus that provides it. Corpora with noncommercial licences were not opened; using one for evaluation only would be the owner's decision.
5. **Training is the untested lever.** The pretrained models separate these sounds too weakly at a 1 % false-flag rate. A small classifier trained for specific contrasts might do better. Training was outside this milestone, and it would need the same missing evidence to be evaluated.
6. **After independent review:** whether the research code and the two documents are committed. Nothing is staged.

## 14. Reproduction

[scripts/phonetic-contrast/README.md](../../scripts/phonetic-contrast/README.md) lists every command in order, from model setup to the held-out evaluation. The frozen protocol is `freeze/FROZEN.json` in the evidence folder. Inference with one thread is repeatable to the last digit on this machine; a rerun on other hardware may move borderline attempts as described in section 5.

A rerun of the held-out evaluation on the same data is a reproduction check, not a new result.
