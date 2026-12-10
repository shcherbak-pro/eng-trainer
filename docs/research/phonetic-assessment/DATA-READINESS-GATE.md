# Mandatory Data Readiness Gate

Applies before any further acoustic-model comparison, acoustic classifier training or phonetic-assessment implementation. Passing this gate allows a separately authorized research proposal; it does not authorize execution or product integration. The current milestones remain NO-GO.

1. **Coverage and sample plan.** Declare at least three and at most six contrasts, both directions, context/accent variants, intended product positions and target population. Demonstrate actual eligible counts before model selection. Have sufficient native/correct, accented-accepted, clear-substitution, learner-error and difficult unrelated/non-speech examples for every required gate. Training needs its own justified learning-curve/sample-size plan; the evaluation minima below are not enough to train a classifier.
2. **Independent annotation.** Use trained phonetic annotators blinded to model predictions and decisions. Separate intended word, realized phone sequence, acceptable accent variation, pronunciation quality and uncertainty. Independently double-label a prespecified portion, report agreement by contrast/direction/accent, adjudicate discrepancies and lock the annotation protocol before evaluation. Do not treat agreement between models as phonetic truth or exclude difficult examples after viewing predictions. Record uncertain/unjudgeable cases and their denominator treatment in advance.
3. **Target-audience coverage.** Include the application's learner audience, including Ukrainian-L1 where relevant, additional L1s, accents, voices, ages, devices/noise and word/phrase contexts appropriate to the proposed claim. Mandarin read speech alone is insufficient. Stratify performance and uncertainty; avoid presenting majority-group averages as universal safety.
4. **Rights and provenance.** Record source/collector, consent, age-sensitive permissions where applicable, allowed training/evaluation/commercial uses, retention, redistribution rights and attribution for audio, labels and derived artifacts. Public availability alone is not permission. Evaluate pretrained-model training overlap and contributor/source duplication; record unresolved overlap rather than certifying independence without evidence. No raw data enters Git without explicit redistribution clearance.
5. **Independent partitions.** Use speaker-disjoint training, development and evaluation, with source/session deduplication and overlap audits. Seal genuinely untouched evaluation material with an independent custodian/access log where feasible. Treat every previously inspected 03C-01/02 evaluation set, including post-evaluation diagnostic subsets, as spent. Newly annotating those clips does not make them untouched again.
6. **Preregistration and stopping.** Freeze model/revision budget, contrasts, mappings, reference variants, normalization, calibration/margins, all denominator rules, sample sizes/power and interval methods, missing/construction-failure treatment, stop rules and evaluation access procedure. Precheck whether the dataset can meet breadth. Freeze before evaluation and allow one declared evaluation per arm with independent provenance. Record all attempts/refusals. Do not loosen the existing thresholds retrospectively or select a subset of successful directions after evaluation.
7. **Independent review.** A reviewer who did not fit the instrument verifies labels/splits, integrity, counts and gate decisions. A novel specialized classifier requires separate authorization and a different, testable acoustic hypothesis; another checkpoint comparison alone does not address the known data/instrument gaps.

## Existing acceptance contract to retain

These are the established criteria, not a post-evaluation relaxation. Resolve measurement semantics prospectively (actual phones, distinct positions, all construction failures); preserve historical results unchanged.

| Gate | Required result | Minimum evidence |
|---|---|---|
| A1 | Alternative flags on truly correct native speech and unanimously correct learner phones ≤2%; upper 95% bound ≤5% | 200 attempts, 30 speakers per contrast |
| A2 | False flags on accented but accepted learner speech ≤10% | Report counts; binding from 50 attempts |
| A3 | Recall on verified clear substitutions ≥80%; lower 95% bound ≥70% | 100 attempts, 30 speakers per contrast |
| A4 | Recall on learner errors realized as the named alternative ≥50% | 30 independently annotated cases per contrast; fewer is not established |
| A5 | Abstention ≤20% native, ≤35% learner; abstentions remain recall misses | All eligible attempts, including construction refusals |
| A6 | Zero expected acceptances on controls; ≤1% on unrelated words | Declared controls and ≥200 unrelated-word recordings |
| A7 | Any false flag in a fully accepted attempt with more than one distinct judged position ≤5% | 200 recordings, 30 speakers; account for correlated comparisons |
| A8 | At least three declared contrasts pass A1–A6 | At most six declared contrasts; inspect minimum counts before starting |

Report pooled and direction-specific rates, expected/alternative/abstained outcomes, speaker-resampled intervals, subgroup coverage and incorrect expected acceptances. Lack of evidence is not a pass. Synthetic fixtures are engineering regression inputs only. A pilot allowance for sparse A4 in the historical proposal is not permission to skip this Data Readiness Gate or to make public quality claims.

## Browser gate after demonstrated quality

R1: ≤100 MB total additional model/runtime download. R2: ≤700 MB peak incremental browser process memory in Chromium and Firefox, sampled at 250 ms or faster including reload after cancellation. R3: one-thread Worker latency over 50 runs each: 1 s word median ≤1 s and p95 ≤2 s; 5 s phrase p95 ≤4 s. R4: Worker initialization from local assets ≤3 s. R5: independently held cancellation during fetch, integrity verification and session creation, no stale results or storage writes, both browsers.

R2–R5 remain unmeasured for both 03C-02 arms. File sizes and native timings cannot satisfy them. Any future integration requires a separate product decision and must preserve Moonshine, learner storage, backup/recovery and the existing rollback policy. C15 is unresolved.
