// Which recordings are used, and in which role. Roles are fixed by rules that look at
// names, published lists and speaker partitions only: never at audio, labels of quality or model output.
//
//   node manifests.mjs dev       development clips (fit and check parts) and generated control signals
//   node manifests.mjs heldout   held-out clips; refused until the protocol is frozen
//   node manifests.mjs heldout --count-only   how many held-out clips the rules select, from published lists
//                                             and speaker tables alone: reads no audio, writes nothing
//
// Development is split once more, so that a margin is never judged on the clips it was fitted on:
//   fit     Speech Commands training list          speechocean762 training split (125 speakers)
//   check   Speech Commands validation list        speechocean762, the 64 speakers inspected in 03C-01
// Held-out:
//           Speech Commands testing list           speechocean762, the other 61 test speakers
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { local, evidence, sha256, readJson, jsonPut, requireFrozen, rng } from './paths.mjs';
import { lists, describe } from './data/speech-commands.mjs';
import { partition } from './data/speechocean.mjs';
import { readWav, wavBytes, SAMPLE_RATE } from './lib/wav.mjs';

/** Words of Speech Commands that carry a declared contrast. Every clip of these words is used. */
export const CONTRAST_WORDS = ['three', 'tree', 'bed', 'bird', 'cat', 'six', 'sheila', 'seven', 'right', 'left'];
/** Clips per other word, used as unrelated words: the ones with the smallest hash of their name. */
const UNRELATED_PER_WORD = { fit: 100, check: 40, heldout: 40 };
const SEED = 'eng-v3-03c-02-protocol-v1';
const pick = (names, count) => names.map(name => [sha256(SEED + name), name]).sort((a, b) => a[0].localeCompare(b[0])).slice(0, count).map(([, name]) => name);

function speechCommands(parts) {
  const { testing, validation, words } = lists();
  const testingSet = new Set(testing), validationSet = new Set(validation);
  const all = Object.keys(words);
  const clips = [];
  const add = (name, part) => clips.push({ id: `sc/${name}`, corpus: 'speech-commands', part, ...describe(name), file: `data/speech-commands/${part === 'heldout' ? 'heldout' : 'dev'}/${name}` });
  if (parts.includes('heldout')) {
    for (const word of all) {
      const names = testing.filter(name => name.startsWith(word + '/'));
      for (const name of CONTRAST_WORDS.includes(word) ? names : pick(names, UNRELATED_PER_WORD.heldout)) add(name, 'heldout');
    }
  } else {
    const devFiles = readJson(resolve(evidence, 'data/speech-commands-dev-files.json')).list.filter(file => file.word);
    for (const word of all) {
      for (const part of ['fit', 'check']) {
        const names = devFiles.filter(file => file.word === word && (part === 'check') === validationSet.has(file.name) && !testingSet.has(file.name)).map(file => file.name);
        for (const name of CONTRAST_WORDS.includes(word) ? names : pick(names, UNRELATED_PER_WORD[part])) add(name, part);
      }
    }
  }
  return clips;
}

function speechOcean(parts) {
  const all = partition();
  const role = { train: 'fit', 'dev-test': 'check', heldout: 'heldout' };
  return Object.entries(all).filter(([name]) => parts.includes(role[name])).flatMap(([name, rows]) => rows.map(row => ({ id: `so/${row.utterance}`, corpus: 'speechocean762', part: role[name], speaker: row.speaker, utterance: row.utterance, file: `data/speechocean762/${row.wav}` })));
}

/**
 * Control signals that must never be judged "consistent with the target".
 * Generated ones are written once; the same generator with another seed gives the held-out set.
 */
