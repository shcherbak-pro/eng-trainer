// Verify the maintenance publication commit or the PR integration tree.
// The sole omitted object is the maintenance record, never an earlier release.
import assert from 'node:assert/strict';
import { publicationObjects } from './publication-objects.mjs';
import { MAINTENANCE as PROMOTION, readMaintenanceLocks as readPromotionLocks } from './maintenance-locks.mjs';

assert.equal(PROMOTION.path, 'scripts/locks/releases/eng-v3-release-01.files.json', 'Wrong maintenance source exclusion');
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
