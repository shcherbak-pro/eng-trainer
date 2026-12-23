// Restore only verified historical bytes. File names come from the pinned Linux
// inventory. Read and verify before writing, including on the rollback leg.
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { readChallengeLocks } from './challenge-locks.mjs';
import { sha256 } from './content-build.mjs';
import { assertGeneratedDir } from './generated-dirs.mjs';
import { readPriorLocks, readPromotionLocks } from './promotion-locks.mjs';
import { assemblePublishedSite } from './site-assembly.mjs';
import { assertPromotion, repoRoot } from './site-config.mjs';

function priorBytes(dir, file) {
  const { path, bytes, sha256: expected } = file;
  const fixture = join(repoRoot, 'scripts/fixtures/pr28', path + '.gz');
  const relocated = path.startsWith('v3/') ? path.slice(3).replace(/^data\//, 'data-v3/')
    : path.startsWith('v1/') ? path : 'v2/' + path;
  const content = existsSync(fixture)
    ? gunzipSync(readFileSync(fixture), { maxOutputLength: bytes })
    : readFileSync(join(dir, relocated));
  if (content.length !== bytes || sha256(content) !== expected) throw new Error('Invalid rollback input: ' + path);
  return content;
}

async function put(dir, path, bytes) {
  const destination = join(dir, path);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, bytes, { flag: 'wx' });
}

export async function assemblePromotion({ site, target, buildDirs }) {
  assertPromotion(site);
  const { rollback } = readPriorLocks();
  const result = await assemblePublishedSite({ site, target, buildDirs });
  const { path: dir } = assertGeneratedDir(repoRoot, target, ['site', 'work']);
  for (const file of rollback) {
    const path = file.path;
    if (path === 'index.html' || path === 'v3/index.html') continue;
    if (existsSync(join(dir, path))) {
      // Shared fonts, styles, icons, notices and frozen v1 must already agree.
      if (sha256(readFileSync(join(dir, path))) !== file.sha256) throw new Error('Conflicting asset: ' + path);
    } else {
      await put(dir, path, priorBytes(dir, file));
    }
  }
  // The approved root v3 entry can still be open. Keep its entire asset
  // graph addressable, including the two lazy screens and recovery writer.
  // Reuse the verified older graph before restoring displaced PR #30 scripts.
  for (const [folder, locks] of [['pr29', readPromotionLocks()], ['pr30', readChallengeLocks()]]) {
    await retainAssets(dir, folder, locks.promotion.files);
  }
  for (const name of ['index.html', 'continue.js']) {
    await put(dir, 'v3/' + name, readFileSync(join(repoRoot, 'scripts/compatibility', name)));
  }
  return result;
}

async function retainAssets(dir, folder, files) {
  for (const file of files.filter(row => row.path.startsWith('assets/'))) {
    const existing = join(dir, file.path);
    const data = existsSync(existing) ? readFileSync(existing)
      : gunzipSync(readFileSync(join(repoRoot, 'scripts/fixtures', folder, file.path + '.gz')), { maxOutputLength: file.bytes });
    if (data.length !== file.bytes || sha256(data) !== file.sha256) throw new Error('Changed ' + folder + ' asset: ' + file.path);
    if (!existsSync(existing)) await put(dir, file.path, data);
  }
}

// The caller has just emptied a validated rehearsal or negative-control area.
// The separate build copy is for all nine original gates, without model assets.
export async function restorePriorSite(current, target, build) {
  const { rollback } = readPriorLocks();
  const { path: dir } = assertGeneratedDir(repoRoot, current, ['site', 'work']);
  const site = assertGeneratedDir(repoRoot, target, ['work']).path;
  const v3 = assertGeneratedDir(repoRoot, build, ['work']).path;
  for (const file of rollback) {
    const bytes = priorBytes(dir, file);
    await put(site, file.path, bytes);
    if (file.path.startsWith('v3/') && !file.path.startsWith('v3/models/')) await put(v3, file.path.slice(3), bytes);
  }
}
