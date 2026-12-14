// Selection is reviewed source. Neither the build nor a caller chooses the release.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { jsonText, sha256 } from './content-build.mjs';
import { repoRoot } from './site-config.mjs';

export const SITE_LOCK_FILE = 'scripts/locks/released-site.files.json';
export const CATALOG_LOCK_FILE = 'src/test/fixtures/released-catalog-v2.lock.json';
export const HISTORICAL_SHA256 = 'a2c85e76128dd052f50e6afa17055c50db928394fcc303ca9cca8bd7c5637d80';
export const ACTIVE_RELEASE = Object.freeze({
  path: 'scripts/locks/releases/eng-v3-final-02.files.json',
  filesSha256: '1273020d77fc9191a106d3698ca9984cbdd13229571158ffb9af59061fcbb343'
});
const DELTA = {
  changed: ['index.html'],
  removed: ['assets/index-CggR75Uk.js'],
  added: ['assets/index-rlszSye5.js']
};

// The released catalog, legacy projection, URLs and editorial identities are independent
// of the site record. Replacing a fixture along with a build must also fail.
const FIXTURES = {
  [CATALOG_LOCK_FILE]: 'e22bd386784083790e2d0b22a0d17d0daefab82efaac7f4f180a94643a6bf00e',
  'src/test/fixtures/content-baseline.json': '5cd6b0519121bc71b816a6502a026116510023d4b72e4872dcec4a5d63d06af5',
  'src/test/fixtures/legacy-pack-urls.json': '3378b3a51799929a132c0301d362f5977af3bf0bbcf58fb41fd6ffae9485816e',
  'src/test/fixtures/eng-v2-03-editorial.json': 'c3bc15c08dfc78c01adc05f42939e206bb49e958ecd569c9a9ba5ab7c6bce68b'
};

const fromRoot = (root) => (path) => readFileSync(join(root, path));

function pinned(read, path, digest) {
  const bytes = read(path);
  if (sha256(bytes) !== digest) throw new Error(path + ': SHA-256 mismatch');
  return bytes;
}

function historical(read) {
  const siteLock = JSON.parse(pinned(read, SITE_LOCK_FILE, HISTORICAL_SHA256));
  const catalogLock = JSON.parse(pinned(read, CATALOG_LOCK_FILE, FIXTURES[CATALOG_LOCK_FILE]));
  for (const [path, digest] of Object.entries(FIXTURES)) {
    if (path !== CATALOG_LOCK_FILE) pinned(read, path, digest);
  }
  return { siteLock, catalogLock };
}

// Kept for the named ENG-V2-03 test and its archived evidence readers only.
export function readHistoricalLocks(root = repoRoot) {
  return historical(fromRoot(root));
}

export function validateFiles(files, count = 33) {
  if (!Array.isArray(files) || files.length !== count) throw new Error('Expected exactly ' + count + ' release files');
  const paths = new Set();
  for (const file of files) {
    if (!file || Object.keys(file).join() !== 'path,bytes,sha256' ||
        !Number.isSafeInteger(file.bytes) || file.bytes < 0 ||
        typeof file.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(file.sha256)) {
      throw new Error('Invalid release entry');
    }
    const path = file.path;
    if (typeof path !== 'string' || path.includes('..') ||
        !path.split('/').every(part => /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(part) && !part.endsWith('.'))) {
      throw new Error('Unsafe release path: ' + path);
    }
    if (paths.has(path.toLowerCase())) throw new Error('Duplicate release path: ' + path);
    paths.add(path.toLowerCase());
  }
}

function delta(previous, files) {
  const byPath = list => new Map(list.map(file => [file.path, file]));
  const old = byPath(previous);
  const next = byPath(files);
  return {
    changed: [...old.keys()].filter(path => next.has(path) && !isDeepStrictEqual(old.get(path), next.get(path))),
    removed: [...old.keys()].filter(path => !next.has(path)),
    added: [...next.keys()].filter(path => !old.has(path))
  };
}

export function verifyRecord(path, bytes, historicalLock) {
  const record = JSON.parse(bytes);
  if (record?.release !== 'ENG-V3-FINAL-02' || path !== 'scripts/locks/releases/' + record.release.toLowerCase() + '.files.json') {
    throw new Error('Wrong release selection: ' + path);
  }
  if (Object.keys(record).join() !== 'release,sourceTree,previousLockSha256,filesSha256,delta,files' ||
      typeof record.sourceTree !== 'string' || !/^[0-9a-f]{40}$/.test(record.sourceTree)) {
    throw new Error('Invalid record schema or sourceTree');
  }
  if (record.previousLockSha256 !== HISTORICAL_SHA256) throw new Error('Wrong previousLockSha256');
  validateFiles(record.files);
  const legacy = files => files.filter(file => file.path.startsWith('v1/'));
  if (!isDeepStrictEqual(legacy(record.files), legacy(historicalLock.files))) throw new Error('Frozen v1 changed');
  if (!isDeepStrictEqual(record.delta, DELTA) || !isDeepStrictEqual(delta(historicalLock.files, record.files), DELTA)) {
    throw new Error('Unexpected release delta');
  }
  if (record.filesSha256 !== ACTIVE_RELEASE.filesSha256 || sha256(JSON.stringify(record.files)) !== ACTIVE_RELEASE.filesSha256) {
    throw new Error('Wrong filesSha256');
  }
  // Reject duplicate JSON keys, alternate encodings and unchecked trailing bytes.
  if (!bytes.equals(Buffer.from(jsonText(record)))) throw new Error('Non-canonical release record');
  return record;
}

// The publication verifier supplies a Git blob reader for the same fixed paths.
// Routine gates check output only. A later commit need not have the publication tree.
export function readActiveLocks(read = fromRoot(repoRoot)) {
  const { siteLock: historicalLock, catalogLock } = historical(read);
  const bytes = read(ACTIVE_RELEASE.path);
  const siteLock = verifyRecord(ACTIVE_RELEASE.path, bytes, historicalLock);
  return { historicalLock, catalogLock, siteLock, recordSha256: sha256(bytes) };
}
