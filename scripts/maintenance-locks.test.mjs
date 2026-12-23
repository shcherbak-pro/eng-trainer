import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MAINTENANCE, readMaintenanceLocks } from './maintenance-locks.mjs';

const canonical = 'scripts/locks/releases/eng-v3-release-01.files.json';
const alternate = 'scripts/locks/releases/another.files.json';
const scripts = new URL('./', import.meta.url);
const identical = path => readFileSync(new URL('../' + (path === alternate ? canonical : path), scripts));

test('the maintenance selection cannot be redirected to identical bytes', () => {
  assert(Object.isFrozen(MAINTENANCE));
  assert.throws(() => { MAINTENANCE.path = alternate; }, TypeError);
  assert.equal(MAINTENANCE.path, canonical);
  assert.equal(readMaintenanceLocks(identical).promotion.release, 'ENG-V3-RELEASE-01');
});

test('changing only the selector literal fails before any read or Git tree exclusion', async () => {
  const source = readFileSync(new URL('maintenance-locks.mjs', scripts), 'utf8');
  const edited = source.replace(canonical, alternate).replaceAll("from './", "from '" + scripts.href);
  const data = text => 'data:text/javascript;base64,' + Buffer.from(text).toString('base64');
  const module = data(edited);
  const changed = await import(module);
  assert.equal(changed.MAINTENANCE.path, alternate);
  const reads = [];
  assert.throws(() => changed.readMaintenanceLocks(path => { reads.push(path); return identical(path); }), /Wrong maintenance selection/);
  assert.deepEqual(reads, []);
  const verifier = readFileSync(new URL('verify-maintenance-source.mjs', scripts), 'utf8')
    .replace('./maintenance-locks.mjs', module)
    .replace('./publication-objects.mjs', new URL('publication-objects.mjs', scripts).href);
  await assert.rejects(import(data(verifier)), /Wrong maintenance source exclusion/);
});

test('a changed release row is rejected even with a recomputed inventory digest', async () => {
  const { sha256, jsonText } = await import('./content-build.mjs');
  const next = JSON.parse(identical(canonical));
  next.files.find(row => row.path === 'index.html').bytes++;
  next.filesSha256 = sha256(JSON.stringify(next.files));
  assert.throws(() => readMaintenanceLocks(path => path === canonical
    ? Buffer.from(jsonText(next)) : identical(path)), { code: 'ERR_ASSERTION', expected: MAINTENANCE.filesSha256 });
});
