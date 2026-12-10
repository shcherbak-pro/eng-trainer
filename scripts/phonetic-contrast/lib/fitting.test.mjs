import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitLimits, limitsFor, DEFAULT_TARGETS } from './fitting.mjs';
import { decide } from './decide.mjs';
import { exactInterval, binomialCdf, rate, quantile } from './stats.mjs';
import { summarize, gates, verdict, stopRule } from './gates.mjs';
import { rng } from '../paths.mjs';

function rows() {
  const random = rng('fitting'), out = [];
  const add = (role, material, direction, contrast, pair = 3, fit = -1, part = 'fit') => out.push({ part, role, material, direction, contrast: 'x-y', speaker: `s${out.length % 50}`, clip: `c${out.length}`, signal: null, m: { contrast, pair, fit } });
  // X>Y: 1000 correct word attempts, contrast evenly spread from -5 to 15; 300 recordings of the alternative, from -15 to 5.
  for (let i = 0; i < 1000; i++) add('correct', 'word', 'X>Y', -5 + (20 * i) / 1000);
  for (let i = 0; i < 300; i++) add('substitution', 'word', 'X>Y', -15 + (20 * i) / 300);
  // The same direction in sentences: a wider spread, which must set the margin.
  for (let i = 0; i < 200; i++) add('correct', 'sentence', 'X>Y', -10 + (25 * i) / 200);
  // Y>X: too few attempts to fit anything.
  for (let i = 0; i < 40; i++) add('correct', 'word', 'Y>X', 5);
  // Unrelated words: fit spread from -10 to -4; a fifth of them pass the pair guard.
  for (let i = 0; i < 2000; i++) add('unrelated', 'word', 'X>Y', random() < 0.5 ? 4 : -4, i % 5 === 0 ? 1 : -3, -10 + (6 * i) / 2000);
  // Recordings of another sentence: far from the reference.
  for (let i = 0; i < 200; i++) add('wrong-sentence', 'sentence', 'X>Y', 4, 1, -9 + (3 * i) / 200);
  for (let i = 0; i < 400; i++) add('correct', 'word', 'X>Y', -30, 3, -1, 'check');
  return out;
}

test('limits follow the declared rules, from the fit part only', () => {
  const data = rows(), limits = fitLimits(data);
  assert.equal(limits.pairMin, 0);
  // Margin: at most 1 % of each kind flagged. Words alone would give 4.8; sentences need 9.75.
  const margin = limits.margins['X>Y'].alternativeMargin;
  const flagged = (material, m) => data.filter(r => r.part === 'fit' && r.role === 'correct' && r.material === material && r.direction === 'X>Y' && r.m.contrast <= -m).length;
  assert.ok(flagged('sentence', margin) / 200 <= 0.01 && flagged('word', margin) / 1000 <= 0.01);
  assert.ok(flagged('sentence', margin - 0.15) / 200 > 0.01, 'the margin is the smallest that holds the target (the data are 0.125 apart)');
  assert.ok(margin > 9 && margin < 10, `margin ${margin}`);
  // Expected margin: at most 5 % of the recordings of the alternative accepted.
  const accepted = m => data.filter(r => r.role === 'substitution' && r.m.contrast >= m).length / 300;
  assert.ok(accepted(limits.margins['X>Y'].expectedMargin) <= 0.05 && accepted(limits.margins['X>Y'].expectedMargin - 0.15) > 0.05);
  // Too little evidence: no margin, never decided.
  assert.deepEqual(limits.margins['Y>X'], { alternativeMargin: null, expectedMargin: null });
  assert.equal(decide({ contrast: 50, pair: 9, fit: 0 }, null, limitsFor(limits, { direction: 'Y>X', material: 'word' })).outcome, 'none');
  // The fit guard holds unrelated words to the target with all margins at zero.
  const unrelated = data.filter(r => r.role === 'unrelated');
  const outcomes = unrelated.map(r => decide(r.m, null, { fitMin: limits.fitMin.word, pairMin: 0, expectedMargin: 0, alternativeMargin: 0 }).outcome);
  assert.ok(outcomes.filter(o => o === 'expected').length / unrelated.length <= DEFAULT_TARGETS.unrelatedTarget);
  assert.ok(limits.fitMin.word > -5 && limits.fitMin.word < -4, `word guard ${limits.fitMin.word}`);
  assert.ok(limits.fitMin.sentence >= -6 && limits.fitMin.sentence <= -5.75, `sentence guard ${limits.fitMin.sentence}`);
  // Without recordings of another sentence there is nothing to fit the sentence guard on: sentences are never decided.
  const wordsOnly = fitLimits(data.filter(r => r.role !== 'wrong-sentence'));
  assert.equal(wordsOnly.fitMin.sentence, null);
  assert.equal(decide({ contrast: 50, pair: 9, fit: 0 }, null, limitsFor(wordsOnly, { direction: 'X>Y', material: 'sentence' })).outcome, 'none');
  assert.ok(wordsOnly.margins['X>Y'].alternativeMargin < 5, 'and then only words set the margin');
});

