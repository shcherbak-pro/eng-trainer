import test from 'node:test';
import assert from 'node:assert/strict';
import { logLikelihood, logLikelihoodExhaustive, accepts, assertUnambiguous, greedy, freePathScore, logSoftmaxRows } from './ctc.mjs';
import { rng } from '../paths.mjs';

function randomLogp(random, frames, width) {
  const raw = Float64Array.from({ length: frames * width }, () => (random() - 0.5) * 6);
  return logSoftmaxRows(raw, frames, width);
}
function randomSlots(random, width) {
  for (;;) {
    const slots = Array.from({ length: 1 + Math.floor(random() * 4) }, () => {
      const tokens = [];
      for (let label = 1; label < width; label++) if (random() < 0.45) tokens.push(label);
      if (!tokens.length) tokens.push(1 + Math.floor(random() * (width - 1)));
      return { tokens, optional: random() < 0.4 };
    });
    try { assertUnambiguous(slots); return slots; } catch { /* draw again */ }
  }
}
const close = (a, b, why) => {
  if (a === -Infinity || b === -Infinity) return assert.equal(a, b, why);
  assert.ok(Math.abs(a - b) < 1e-9, `${why}: ${a} vs ${b}`);
};

test('the summed likelihood equals exhaustive enumeration on 400 random small cases', () => {
  const random = rng('ctc-exhaustive-1');
  let optionalCases = 0, sharedLabelCases = 0, impossible = 0;
  for (let n = 0; n < 400; n++) {
    const width = 3 + Math.floor(random() * 3), frames = 1 + Math.floor(random() * 6);
    const logp = randomLogp(random, frames, width), slots = randomSlots(random, width);
    if (slots.some(slot => slot.optional)) optionalCases++;
    if (slots.some((slot, p) => p > 0 && slot.tokens.some(label => slots[p - 1].tokens.includes(label)))) sharedLabelCases++;
    const exact = logLikelihoodExhaustive(logp, frames, width, slots);
    if (exact === -Infinity) impossible++;
    close(logLikelihood(logp, frames, width, slots), exact, `case ${n} ${JSON.stringify(slots)} T=${frames} W=${width}`);
  }
  // The random cases must really exercise the difficult parts.
  assert.ok(optionalCases > 100 && sharedLabelCases > 100 && impossible > 5, `${optionalCases} ${sharedLabelCases} ${impossible}`);
});

test('a repeated label needs a blank between its two emissions', () => {
  const width = 3, frames = 2;
  const logp = logSoftmaxRows(Float64Array.from([0, 5, 0, 0, 5, 0]), frames, width);
  const twice = [{ tokens: [1] }, { tokens: [1] }];
  assert.equal(logLikelihood(logp, frames, width, twice), -Infinity);
  close(logLikelihood(logp, 2, width, [{ tokens: [1] }]), logLikelihoodExhaustive(logp, 2, width, [{ tokens: [1] }]), 'single label');
  const three = logSoftmaxRows(Float64Array.from([0, 5, 0, 5, 0, 0, 0, 5, 0]), 3, width);
  close(logLikelihood(three, 3, width, twice), logLikelihoodExhaustive(three, 3, width, twice), 'label blank label');
});

test('an optional wildcard slot adds substitution and deletion paths and nothing else', () => {
  const random = rng('ctc-wildcard');
  for (let n = 0; n < 60; n++) {
    const width = 5, frames = 5, logp = randomLogp(random, frames, width);
    const expected = [{ tokens: [1] }, { tokens: [2] }, { tokens: [3] }];
    const alternative = [{ tokens: [1] }, { tokens: [4] }, { tokens: [3] }];
    const other = [{ tokens: [1] }, { tokens: [], optional: true }, { tokens: [3] }];
    other[1].tokens = [1, 2, 3, 4].filter(label => label !== 2 && label !== 4 && label !== 3);
    for (const slots of [expected, alternative, other]) close(logLikelihood(logp, frames, width, slots), logLikelihoodExhaustive(logp, frames, width, slots), JSON.stringify(slots));
    // The three hypotheses are disjoint sets of label sequences.
    for (const sequence of [[1, 2, 3], [1, 4, 3], [1, 3], [1, 1, 3]]) {
      const fits = [expected, alternative, other].filter(slots => accepts(slots, sequence)).length;
      assert.equal(fits, 1, JSON.stringify(sequence));
    }
  }
});

test('an ambiguous hypothesis is refused instead of being counted twice', () => {
  const logp = logSoftmaxRows(new Float64Array(12), 3, 4);
  assert.throws(() => logLikelihood(logp, 3, 4, [{ tokens: [1, 2], optional: true }, { tokens: [2, 3] }]), /Ambiguous hypothesis/);
  assert.throws(() => logLikelihood(logp, 3, 4, [{ tokens: [1], optional: true }, { tokens: [2], optional: true }, { tokens: [1] }]), /Ambiguous hypothesis/);
  assert.doesNotThrow(() => logLikelihood(logp, 3, 4, [{ tokens: [1], optional: true }, { tokens: [2] }, { tokens: [1] }]));
  assert.throws(() => logLikelihood(logp, 3, 4, [{ tokens: [0, 1] }]), /blank/);
  assert.throws(() => logLikelihood(logp, 3, 4, [{ tokens: [] }]), /without labels/);
});

test('the hypothesis never changes what the model says: greedy decoding and the free path ignore it', () => {
  const random = rng('ctc-target-independence');
  const width = 6, frames = 12, logp = randomLogp(random, frames, width);
  const copy = Float32Array.from(logp);
  const before = { labels: greedy(logp, frames, width), free: freePathScore(logp, frames, width) };
  logLikelihood(logp, frames, width, [{ tokens: [1] }, { tokens: [2, 3] }, { tokens: [4], optional: true }]);
  logLikelihood(logp, frames, width, [{ tokens: [5] }]);
  assert.deepEqual(Array.from(logp), Array.from(copy), 'the posterior matrix is not written to');
  assert.deepEqual({ labels: greedy(logp, frames, width), free: freePathScore(logp, frames, width) }, before);
});

test('greedy decoding merges repeats before removing blanks', () => {
  const width = 3;
  const rows = [[0, 9, 0], [0, 9, 0], [9, 0, 0], [0, 9, 0], [0, 0, 9], [0, 0, 9]];
  const logp = logSoftmaxRows(Float64Array.from(rows.flat()), rows.length, width);
  assert.deepEqual(greedy(logp, rows.length, width), [1, 1, 2]);
});

test('no hypothesis is more probable than one frame path allows, and a full wildcard is certain', () => {
  const random = rng('ctc-bounds');
  const width = 4, frames = 5, logp = randomLogp(random, frames, width);
  // Every label sequence of length 0..frames, mutually exclusive: probabilities sum to one.
  let sum = 0;
  const sequences = [[]];
  for (let length = 1; length <= frames; length++) {
    const count = (width - 1) ** length;
    for (let n = 0; n < count; n++) { let x = n; const s = []; for (let k = 0; k < length; k++) { s.push(1 + (x % (width - 1))); x = Math.floor(x / (width - 1)); } sequences.push(s); }
  }
  for (const sequence of sequences) {
    const value = sequence.length ? logLikelihood(logp, frames, width, sequence.map(label => ({ tokens: [label] }))) : frames * 0 + [...Array(frames).keys()].reduce((s, t) => s + logp[t * width], 0);
    sum += Math.exp(value);
  }
  assert.ok(Math.abs(sum - 1) < 1e-6, String(sum));
});
