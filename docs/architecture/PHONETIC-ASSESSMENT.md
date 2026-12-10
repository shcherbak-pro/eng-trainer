# ENG-V3-03C-01: acoustic phonetic assessment

**Recommendation: NO-GO for product integration of the tested pipeline.** Local acoustic inference works in native CPU, Chromium/WASM and Firefox/WASM. Reliable assessment of learner pronunciation was **not** demonstrated. The principal blockers are false positives, weak coverage of the model's multilingual inventory, accent/reference mismatch, limited diagnostic labels, and a large browser memory/download cost. This is a working research instrument, not a learner-facing assessment feature or a pronunciation score.

Research date: **6 December 2026, Europe/Kyiv**. Branch: `feature/eng-v3-03c-phonetic-assessment`. Base/remote `main`: `bf8638bb148b0839cf767e67ea5ad23afbcbcb27`. [PR #16](https://github.com/shcherbak-pro/eng-trainer/pull/16) merged the approved head `9a8bc671d146abad18ca8cfa2e56940e8d96c3f3`; [workflow 47690772393](https://github.com/shcherbak-pro/eng-trainer/actions/runs/47690772393) and Pages deployment `8331291241` succeeded. HTTP bodies of all **33 stable released files** matched their locked SHA-256 values. This task changes no public routes or application behavior.

The runnable instructions are in [scripts/phonetic-assessment/README.md](../../scripts/phonetic-assessment/README.md). Raw sources, manifests, annotations, audio, predictions, failures and timing reports remain **local and ignored** under `docs/evidence/eng-v3-03c-01/`. Weights/browser binaries/dependencies are ignored separately. No owner microphone or personal recording was used.

## Candidate comparison

Sizes below are decimal bytes, from pinned repository metadata unless labelled an estimate. Only **one model family** received hands-on inference testing: the Facebook checkpoint through the Sonari INT8 ONNX conversion. A conversion is not an independent second model. The original FP32 checkpoint was not downloaded; this milestone does not independently certify FP32-to-INT8 numerical fidelity.

| Candidate and provenance | Licence and commercial/redistribution position | Size and output contract | CPU, GPU, browser and ONNX assessment |
|---|---|---|---|
| **Facebook wav2vec2-lv-60-espeak-cv-ft**; LV60 pretrained convolutional encoder + 24 Transformer layers, hidden 1024, 16 heads, CTC head; multilingual Common Voice phonetic fine-tuning. Approx. 315M parameters. [Model card/config](https://huggingface.co/facebook/wav2vec2-lv-60-espeak-cv-ft/tree/ae45363bf3413b374fecd9dc8bc1df0e24c3b7f4). | Upstream metadata declares **Apache-2.0**. Permits commercial use/redistribution subject to notices/licence/change attribution and patent provisions. The upstream repository has no separate LICENSE file; declaration and conversion licence were recorded. | PyTorch **1,263,535,127 B**. 16 kHz normalized float32 `[1,N]` → logits `[1,T,392]`; blank `<pad>` ID 0. Multilingual eSpeak labels include English IPA, composite tokens, other-language phones and tone labels. | Native CPU possible without GPU; large working set. No upstream ONNX artifact in the pinned listing. Export is feasible and demonstrated by the selected conversion. CUDA can be used by a PyTorch implementation but is not needed or measured here. Non-native/child/noisy speech can be assigned other-language labels; this occurred frequently locally. |
| **Sonari INT8 conversion of that same checkpoint**. Unchanged trained weights apart from export/quantization; producer documents eager attention, ONNX opset 20 and dynamic MatMul QInt8. [Pinned conversion card and full licence](https://huggingface.co/duyentq/sonari-wav2vec2-phoneme-int8/tree/81c336cd62c53a0847861d613b9515d8c701f302). **Selected.** | **Apache-2.0**; a complete licence accompanies the downloaded model. Preserve upstream attribution and the converter's description of modifications. No restrictive phonemizer runtime is required for decoding logits. | ONNX **355,352,992 B**; vocabulary **4,637 B**. Same 392-logit contract, raw logits rather than log-softmax. About 28% of the upstream FP32 file size. | Tested CPU and browser WASM. Converter leaves convolution/attention portions float32; this is not an all-INT8 graph. WebGPU availability/operator placement cannot be assumed from its size. This test's WebGPU request fell back to WASM. Converter's small validation set is not evidence of learner-assessment quality. |
| **oosawy/wav2vec2-base-timit-phoneme**; 12 layers, hidden 768, 94,422,466 parameters, base wav2vec2 fine-tuned on TIMIT. [Pinned repository](https://huggingface.co/oosawy/wav2vec2-base-timit-phoneme/tree/6c2723ecf12a3e64c198c45cfd8d4a0e97e7c5cb). | Model metadata **Apache-2.0**. TIMIT data has a separate LDC licence; the model card does not establish the trainer's data/derived-weight permissions. Do not equate a model tag with permission to redistribute the training corpus. | Safetensors **377,715,712 B**. Head 66: 64 vocabulary entries plus BOS/EOS IDs 64/65; blank 63. TIMIT phones include closures/allophones, not the app's IPA. No published quantized size in this revision; dynamic INT8 **roughly 110–140 MB is an estimate**, not a measured artifact. | CPU plausible, optional CUDA for PyTorch; browser requires a new export/validation. No ONNX in pinned listing. Standard Wav2Vec2ForCTC suggests export feasibility, untested. Card reports **PER 0.9535** and sparse training/limitations documentation. Rejected before download on quality/provenance grounds. |
| **OpenPronounce/wav2vec2-base-phones-en**; 12 layers, hidden 768, ~95M parameters, distilled from large phone and character models using Common Voice 27 and speechocean762 train audio. [Pinned card](https://huggingface.co/OpenPronounce/wav2vec2-base-phones-en/tree/2e12ec2f203c8bf6019647add921482fa593da21). | README: **AGPL-3.0-or-later**; Hub tag `agpl-3.0`. Copyleft does not prohibit commercial use, but closed-product licensing is separately offered. Excluded under this milestone's permissive/no-paid-licence preference; no weights or package installed. | Main safetensors **378,715,336 B**; ONNX FP32 **382,187,648 B**, INT8 **122,963,394 B**. Outputs phone logits `[1,T,392]`, hidden representation `[1,T,1024]` and character logits `[1,T,32]`. | Published ONNX makes CPU/WASM plausible; local speed, GPU placement and accuracy untested. English adaptation still uses a multilingual vocabulary. Training on this evaluation corpus's population complicates cross-model comparisons even when official speakers are held out. |

Two additional screening checks were retained in source snapshots. `mostafaashahin/wav2vec2-base-timit-phoneme-arpa-39-v2` (`17f404af62bb67f44591420ba423c516bdd9c469`) is a 12-layer/768 base model with 40 outputs including blank 0 and a 377,683,361-byte PyTorch file. Its pinned listing has **no model card or licence**; permission to redistribute commercially is unestablished. No ONNX/quantized size or non-native validation was found there; export and ~100 MB class INT8 size are only hypotheses. It was not downloaded.

`vitouphy/wav2vec2-xls-r-300m-timit-phoneme` is an English/TIMIT alternative, **not a smaller model**: 24 layers/1024, 1,261,987,832-byte safetensors, Apache-2.0 tag, 44 logits (42 vocabulary entries plus BOS/EOS; blank 41). It has no ONNX/quantized artifact in [the pinned revision](https://huggingface.co/vitouphy/wav2vec2-xls-r-300m-timit-phoneme/tree/efb7ae9b88f13db0d42eac8cedbba19739e2a278). Export is plausible, local CPU/GPU/browser requirements unmeasured, and a ~350 MB dynamic-INT8 artifact is only an estimate by architecture analogy. Its TIMIT result is not an L2 assessment result; independent training-data provenance review remains necessary.

For the untested PyTorch candidates, the normal dependency path is Transformers (**Apache-2.0**), PyTorch (**BSD-3-Clause**, with third-party notices), Tokenizers (**Apache-2.0**) and, for export, ONNX (**Apache-2.0**) plus ONNX Runtime (**MIT**, with third-party notices). No versions of these optional stacks were installed or locked here. Export work would need its own exact dependency lock and licence inventory. The selected existing ONNX avoided that large temporary environment.

## Other acoustic approaches and why they are not interchangeable

**Unconstrained CTC recognition** predicts phone labels from audio without seeing the target. Greedy decoding is small and transparent; a beam search could improve sequence consistency, but a target-derived language model could also erase the learner's error. This prototype uses no lexicon, target hint or word decoder.

**Reference-conditioned CTC alignment** finds a high-likelihood path through a supplied sequence. It is useful for locating diagnostic frames, not deciding whether every expected phone occurred. CTC blanks and spikes do not define faithful phone durations. An impossible path is explicit. The separate implementation has an exhaustive tiny-path regression test including repeated labels. The [TorchAudio alignment tutorial](https://docs.pytorch.org/audio/stable/tutorials/ctc_forced_alignment_api_tutorial.html) is methodological context; its old alignment APIs are now deprecated/removed, so they are not a new dependency.

**Goodness of Pronunciation (GOP)** compares evidence for a canonical phone with competing hypotheses. Classical GMM/HMM and DNN approaches depend on the acoustic model, segmentation, phone inventory and calibration data. [Kaldi's maintained recipe](https://github.com/kaldi-asr/kaldi/blob/master/egs/gop_speechocean762/README.md) documents posterior and log-posterior-ratio features and notes differences between model topologies. Our `meanLogMargin` averages `log P(expected) − max log P(other nonblank phone)` over a Viterbi state's frames. It is a **GOP-like diagnostic**, not a calibrated GOP score or a learner rating. CTC path selection makes this optimistic and dependent on the reference. It must never substitute for free decoding.

**Smaller acoustic models** such as an English TDNN/CRDNN phone classifier, a distilled CTC encoder or a task-specific contrast classifier may reduce cost. [Kaldi is Apache-2.0](https://github.com/kaldi-asr/kaldi/blob/master/COPYING), but a recipe licence does not supply licensed trained weights, phone labels or a browser-ready graph. No verified small permissive English checkpoint suitable for this milestone survived the shortlist. MFCC/DTW or formant/voicing detectors can measure limited acoustic differences; they are sensitive to speaker/rate/channel and cannot honestly name arbitrary substituted phonemes without a validated acoustic classifier. They are future contrast-specific experiments, not a substitute for demonstrated recognition.

## Licences and local dependencies

The [Apache-2.0 terms](https://www.apache.org/licenses/LICENSE-2.0) permit commercial redistribution with the applicable licence, notices and modification attribution; no trademark endorsement is granted. Nothing in this milestone grants additional rights over upstream training recordings. The model's eSpeak-labelled vocabulary does not require installing eSpeak or generating expected phones from recognized words. [eSpeak NG's GPL licence](https://github.com/espeak-ng/espeak-ng/blob/master/COPYING) is therefore not introduced as an application dependency.

| Installed component | Exact version | Declared licence | Scope |
|---|---|---|---|
| `onnxruntime-web`, `onnxruntime-common` | 1.31.1 | MIT plus upstream third-party notices | Existing application dependency reused unchanged by the separate server |
| `onnxruntime-node`, `onnxruntime-common` | 1.23.2 | MIT plus upstream third-party notices | Optional local CPU benchmark only |
| `playwright`, `playwright-core` | 1.65.2 | Apache-2.0 | Local browser verification only |
| Node.js | 24.18.0 | MIT plus bundled third-party notices | Installed host runtime |
| Microsoft David/Zira Desktop SAPI | Installed Windows voices; generated manifest records names/culture | Proprietary Windows components | Local engineering fixtures only; no redistribution asserted |

The optional package's installed transitive inventory is retained in `dependency-licences.json` and locked in its own `package-lock.json`: MIT for `adm-zip@0.5.18`, `boolean@3.2.0`, `define-data-property@1.1.4`, `define-properties@1.2.1`, `detect-node@2.1.0`, `es-define-property@1.0.1`, `es-errors@1.3.0`, `es6-error@4.1.1`, `escape-string-regexp@4.0.0`, `globalthis@1.0.4`, `gopd@1.2.0`, `has-property-descriptors@1.0.2`, `matcher@3.0.0`, `object-keys@1.1.1`, `semver-compare@1.0.0`, `serialize-error@7.0.1`; BSD-3-Clause for `global-agent@3.0.0`, `roarr@2.15.4`, `sprintf-js@1.1.3`; ISC for `json-stringify-safe@5.0.1`, `semver@7.8.6`; `(MIT OR CC0-1.0)` for `type-fest@0.13.1`. Package declarations do not replace bundled native notices. ONNX Runtime's existing [third-party notice file](../../src/features/pronunciation/licences/onnxruntime-ThirdPartyNotices.txt) includes, among others, Eigen under **MPL-2.0**. The optional Node 1.23.2 npm package declares MIT but does not include full licence/notice files; the attempted version-tagged upstream notice retrieval returned 404. **Matching native third-party notice verification remains open before any binary redistribution.** A redistributed native/runtime artifact must carry its matching version's full notices and comply with applicable source obligations; no claim that every compiled component is MIT is made. Browser binary licences are separate from Playwright's package licence. This milestone ships none of these downloaded artifacts.

## Prototype contract and safeguards

The prototype lives entirely in `scripts/phonetic-assessment/`. There are no changes under `src/`, `content/`, application dependencies, route configuration, workflows, Moonshine, its capture/preprocessing, or its Worker protocol.

1. Accept a 16 kHz mono signed PCM16 WAV, 0.15–20 seconds. Reject malformed, stereo, compressed or wrong-rate WAV rather than silently changing the input. A future adapter may use the same transient Float32 PCM contract as capture.
2. Independently check finite samples, level, clipping and a deliberately simple noise heuristic. Silence/DC/very quiet input, >5% near-clipped samples, and zero-crossing rate >0.35 abstain. These thresholds are engineering guards, not calibrated speech-quality classifiers. The noise guard rejected both tested noisy speech controls and needs replacement/validation.
3. Apply **separate wav2vec2 preparation**: `(x − mean) / sqrt(variance + 1e-7)` over the complete utterance. No Moonshine trimming, resampling or preprocessing code is reused or modified.
4. Give the acoustic model only `input_values` float32 `[1,N]`; read float32 logits `[1,T,392]`, about one frame per 320 samples. Perform log-softmax, then CTC repetition collapse before removing blank 0. Keep raw phones and top alternatives. Frame indices are diagnostics, not certified timestamps.
5. Map only explicit notation equivalents: `ɛ → e`, `ɹ → r`, `ɡ → g`; rhotic/composite examples `ɚ → ə r`, `ɝ → ɜː r`, `əl → ə l`. Preserve `/ɪ–iː/`, `/æ–e/`, `/θ–s/` and voicing distinctions. Other labels, including `ɐ`, `ᵻ`, `i`, `eː`, `ɾ` and many multilingual composites, remain visibly unmapped. Some are legitimate English realizations; withholding them is a **coverage limitation**, not evidence of incorrect speech. No post-evaluation remapping was used to improve the reported results.
6. Compare with independently prepared token arrays using unit-cost sequence alignment. Allow a supplied set of legitimate variants and report which was used. Expose possible substitution, omission and insertion events. A free-decoding match means only “no mismatch found by this model.” No recognized text is converted to IPA.
7. Separately align the first reference variant through the same posterior matrix and expose per-state competitors/margins with `aligned-not-verified`. Never overwrite free recognition or use alignment success as correctness. Model phone posterior <0.55 makes the result uncertain; this is uncalibrated and was fixed before evaluation.

Statuses distinguish `observed` (a model observation, **not correct pronunciation**), `uncertain`, `unsupported-vocabulary`, `unsupported`, and `abstained`. Unsupported references are explicit. No numeric pronunciation score, stress/rhythm/fluency/intonation estimate, or target-driven recognition result is implemented.

The localhost browser tool has its own Worker, explicit Load button, loopback-only static allowlist and no microphone capability. WAV contents are read in the browser and passed in memory to the Worker; they are not posted to the server. Model/vocabulary files are integrity checked. Session release, tensor disposal, sample zeroing, Worker termination, request IDs, timeout and initialization-generation checks limit stale work. Zeroing/termination are best efforts in a garbage-collected browser, not a forensic memory-erasure guarantee. No audio enters IndexedDB, Cache Storage, backups or logs during an interactive run. Public/synthetic evaluation fixtures are deliberately retained locally as research evidence.

## Corpus, provenance and label limits

The independent plan is [corpus-plan.json](../../scripts/phonetic-assessment/corpus-plan.json). Actual byte hashes/provenance are in local `corpus/synthetic/manifest.json` and `corpus/human/manifest.json`.

| Set | Contents | What its labels support |
|---|---|---|
| Synthetic clean | 138 WAVs: 23 words/phrases × two SAPI voices × rates -2, 0, 2 | Engineering PER against **intended** phones, contrast detection and target-independence checks; not certified articulation or human quality |
| Synthetic controls | 12 WAVs: level reductions, clipping, two noise additions, silence, white noise, hum, DC, too-short and wrong-rate inputs | Level robustness and rejection/uncertainty behavior |
| Human | 64 original public WAVs, 64 official-test speakers, ages 6–38; 31 under 18; 2.14–10.835 s | Ordinal phone-quality agreement, acceptable/error discrimination, and limited severe-error diagnosis |

The 150 synthetic/signal files total **6,468,476 B**; the 64 public human WAVs total **7,782,528 B**. Manifests and annotations are additional local files. “Ship/sheep,” “thin/sin,” “bad/bed,” initial/final voicing, `cat/cats`, `at/cat`, short phrases, and independently allowed `bath/either` variants are present. The contrast experiment compares existing audio against a different independently fixed reference; it does not assert that a synthetic voice made a natural learner error. US SAPI voices do not constitute human regional-accent validation.

[OpenSLR 101](https://www.openslr.org/101/) declares **CC BY 4.0** for speechocean762. The [pinned upstream README](https://github.com/jimbozhang/speechocean762/tree/613968e3b0b789fc33936fb5eba1973176ba7d11) expressly permits commercial and non-commercial access. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) requires attribution and indication of changes. Both were checked before selective WAV download; no full 520 MB archive was needed. Attribution is retained in the manifest: Junbo Zhang et al., Interspeech 2021. The subset and ARPAbet-to-IPA adaptation are declared; original audio bytes are unchanged.

The canonical phone arrays carry human goodness labels: correct, acceptable with accent, or incorrect/missing, aggregated across five raters. A sparse `mispronunciations` block gives some severe-error realizations. This does **not** supply an exhaustive produced-phone transcription, insertion inventory or reliable time boundaries. Human PER and human insertion precision/recall are therefore **not reported**. ARPAbet conversion itself can introduce reference error: `AH0 → ə`, `ER0 → ə r`, stress removal and broad rhotic notation do not capture every weak/strong form or allophone. Exact substitution diagnosis excludes uncertain `*`, `<unk>`, multi-phone outcomes and split-phone ambiguities.

Selection used the fixed seed `eng-v3-03c-01-fixed-v1`: choose one utterance per speaker by ID hash, order speakers by hash, take 64. Selection preceded annotation inspection/inference and never depended on output quality. The official train/test speaker intersection was checked as **zero**. No training audio, tuning split, fitting, threshold optimization or calibration was used. The initial full run and a final replay have identical accuracy/coverage results; the intervening change only made malformed reference input return an explicit unsupported result. They are the **same sample**, not independent evidence.

The Facebook model card names LV60 pretraining/Common Voice fine-tuning, not speechocean762; the converter states that it did no training. This reduces expected direct overlap but does **not prove absence** of reused speakers/audio/text or source-data leakage. No complete upstream training manifest was available to de-duplicate against. OpenPronounce explicitly used speechocean762 train audio and is excluded from this comparison. A single Mandarin-L1 corpus cannot validate Ukrainian learners or other accents. The original individual rater annotations were inspected during research, but measured agreement uses the released aggregate labels, not a newly calculated inter-rater reliability estimate.

[L2-ARCTIC](https://psi.engr.tamu.edu/l2-arctic-corpus/) has useful phone-level error annotations but is **CC BY-NC 4.0**, with access/usage terms requiring separate consideration; it was not downloaded or substituted from a mirror. [TIMIT](https://catalog.ldc.upenn.edu/LDC93S1) has hand-verified phonetic timing/transcriptions but uses an **LDC User Agreement**, not an unrestricted free commercial dataset; it was not downloaded. These are future evaluation options only with suitable rights. No restrictive corpus was introduced.

## Measured accuracy and failures

Primary evidence: local `evaluation-final/results.json`, per-clip JSON files, `frozen-policy.json`, and `summary.json`. Full counts are retained; abstentions are not silently dropped. No metric below is a product score.

**Synthetic engineering results:** 173 edits / 492 intended reference phones = **35.16% intended-phone error rate**, with only **31/138 exact sequences**. Of 138 clean clips, 54 were `observed`, 39 `uncertain`, and 45 had unsupported vocabulary. Among 93 clips allowing comparison, 62 had possible false flags against their intended correct reference (**66.67%**); even the 54 non-uncertain observations had 30 flagged sequences (**55.56%**). These rates combine model error, notation mismatch and possible TTS realization differences, and must not be called a human false-positive rate.

The 84 deliberately mismatched-target contrast comparisons yielded **50 correct edit events, 58 false edit events, 34 missed events**, including 22 whole-comparison abstentions. Exact edit-event precision was **46.30%**, recall including abstentions **59.52%**. By event type: substitutions TP/FP/FN **34/53/32**, omissions **10/1/2**, insertions **6/4/0**. The six simple `cats → cat` insertions were detected, but this narrow synthetic result does not establish insertion performance on learner speech.

**Human phone-quality experiment:** 1,176 canonical phone labels: **29 error** labels (≤0.5), **1,129 acceptable** labels (≥1.0, including accented-but-valid speech), and **18 ambiguous** labels excluded from binary metrics. Insertions have no exhaustive human labels and are not assigned to neighboring phones to inflate results.

| Decision rule | Clips with comparison | TP / FP / TN / FN within those clips | Precision | Conditional acceptable-phone FPR | Recall over all 29 error phones |
|---|---:|---:|---:|---:|---:|
| Only non-uncertain observations | 4/64 | 0 / 11 / 49 / 0 | 0/11 = **0%** | 11/60 = **18.33%** | **0/29** |
| Include explicitly uncertain possible differences | 15/64 | 0 / 47 / 202 / 0 | 0/47 = **0%** | 47/249 = **18.88%** | **0/29** |
| Raw mismatch diagnostic, bypassing unsupported-vocabulary abstention **for analysis only** | 64/64 | 24 / 385 / 744 / 5 | 24/409 = **5.87%** | 385/1129 = **34.10%** | 24/29 = **82.76%** |

All 29 error-labelled phones occurred in clips withheld by the prototype. Conditional recall in the first two rows has **zero error-labelled denominator**, so it is undefined, not perfect. The raw diagnostic shows why merely allowing every multilingual token through would not resolve quality: it detects differences broadly but is overwhelmingly wrong about which acceptable phones deserve a warning. Unknown tokens in that diagnostic count as mismatches; it is not a deployable rule.

Among 29 sparse severe-error diagnoses, only **8 exact single-phone substitutions** and **9 omissions** met this experiment's strict diagnostic mapping; 12 approximate/unknown/multiple/split cases were excluded. Raw alignment correctly diagnosed **0/8 substitutions** and **2/9 omissions**. The surfaced comparison diagnosed **0** of these, because those recordings were withheld. No unsupported human insertion statistic is fabricated.

CTC state margins versus human phone accuracy: **Pearson 0.300**, **Spearman 0.303**, n=1,176. Canonical sequence-distance ratio versus human utterance accuracy: **Pearson −0.644**, **Spearman −0.659**, n=64. Correlation with aggregate quality is not reliable phone diagnosis, calibration or acceptable false-positive performance. Raw summary files include nominal Wilson intervals; phones/repeated synthetic clips are correlated, so these are unadjusted descriptive intervals, not speaker-clustered population claims.

Representative retained failures:

| Fixture | Free acoustic output | Consequence |
|---|---|---|
| David, normal-rate “ship” / “sheep” | `ʃ ɪ p` / `ʃ iː p` | Useful controlled success, separately reproduced in both browsers |
| David “thin” | `f eː n` | Wrong consonant plus unsupported vowel; abstained |
| David “bad” / “bed” | Both `b ɛ d` → app `b e d` | The key vowel contrast was lost, including with confident model output |
| David “pat” | `p ɛ d` | Possible vowel and voicing errors; uncertain |
| David “I see a red ship” | Contains `ɐ` for the article | Legitimate reduced-vowel coverage gap withholds the entire comparison |
| Mandarin-L1 human clips | Labels such as `i5`, `ɑ5`, `ə1`, `ou5`, plus `ɾ`, rhotic composites | Multilingual decoding and a conservative mapping leave 49/64 clips unsupported |
| Ship at −40 dB relative level | `ʃ eː`, final phone lost | Unsupported; −20 dB retained ship; −60 dB abstained |
| Both added-noise ship controls | Noise heuristic rejected them | Conservative false abstention; heuristic needs independent validation |

Silence, white noise, DC and 50 Hz hum all abstained; the hum reached the model and decoded blank-only. Heavy clipping abstained. Too-short and 8 kHz files were unsupported. This is four negative controls, not proof that all noise is safe. Browser tests also align the **same ship audio** to a sheep reference: free recognition stays ship even though forced alignment returns a sheep path. The negative expected-vowel margin and unchanged free decode are preserved in `targetIndependence` evidence.

## Browser and resource feasibility

Host: Windows 11 build 26200, Intel Core Ultra 7 265H, 16 reported logical processors, **33,751,728,128 B RAM**. About **192 GB** disk space was checked before downloads. No native GPU was needed. Results describe this laptop, not low-memory phones or all supported browsers.

| Measurement | Native CPU, ORT 1.23.2, 4 threads | Chromium 159.0.8154.6, WASM 1 thread | Firefox 159.0, WASM 1 thread |
|---|---:|---:|---:|
| Model verification / session initialization | 0.253 s / 1.109 s | Included below | Included below |
| Cold browser initialization, including loopback transfer/integrity | n/a | **2.288 s** | **2.819 s** |
| Warm context, new Worker initialization | n/a | **2.312 s** | **2.378 s** |
| Word median / p95 inference | **71 / 84 ms**, n=126 | **755 / 902 ms**, n=18 | **823 / 925 ms**, n=18 |
| Short phrase median inference | **99 ms**, n=12 | **1.158 s**, n=3 | **1.185 s**, n=3 |
| Human clips median / p95 inference | **197 / 398 ms**, n=64 | Not batch-evaluated in browser | Not batch-evaluated in browser |
| Memory | Sampled RSS **970 MB**; process high-water RSS about **972 MB** | Sampled sum of browser-process working sets peaked at **2.759 GB** during cancellation/reload; steady samples around 1.2–1.6 GB | Full process peak not measured |

Browser phrase fixture is 1.91 seconds, and the six word fixtures are about one second including synthesis silence. Native timings cover a larger corpus; they are not the same workload/thread-count comparison. Host background activity and the Chromium memory sampler add measurement noise. The Chromium cold sample overlapped a brief failed build startup; treat subsecond initialization differences as noise, not a speed ranking. The first Chromium run used Playwright routing, which disables HTTP caching; it was retained as an initial run and excluded from the cache-aware table. The final cache-aware run and Firefox report preserve actual resource transfers.

The actual model download took **219.5 s** including writing/hash verification on this connection; this is not a portable download SLA. Browser cold transfer includes **355.353 MB model + 14.927 MB WASM/runtime modules**, plus vocabulary and small harness files, around **370.3 MB**. Both cold and warm Workers fetched the full model from loopback; runtime modules were cached. This prototype does not implement product installation/Cache Storage. OS cache was already warm. There is no mobile or offline-installed-cache performance claim.

Chromium's `performance.memory` was only a coarse JS-heap snapshot and excluded most inference allocations. The 2-second OS samples sum process working sets and may double-count shared pages; their maximum can miss a shorter peak. Firefox has no corresponding measured total here. Worker termination does not promise immediate OS memory reclamation; rapid reload contributed to the transient high value.

**WebGPU attempt:** Chromium exposed `navigator.gpu` but returned no adapter. ONNX Runtime explicitly removed the unavailable WebGPU provider and ran WASM. Its ~763 ms median word timing is fallback CPU timing, **not GPU acceleration**. No unsafe browser flags or GPU-specific production graph were forced. The [ORT Web documentation](https://onnxruntime.ai/docs/tutorials/web/) distinguishes full WASM operator support from GPU subsets; INT8 MatMul export does not by itself prove WebGPU compatibility. Hardware GPU placement/latency remains unmeasured.

Both browser engines completed load/inference/dispose, cancellation after inference started, reload and successful inference after cancellation, and cancellation while initializing. Cancellation rejected the pending request in about 0.2 ms of main-thread bookkeeping; this does not measure physical memory reclamation. No stale response reached the replacement Worker. No external harness request, microphone request or application-storage write was observed. Firefox initially crashed inside the host process sandbox before page creation; the isolated test passed with local process access. That failure and the successful retry are both retained.

The 355 MB optional download and gigabyte-scale working set are too costly to enable by default. Desktop WASM execution is technically feasible; broad browser/device practicality and reliable feedback are not established. The current public preview has no additional download or code path.

## Proposed optional product architecture — design only

```mermaid
flowchart LR
  Mic[Consented transient microphone PCM] --> Split[Capture-session broker]
  Split --> Moon[Existing Moonshine preparation and Worker]
  Moon --> Lex[Existing lexical feedback]
  Split --> Prep[Separate phonetic preparation]
  Prep --> Phone[Independent acoustic Worker]
  Phone --> Free[Unconstrained phone observations]
  Ref[Reviewed target variants and provenance] --> Compare[Comparison and uncertainty]
  Free --> Compare
  Phone --> Align[Diagnostic reference alignment]
  Ref --> Align
  Compare --> View[Accessible possible sound differences]
```

The broker would hand one transient capture to opt-in consumers with explicit buffer ownership. Moonshine's existing preprocessing, target identities and lexical feedback remain unchanged. The phonetic Worker sees PCM only during free inference. A reference snapshot, keyed to the existing target ID/revision and reviewed pronunciation variant set, is attached **after** recognition. Missing/ambiguous/unverified reference IPA means no assessment; it is never filled from Moonshine text. Alignment stays a separate diagnostic, not an authority over the decoded observations.

Installation would require a separate, explicit model consent showing download size, working-memory expectations and current device support. Model files would have an independent versioned namespace, pinned integrity manifest, installation transaction, cross-tab lock and removal control. Installing/loading/removing this model must not install or evict Moonshine implicitly. Stopping/removing it must terminate its Worker and settle every pending request; reinstallation is separate. Only one heavy inference workload should run at a time unless measured capacity permits concurrency. Failure of the optional Worker must leave lexical practice usable.

The existing [model-storage safety](MODEL-STORAGE-SAFETY.md) and [backup/recovery guarantees](BACKUP-AND-RECOVERY.md) remain the minimum: combined model sizes count toward quota/headroom, learner data remains authoritative, model bytes are disposable and excluded from backup, interrupted installs are not “ready,” and browser storage estimates are not a durability guarantee. This milestone adds no settings, schema, persisted pronunciation attempts or backup fields. A future persistence change needs a compatibility migration/review; use transient opt-in state until that exists. The **ENG-V3-03B rollback policy** still requires roll-forward preference and compatibility with persisted `referenceVoice`/`referenceRate` records in settings, export, recovery and reset. Never delete learner data to make an older binary work. **C15 remains unresolved.** No actual promotion/rollback is part of this design.

Audio, temporary features and phone posteriors should be transient, with no upload, telemetry payload or retention. No mandatory backend or paid API is proposed. A localhost research server is merely a development file host, not a required product backend. Reference voice/rate settings retain their existing behavior; TTS is not a phonetic judge.

Feedback should name a **possible** sound difference, the expected and observed symbols, and uncertainty in screen-reader-readable text. Keyboard navigation and text labels must work without relying on color or waveform graphics. Use “No clear mismatch detected” rather than “Perfect”; explain an abstention and offer a retry. Accept explicitly reviewed regional alternatives and preserve accented-but-valid pronunciations. Do not globally collapse contrasts to make a result pass. Real accent/allophone support needs independent phonetic review and held-out audio; the prototype's rejected `ɾ`/reduced-vowel cases show why. Stress, rhythm, fluency and intonation remain separate future capabilities with separate labels/models.

## Decision and next evidence required

**NO-GO for learner-facing phonetic integration with this model/pipeline.** Working local inference and cancellation are demonstrated; trustworthy phoneme assessment is not. Continue research only after independent review of the evidence and scope.

Before reconsideration, obtain a permissively licensed English acoustic candidate with documented training provenance, review the phonetic inventory with an appropriate specialist, and calibrate on a separate development set. Reserve untouched evaluation speakers/corpora across multiple L1s and regional variants. Include complete produced-phone and insertion/deletion annotations where those metrics are claimed. Predeclare acceptable false-positive/abstention budgets with the product owner; this milestone does not invent a passing quality threshold after seeing results. Recheck FP32/quantization parity, device memory, mobile browsers, hardware GPU support and backup/storage compatibility independently. No production numerical score should be inferred from the present margins or correlations.

The implementation is available for independent research review, with failures preserved. It does **not** satisfy the objective of reliable on-device pronunciation assessment, so no unconditional product/prototype-readiness claim is made.
