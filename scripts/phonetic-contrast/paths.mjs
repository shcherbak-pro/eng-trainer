// Shared locations and small file helpers for the ENG-V3-03C-02 research tools.
// Nothing here is imported by the application.
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';

export const here = dirname(fileURLToPath(import.meta.url));
export const root = resolve(here, '../..');
/** Models, datasets and caches. Ignored by Git through `.local/`. */
export const local = resolve(root, '.local/phonetic-contrast');
/** Local evidence. Ignored by Git through `/docs/evidence/eng-v3-03c-02/`. */
export const evidence = resolve(root, 'docs/evidence/eng-v3-03c-02');
/** The frozen protocol. Its presence unlocks the held-out material, once. */
export const freezeFile = resolve(evidence, 'freeze/FROZEN.json');

export const sha256 = data => createHash('sha256').update(data).digest('hex');
export const sha256File = path => sha256(readFileSync(path));
export const readJson = path => JSON.parse(readFileSync(path, 'utf8'));

/** Write a new JSON file. An existing file is never replaced. */
export function jsonNew(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
}

/** Write or replace a JSON file that is derived and may be regenerated. */
export function jsonPut(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
}

export function isFrozen() {
  return existsSync(freezeFile);
}

/**
 * Held-out material may be opened only after the protocol is frozen, and only by the frozen code.
 * Every file named in the freeze is compared with its frozen digest. A file of kind "plumbing"
 * (retrieval and process control, nothing that decides) may differ if `freeze/amendments.json`
 * records its new digest and the reason; a file of kind "decision" may never differ.
 */
export function requireFrozen(what) {
  if (!isFrozen()) throw new Error(`${what}: the protocol is not frozen. Held-out material stays closed.`);
  const frozen = readJson(freezeFile), amendmentsFile = resolve(dirname(freezeFile), 'amendments.json');
  const amendments = existsSync(amendmentsFile) ? readJson(amendmentsFile).amendments : [];
  for (const entry of frozen.code) {
    const now = sha256File(resolve(here, entry.path));
    if (now === entry.sha256) continue;
    if (entry.kind === 'plumbing' && amendments.some(amendment => amendment.path === entry.path && amendment.sha256 === now && amendment.reason)) continue;
    throw new Error(`${what}: ${entry.path} is not the frozen file. Held-out material stays closed.`);
  }
}

/** A deterministic 32-bit generator, so that every sample and resample can be repeated. */
export function rng(seedText) {
  let a = parseInt(sha256(seedText).slice(0, 8), 16) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
