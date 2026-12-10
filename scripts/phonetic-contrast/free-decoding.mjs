// Description only, after the evaluation: what each model's own free decoding hears in the recordings
// of the four minimal-pair words. It decides nothing and is part of no gate.
//
// Speech Commands labels say which word a contributor was asked to read. They do not say how it was
// pronounced. When the free decoding of a recording labelled "three" starts with a t sound, either the
// model is wrong or the recording is not a clear "three"; only listening can tell which. The share of
// such recordings bounds how far a recall measured on these labels can be trusted.
//
//   node free-decoding.mjs
import { resolve } from 'node:path';
import { evidence, readJson, jsonPut, requireFrozen } from './paths.mjs';
import { labels, ARM_FACTS } from './lib/labels.mjs';
import { judged } from './lib/phones.mjs';
import { readIndex } from './lib/cache.mjs';

requireFrozen('free decoding of held-out recordings');
const firstSlot = (arm, phone, options) => new Set(judged(arm, phone, options).flatMap(variant => variant[0].labels));
const result = { note: 'Greedy decoding stored during inference. Description only: no decision uses it.', arms: {} };
for (const arm of ['A', 'B']) {
  const names = labels(arm), special = new Set(ARM_FACTS[arm].special);
  const classes = {
    three: { th: firstSlot(arm, 'TH', {}), t: firstSlot(arm, 'T', { beforeR: true }) },
    tree: { th: firstSlot(arm, 'TH', {}), t: firstSlot(arm, 'T', { beforeR: true }) },
    bed: { eh: firstSlot(arm, 'EH', {}), er: firstSlot(arm, 'ER', {}) },
    bird: { eh: firstSlot(arm, 'EH', {}), er: firstSlot(arm, 'ER', {}) }
  };
  result.arms[arm] = {};
  for (const [stage, part, manifestFile] of [['dev', 'check', 'manifests/dev-clips.json'], ['heldout', 'heldout', 'manifests/heldout-clips.json']]) {
    const index = readIndex(arm, stage), table = {};
    for (const clip of readJson(resolve(evidence, manifestFile)).list) {
      if (clip.corpus !== 'speech-commands' || clip.part !== part || !classes[clip.word]) continue;
      const sounds = index.get(clip.id).greedy.map(id => names[id]).filter(label => !special.has(label));
      const sets = classes[clip.word], consonant = clip.word === 'three' || clip.word === 'tree';
      // Consonant words: the first sound. Vowel words: the first label that belongs to either vowel.
      const found = consonant ? sounds[0] : sounds.find(label => Object.values(sets).some(set => set.has(label)));
      const heard = found === undefined ? (consonant ? 'nothing' : 'neither vowel') : (Object.entries(sets).find(([, set]) => set.has(found))?.[0] ?? 'another sound');
      const row = table[clip.word] ?? (table[clip.word] = { recordings: 0 });
      row.recordings++; row[heard] = (row[heard] ?? 0) + 1;
    }
    result.arms[arm][part] = table;
  }
}
jsonPut(resolve(evidence, 'audit/free-decoding-of-pair-words.json'), result);
console.log(JSON.stringify(result, null, 1));
