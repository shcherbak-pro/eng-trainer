// Scored attempts (written by score.mjs), with their three measures.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { local } from '../paths.mjs';
import { measures } from './decide.mjs';

const number = value => (value === null || value === undefined ? -Infinity : value);

/** @param {'A'|'B'} arm @param {'dev'|'heldout'} stage */
export function readAttempts(arm, stage) {
  const dir = resolve(local, 'scores');
  const files = existsSync(dir) ? readdirSync(dir).filter(name => name.startsWith(`${arm}-${stage}-`) && name.endsWith('.jsonl')).sort() : [];
  if (!files.length) throw new Error(`No scores for arm ${arm}, ${stage}. Run score.mjs first.`);
  const shards = new Set(files.map(name => name.match(/-(\d+)of(\d+)\.jsonl$/)[2]));
  if (shards.size !== 1 || files.length !== Number([...shards][0])) throw new Error(`Scores of arm ${arm}, ${stage}: expected one complete set of shards, found ${files.join(', ')}.`);
  const rows = [];
  for (const name of files) for (const line of readFileSync(resolve(dir, name), 'utf8').split('\n')) {
    if (!line) continue;
    const row = JSON.parse(line);
    row.material = row.corpus === 'speechocean762' ? 'sentence' : 'word';
    row.direction = `${row.expected}>${row.alternative}`;
    row.m = row.frames ? measures({ expected: number(row.le), alternative: number(row.la), other: number(row.lo) }, row.phones) : { contrast: null, pair: null, fit: null };
    rows.push(row);
  }
  return { rows, files };
}
