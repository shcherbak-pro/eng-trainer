// Read-only check that the ENG-V3-03C-01 worktree is as its reviewer recorded it:
// every file of the reviewer's final inventory (prototype, report, handoff, evidence, model)
// still has the recorded digest, and the reviewer's own files are still there.
//   node verify-preservation.mjs <label>
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { root, evidence, sha256, jsonNew } from './paths.mjs';

const label = process.argv[2] ?? 'check';
const old = resolve(root, '../eng-v3-03c-01');
const inventoryFile = resolve(old, 'docs/evidence/eng-v3-03c-01/opus-review/reviewed-inventory-final.json');
const inventoryBytes = readFileSync(inventoryFile), inventory = JSON.parse(inventoryBytes);
const files = inventory.rows;
if (!Array.isArray(files) || files.length !== inventory.files || !files.every(file => file.path && /^[0-9a-f]{64}$/.test(file.sha256))) throw new Error('The reviewed inventory does not have the expected form.');
const result = { label, at: new Date().toISOString(), inventory: { file: 'docs/evidence/eng-v3-03c-01/opus-review/reviewed-inventory-final.json', sha256: sha256(inventoryBytes), files: files.length }, identical: 0, missing: [], changed: [] };
for (const file of files) {
  const path = resolve(old, file.path);
  if (!existsSync(path)) { result.missing.push(file.path); continue; }
  if (sha256(readFileSync(path)) === file.sha256) result.identical++; else result.changed.push(file.path);
}
// The reviewer's files and report, which the inventory does not list.
const walk = dir => readdirSync(dir).flatMap(name => { const path = resolve(dir, name); return statSync(path).isDirectory() ? walk(path) : [path]; });
result.reviewFiles = [...walk(resolve(old, 'docs/evidence/eng-v3-03c-01/opus-review')), resolve(old, 'docs/reviews/ENG-V3-03C-01-OPUS.md')].map(path => ({ path: relative(old, path).replaceAll('\\', '/'), sha256: sha256(readFileSync(path)) }));
const git = (...args) => execFileSync('git', ['-c', `safe.directory=${old.replaceAll('\\', '/')}`, '-C', old, ...args], { encoding: 'utf8' }).trim();
result.git = { head: git('rev-parse', 'HEAD'), branch: git('rev-parse', '--abbrev-ref', 'HEAD'), status: git('status', '--short').split('\n').filter(Boolean), staged: git('diff', '--cached', '--name-only').split('\n').filter(Boolean) };
result.pass = !result.missing.length && !result.changed.length;
jsonNew(resolve(evidence, `preservation/eng-v3-03c-01-${label}.json`), result);
console.log(JSON.stringify({ ...result, reviewFiles: result.reviewFiles.length }, null, 1));
if (!result.pass) process.exitCode = 1;
