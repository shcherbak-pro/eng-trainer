# Phonetic assessment research closure

ENG-V3-03C-RESEARCH-CLOSURE · 10 December 2026 · review candidate, not a release.

**The product-integration verdict is NO-GO for ENG-V3-03C-01 and for both arms of ENG-V3-03C-02. The current research direction is closed.** Another model comparison alone is not justified. Any future acoustic comparison or specialized classifier requires the [mandatory Data Readiness Gate](phonetic-assessment/DATA-READINESS-GATE.md), a new hypothesis and separate authorization. Nothing in this archive authorizes model selection, threshold tuning, training or implementation.

This document consolidates the completed independent reviews. It does not replace the frozen results, claim a new confirmatory experiment, or retroactively change acceptance criteria. The original architecture reports, prototypes, tests and protocols are byte-preserved. Their statements that review is outstanding, proposals to continue, and overbroad methodological claims are historical; the corrections here govern interpretation. The [archive guide](phonetic-assessment/README.md), [reproduction guide](phonetic-assessment/REPRODUCTION.md), [attribution record](phonetic-assessment/ATTRIBUTION.md) and [verification record](phonetic-assessment/VERIFICATION.md) define the deliverable and its limits.

## Sources and status

The source worktrees remain local and intact: `../eng-v3-03c-01` and `../eng-v3-03c-02`, relative to the archival worktree root. Each contains its architecture document, `docs/handoffs/ENG-V3-03C-0N.md` and original reproduction guide; the 03C-01 evidence index is in its handoff, and 03C-02 has an evidence README. Independent reviews are `../eng-v3-03c-01/docs/reviews/ENG-V3-03C-01-OPUS.md` and `../eng-v3-03c-02/docs/reviews/ENG-V3-03C-02-ASTRA.md`. These original handoffs, reviews, detailed evidence and post-evaluation analyses remain outside Git. Their integrity is bound by the local preservation inventory and compact source metadata. The archived architecture documents are [03C-01](../architecture/PHONETIC-ASSESSMENT.md) and [03C-02](../architecture/PHONETIC-CONTRAST-ASSESSMENT.md).

The archive branch starts at verified remote main `bf8638bb148b0839cf767e67ea5ad23afbcbcb27`. It adds research-only material and narrow Git preservation rules. Application entry points, root dependencies, deployment, public v3, Moonshine, learner storage, backup/recovery and the ENG-V3-03B rollback policy are unchanged. **C15 remains unresolved.**

## ENG-V3-03C-01: confirmed negative result and five amendments

The free-decoding/mapping/decision pipeline failed to establish useful human pronunciation assessment. Its end-to-end negative result stands. Intended synthetic phones and corpus pronunciation scores are not independently verified acoustic transcriptions. The review found substantial reference and mapping contributions to failure; it did not validate an alternative instrument for integration. The initial evaluation and final replay are both retained locally and are not independent samples; the one-recorded-held-out-run claim below applies specifically to 03C-02.

The five amendments requested by Opus are recorded here without rewriting the original report:

1. **Human false-positive figures include reference-preparation artifacts.** Nineteen of 47 surfaced false positives occurred on the problematic stress-zero AH0/ER0 monosyllables; seven of the eleven headline false positives were reference-caused. These counts must not all be attributed to acoustic recognition error.
2. **Nineteen to twenty-two of 49 abstentions came from unmapped ordinary English labels.** The reported 0/29 end-to-end error recall follows from the withholding rule. It does not establish zero acoustic information about those errors.
3. **Initialization cancellation was cancellation before Worker creation.** It did not hold and cancel model fetching, hashing or session creation. The later inference-cancellation check is a different test.
4. **The small permissive English checkpoint conclusion is limited to the inspected shortlist.** It is not evidence that no suitable checkpoint exists anywhere.
5. **The Viterbi margin is negative by construction for `ər` and `ɜːr` references** when the model expresses the sound with a composite label. Those margins cannot be treated as unconfounded phone-quality measurements.

Opus's exploratory label repairs, masking and likelihood comparisons used already inspected data. They help diagnose the instrument and motivated the subsequent authorized milestone, but are not new held-out quality results. They neither rescue 03C-01 nor supply thresholds for future work. Its browser observations also retain their limitations: short inputs, coarse memory sampling, no Firefox peak measurement and WebGPU fallback rather than demonstrated GPU execution.

