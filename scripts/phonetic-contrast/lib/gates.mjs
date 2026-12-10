// Acceptance criteria A1 to A8 of the ENG-V3-03C-01 review, as approved in the ENG-V3-03C-02 brief.
// Each gate ends as "pass", "fail" or "not established" (too little evidence to say either).
import { rate } from './stats.mjs';

export const CRITERIA = Object.freeze({
  A1: { what: 'false positives on correct speech', max: 0.02, maxUpper: 0.05, attempts: 200, speakers: 30 },
  A2: { what: 'false positives on accented but accepted speech', max: 0.10, bindingFrom: 50 },
  A3: { what: 'recall on clear substitutions', min: 0.80, minLower: 0.70, attempts: 100, speakers: 30 },
  A4: { what: 'recall on annotated learner errors', min: 0.50, cases: 30 },
  A5: { what: 'abstention', maxNative: 0.20, maxLearner: 0.35 },
  A6: { what: 'non-speech and wrong-word guard', controls: 0, maxUnrelated: 0.01, unrelatedRecordings: 200 },
  A7: { what: 'whole-attempt false alarm', max: 0.05, attempts: 200, speakers: 30 },
  A8: { what: 'breadth', contrasts: 3 }
});
export const STOP_RULE = Object.freeze({ minRecall: 0.60, maxFalsePositives: 0.05 });

const is = outcome => row => row.outcome === outcome;
const measure = (rows, outcome, seed) => rate(rows.map(row => ({ speaker: row.speaker, hit: row.outcome === outcome })), seed);
const reasons = rows => rows.filter(is('none')).reduce((all, row) => { all[row.reason] = (all[row.reason] ?? 0) + 1; return all; }, {});

/** Everything measured for a set of decided attempts (one contrast, or one direction of it). */
export function summarize(rows, seed) {
  const role = name => rows.filter(row => row.role === name);
  const correct = role('correct'), words = correct.filter(row => row.material === 'word'), rated = correct.filter(row => row.material === 'sentence');
  const learner = rows.filter(row => row.material === 'sentence' && row.role !== 'wrong-sentence');
  const unrelated = role('unrelated'), controls = role('control'), wrong = role('wrong-sentence');
  return {
    attempts: rows.length,
    correct: {
      all: measure(correct, 'alternative', `${seed}/a1`),
      labelledWords: measure(words, 'alternative', `${seed}/a1w`),
      ratedCorrectByAllRaters: measure(rated, 'alternative', `${seed}/a1s`),
      decidedExpected: measure(correct, 'expected', `${seed}/a1e`)
    },
    accented: measure(role('accented'), 'alternative', `${seed}/a2`),
    substitution: { flagged: measure(role('substitution'), 'alternative', `${seed}/a3`), acceptedAsExpected: measure(role('substitution'), 'expected', `${seed}/a3e`), noDecisionReasons: reasons(role('substitution')) },
    learnerErrorAlternative: measure(role('error-alternative'), 'alternative', `${seed}/a4`),
    learnerErrorOther: { flagged: measure(role('error-other'), 'alternative', `${seed}/eo`), acceptedAsExpected: measure(role('error-other'), 'expected', `${seed}/eoe`) },
    abstention: {
      labelledWords: measure(words, 'none', `${seed}/a5w`), labelledWordsReasons: reasons(words),
      learnerSpeech: measure(learner, 'none', `${seed}/a5s`), learnerSpeechReasons: reasons(learner)
    },
    guard: {
      controls: { attempts: controls.length, expected: controls.filter(is('expected')).length, alternative: controls.filter(is('alternative')).length },
      unrelatedWord: { recordings: new Set(unrelated.map(row => row.clip)).size, expected: measure(unrelated, 'expected', `${seed}/a6`), alternative: measure(unrelated, 'alternative', `${seed}/a6a`) },
      wrongSentence: { recordings: new Set(wrong.map(row => row.clip)).size, expected: measure(wrong, 'expected', `${seed}/a6s`), alternative: measure(wrong, 'alternative', `${seed}/a6sa`) }
    }
  };
}

