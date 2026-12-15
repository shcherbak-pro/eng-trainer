// One-time C5 receipt on a future publication commit or automatic merge.
// The sole omitted object is the promoted record, never the repaired lock.
import assert from 'node:assert/strict';
import { publicationObjects } from './publication-objects.mjs';
import { CHALLENGES as PROMOTION, readChallengeLocks as readPromotionLocks } from './challenge-locks.mjs';

assert.equal(PROMOTION.path, 'scripts/locks/releases/eng-v3-challenges-01.files.json', 'Wrong Challenges source exclusion');
const { commit, tree, sourceTree, read } = publicationObjects(process.argv.slice(2), PROMOTION.path);
const { promotion, promotionSha256, recordSha256, siteLock } = readPromotionLocks(read);
if (sourceTree !== promotion.sourceTree) {
  throw new Error('sourceTree mismatch: recorded ' + promotion.sourceTree + ', computed ' + sourceTree);
}
console.log(JSON.stringify({
  commit, tree, sourceTree, record: PROMOTION.path, recordSha256: promotionSha256,
  filesSha256: promotion.filesSha256, previousCommit: promotion.previousCommit,
  previousFilesSha256: promotion.previousFilesSha256, previousRecordSha256: promotion.previousRecordSha256, repairedRecordSha256: recordSha256,
  repairedFilesSha256: siteLock.filesSha256, historicalLockSha256: siteLock.previousLockSha256
}, null, 2));
