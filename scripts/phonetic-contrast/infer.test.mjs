// Acoustic inference must not know what is being assessed. These checks read the source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname, relative } from 'node:path';
import { here, local } from './paths.mjs';
import { fbank, frameCount, FILTERS } from './lib/fbank.mjs';
import { readWav, wavBytes, signalFacts, signalProblem } from './lib/wav.mjs';
import { cacheFile } from './lib/cache.mjs';

function imports(entry, seen = new Set()) {
  const file = resolve(here, entry);
  if (seen.has(file)) return seen;
  seen.add(file);
  const source = readFileSync(file, 'utf8');
  for (const match of source.matchAll(/(?:from\s+|import\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) imports(relative(here, resolve(dirname(file), match[1])), seen);
  return seen;
}
const local_ = files => [...files].map(file => relative(here, file).replaceAll('\\', '/')).sort();

test('inference imports nothing that knows a word, a phone, a contrast or a rating', () => {
  assert.deepEqual(local_(imports('infer.mjs')), ['infer.mjs', 'lib/arms.mjs', 'lib/cache.mjs', 'lib/ctc.mjs', 'lib/fbank.mjs', 'lib/labels.mjs', 'lib/wav.mjs', 'paths.mjs']);
});

test('inference reads only the id and the file of a clip', () => {
  const source = readFileSync(resolve(here, 'infer.mjs'), 'utf8');
  assert.deepEqual([...new Set([...source.matchAll(/\bclip\.(\w+)/g)].map(match => match[1]))].sort(), ['file', 'id']);
  for (const word of ['word', 'speaker', 'role', 'expected', 'alternative', 'contrast', 'phones', 'accuracy']) assert.ok(!new RegExp(`\\.${word}\\b`).test(source), `infer.mjs reads .${word}`);
});

test('a stored posterior is addressed by arm and clip only', () => {
  assert.equal(cacheFile.length, 2);
  assert.equal(cacheFile('A', 'sc/three/x.wav'), cacheFile('A', 'sc/three/x.wav'));
  assert.notEqual(cacheFile('A', 'sc/three/x.wav'), cacheFile('B', 'sc/three/x.wav'));
});

test('scoring never runs a model, and the manifest rules never read audio or model output', () => {
  const scoring = local_(imports('score.mjs'));
  assert.ok(!scoring.includes('lib/arms.mjs') && !scoring.includes('lib/fbank.mjs') && !scoring.includes('infer.mjs'));
  const source = readFileSync(resolve(here, 'score.mjs'), 'utf8');
  assert.ok(!/createArm|posterior\(samples\)|onnxruntime/.test(source));
  assert.ok(!/readWav|logp/.test(readFileSync(resolve(here, 'references.mjs'), 'utf8')));
  assert.ok(!/readWav|logp/.test(readFileSync(resolve(here, 'lib/hypotheses.mjs'), 'utf8')));
});

test('filterbank: frame count, silence at the floor, a tone in the right filter', () => {
  assert.equal(frameCount(16000), 100);
  assert.equal(frameCount(16080), 101);
  const silence = fbank(new Float32Array(16000));
  assert.equal(silence.frames, 100); assert.equal(silence.data.length, 100 * FILTERS);
  for (const value of silence.data) assert.ok(Math.abs(value - Math.log(1.1920928955078125e-07)) < 1e-6);
  const tone = fbank(Float32Array.from({ length: 16000 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 1000 * i) / 16000)));
  // 1000 Hz on the mel scale between 20 Hz and 7600 Hz, 80 filters: the centre of filter 27 is the nearest.
  const frame = 50, row = Array.from(tone.data.subarray(frame * FILTERS, (frame + 1) * FILTERS));
  const best = row.indexOf(Math.max(...row));
  const mel = hz => 1127 * Math.log(1 + hz / 700), expected = Math.round((mel(1000) - mel(20)) / ((mel(7600) - mel(20)) / 81)) - 1;
  assert.ok(Math.abs(best - expected) <= 1, `loudest filter ${best}, expected about ${expected}`);
});

test('filterbank: equal to the publisher\'s layer on the stored reference clips', t => {
  const dir = resolve(local, 'fbank-reference'), list = resolve(dir, 'inputs.txt');
  if (!existsSync(list)) return t.skip('reference features are local files; run lib/fbank.reference.py to make them');
  const root = resolve(here, '../..');
  let compared = 0;
  for (const line of readFileSync(list, 'utf8').trim().split(/\r?\n/)) {
    const wav = resolve(root, line), reference = resolve(dir, line.split('/').pop().replace(/\.wav$/i, '') + '.fbank.f32');
    if (!existsSync(wav) || !existsSync(reference)) continue;
    const bytes = readFileSync(reference), frames = bytes.readUInt32LE(0);
    const expected = new Float32Array(bytes.buffer.slice(bytes.byteOffset + 8, bytes.byteOffset + 8 + frames * FILTERS * 4));
    const mine = fbank(readWav(wav));
    assert.equal(mine.frames, frames);
    let worst = 0;
    for (let i = 0; i < expected.length; i++) worst = Math.max(worst, Math.abs(mine.data[i] - expected[i]));
    assert.ok(worst < 1e-3, `${line}: ${worst}`);
    compared++;
  }
  if (!compared) t.skip('no reference clip present');
});

test('signal guard: fixed limits that know nothing of a target', () => {
  const second = fill => Float32Array.from({ length: 16000 }, fill);
  assert.equal(signalProblem(signalFacts(second(() => 0))), 'too-quiet');
  assert.equal(signalProblem(signalFacts(new Float32Array(1600).fill(0.1))), 'too-short');
  assert.equal(signalProblem(signalFacts(second((_, i) => 0.2 * Math.sin(i / 5)))), 'steady-sound');
  assert.equal(signalProblem(signalFacts(second((_, i) => Math.max(-1, Math.min(1, 30 * Math.sin(i / 40) * (i > 4000 && i < 12000 ? 1 : 0.001)))))), 'clipped');
  const speechLike = second((_, i) => (i > 4000 && i < 12000 ? 0.2 * Math.sin(i / 7) * Math.sin(i / 900) : 0.001 * Math.sin(i / 3)));
  assert.equal(signalProblem(signalFacts(speechLike)), null);
  assert.deepEqual(Array.from(readWav(wavBytes(Float32Array.from([0, 0.5, -0.5, 0.25])))), [0, 0.5, -0.5, 0.25]);
});
