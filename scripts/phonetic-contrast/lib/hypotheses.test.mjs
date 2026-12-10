import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, intersects, build } from './hypotheses.mjs';
import { accepts, assertUnambiguous, logLikelihood, logAdd, logSoftmaxRows } from './ctc.mjs';
import { labels, ARM_FACTS } from './labels.mjs';
import { tableLabels, judged, JUDGEABLE } from './phones.mjs';
import { WORDS, wordReference, flatten, positions } from '../references.mjs';
import { rng } from '../paths.mjs';

const slot = (labels, optional = false) => ({ labels, optional, at: 'context' });
const asTokens = (slots, alphabet) => slots.map(s => ({ tokens: s.labels.map(label => alphabet.indexOf(label)), optional: s.optional }));

test('every label of the tables exists in the vocabulary of its arm', () => {
  for (const arm of ['A', 'B']) {
    const vocabulary = new Set(labels(arm));
    assert.deepEqual(tableLabels(arm).filter(label => !vocabulary.has(label)), [], `arm ${arm}`);
    for (const special of ARM_FACTS[arm].special) assert.ok(!tableLabels(arm).includes(special) || special === '▁', `arm ${arm}: ${special} in a table`);
  }
});

test('the two phones of a declared contrast never share a whole realisation', () => {
  // Label sets may overlap (a vowel with and without r-colouring); the slot lists as a whole must not.
  const pairs = [['TH', 'T'], ['EH', 'ER'], ['IH', 'IY'], ['TH', 'S'], ['AE', 'EH'], ['R', 'L']];
  for (const arm of ['A', 'B']) for (const [x, y] of pairs) for (const beforeR of [false, true]) {
    for (const a of judged(arm, x, { beforeR })) for (const b of judged(arm, y, { beforeR })) assert.equal(intersects(a, b), false, `arm ${arm}: ${x} and ${y}`);
  }
  assert.ok(JUDGEABLE.length >= 10);
});

test('normalize takes shared labels from the optional slot and drops an emptied slot', () => {
  const out = normalize([slot(['a']), slot(['b', 'c'], true), slot(['c'], true), slot(['c', 'd']), slot(['e'], true)]);
  assert.deepEqual(out.map(s => [s.labels.join(''), s.optional]), [['a', false], ['b', true], ['cd', false], ['e', true]]);
  assertUnambiguous(asTokens(out, ['_', 'a', 'b', 'c', 'd', 'e']));
});

test('intersects agrees with enumeration of every short sequence', () => {
  const random = rng('intersects'), alphabet = ['a', 'b', 'c'];
  const sequences = [[]];
  for (let length = 1; length <= 5; length++) for (const prefix of sequences.filter(s => s.length === length - 1)) for (const label of alphabet) sequences.push([...prefix, label]);
  let both = 0, neither = 0;
  for (let n = 0; n < 400; n++) {
    const make = () => Array.from({ length: 1 + Math.floor(random() * 3) }, () => slot(alphabet.filter(() => random() < 0.5).concat(alphabet[Math.floor(random() * 3)]).filter((v, i, all) => all.indexOf(v) === i), random() < 0.4));
    const a = make(), b = make();
    const expected = sequences.some(sequence => accepts(asTokens(a, alphabet), sequence.map(l => alphabet.indexOf(l))) && accepts(asTokens(b, alphabet), sequence.map(l => alphabet.indexOf(l))));
    assert.equal(intersects(a, b), expected);
    if (expected) both++; else neither++;
  }
  assert.ok(both > 50 && neither > 50, `both ${both}, neither ${neither}`);
});

const sentences = [
  [{ text: 'FOR', phones: ['F', 'AO0', 'R'] }, { text: 'THREE', phones: ['TH', 'R', 'IY0'] }, { text: 'BIRDS', phones: ['B', 'ER0', 'D', 'Z'] }],
  [{ text: 'SHE', phones: ['SH', 'IY0'] }, { text: 'LIKES', phones: ['L', 'AY0', 'K', 'S'] }, { text: 'RED', phones: ['R', 'EH0', 'D'] }, { text: 'APPLES', phones: ['AE1', 'P', 'AH0', 'L', 'Z'] }],
  [{ text: 'THINK', phones: ['TH', 'IH0', 'NG', 'K'] }, { text: 'ABOUT', phones: ['AH0', 'B', 'AW1', 'T'] }, { text: 'TEN', phones: ['T', 'EH0', 'N'] }, { text: 'SEATS', phones: ['S', 'IY0', 'T', 'S'] }],
  [{ text: 'HER', phones: ['HH', 'ER0'] }, { text: 'WORK', phones: ['W', 'ER0', 'K'] }, { text: 'SIT', phones: ['S', 'IH0', 'T'] }, { text: 'LEFT', phones: ['L', 'EH0', 'F', 'T'] }]
];
const references = [...Object.keys(WORDS).map(word => wordReference(word)), ...sentences.map(flatten)];

