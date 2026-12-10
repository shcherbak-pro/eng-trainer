// Exact inventory of the unstaged review candidate; no staging or source mutation.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
process.chdir(root);
const manifestPath = 'docs/research/phonetic-assessment/candidate-inventory.json';
const envelopePath = '.local/research-closure/candidate-envelope.json';
const base = JSON.parse(fs.readFileSync('docs/research/phonetic-assessment/source-inventory.json')).base;
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const git = (...args) => execFileSync('git', [
  '-c', `safe.directory=${root.replaceAll('\\', '/')}`, ...args,
], { encoding: 'utf8' }).trim();
if (git('diff', '--cached', '--name-only')) throw Error('Candidate must remain unstaged.');
if (git('rev-parse', 'HEAD') !== base) throw Error('Review base changed.');

const paths = [...new Set([
  ...git('diff', '--name-only', base).split(/\r?\n/),
  ...git('ls-files', '--others', '--exclude-standard').split(/\r?\n/),
])].filter(p => p && p !== manifestPath).sort();
const files = paths.map(p => {
  const bytes = fs.readFileSync(p);
  return { path: p, bytes: bytes.length, sha256: hash(bytes) };
});
const snapshot = {
  base,
  branch: git('branch', '--show-current'),
  scope: 'Every modified or untracked, non-ignored candidate file except this inventory itself. No staged changes.',
  self: { path: manifestPath, integrity: 'Bound separately by .local/research-closure/candidate-envelope.json to avoid circular self-hashing.' },
  files,
};

if (process.argv[2] === '--check') {
  const bytes = fs.readFileSync(manifestPath);
  const stored = JSON.parse(bytes);
  if (JSON.stringify(stored) !== JSON.stringify(snapshot)) throw Error('Candidate paths or bytes differ from review inventory.');
  const envelope = JSON.parse(fs.readFileSync(envelopePath));
  if (envelope.inventory.sha256 !== hash(bytes) || envelope.inventory.bytes !== bytes.length) throw Error('Inventory envelope mismatch.');
  if (envelope.candidateFiles !== files.length + 1) throw Error('Envelope file count mismatch.');
  console.log(`Exact candidate verified: ${files.length + 1} files, including inventory; index empty.`);
} else {
  if (process.argv.length !== 2) throw Error('Usage: node scripts/research-archive/inventory-candidate.mjs [--check]');
  if (fs.existsSync(manifestPath) || fs.existsSync(envelopePath)) throw Error('Review snapshot exists; preserve it. Use --check.');
  const bytes = Buffer.from(JSON.stringify(snapshot, null, 2) + '\n');
  fs.writeFileSync(manifestPath, bytes, { flag: 'wx' });
  fs.mkdirSync(path.dirname(envelopePath), { recursive: true });
  fs.writeFileSync(envelopePath, JSON.stringify({
    capturedAt: new Date().toISOString(),
    inventory: { path: manifestPath, bytes: bytes.length, sha256: hash(bytes) },
    candidateFiles: files.length + 1,
    candidateBytes: files.reduce((sum, f) => sum + f.bytes, bytes.length),
  }, null, 2) + '\n', { flag: 'wx' });
  console.log(`Review inventory created for ${files.length + 1} candidate files, including itself.`);
}
