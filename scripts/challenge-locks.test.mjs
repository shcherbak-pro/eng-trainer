import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CHALLENGES, readChallengeLocks } from './challenge-locks.mjs';

const canonical = 'scripts/locks/releases/eng-v3-challenges-01.files.json';
const alternate = 'scripts/locks/releases/another.files.json';
const scripts = new URL('./', import.meta.url);
const identical = path => readFileSync(new URL('../' + (path === alternate ? canonical : path), scripts));

test('the Challenges selection cannot be redirected to identical bytes', () => {
  assert(Object.isFrozen(CHALLENGES));
  assert.throws(() => { CHALLENGES.path = alternate; }, TypeError);
  assert.equal(CHALLENGES.path, canonical);
  assert.equal(readChallengeLocks(identical).promotion.release, 'ENG-V3-CHALLENGES-01');
});

test('changing only the selector literal fails before any read or Git tree exclusion', async () => {
  const source = readFileSync(new URL('challenge-locks.mjs', scripts), 'utf8');
  const edited = source.replace(canonical, alternate).replaceAll("from './", "from '" + scripts.href);
  const data = text => 'data:text/javascript;base64,' + Buffer.from(text).toString('base64');
  const module = data(edited);
  const changed = await import(module);
  assert.equal(changed.CHALLENGES.path, alternate);
  const reads = [];
  assert.throws(() => changed.readChallengeLocks(path => { reads.push(path); return identical(path); }), /Wrong Challenges selection/);
  assert.deepEqual(reads, []);
  const verifier = readFileSync(new URL('verify-challenge-source.mjs', scripts), 'utf8')
    .replace('./challenge-locks.mjs', module)
    .replace('./publication-objects.mjs', new URL('publication-objects.mjs', scripts).href);
  await assert.rejects(import(data(verifier)), /Wrong Challenges source exclusion/);
});
