import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONTRASTS, WORDS, flatten, positions, wordReference, substitutionWord, ratingRole } from './references.mjs';

const judged = reference => positions(reference).map(p => `${p.at}:${p.expected}>${p.alternative}`);

test('no more than six contrasts, each with two phones', () => {
  assert.ok(CONTRASTS.length <= 6);
  assert.equal(new Set(CONTRASTS.map(c => c.id)).size, CONTRASTS.length);
  for (const contrast of CONTRASTS) assert.equal(contrast.phones.length, 2);
});

test('judged positions of the Speech Commands words follow from the rules', () => {
  assert.deepEqual(judged(wordReference('three')), ['0:TH>T', '0:TH>S', '1:R>L', '2:IY>IH']);
  assert.deepEqual(judged(wordReference('tree')), ['0:T>TH', '1:R>L', '2:IY>IH']);
  assert.deepEqual(judged(wordReference('bed')), ['1:EH>AE', '1:EH>ER']);
  assert.deepEqual(judged(wordReference('bird')), ['1:ER>EH']);
  assert.deepEqual(judged(wordReference('cat')), ['1:AE>EH']);
  assert.deepEqual(judged(wordReference('six')), ['0:S>TH', '1:IH>IY']);
  assert.deepEqual(judged(wordReference('sheila')), ['1:IY>IH', '2:L>R']);
  assert.deepEqual(judged(wordReference('seven')), ['0:S>TH', '1:EH>AE', '1:EH>ER']);
  assert.deepEqual(judged(wordReference('right')), ['0:R>L']);
  assert.deepEqual(judged(wordReference('left')), ['0:L>R', '1:EH>AE', '1:EH>ER']);
});

test('only true minimal pairs give substitution recordings', () => {
  const pairs = [];
  for (const word of Object.keys(WORDS)) for (const position of positions(wordReference(word))) { const other = substitutionWord(word, position); if (other) pairs.push(`${word}>${other}`); }
  assert.deepEqual(pairs.sort(), ['bed>bird', 'bird>bed', 'three>tree', 'tree>three']);
});

test('weak-form words, unstressed vowels and excluded neighbourhoods are not judged', () => {
  const reference = flatten([
    { text: 'IT', phones: ['IH0', 'T'] }, { text: 'WITH', phones: ['W', 'IH0', 'TH'] }, { text: 'HAPPY', phones: ['HH', 'AE1', 'P', 'IY0'] },
    { text: 'WHERE', phones: ['W', 'EH0', 'R'] }, { text: 'MAN', phones: ['M', 'AE0', 'N'] }, { text: 'MONTHS', phones: ['M', 'AH0', 'N', 'TH', 'S'] },
    { text: 'CAT', phones: ['K', 'AE0', 'T'] }, { text: 'STOP', phones: ['S', 'T', 'AA0', 'P'] }, { text: 'BALL', phones: ['B', 'AO0', 'L'] }
  ]);
  const found = positions(reference).map(p => `${reference[p.at].text}:${p.expected}>${p.alternative}`);
  assert.deepEqual(found, ['HAPPY:AE>EH', 'CAT:AE>EH']);
});

test('an r after a vowel is optional unless a vowel follows in the word', () => {
  const reference = flatten([{ text: 'FOR', phones: ['F', 'AO0', 'R'] }, { text: 'VERY', phones: ['V', 'EH1', 'R', 'IY0'] }, { text: 'TREE', phones: ['T', 'R', 'IY0'] }]);
  assert.deepEqual(reference.filter(entry => entry.phone === 'R').map(entry => entry.optional), [true, false, false]);
  assert.equal(reference.find(entry => entry.text === 'TREE' && entry.phone === 'T').beforeR, true);
});

test('a monosyllable counts as stressed whatever its stress digit', () => {
  const reference = flatten([{ text: 'SHIP', phones: ['SH', 'IH0', 'P'] }, { text: 'CITY', phones: ['S', 'IH1', 'T', 'IY0'] }]);
  assert.deepEqual(positions(reference).map(p => `${reference[p.at].text}:${p.expected}`), ['SHIP:IH', 'CITY:S', 'CITY:IH']);
});

test('rating roles', () => {
  assert.equal(ratingRole(2, null, 'T'), 'correct');
  assert.equal(ratingRole(1.8, null, 'T'), 'accented');
  assert.equal(ratingRole(1, null, 'T'), 'accented');
  assert.equal(ratingRole(0.8, 'T', 'T'), 'unclear');
  assert.equal(ratingRole(0.4, 'T', 'T'), 'error-alternative');
  assert.equal(ratingRole(0, 'S', 'T'), 'error-other');
  assert.equal(ratingRole(0, null, 'T'), 'error-other');
});
