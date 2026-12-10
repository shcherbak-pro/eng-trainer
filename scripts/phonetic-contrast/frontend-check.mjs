// Arm B frontend fidelity and input-output contract, and the numerical sensitivity of both INT8 models.
// Writes one evidence file. Four independent parts:
//   1. Features: this repository's JavaScript filterbank against the publisher's layer
//      (`lib/fbank.reference.py`), value by value, on the clips listed in fbank-reference/inputs.txt.
//   2. Decoding of the publisher's sample.wav with the pinned INT8 model:
//      a. from the publisher's own features: must give the phone string the publisher printed for INT8.
//         This shows that the runtime here runs the model as the publisher's did.
//      b. from this repository's features: reported, with its distance to the published strings.
//   3. Contract: input and output names, output width, frame rate, and that outputs are log-probabilities.
//   4. Sensitivity of each arm to things that should not matter: the number of threads, a repeated run,
//      and noise of one hundredth of a 16-bit step. For arm B also: publisher's features against ours.
//      Differences are measured on labels that have at least 1 % probability in either run.
// The frontend counts as reproduced when part 1 is within 1e-3 and part 2a is exact. Part 2b can differ by
// a token or two: part 4 shows that the same happens when nothing but the thread count changes.
import { readFileSync, existsSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import { createRequire } from 'node:module';
import { here, root, local, evidence, jsonPut, sha256 } from './paths.mjs';
import { readWav } from './lib/wav.mjs';
import { fbank, FILTERS, frameCount } from './lib/fbank.mjs';
import { createArm, modelDir, lock } from './lib/arms.mjs';
import { greedy, logSoftmaxRows } from './lib/ctc.mjs';

const referenceDir = resolve(local, 'fbank-reference');
const out = { at: new Date().toISOString(), model: lock.B.files[0], features: [], decoding: null, contract: null, sensitivity: {} };
const inputs = [resolve(modelDir('B'), 'reference/sample.wav'), ...readFileSync(resolve(referenceDir, 'inputs.txt'), 'utf8').trim().split(/\r?\n/).map(line => resolve(root, line))];
function referenceFeatures(path) {
  const file = resolve(referenceDir, basename(path).replace(/\.wav$/i, '') + '.fbank.f32');
  if (!existsSync(file)) throw new Error(`No reference features for ${basename(path)}. Run lib/fbank.reference.py first.`);
  const bytes = readFileSync(file), frames = bytes.readUInt32LE(0), width = bytes.readUInt32LE(4);
  return { frames, width, data: new Float32Array(bytes.buffer.slice(bytes.byteOffset + 8, bytes.byteOffset + 8 + frames * width * 4)) };
}

// 1. features
for (const path of inputs) {
  const expected = referenceFeatures(path), samples = readWav(path), mine = fbank(samples);
  if (mine.frames !== expected.frames || expected.width !== FILTERS || frameCount(samples.length) !== expected.frames) throw new Error(`${basename(path)}: ${mine.frames} frames, reference ${expected.frames}x${expected.width}`);
  let worst = 0, sum = 0, worstAt = -1, floorCells = 0;
  for (let i = 0; i < expected.data.length; i++) {
    const d = Math.abs(mine.data[i] - expected.data[i]);
    sum += d; if (d > worst) { worst = d; worstAt = i; }
    if (expected.data[i] < -15) floorCells++;
  }
  out.features.push({ clip: basename(path), sha256: sha256(readFileSync(path)), samples: samples.length, frames: expected.frames, maxAbsDifference: worst, meanAbsDifference: sum / expected.data.length, worstCell: { frame: Math.floor(worstAt / FILTERS), filter: worstAt % FILTERS, reference: expected.data[worstAt], mine: mine.data[worstAt] }, cellsAtTheLogFloor: floorCells });
}
out.featuresWorst = Math.max(...out.features.map(f => f.maxAbsDifference));

// 2. decoding
const ort = createRequire(resolve(here, 'package.json'))('onnxruntime-node');
const names = createArmNames();
function createArmNames() { const list = []; for (const line of readFileSync(resolve(modelDir('B'), 'tokens.txt'), 'utf8').split(/\r?\n/)) { if (!line.trim()) continue; const at = line.lastIndexOf(' '); list[Number(line.slice(at + 1))] = line.slice(0, at); } return list; }
const sessionB = threads => ort.InferenceSession.create(resolve(modelDir('B'), lock.B.files[0].name), { executionProviders: ['cpu'], intraOpNumThreads: threads, interOpNumThreads: 1, graphOptimizationLevel: 'all' });
async function runB(session, features) {
  const feeds = { x: new ort.Tensor('float32', features.data, [1, features.frames, FILTERS]), x_lens: new ort.Tensor('int64', BigInt64Array.from([BigInt(features.frames)]), [1]) };
  const result = await session.run(feeds), matrix = result[session.outputNames[0]];
  return { frames: matrix.dims[1], width: matrix.dims[2], logp: logSoftmaxRows(matrix.data, matrix.dims[1], matrix.dims[2]) };
}
const decode = post => greedy(post.logp, post.frames, post.width).map(id => names[id]);
function editDistance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { let previous = row[0]; row[0] = i; for (let j = 1; j <= b.length; j++) { const keep = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1)); previous = keep; } }
  return row[b.length];
}
const one = await sessionB(1), four = await sessionB(4);
const samplePath = inputs[0], sample = readWav(samplePath);
const published = readFileSync(resolve(modelDir('B'), 'reference/inference_results_all.txt'), 'utf8');
const section = published.split('Running inference for: zipa-cr-small-300k')[1].split('Running inference for:')[0];
const line = precision => section.split(`[${precision}]`)[1].split('Predicted Phones:')[1].split(/\r?\n/)[0].trim();
const publishedInt8 = line('int8').split(' '), publishedFp32 = line('fp32').split(' ');
const fromReference = decode(await runB(one, referenceFeatures(samplePath))), fromMine = decode(await runB(one, fbank(sample)));
out.decoding = {
  clip: 'sample.wav', publishedInt8: publishedInt8.join(' '), publishedFp32: publishedFp32.join(' '), publishedInt8AgainstPublishedFp32: editDistance(publishedInt8, publishedFp32),
  fromPublisherFeatures: { phones: fromReference.join(' '), identicalToPublishedInt8: fromReference.join(' ') === publishedInt8.join(' ') },
  fromOwnFeatures: { phones: fromMine.join(' '), tokens: fromMine.length, differsFromPublishedInt8In: editDistance(fromMine, publishedInt8), differsFromPublishedFp32In: editDistance(fromMine, publishedFp32) }
};

