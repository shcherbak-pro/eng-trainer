// One-time publication evidence. Usage: npm run verify:release-source -- <full commit SHA>
// Read only Git objects. Never touch the index, write an object or hash checkout bytes.
import { publicationObjects } from './publication-objects.mjs';
import { ACTIVE_RELEASE, HISTORICAL_SHA256, readActiveLocks } from './release-locks.mjs';

function verifyReleaseSource(args) {
  const { commit, tree, sourceTree, read } = publicationObjects(args, ACTIVE_RELEASE.path);
  const { siteLock, recordSha256 } = readActiveLocks(read);
  if (sourceTree !== siteLock.sourceTree) {
    throw new Error('sourceTree mismatch: recorded ' + siteLock.sourceTree + ', computed ' + sourceTree);
  }
  return {
    commit, tree, sourceTree, record: ACTIVE_RELEASE.path, recordSha256,
    filesSha256: siteLock.filesSha256, previousLockSha256: HISTORICAL_SHA256
  };
}

console.log(JSON.stringify(verifyReleaseSource(process.argv.slice(2)), null, 2));
