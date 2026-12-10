// What is known about the two arms without running them: pinned files, labels, special labels.
// Scoring reads this file; only inference loads the models (lib/arms.mjs).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { here, local, sha256, readJson } from '../paths.mjs';

export const lock = readJson(resolve(here, 'model-lock.json'));
export const modelDir = arm => resolve(local, 'models', lock[arm].id);

/** The bytes of a pinned file, after checking its size and digest. */
export function verified(arm, name) {
  const entry = lock[arm].files.find(file => file.name === name);
  const bytes = readFileSync(resolve(modelDir(arm), name));
  if (bytes.length !== entry.bytes || sha256(bytes) !== entry.sha256) throw new Error(`Model integrity failure: arm ${arm}, ${name}`);
  return bytes;
}

/** Labels of an arm, by id. Reads only the small vocabulary file. */
export function labels(arm) {
  if (arm === 'A') {
    const vocabulary = JSON.parse(verified('A', 'vocab.json').toString('utf8'));
    return Object.keys(vocabulary).sort((a, b) => vocabulary[a] - vocabulary[b]);
  }
  const list = [];
  for (const line of verified('B', 'tokens.txt').toString('utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const at = line.lastIndexOf(' ');
    list[Number(line.slice(at + 1))] = line.slice(0, at);
  }
  return list;
}

/** Frame length of the output, the blank, and the labels that are not sounds. */
export const ARM_FACTS = Object.freeze({
  A: { blank: 0, frameSeconds: 0.02, special: ['<pad>', '<s>', '</s>', '<unk>'] },
  B: { blank: 0, frameSeconds: 0.02, special: ['<blk>', '<sos/eos>', '<unk>', '▁'] }
});