const verdictOf = (enough, pass) => (!enough ? 'not established' : pass ? 'pass' : 'fail');

/** Gates A1 to A6 for one contrast, from its summary. */
export function gates(summary) {
  const c = CRITERIA, s = summary;
  const a1 = s.correct.all, a3 = s.substitution.flagged, a4 = s.learnerErrorAlternative, a2 = s.accented;
  const native = s.abstention.labelledWords, learner = s.abstention.learnerSpeech, unrelated = s.guard.unrelatedWord;
  const out = {
    A1: { result: verdictOf(a1.attempts >= c.A1.attempts && a1.speakers >= c.A1.speakers, a1.rate <= c.A1.max && a1.high <= c.A1.maxUpper), rate: a1.rate, upper: a1.high, attempts: a1.attempts, speakers: a1.speakers },
    A2: { result: verdictOf(a2.attempts >= c.A2.bindingFrom, a2.rate <= c.A2.max), rate: a2.rate, attempts: a2.attempts, speakers: a2.speakers },
    A3: { result: verdictOf(a3.attempts >= c.A3.attempts && a3.speakers >= c.A3.speakers, a3.rate >= c.A3.min && a3.low >= c.A3.minLower), rate: a3.rate, lower: a3.low, attempts: a3.attempts, speakers: a3.speakers },
    A4: { result: verdictOf(a4.attempts >= c.A4.cases, a4.rate >= c.A4.min), rate: a4.rate, cases: a4.attempts },
    A5: {
      result: native.attempts + learner.attempts === 0 ? 'not established'
        : (native.attempts === 0 || native.rate <= c.A5.maxNative) && (learner.attempts === 0 || learner.rate <= c.A5.maxLearner) ? 'pass' : 'fail',
      labelledWords: native.rate, learnerSpeech: learner.rate, attempts: { labelledWords: native.attempts, learnerSpeech: learner.attempts }
    },
    A6: {
      result: s.guard.controls.expected > 0 ? 'fail' : verdictOf(s.guard.controls.attempts > 0 && unrelated.recordings >= c.A6.unrelatedRecordings, unrelated.expected.rate <= c.A6.maxUnrelated),
      controlsJudgedExpected: s.guard.controls.expected, controlAttempts: s.guard.controls.attempts, unrelatedJudgedExpected: unrelated.expected.rate, unrelatedRecordings: unrelated.recordings
    }
  };
  return out;
}

/**
 * One verdict per contrast and arm.
 *   NO-GO            a gate fails on adequate evidence
 *   GO               A1, A3, A4, A5 and A6 pass (A2 binds only from 50 attempts)
 *   CONDITIONAL GO   A1, A3, A5 and A6 pass, no gate fails, and recall on annotated learner errors (A4)
 *                    is not established: at most a controlled pilot, as the review says
 *   INCONCLUSIVE     no gate fails, but A1, A3, A5 or A6 could not be established
 */
export function verdict(g) {
  if (Object.values(g).some(gate => gate.result === 'fail')) return 'NO-GO';
  if (!['A1', 'A3', 'A5', 'A6'].every(name => g[name].result === 'pass')) return 'INCONCLUSIVE';
  return g.A4.result === 'pass' ? 'GO' : 'CONDITIONAL GO';
}

/** The development stop rule, for a contrast that has the evidence of A1 and A3. */
export function stopRule(summary) {
  const a1 = summary.correct.all, a3 = summary.substitution.flagged, c = CRITERIA;
  const supported = a1.attempts >= c.A1.attempts && a1.speakers >= c.A1.speakers && a3.attempts >= c.A3.attempts && a3.speakers >= c.A3.speakers;
  return { adequatelySupported: supported, recall: a3.rate, falsePositives: a1.rate, achieved: supported && a3.rate >= STOP_RULE.minRecall && a1.rate <= STOP_RULE.maxFalsePositives };
}
