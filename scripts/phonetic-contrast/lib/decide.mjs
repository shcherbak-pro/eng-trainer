// From likelihoods to one of three outcomes. No numerical score leaves this file to a learner:
// the three measures exist to choose between "consistent with the expected sound",
// "closer to the named alternative" and "no decision".
import { logLikelihood, logAdd } from './ctc.mjs';

/** Likelihood of each hypothesis, summed over all alignments and over its variants. */
export function likelihoods(posterior, hypotheses, blank = 0) {
  const total = lattices => logAdd(...lattices.map(slots => logLikelihood(posterior.logp, posterior.frames, posterior.width, slots, blank)));
  return { expected: total(hypotheses.expected), alternative: total(hypotheses.alternative), other: total(hypotheses.other) };
}

/**
 *   contrast   expected against alternative: what the decision is about
 *   pair       expected-or-alternative against any other sound or none at the position
 *   fit        the probability, per reference phone, that the recording is this reference with any sound
 *              at the position. The model's distribution over all label sequences sums to one, so this
 *              is an absolute probability: it is low for another word and low when the model is unsure
 *              of everything (noise), and both must end without a decision
 */
export function measures(likelihood, phones) {
  const { expected, alternative, other } = likelihood;
  const pair = logAdd(expected, alternative), all = logAdd(pair, other);
  if (!Number.isFinite(all)) return { contrast: null, pair: null, fit: null };
  return {
    contrast: Number.isFinite(pair) ? expected - alternative : null,
    pair: Number.isFinite(pair) ? (Number.isFinite(other) ? pair - other : Infinity) : -Infinity,
    fit: all / phones
  };
}

/**
 * @param {{ contrast: number|null, pair: number|null, fit: number|null }} m
 * @param {string|null} signalProblem   from lib/wav.mjs
 * @param {{ fitMin: number, pairMin: number, expectedMargin: number, alternativeMargin: number }} limits
 * @returns {{ outcome: 'expected'|'alternative'|'none', reason: string }}
 */
export function decide(m, signalProblem, limits) {
  if (signalProblem) return { outcome: 'none', reason: `signal: ${signalProblem}` };
  if (m.fit === null || !(m.fit >= limits.fitMin)) return { outcome: 'none', reason: 'not this reference' };
  if (m.contrast === null || !(m.pair >= limits.pairMin)) return { outcome: 'none', reason: 'another sound' };
  if (m.contrast >= limits.expectedMargin) return { outcome: 'expected', reason: 'expected' };
  if (m.contrast <= -limits.alternativeMargin) return { outcome: 'alternative', reason: 'alternative' };
  return { outcome: 'none', reason: 'too close' };
}