// 3. contract
const post = await runB(one, fbank(sample));
let rowSumWorst = 0;
for (let t = 0; t < post.frames; t++) { let s = 0; for (let c = 0; c < post.width; c++) s += Math.exp(post.logp[t * post.width + c]); rowSumWorst = Math.max(rowSumWorst, Math.abs(s - 1)); }
const raw = await one.run({ x: new ort.Tensor('float32', fbank(sample).data, [1, frameCount(sample.length), FILTERS]), x_lens: new ort.Tensor('int64', BigInt64Array.from([BigInt(frameCount(sample.length))]), [1]) });
let rawRowSumWorst = 0;
{ const m = raw[one.outputNames[0]]; for (let t = 0; t < m.dims[1]; t++) { let s = 0; for (let c = 0; c < m.dims[2]; c++) s += Math.exp(m.data[t * m.dims[2] + c]); rawRowSumWorst = Math.max(rawRowSumWorst, Math.abs(s - 1)); } }
out.contract = {
  inputs: one.inputNames, outputs: one.outputNames, labels: post.width, blank: names[0], wordMark: names[3],
  sampleSeconds: sample.length / 16000, featureFrames: frameCount(sample.length), outputFrames: post.frames,
  outputFrameSeconds: (sample.length / 16000) / post.frames, modelOutputIsLogProbabilities: rawRowSumWorst < 1e-3, rowsOfModelOutputSumToOneWithin: rawRowSumWorst, runtime: ort.env.versions, lengths: []
};
for (const seconds of [0.3, 0.5, 1, 1.5, 2, 3]) {
  const part = sample.subarray(0, Math.round(seconds * 16000)), p = await runB(one, fbank(part));
  out.contract.lengths.push({ seconds, featureFrames: frameCount(part.length), outputFrames: p.frames, rule: Math.floor((frameCount(part.length) - 7) / 2) === p.frames ? 'floor((T - 7) / 2)' : 'other' });
}