test('exact intervals and the binomial distribution', () => {
  assert.ok(Math.abs(binomialCdf(2, 10, 0.3) - 0.3827827864) < 1e-9);
  const [low0, high0] = exactInterval(0, 200);
  assert.equal(low0, 0); assert.ok(Math.abs(high0 - 0.018275) < 1e-5);
  const [low, high] = exactInterval(80, 100);
  assert.ok(Math.abs(low - 0.708157) < 1e-5 && Math.abs(high - 0.873344) < 1e-5);
  assert.deepEqual(exactInterval(0, 0), [0, 1]);
  assert.equal(quantile([3, 1, 2, 4], 0.5), 2);
});

test('rates resample speakers, repeatably, and take the wider bound', () => {
  const items = [];
  for (let s = 0; s < 40; s++) for (let i = 0; i < 5; i++) items.push({ speaker: `s${s}`, hit: s < 4 });
  const a = rate(items, 'seed'), b = rate(items, 'seed');
  assert.deepEqual(a, b);
  assert.equal(a.rate, 0.1); assert.equal(a.speakers, 40);
  assert.ok(a.speakersInterval[1] > a.exactInterval[1], 'errors that come in speaker clusters widen the interval');
  assert.equal(a.high, a.speakersInterval[1]);
  const none = rate(Array.from({ length: 200 }, (_, i) => ({ speaker: `s${i}`, hit: false })), 'seed');
  assert.ok(none.high > 0.018 && none.high < 0.019, 'zero hits still have an upper bound');
});

test('gates: abstained substitutions are misses, and too little evidence is not a pass', () => {
  const make = (role, outcome, n, material = 'word') => Array.from({ length: n }, (_, i) => ({ role, outcome, reason: outcome, material, speaker: `${role}${i % 60}`, clip: `${role}-${outcome}-${i}`, word: 'w' }));
  const base = [...make('correct', 'expected', 396), ...make('correct', 'alternative', 4), ...make('unrelated', 'none', 300), ...make('control', 'none', 20)];
  const strong = summarize([...base, ...make('substitution', 'alternative', 180), ...make('substitution', 'none', 20)], 's');
  assert.equal(strong.substitution.flagged.rate, 0.9);
  const g = gates(strong);
  assert.deepEqual([g.A1.result, g.A3.result, g.A4.result, g.A5.result, g.A6.result], ['pass', 'pass', 'not established', 'pass', 'pass']);
  assert.equal(verdict(g), 'CONDITIONAL GO');
  assert.equal(stopRule(strong).achieved, true);
  const abstaining = summarize([...base, ...make('substitution', 'alternative', 110), ...make('substitution', 'none', 90)], 's');
  assert.equal(gates(abstaining).A3.result, 'fail');
  assert.equal(verdict(gates(abstaining)), 'NO-GO');
  assert.equal(stopRule(abstaining).achieved, false);
  const noPair = summarize(base, 's');
  assert.equal(gates(noPair).A3.result, 'not established');
  assert.equal(verdict(gates(noPair)), 'INCONCLUSIVE');
  const control = summarize([...base, ...make('control', 'expected', 1)], 's');
  assert.equal(gates(control).A6.result, 'fail');
});