## ENG-V3-03C-02: reproducible pipeline, qualified protocol claims

Astra independently reconstructed eight reports from saved likelihood rows, matching 25,542 compared values, and reproduced 84 sampled sets of likelihoods from saved posteriors. All 31 frozen code digests, ten frozen development-evidence digests and 28 score-shard digests matched. The numerical frozen decisions stand: **eleven NO-GO, one INCONCLUSIVE, zero GO or CONDITIONAL GO**. The archive closure ran only unit/build/integrity checks; it did not repeat that acoustic campaign.

Selected Speech Commands fit/check/held-out sets contain 25,776/3,774/4,004 recordings from 2,018/248/247 contributor identifiers. Learner sets contain 2,500/1,280/1,220 utterances from 125/64/61 speakers. Within each corpus these sets are speaker-disjoint. All 64 learner speakers inspected in 03C-01 were excluded from the later held-out set. Selection followed declared split/hash rules; Astra found no outcome-driven sample selection or held-out-driven tuning. Available identifiers cannot prove cross-corpus or model-training independence.

The frozen protocol pins models, contrasts, mappings, references, signal guards, margin fitting, thresholds and acceptance criteria. Both arms legitimately passed the development stop rule of at least one contrast reaching 60% recall at at most 5% false flags: bed/bird reached 67.6% in A and 66.8% in B. A separate 5% development variant was not used for held-out decisions. This stop rule did **not** establish that the data could satisfy the final breadth contract.

The freeze timestamp precedes the saved evaluations: 9 December 2026, 23:19:25 UTC; B at 23:27:09 and A at 23:31:45. Each arm's inference index has 5,274 unique recordings with no missing/error/skipped entries; logs report 5,274 newly processed and zero previously completed clips. There is one retained evaluation result/log per arm and an exclusive-write/overwrite guard. This supports **one recorded evaluation per arm**, not a tamper-proof execution history. Hashes and timestamps cannot prove that no unrecorded execution or access occurred.

The old claim that code could not read held-out ratings before freeze is too strong. `annotations()` parsed the complete downloaded `scores.json` before returning a partition; that file existed before freeze. The Speech Commands archive also contained held-out audio bytes. Evidence supports partition-restricted use in the reviewed workflow, not physical isolation. The exact pre-model authorship order and separate owner approval of the replacement contrast list are not independently established by the retained records.

## Instrument and denominator corrections

Acoustic inference is target-independent: audio alone produces label probabilities. References enter only the subsequent CTC scoring of saved probabilities. Target independence does not make the final assessment reference-independent, nor rule out pretrained representations that favor canonical pronunciations.

The scorer sums CTC paths for expected, alternative and other hypotheses, with variants, optional slots and disjointness checks. Its statistics are `log(E/A)`, `log((E+A)/O)` and `log(E+A+O)/referencePhoneCount`. Signal and fit guards precede direction-specific expected/alternative margins; missing margins and uncertain evidence abstain. No monotone probability calibration was applied. These scores are not calibrated probabilities of correct human pronunciation. The mappings fix much of the earlier missing-label/rhotic problem, but broad contexts and a restricted single-token/deletion "other" hypothesis still affect fit and abstention. Reduced other-context occurs on four A and 125 B held-out comparisons, especially relevant to B's multi-token phones.

**Construction failures were omitted from the score denominator:** twelve A and nineteen B eligible learner comparisons could not construct disjoint hypotheses. This is reference-driven exclusion, not demonstrated outcome cherry-picking, but makes A5 conditional on judgeability and gives the arms different denominators. Future end-to-end abstention must include these refusals. Adding them cannot create a present pass or fill the absent A3/A4 evidence.

**A7 counted comparisons rather than distinct positions.** Of 2,281 eligible recordings, 210 qualified only because one position was tested against two alternatives. Frozen A7 is 18/2,281 in A and 26/2,281 in B. The review's distinct-position diagnostic is 17/2,071 and 25/2,071, still below 5%; the learner subset has only 49 recordings with two flags per arm, below the required 200. Up to nine distinct positions were tested in a recording. Neither calculation validates a future one-or-two-position product policy. The corrected diagnostic remains post-evaluation analysis and does not replace frozen A7.

## Per-contrast acceptance and service coverage

