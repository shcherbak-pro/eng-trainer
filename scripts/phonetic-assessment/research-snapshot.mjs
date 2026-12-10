import { mkdirSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import { root, evidence, jsonNew, sha256 } from './paths.mjs';
const dir = resolve(evidence, 'sources');
mkdirSync(dir, { recursive: true });
const repos = ['facebook/wav2vec2-lv-60-espeak-cv-ft','duyentq/sonari-wav2vec2-phoneme-int8','oosawy/wav2vec2-base-timit-phoneme','OpenPronounce/wav2vec2-base-phones-en','mostafaashahin/wav2vec2-base-timit-phoneme-arpa-39-v2','vitouphy/wav2vec2-xls-r-300m-timit-phoneme'];
const receipts = [];
async function get(url, name) {
  const r = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  const bytes = new Uint8Array(await r.arrayBuffer());
  writeFileSync(resolve(dir, name), bytes, { flag: 'wx' });
  receipts.push({ url, name, status: r.status, bytes: bytes.length, sha256: sha256(bytes) });
  return r.ok ? Buffer.from(bytes).toString() : null;
}
for (const repo of repos) {
  const id = repo.replace('/', '--');
  const metadata = JSON.parse(await get(`https://huggingface.co/api/models/${repo}?blobs=true`, `${id}.json`));
  for (const file of ['README.md','config.json','vocab.json','preprocessor_config.json']) {
    if (metadata.siblings?.some(f => f.rfilename === file)) await get(`https://huggingface.co/${repo}/raw/${metadata.sha}/${file}`, `${id}--${file}`);
  }
}
for (const [path, name] of [['pulls/16','pr16.json'], ['actions/runs/47690772393','deployment-workflow.json'], ['deployments/8331291241/statuses','deployment-statuses.json']]) await get(`https://api.github.com/repos/shcherbak-pro/eng-trainer/${path}`, name);
await get('https://www.openslr.org/101/', 'openslr101.html');
await get('https://creativecommons.org/licenses/by/4.0/legalcode.txt', 'cc-by-4.0.txt');
await get('https://raw.githubusercontent.com/jimbozhang/speechocean762/613968e3b0b789fc33936fb5eba1973176ba7d11/README.md', 'speechocean762-README.md');
jsonNew(resolve(dir, 'receipts.json'), receipts);
jsonNew(resolve(evidence, 'environment.json'), { node: process.version, os: os.type(), release: os.release(), arch: os.arch(), ramBytes: os.totalmem(), freeRamBytes: os.freemem(), cpu: os.cpus()[0].model, logicalProcessors: os.cpus().length, head: execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(), worktrees: execFileSync('git',['worktree','list','--porcelain'],{cwd:root,encoding:'utf8'}), date: new Date().toISOString() });
const main = resolve(root, '../..');
function inventory(path) {
  return readdirSync(path, { withFileTypes:true }).flatMap(e => e.isDirectory() ? inventory(resolve(path,e.name)) : [{ path:relative(main, resolve(path,e.name)).replaceAll('\\','/'), bytes:statSync(resolve(path,e.name)).size, sha256:sha256(readFileSync(resolve(path,e.name))) }]);
}
jsonNew(resolve(evidence, 'existing-release-evidence.json'), inventory(resolve(main, 'docs/releases')));
const lock = JSON.parse(readFileSync(resolve(root,'scripts/locks/released-site.files.json')));
const files = Array.isArray(lock) ? lock : lock.files;
const live = [];
for (const f of files) {
  const r = await fetch(`https://shcherbak-pro.github.io/eng-trainer/${f.path}`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  live.push({path:f.path,status:r.status,bytes:bytes.length,sha256:sha256(bytes),expected:f.sha256,match:r.ok && sha256(bytes) === f.sha256});
}
jsonNew(resolve(evidence,'live-stable-files.json'),live);
console.log(`Live stable: ${live.filter(x=>x.match).length}/${live.length} match`);
