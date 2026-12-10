// Stored posteriors: one file per clip and arm, written by infer.mjs, read by everything that scores.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { local } from '../paths.mjs';

export const cacheFile = (arm, id) => resolve(local, 'cache', arm, id.replace(/\.(wav|WAV)$/, '') + '.lp');

/** @returns {{ frames: number, width: number, logp: Float32Array } | null} */
export function readPosterior(arm, id) {
  const file = cacheFile(arm, id);
  if (!existsSync(file)) return null;
  const bytes = readFileSync(file), frames = bytes.readUInt32LE(0), width = bytes.readUInt32LE(4);
  return { frames, width, logp: new Float32Array(bytes.buffer.slice(bytes.byteOffset + 8, bytes.byteOffset + 8 + frames * width * 4)) };
}

/** Per-clip facts written during inference (signal facts, greedy labels, free path), by clip id. */
export function readIndex(arm, stage) {
  const dir = resolve(local, 'cache', arm), index = new Map();
  if (!existsSync(dir)) return index;
  for (const name of readdirSync(dir)) {
    if (!name.startsWith(`index-${stage}-`) || !name.endsWith('.jsonl')) continue;
    for (const line of readFileSync(resolve(dir, name), 'utf8').split('\n')) if (line) { const record = JSON.parse(line); index.set(record.id, record); }
  }
  return index;
}