for (const arm of ['A', 'B']) {
  const names = labels(arm), special = ARM_FACTS[arm].special;
  const all = references.flatMap(reference => positions(reference).map(position => ({ reference, position, built: build(arm, names, special, reference, position.at, position.alternative) })));

  test(`arm ${arm}: every word target is judgeable and every list of slots is unambiguous`, () => {
    assert.ok(all.length >= 30);
    for (const { reference, position, built } of all) {
      if (reference.every(entry => entry.word === 0)) assert.equal(built.judgeable, true, `${reference[0].text} ${position.expected}>${position.alternative}`);
      if (!built.judgeable) continue;
      for (const slots of [...built.expected, ...built.alternative, ...built.other]) assertUnambiguous(slots);
    }
    assert.ok(all.filter(item => item.built.judgeable).length >= all.length - 3);
  });

  test(`arm ${arm}: a sequence that fits one hypothesis fits no other`, () => {
    const random = rng(`disjoint-${arm}`);
    let checked = 0;
    for (const { built } of all) {
      if (!built.judgeable) continue;
      const groups = [built.expected, built.alternative, built.other];
      for (let g = 0; g < 3; g++) for (const slots of groups[g]) for (let n = 0; n < 20; n++) {
        const sequence = slots.filter(s => !s.optional || random() < 0.5).map(s => s.tokens[Math.floor(random() * s.tokens.length)]);
        assert.ok(accepts(slots, sequence));
        const fits = groups.map(lists => lists.filter(other => accepts(other, sequence)).length);
        assert.deepEqual(fits.map((count, h) => (h === g ? count === 1 : count === 0)), [true, true, true]);
        checked++;
      }
    }
    assert.ok(checked > 1500);
  });

  test(`arm ${arm}: the three likelihoods are parts of one distribution (their sum is at most 1)`, () => {
    const random = rng(`mass-${arm}`), width = names.length, frames = 14;
    for (const { built } of all.filter(item => item.built.judgeable && item.reference.length <= 5)) {
      // A peaked random posterior, so that single hypotheses get most of the mass.
      const raw = Float32Array.from({ length: frames * width }, () => random() * 2);
      for (let t = 0; t < frames; t++) raw[t * width + Math.floor(random() * width)] += 8;
      const logp = logSoftmaxRows(raw, frames, width);
      const total = logAdd(...[...built.expected, ...built.alternative, ...built.other].map(slots => logLikelihood(logp, frames, width, slots, ARM_FACTS[arm].blank)));
      assert.ok(total <= 1e-6, `sum of probabilities ${Math.exp(total)}`);
    }
  });

  test(`arm ${arm}: the other-sound slot never holds a label of the expected or the alternative phone`, () => {
    for (const { reference, position, built } of all) {
      if (!built.judgeable) continue;
      const own = new Set([...judged(arm, position.expected, { beforeR: reference[position.at].beforeR }), ...judged(arm, position.alternative, { beforeR: reference[position.at].beforeR })].flat().flatMap(s => s.labels).map(label => names.indexOf(label)));
      const wild = built.other[0].filter(s => s.tokens.length > 40);
      assert.ok(wild.length <= 1);
      for (const s of wild) { assert.equal(s.optional, true); assert.ok(!s.tokens.some(token => own.has(token))); for (const name of special) assert.ok(!s.tokens.includes(names.indexOf(name))); }
    }
  });
}

test('a position whose neighbours would differ between the hypotheses is not judged', () => {
  // Arm B: the glide of AY may be [ɪ] or [i], which are the very labels of IH and IY that follow it.
  const reference = flatten([{ text: 'TRYING', phones: ['T', 'R', 'AY1', 'IH1', 'NG', 'K'] }]);
  const names = labels('B');
  const built = build('B', names, ARM_FACTS.B.special, reference, 3, 'IY');
  assert.equal(built.judgeable, false);
  assert.match(built.why, /neighbours/);
});
