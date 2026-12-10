// Explicit local installation only. No application entry point imports this directory.
import { mkdirSync, statfsSync, existsSync, readFileSync, writeFileSync, renameSync, createWriteStream } from 'node:fs';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { local, modelDir, evidence, lock, sha256, jsonNew } from './paths.mjs';
mkdirSync(modelDir, { recursive: true });
const disk = statfsSync(local);
const freeBytes = disk.bavail * disk.bsize;
if (freeBytes < 3_000_000_000) throw new Error('Need 3 GB free for model, runtime and evidence.');
console.log(JSON.stringify({ freeBytes, modelBytes: lock.files[0].bytes }));
const receipts = [];
for (const f of lock.files) {
  const path = resolve(modelDir, f.name);
  const started = performance.now();
  let downloaded = false;
  if (!existsSync(path)) {
    const response = await fetch(f.url, { signal: AbortSignal.timeout(600_000) });
    if (!response.ok) throw new Error(`Download failed: ${response.status}`);
    await pipeline(Readable.fromWeb(response.body), createWriteStream(path + '.partial', { flags: 'wx' }));
    const b = readFileSync(path + '.partial');
    if (b.length !== f.bytes || sha256(b) !== f.sha256) throw new Error(`Integrity failure: ${f.name}; partial retained for inspection.`);
    renameSync(path + '.partial', path);
    downloaded = true;
  }
  const bytes = readFileSync(path);
  if (bytes.length !== f.bytes || sha256(bytes) !== f.sha256) throw new Error(`Integrity failure: ${f.name}`);
  receipts.push({ ...f, downloaded, elapsedMs: performance.now() - started });
  console.log(`${f.name}: size and SHA-256 verified`);
}
for (const name of ['LICENSE', 'README.md']) {
  const path = resolve(modelDir, name);
  if (!existsSync(path)) {
    const response = await fetch(`https://huggingface.co/${lock.exporter}/raw/${lock.licenceRevision}/${name}`);
    if (!response.ok) throw new Error(`Missing licence/provenance: ${response.status}`);
    writeFileSync(path, await response.text(), { flag: 'wx' });
  }
}
jsonNew(resolve(evidence, `installation-${Date.now()}.json`), { freeBytesBefore: freeBytes, receipts });
