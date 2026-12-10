// Put the pinned model files of both arms in place and verify every byte.
//   node setup-models.mjs          arm A is copied from the ENG-V3-03C-01 worktree when it is there
//   node setup-models.mjs --pin    also write digests that the lock does not hold yet (first retrieval only)
// A digest in the lock is never replaced: a file that does not match it stops the script.
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, statfsSync } from 'node:fs';
import { resolve } from 'node:path';
import { here, root, local, evidence, sha256, readJson, jsonPut } from './paths.mjs';

const lockFile = resolve(here, 'model-lock.json');
const lock = readJson(lockFile);
const pin = process.argv.includes('--pin');
const disk = statfsSync(root);
if (disk.bavail * disk.bsize < 2_000_000_000) throw new Error('Less than 2 GB free.');

const modelDir = arm => resolve(local, 'models', lock[arm].id);
const record = { at: new Date().toISOString(), files: [], fetchedBytes: 0 };

async function place(arm, entry, target) {
  const file = resolve(target, entry.name);
  mkdirSync(target, { recursive: true });
  let source = 'present';
  if (!existsSync(file)) {
    const reuse = lock[arm].reuseFrom && resolve(root, lock[arm].reuseFrom, entry.name);
    if (reuse && existsSync(reuse)) { copyFileSync(reuse, file); source = 'copied from the ENG-V3-03C-01 worktree'; }
    else {
      const response = await fetch(entry.url, { signal: AbortSignal.timeout(900_000) });
      if (!response.ok) throw new Error(`${entry.name}: HTTP ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      writeFileSync(file, bytes, { flag: 'wx' });
      record.fetchedBytes += bytes.length; source = 'downloaded';
    }
  }
  const bytes = readFileSync(file), digest = sha256(bytes);
  if (bytes.length !== entry.bytes) throw new Error(`${entry.name}: ${bytes.length} bytes, the lock says ${entry.bytes}.`);
  if (entry.sha256 === null && pin) entry.sha256 = digest;
  if (entry.sha256 !== digest) throw new Error(`${entry.name}: digest ${digest} is not the pinned ${entry.sha256}.`);
  record.files.push({ arm, name: entry.name, bytes: bytes.length, sha256: digest, source });
}

for (const arm of ['A', 'B']) {
  for (const entry of lock[arm].files) await place(arm, entry, modelDir(arm));
  for (const entry of [...(lock[arm].reference ?? []), ...(lock[arm].frontendReference ?? [])]) await place(arm, entry, resolve(modelDir(arm), 'reference'));
}
if (pin) writeFileSync(lockFile, JSON.stringify(lock, null, 2) + '\n');
jsonPut(resolve(evidence, `sources/model-setup-${Date.now()}.json`), record);
console.log(JSON.stringify(record, null, 1));
