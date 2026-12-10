// Do decisions survive things that should not matter?
// Both models are INT8, and their outputs move a little with the number of threads and with
// noise far below one 16-bit step (see frontend-check.mjs). This script measures what that does
// to the three measures and to the outcome, on development check clips, with the candidate limits.
//
//   node stability.mjs <A|B> [--clips 240]
//
// Variants of each clip: the stored run (one thread), one thread again, four threads, tiny noise.
import { resolve } from 'node:path';
import { local, evidence, readJson, jsonPut, sha256, isFrozen } from './paths.mjs';
import { readWav, signalFacts, signalProblem } from './lib/wav.mjs';
import { createArm } from './lib/arms.mjs';
import { ARM_FACTS } from './lib/labels.mjs';
import { readPosterior } from './lib/cache.mjs';
import { build } from './lib/hypotheses.mjs';
import { likelihoods, measures, decide } from './lib/decide.mjs';
import { limitsFor } from './lib/fitting.mjs';
import { quantile } from './lib/stats.mjs';
import { WORDS, wordReference, positions, substitutionWord } from './references.mjs';

const [armName, ...rest] = process.argv.slice(2);
if (!['A', 'B'].includes(armName)) throw new Error('Usage: node stability.mjs <A|B> [--clips n]');
const wanted = Number(rest[rest.indexOf('--clips') + 1] && rest.includes('--clips') ? rest[rest.indexOf('--clips') + 1] : 240);
const limits = isFrozen() ? readJson(resolve(evidence, 'freeze/FROZEN.json')).limits[armName] : readJson(resolve(evidence, `dev/limits-${armName}.json`));
const manifest = readJson(resolve(evidence, 'manifests/dev-clips.json')).list;
const clips = manifest.filter(clip => clip.corpus === 'speech-commands' && clip.part === 'check' && WORDS[clip.word])
  .map(clip => [sha256('stability' + clip.id), clip]).sort((a, b) => a[0].localeCompare(b[0])).slice(0, wanted).map(([, clip]) => clip);

const one = await createArm(armName, { threads: 1 }), four = await createArm(armName, { threads: 4 });
const names = one.labels, special = ARM_FACTS[armName].special;
const targets = [];
for (const word of Object.keys(WORDS)) {
  const reference = wordReference(word);
  for (const position of positions(reference)) {
    const hypotheses = build(armName, names, special, reference, position.at, position.alternative);
    if (hypotheses.judgeable) targets.push({ word, position, hypotheses, substitution: substitutionWord(word, position), direction: `${position.expected}>${position.alternative}` });
  }
}
const dither = samples => Float32Array.from(samples, (v, i) => v + ((((i * 2654435761) >>> 0) / 4294967296 - 0.5) * 2 / 32768) * 0.01);
const judge = (posterior, target, signal) => {
  const m = measures(likelihoods(posterior, target.hypotheses, one.blank), target.hypotheses.phones);
  return { m, ...decide(m, signal, limitsFor(limits, { direction: target.direction, material: 'word' })) };
};

const variants = ['oneThreadAgain', 'fourThreads', 'tinyNoise'];
const stats = Object.fromEntries(variants.map(name => [name, { attempts: 0, outcomeChanged: 0, changes: {}, contrast: [], pair: [], fit: [] }]));
let attempts = 0;
for (const clip of clips) {
  const samples = readWav(resolve(local, clip.file)), signal = signalProblem(signalFacts(samples));
  const stored = readPosterior(armName, clip.id);
  if (!stored) continue;
  const runs = { oneThreadAgain: await one.posterior(samples), fourThreads: await four.posterior(samples), tinyNoise: await one.posterior(dither(samples)) };
  for (const target of targets) {
    if (clip.word !== target.word && clip.word !== target.substitution) continue;
    const base = judge(stored, target, signal);
    attempts++;
    for (const name of variants) {
      const other = judge(runs[name], target, signal), s = stats[name];
      s.attempts++;
      if (other.outcome !== base.outcome) { s.outcomeChanged++; const key = `${base.outcome} -> ${other.outcome}`; s.changes[key] = (s.changes[key] ?? 0) + 1; }
      for (const key of ['contrast', 'pair', 'fit']) if (Number.isFinite(base.m[key]) && Number.isFinite(other.m[key])) s[key].push(Math.abs(base.m[key] - other.m[key]));
    }
  }
}
await one.release(); await four.release();
const spread = values => ({ median: quantile(values, 0.5), p95: quantile(values, 0.95), max: quantile(values, 1) });
const result = {
  arm: armName, clips: clips.length, attempts, limits: isFrozen() ? 'frozen' : 'candidate',
  variants: Object.fromEntries(variants.map(name => [name, { attempts: stats[name].attempts, outcomeChanged: stats[name].outcomeChanged, share: stats[name].outcomeChanged / Math.max(1, stats[name].attempts), changes: stats[name].changes, absoluteDifferenceNats: { contrast: spread(stats[name].contrast), pair: spread(stats[name].pair), fit: spread(stats[name].fit) } }]))
};
jsonPut(resolve(evidence, `dev/stability-${armName}.json`), result);
console.log(JSON.stringify(result, null, 1));