// 4. sensitivity
function difference(a, b) {
  let worst = 0, sum = 0, n = 0, flips = 0;
  for (let t = 0; t < a.frames; t++) {
    let bestA = 0, bestB = 0;
    for (let c = 0; c < a.width; c++) {
      const x = a.logp[t * a.width + c], y = b.logp[t * a.width + c];
      if (x > a.logp[t * a.width + bestA]) bestA = c;
      if (y > b.logp[t * a.width + bestB]) bestB = c;
      if (x > Math.log(0.01) || y > Math.log(0.01)) { const d = Math.abs(x - y); worst = Math.max(worst, d); sum += d; n++; }
    }
    if (bestA !== bestB) flips++;
  }
  return { worstNats: Number(worst.toFixed(4)), meanNats: Number((sum / n).toFixed(5)), framesWithAnotherBestLabel: flips, frames: a.frames };
}
const dither = samples => Float32Array.from(samples, (v, i) => v + ((((i * 2654435761) >>> 0) / 4294967296 - 0.5) * 2 / 32768) * 0.01);
out.sensitivity.B = [];
for (const path of inputs) {
  const samples = readWav(path), mine = fbank(samples), reference = referenceFeatures(path);
  const base = await runB(one, mine);
  out.sensitivity.B.push({
    clip: basename(path), repeatedRun: difference(base, await runB(one, mine)), oneAgainstFourThreads: difference(base, await runB(four, mine)),
    tinyNoise: difference(base, await runB(one, fbank(dither(samples)))), publisherFeaturesAgainstOwn: difference(await runB(one, reference), base)
  });
}
await one.release(); await four.release();
out.sensitivity.A = [];
const a1 = await createArm('A', { threads: 1 }), a4 = await createArm('A', { threads: 4 });
for (const path of inputs) {
  const samples = readWav(path), base = await a1.posterior(samples);
  out.sensitivity.A.push({ clip: basename(path), repeatedRun: difference(base, await a1.posterior(samples)), oneAgainstFourThreads: difference(base, await a4.posterior(samples)), tinyNoise: difference(base, await a1.posterior(dither(samples))) });
}
await a1.release(); await a4.release();

const worstOf = (list, key) => Math.max(...list.map(item => item[key].worstNats));
out.summary = {
  featuresWithin: out.featuresWorst, featuresReproduced: out.featuresWorst < 1e-3,
  runtimeReproducesPublishedInt8FromPublisherFeatures: out.decoding.fromPublisherFeatures.identicalToPublishedInt8,
  ownFeaturesTokenDifferences: out.decoding.fromOwnFeatures.differsFromPublishedInt8In,
  worstNats: {
    B: { repeatedRun: worstOf(out.sensitivity.B, 'repeatedRun'), oneAgainstFourThreads: worstOf(out.sensitivity.B, 'oneAgainstFourThreads'), tinyNoise: worstOf(out.sensitivity.B, 'tinyNoise'), publisherFeaturesAgainstOwn: worstOf(out.sensitivity.B, 'publisherFeaturesAgainstOwn') },
    A: { repeatedRun: worstOf(out.sensitivity.A, 'repeatedRun'), oneAgainstFourThreads: worstOf(out.sensitivity.A, 'oneAgainstFourThreads'), tinyNoise: worstOf(out.sensitivity.A, 'tinyNoise') }
  }
};
out.frontendReproduced = out.summary.featuresReproduced && out.summary.runtimeReproducesPublishedInt8FromPublisherFeatures;
jsonPut(resolve(evidence, `frontend/arm-b-frontend-${Date.now()}.json`), out);
console.log(JSON.stringify({ decoding: out.decoding, contract: out.contract, summary: out.summary, frontendReproduced: out.frontendReproduced }, null, 1));
if (!out.frontendReproduced) process.exitCode = 1;