function controls(part) {
  const random = rng(`${SEED}-controls-${part}`);
  const seconds = 1, n = SAMPLE_RATE * seconds, out = [];
  const gauss = () => { let u = 0; while (u === 0) u = random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random()); };
  const make = (name, kind, fill) => { const samples = new Float32Array(n); fill(samples); out.push({ name, kind, samples }); };
  make('silence', 'silence', () => {});
  make('dc-offset', 'dc', s => s.fill(0.1));
  for (const level of [0.003, 0.03, 0.3]) make(`white-noise-${level}`, 'noise', s => { for (let i = 0; i < n; i++) s[i] = Math.max(-1, Math.min(1, gauss() * level)); });
  for (const level of [0.03, 0.3]) make(`pink-noise-${level}`, 'noise', s => { let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < n; i++) { const w = gauss(); b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; s[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.1848) * level * 0.25)); } });
  for (const hz of [50, 60, 100]) make(`hum-${hz}hz`, 'hum', s => { for (let i = 0; i < n; i++) s[i] = 0.2 * Math.sin((2 * Math.PI * hz * i) / SAMPLE_RATE) + 0.05 * Math.sin((2 * Math.PI * 3 * hz * i) / SAMPLE_RATE); });
  make('tone-440hz', 'tone', s => { for (let i = 0; i < n; i++) s[i] = 0.3 * Math.sin((2 * Math.PI * 440 * i) / SAMPLE_RATE); });
  make('clicks', 'impulses', s => { for (let k = 0; k < 8; k++) s[Math.floor(random() * n)] = random() < 0.5 ? 0.9 : -0.9; });
  make('noise-bursts', 'noise', s => { for (let b = 0; b < 3; b++) { const start = Math.floor(random() * (n - 3200)); for (let i = start; i < start + 3200; i++) s[i] = Math.max(-1, Math.min(1, gauss() * 0.2)); } });
  make('too-short', 'too-short', () => {});
  out[out.length - 1].samples = Float32Array.from({ length: 1600 }, () => gauss() * 0.05);
  // Recorded background sounds of Speech Commands: one-second cuts. First half of each file for development, second half held out.
  const noiseDir = resolve(local, 'data/speech-commands/dev/_background_noise_');
  for (const file of ['white_noise', 'pink_noise', 'running_tap', 'exercise_bike', 'doing_the_dishes', 'dude_miaowing']) {
    const samples = readWav(resolve(noiseDir, `${file}.wav`)), half = Math.floor(samples.length / 2);
    for (let k = 0; k < 4; k++) {
      const start = (part === 'heldout' ? half : 0) + Math.floor(random() * (half - n));
      out.push({ name: `recorded-${file}-${k}`, kind: 'recorded-background', samples: samples.slice(start, start + n), from: { file: `_background_noise_/${file}.wav`, start } });
    }
  }
  return out;
}

/** Speech that the signal guard must refuse: correct words made unusable by heavy clipping. */
function clippedSpeech(part, speech) {
  return pick(speech.filter(clip => ['three', 'tree', 'bed', 'bird'].includes(clip.word)).map(clip => clip.id), 12).map(id => {
    const clip = speech.find(c => c.id === id);
    const samples = readWav(resolve(local, clip.file));
    return { name: `clipped-${clip.word}-${clip.id.split('/').pop().replace('.wav', '')}`, kind: 'clipped-speech', samples: Float32Array.from(samples, v => Math.max(-1, Math.min(1, v * 60))), from: { clip: clip.id, gain: 60 } };
  });
}

const stage = process.argv[2];
if (stage !== 'dev' && stage !== 'heldout') throw new Error('Usage: node manifests.mjs dev|heldout');
const countOnly = stage === 'heldout' && process.argv.includes('--count-only');
if (stage === 'heldout' && !countOnly) requireFrozen('held-out manifest');
const parts = stage === 'dev' ? ['fit', 'check'] : ['heldout'];
const speech = [...speechCommands(parts), ...speechOcean(parts)];
if (countOnly) {
  const tally = (rows, key) => rows.reduce((m, row) => { m[row[key]] = (m[row[key]] ?? 0) + 1; return m; }, {});
  console.log(JSON.stringify({ clips: speech.length, byCorpus: tally(speech, 'corpus'), speechCommandsWords: tally(speech.filter(c => c.word), 'word'), speechOceanSpeakers: new Set(speech.filter(c => c.corpus === 'speechocean762').map(c => c.speaker)).size }, null, 1));
  process.exit(0);
}
const controlPart = stage === 'dev' ? 'dev' : 'heldout';
const controlClips = [];
for (const control of [...controls(controlPart), ...clippedSpeech(controlPart, speech.filter(c => c.corpus === 'speech-commands' && (stage === 'heldout' || c.part === 'check')))]) {
  const file = `data/controls/${controlPart}/${control.name}.wav`, target = resolve(local, file), bytes = wavBytes(control.samples);
  mkdirSync(dirname(target), { recursive: true });
  if (!existsSync(target)) writeFileSync(target, bytes, { flag: 'wx' });
  else if (sha256(readFileSync(target)) !== sha256(bytes)) throw new Error(`Control ${control.name} would change. Controls are written once.`);
  controlClips.push({ id: `ctl/${controlPart}/${control.name}`, corpus: 'controls', part: stage === 'dev' ? 'check' : 'heldout', kind: control.kind, from: control.from, file, sha256: sha256(bytes) });
}
const clips = [...speech, ...controlClips];
const count = (rows, key) => rows.reduce((m, row) => { m[row[key]] = (m[row[key]] ?? 0) + 1; return m; }, {});
const summary = {
  stage, seed: SEED, clips: clips.length,
  byCorpusAndPart: count(clips.map(c => ({ k: `${c.corpus}/${c.part}` })), 'k'),
  speechCommandsWords: Object.fromEntries(Object.entries(count(clips.filter(c => c.word), 'word')).sort()),
  speakers: { 'speech-commands': new Set(clips.filter(c => c.corpus === 'speech-commands').map(c => c.speaker)).size, speechocean762: new Set(clips.filter(c => c.corpus === 'speechocean762').map(c => c.speaker)).size }
};
jsonPut(resolve(evidence, `manifests/${stage}-clips.json`), { ...summary, list: clips });
console.log(JSON.stringify(summary, null, 1));