The following restates independently verified frozen results. A3 is recall against substitution **word labels**, with the frozen lower 95% bound; it is not expert-verified phone recall. A5 is labelled-word / learner abstention. A4 sample counts below are per contrast, not a pooled reserve of learner errors.

| Contrast | A: A3; lower bound | B: A3; lower bound | A: A5 word / learner | B: A5 word / learner | Learner A4 cases | Frozen verdict and decisive failures |
|---|---|---|---|---|---|---|
| three/tree | 195/598, 32.6%; 27.4% | 346/598, 57.9%; 51.8% | 52.0% / 55.3% | 35.5% / 37.7% | 6 | Both NO-GO: A3, A5 |
| bed/bird | 265/392, 67.6%; 61.6% | 235/392, 59.9%; 54.0% | 22.3% / 50.8% | 15.7% / 38.5% | 0 | A NO-GO: A3, A5; B NO-GO: A3, learner A5 |
| ship/sheep | Not established | Not established | 67.2% / 79.7% | 44.8% / 73.7% | 0 | Both NO-GO: A5; recall unmeasured |
| thin/sin | Not established | Not established | 38.3% / 38.0% | 31.3% / 21.1% | 1 | A NO-GO: A2, A5; B NO-GO: A1, A2, word A5 |
| bad/bed | Not established | Not established | 69.9% / 95.8% | 42.7% / 63.5% | 1 | Both NO-GO: A5; recall unmeasured |
| right/light | Not established | Not established | 17.5% / 24.8% | 22.8% / 33.3% | 2 | A INCONCLUSIVE: A3/A4 missing; B NO-GO: word A5 |

A1 passes eleven cells; B thin/sin is 30/1,479 = **2.0284%**, above 2% even though rounded output says 2.0%. Every A4 result is not established, including right/light's 2/2 detection. A8 is zero qualifying contrasts in each arm. Insufficient recall evidence and confirmed abstention failures are distinct findings; neither cancels the other.

**Pooled false-positive rates conceal directional failures.** Thin/sin's accented A2 is 20/88 = 22.7% in A and 56/88 = 63.6% in B. Those are pooled contrasts, not specifically accepted θ. The TH→S accented rates are **20/74 = 27.0%** and **56/74 = 75.7%**; on θ rated fully correct they are **12/61 = 19.7%** and **26/61 = 42.6%**. S→TH and easier word-labelled rows dilute pooled rates. Disagreement with the declared human acceptability criterion is confirmed; acoustic error, reference mismatch and annotation/phone-identity mismatch remain possible causes. Model output cannot overrule human ratings.

**Low false flags do not establish useful or safe service.** On correct-labelled comparisons, A accepts 5,322/9,629 and abstains on 4,246 (44.1%); B accepts 6,329/9,624 and abstains on 3,219 (33.4%). Recordings recur across comparisons. B abstains on every one of 394 IH→IY labelled-word attempts; both arms abstain on over 95% at AE→EH.

Incorrect expected decisions also occur. Of 990 minimal-pair substitution comparisons, A produces 460 flags, 24 expected acceptances and 506 abstentions; B produces 581 flags, 35 expected acceptances and 374 abstentions. For recorded *three* against *tree*, expected acceptance is 22/405 (5.4%) and 30/405 (7.4%). Both exceed the 5% development fitting target, which is not an additional frozen gate. Both arms accept one of ten annotated-alternative learner-error comparisons; other learner-error comparisons include four of 125 expected acceptances in A and seven in B. Misses are not exclusively abstentions.

All 1,100 control comparisons per arm abstain, but use only 50 recordings. On 22,000 unrelated-word comparisons from 1,000 recordings, expected/alternative counts are 57/68 for A and 72/60 for B. Wrong-sentence counts are 3/2 and 7/4 among 1,220 comparisons. A6 passes on these samples. Shared background-source halves and omission of contrast words from the generic unrelated pool limit generalization; this does not prove rejection of all non-speech, near neighbors or unrelated speech.

## Data adequacy, accent and annotation limits

Speech Commands labels intended words, not actual phonetic realizations or verified native status. speechocean762 supplies pronunciation-quality ratings and sparse alternatives, not exhaustive phonetic transcription. It covers Mandarin-L1 read speech, including children, rather than the application's full learner audience. These proxies cannot certify native A1/A3/A5 or Ukrainian-L1 and other target-audience performance.

