// Native (Node, CPU, one thread) cost of each arm on this machine: session creation, a one-second
// word and a five-second phrase, 50 runs each, plus the cost of judging one position.
// This is NOT the browser measurement that criteria R2 to R5 ask for. It is recorded so that a later
// browser test has a native reference, and so that the per-attempt scoring cost is known.
//
//   node timing.mjs
import { resolve } from 'node:path';
import { local, evidence, readJson, jsonPut } from './paths.mjs';
import { readWav } from './lib/wav.mjs';
import { createArm, lock } from './lib/arms.mjs';
import { ARM_FACTS } from './lib/labels.mjs';
import { build } from './lib/hypotheses.mjs';
import { likelihoods } from './lib/decide.mjs';
import { quantile } from './lib/stats.mjs';
import { wordReference, positions, flatten } from './references.mjs';

const manifest = readJson(resolve(evidence, 'manifests/dev-clips.json')).list;
const word = readWav(resolve(local, manifest.find(clip => clip.corpus === 'speech-commands' && clip.word === 'three' && clip.part === 'fit').file));
// A five-second phrase: the first development sentence of at least five seconds, cut to five.
let phrase = null;
for (const clip of manifest) { if (clip.corpus !== 'speechocean762' || clip.part !== 'fit') continue; const samples = readWav(resolve(local, clip.file)); if (samples.length >= 80000) { phrase = samples.subarray(0, 80000); break; } }
const spread = values => ({ median: Math.round(quantile(values, 0.5)), p95: Math.round(quantile(values, 0.95)), max: Math.round(quantile(values, 1)) });
const result = { machine: { cpus: (await import('node:os')).cpus()[0].model, logicalProcessors: (await import('node:os')).cpus().length, node: process.version }, threads: 1, runs: 50, arms: {} };
for (const armName of ['A', 'B']) {
  const rssBefore = process.memoryUsage().rss, t0 = performance.now();
  const arm = await createArm(armName, { threads: 1 });
  const createMs = performance.now() - t0;
  await arm.posterior(word);
  const time = async samples => { const ms = []; for (let i = 0; i < 50; i++) { const t = performance.now(); await arm.posterior(samples); ms.push(performance.now() - t); } return spread(ms); };
  const oneSecondWord = await time(word.subarray(0, 16000)), fiveSecondPhrase = await time(phrase);
  // Judging: three hypotheses for one position of a word, and of a 30-phone phrase.
  const post = await arm.posterior(word), postPhrase = await arm.posterior(phrase);
  const reference = wordReference('three'), position = positions(reference)[0];
  const hypotheses = build(armName, arm.labels, ARM_FACTS[armName].special, reference, position.at, position.alternative);
  const long = flatten(Array.from({ length: 10 }, () => ({ text: 'THREE', phones: ['TH', 'R', 'IY0'] }))), longPosition = positions(long)[0];
  const longHypotheses = build(armName, arm.labels, ARM_FACTS[armName].special, long, longPosition.at, longPosition.alternative);
  const judge = (p, h) => { const ms = []; for (let i = 0; i < 50; i++) { const t = performance.now(); likelihoods(p, h, arm.blank); ms.push(performance.now() - t); } return { median: Number(quantile(ms, 0.5).toFixed(2)), p95: Number(quantile(ms, 0.95).toFixed(2)) }; };
  result.arms[armName] = {
    modelBytes: lock[armName].files[0].bytes, sessionCreationMs: Math.round(createMs), oneSecondWordMs: oneSecondWord, fiveSecondPhraseMs: fiveSecondPhrase,
    judgingOnePositionMs: { word: judge(post, hypotheses), thirtyPhonePhrase: judge(postPhrase, longHypotheses) },
    processRssIncreaseMb: Math.round((process.memoryUsage().rss - rssBefore) / 1048576)
  };
  await arm.release();
}
jsonPut(resolve(evidence, 'resources/native-timing.json'), result);
console.log(JSON.stringify(result, null, 1));
