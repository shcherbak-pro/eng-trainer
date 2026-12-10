import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
export const root = fileURLToPath(new URL('../../', import.meta.url));
export const local = resolve(root, '.local/phonetic-assessment');
export const evidence = resolve(root, 'docs/evidence/eng-v3-03c-01');
export const modelDir = resolve(local, 'model');
export const lock = JSON.parse(readFileSync(new URL('./model-lock.json', import.meta.url)));
export const sha256 = data => createHash('sha256').update(data).digest('hex');
export function jsonNew(path, data) {
  mkdirSync(resolve(path, '..'), { recursive: true });
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
}