The data could not satisfy the breadth/minimum-sample contract even with perfect predictions: only two contrasts have A3 substitutions, while A4 counts are 6, 0, 0, 1, 1 and 2 against 30 required **per contrast**. No contrast can obtain full GO; even conditional evidence would cover at most two against the required three. This is a data-readiness failure distinct from measured model/pipeline failures.

Replacing vest/west with bed/bird was a disclosed development feasibility choice: vest/west lacked a Speech Commands pair and had only two development alternative annotations. It did not validate /v–w/. Bed/bird's EH/ER mappings accept both rhotic and non-rhotic NURSE variants; rhoticity contributes in some accents and not others. Calling this simply e–ɜː implies a uniform vowel dimension that was not validated. No accent-stratified human annotation establishes the actual variant in each recording.

**The claim that three/tree recall is a lower bound is unsupported.** A model predicting t in a clip labelled *three* might reflect an actual stop, an accent variant, a label problem or a model error. Agreement between models is not independent phonetic ground truth. Label errors affect numerator, denominator and fitted development margins; bias is not demonstrably one-sided. Retain the measured word-label recall with unknown phonetic-label error. Any later listening audit of these spent sets is diagnostic, not a fresh confirmatory result.

The retained licence/provenance records identify Speech Commands v0.02 and speechocean762 revision `613968e3b0b789fc33936fb5eba1973176ba7d11`, both declared CC BY 4.0. Sonari's upstream provenance names Libri-Light/Common Voice; ZIPA names IPA Pack. Absence of an explicit evaluation-corpus name does not prove absence of training overlap, especially with anonymous speakers/composite datasets. No FP32 conversion-parity experiment was performed for A. The archive records declarations and hashes, not ownership clearance of every training item.

## Comparison and resource limits

There is **no demonstrated overall model-quality winner**. B improves three/tree recall but worsens bed/bird recall, thin/sin acceptability disagreements and some abstention gates. The missing contrast/error evidence, different construction denominators and common label problems preclude overall ranking. Both arms stay archived with their negative results.

| Measurement | A | B | Interpretation |
|---|---|---|---|
| Hashed ONNX bytes | 355,352,992 | 70,677,672 | B is 19.89% of A's file size, approximately 5.03 times smaller |
| Native word median | 120 ms | 26 ms | Approximately 4.62 times faster for B on this recorded workload |
| Native phrase median | 929 ms | 108 ms | Approximately 8.60 times faster for B on this recorded workload |
| Native session initialization | 1,569 ms | 1,705 ms | B is slower on this measurement |

Saved timing aggregates do not include all 50 raw timing samples for independent quantile recomputation. Native per-process RSS (reported maxima about 953 MiB A / 365 MiB B) is not browser total incremental memory. A's model alone fails R1's 100 MB ceiling; B's model fits, but its complete browser download budget was not measured. **R2, R3, R4 and R5 are unmeasured for both 03C-02 arms.** Native speed, session time, file size and prior 03C-01 browser observations must not be promoted into browser compliance.

## Closure and future prerequisites

Confirmed failures include recall under the frozen word-label instrument, unacceptable abstention, accepted-speech false flags in specified directions and incorrect expected decisions. Confirmed instrument defects include the 03C-01 reference/mapping issues and the 03C-02 omitted construction denominator/A7 interpretation. Inadequate data and unmeasured browser resources are evidence gaps. Canonicalizing model representations, label noise, accent mismatch and other-hypothesis inadequacy are plausible contributors whose relative causal effects were not established.

Archive the negative results and stop this direction. Future work starts with adequate licensed, independently human-annotated data for at least three declared contrasts, target-audience coverage, speaker/source-disjoint development and untouched evaluation, and predeclared sample sizes, criteria and stop rules. **All previously inspected evaluation sets are spent.** A classifier also needs a separate training corpus, annotation reliability/adjudication, an explicit acoustic hypothesis and independent evaluation of both errors and abstentions. Meeting the gate permits a proposal, not automatic training or integration. The [Data Readiness Gate](phonetic-assessment/DATA-READINESS-GATE.md) is mandatory before another model comparison, too.

This archive neither relaxes the acceptance contract nor introduces a product feature. Public v3 and its rollback policy remain in force; C15 is still open.
