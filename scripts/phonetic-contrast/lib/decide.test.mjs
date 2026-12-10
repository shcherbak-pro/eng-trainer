import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measures, decide, likelihoods } from './decide.mjs';
import { logSoftmaxRows } from './ctc.mjs';

const limits = { fitMin: -3, pairMin: 0, expectedMargin: 1, alternativeMargin: 2 };
const log = Math.log;

test('measures: contrast, pair and fit from three likelihoods', () => {
  const m = measures({ expected: log(0.6), alternative: log(0.1), other: log(0.05) }, 3);
  assert.ok(Math.abs(m.contrast - log(6)) < 1e-12);
  assert.ok(Math.abs(m.pair - log(0.7 / 0.05)) < 1e-12);
  assert.ok(Math.abs(m.fit - log(0.75) / 3) < 1e-12);
});

test('measures: impossible hypotheses give no numbers to decide on', () => {
  assert.deepEqual(measures({ expected: -Infinity, alternative: -Infinity, other: -Infinity }, 3), { contrast: null, pair: null, fit: null });
  const onlyOther = measures({ expected: -Infinity, alternative: -Infinity, other: -2 }, 2);
  assert.equal(onlyOther.contrast, null); assert.equal(onlyOther.pair, -Infinity); assert.equal(onlyOther.fit, -1);
});

test('decide: the five ways to an outcome, in order', () => {
  const good = { contrast: 3, pair: 2, fit: -1 };
  assert.deepEqual(decide(good, 'too-quiet', limits), { outcome: 'none', reason: 'signal: too-quiet' });
  assert.equal(decide({ ...good, fit: -3.01 }, null, limits).reason, 'not this reference');
  assert.equal(decide({ ...good, pair: -0.01 }, null, limits).reason, 'another sound');
  assert.equal(decide(good, null, limits).outcome, 'expected');
  assert.equal(decide({ ...good, contrast: -2 }, null, limits).outcome, 'alternative');
  assert.deepEqual(decide({ ...good, contrast: 0.99 }, null, limits), { outcome: 'none', reason: 'too close' });
  assert.deepEqual(decide({ ...good, contrast: -1.99 }, null, limits), { outcome: 'none', reason: 'too close' });
});

test('decide: nothing is decided without numbers or without limits', () => {
  assert.equal(decide({ contrast: null, pair: null, fit: null }, null, limits).outcome, 'none');
  assert.equal(decide({ contrast: null, pair: -Infinity, fit: -1 }, null, limits).outcome, 'none');
  assert.equal(decide({ contrast: 30, pair: 30, fit: 0 }, null, { fitMin: Infinity, pairMin: 0, expectedMargin: 0, alternativeMargin: 0 }).outcome, 'none');
  assert.equal(decide({ contrast: -30, pair: 30, fit: 0 }, null, { fitMin: -3, pairMin: 0, expectedMargin: Infinity, alternativeMargin: Infinity }).outcome, 'none');
});

test('unrelated speech is not forced into the expected or the alternative sound', () => {
  // Labels: 0 blank, 1 = expected sound, 2 = alternative, 3 = a third sound, 4 = context. The audio says "4 3".
  const width = 5, frames = 6, raw = new Float32Array(frames * width).fill(0);
  [4, 4, 0, 3, 3, 0].forEach((label, t) => { raw[t * width + label] = 9; });
  const posterior = { frames, width, logp: logSoftmaxRows(raw, frames, width) };
  const hypotheses = { expected: [[{ tokens: [4] }, { tokens: [1] }]], alternative: [[{ tokens: [4] }, { tokens: [2] }]], other: [[{ tokens: [4] }, { tokens: [3], optional: true }]] };
  const m = measures(likelihoods(posterior, hypotheses), 2);
  assert.ok(m.pair < -5, `pair ${m.pair}`);
  assert.deepEqual(decide(m, null, { fitMin: -3, pairMin: 0, expectedMargin: 0, alternativeMargin: 0 }), { outcome: 'none', reason: 'another sound' });
});
