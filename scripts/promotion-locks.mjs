// Promotion is a separate publication. Keep both prior records and the complete
// verified Linux inventory as inputs. No build, gate or argument can update them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { jsonText, sha256 } from './content-build.mjs';
import { readActiveLocks, validateFiles } from './release-locks.mjs';
import { repoRoot } from './site-config.mjs';

export const PRIOR = Object.freeze({
  commit: '52f6103db4d15806fed96b89a67ccaaa8e000ced',
  record: '79ac729fe847797eb25a62499f235332467127e1e6f54493b96eb2eae4ee5367',
  inventory: 'scripts/fixtures/pr28/inventory.json',
  digest: 'cf0962a4e2f1e5342aa05277e7eefe34a78c663c9a45adb55ae24530b11aaf31'
});
export const PROMOTION = Object.freeze({
  path: 'scripts/locks/releases/eng-v3-final-03.files.json',
  count: 150,
  filesSha256: '2ee28d507a02a0ce04fd72f1cd239f03503d029cef0ff0c3fb5078a088b21dfa'
});

const fromDisk = path => readFileSync(join(repoRoot, path));
const digest = files => sha256(JSON.stringify(files));

export function readPriorLocks(read = fromDisk) {
  const prior = readActiveLocks(read);
  assert.equal(prior.recordSha256, PRIOR.record, 'Repaired release record changed');
  const bytes = read(PRIOR.inventory);
  const files = JSON.parse(bytes);
  validateFiles(files, 83);
  assert.equal(digest(files), PRIOR.digest, 'PR #28 inventory changed');
  assert.ok(bytes.equals(Buffer.from(jsonText(files))), 'Non-canonical PR #28 inventory');
  assert.deepEqual(files.filter(f => !f.path.startsWith('v3/')), prior.siteLock.files);
  return { ...prior, rollback: files };
}

export function verifyPromotion(path, bytes, prior) {
  const record = JSON.parse(bytes);
  // A selector changed to point at an identical copy must also fail.
  assert.equal(path, 'scripts/locks/releases/' + record.release.toLowerCase() + '.files.json', 'Wrong promotion selection');
  assert.deepEqual(Object.keys(record), ['release', 'sourceTree', 'previousCommit', 'previousRecordSha256',
    'previousFilesSha256', 'filesSha256', 'files']);
  assert.equal(record.release, 'ENG-V3-FINAL-03');
  assert.match(record.sourceTree, /^[a-f0-9]{40}$/);
  assert.equal(record.previousCommit, PRIOR.commit);
  assert.equal(record.previousRecordSha256, PRIOR.record);
  assert.equal(record.previousFilesSha256, PRIOR.digest);
  validateFiles(record.files, PROMOTION.count);
  assert.ok(bytes.equals(Buffer.from(jsonText(record))), 'Non-canonical promotion record');
  const files = record.files;
  const at = prefix => files.filter(f => f.path.startsWith(prefix));
  assert.deepEqual(at('v1/'), prior.historicalLock.files.filter(f => f.path.startsWith('v1/')), 'Frozen v1 changed');
  // The archive can recompile only the three address-bearing files.
  const address = /^(?:index\.html|assets\/index-[\w-]+\.(?:css|js))$/;
  const v2 = at('v2/').map(f => ({ ...f, path: f.path.slice(3) }));
  const fixed = rows => rows.filter(f => !address.test(f.path));
  assert.equal(v2.length, 28);
  assert.deepEqual(fixed(v2), fixed(prior.siteLock.files.filter(f => !f.path.startsWith('v1/'))), 'v2 payload changed');
  // Both sets of old asset URLs keep exactly their original bytes. Only the
  // two entry pages are replaced. Nothing can silently shadow an old lazy chunk.
  const byPath = new Map(files.map(f => [f.path, f]));
  for (const old of prior.rollback) {
    if (old.path !== 'index.html' && old.path !== 'v3/index.html') {
      assert.deepEqual(byPath.get(old.path), old, 'Missing or changed PR #28 asset ' + old.path);
    }
  }
  assert.equal(record.filesSha256, PROMOTION.filesSha256);
  assert.equal(digest(files), PROMOTION.filesSha256, 'Wrong promoted inventory');
  return record;
}

export function readPromotionLocks(read = fromDisk) {
  const prior = readPriorLocks(read);
  const bytes = read(PROMOTION.path);
  const promotion = verifyPromotion(PROMOTION.path, bytes, prior);
  return { ...prior, promotion, promotionSha256: sha256(bytes) };
}
