// ENG-V3-RELEASE-01 keeps the complete Challenges release except its entry page.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readChallengeLocks } from './challenge-locks.mjs';
import { jsonText, sha256 } from './content-build.mjs';
import { validateFiles } from './release-locks.mjs';
import { repoRoot } from './site-config.mjs';

export const MAINTENANCE = Object.freeze({
  path: 'scripts/locks/releases/eng-v3-release-01.files.json',
  count: 163,
  filesSha256: 'dc0207c5ad749b344cfa8b579effc50753cf2210aad52255941d5c93748595ec'
});

// The full site also includes assets used only by older, still-open pages.
// Exclude only these exact displaced scripts from the standalone build comparison.
const pr29 = ['assets/index-Cwoh-vU5.js', 'assets/PronunciationPage-Dktypxq_.js',
  'assets/BackupPage-LoP9OZiH.js', 'assets/recoveryWriter-KAW8_HGD.js'];
const pr30 = ['assets/index-DAMV10Xm.js', 'assets/PronunciationPage-BM-9I_Vz.js',
  'assets/BackupPage-Bxmt4nT1.js', 'assets/recoveryWriter-CIZqxZG5.js',
  'assets/ChallengesPage-DpC98z5O.js', 'assets/selfListening-DlHW6D9b.js'];

export function activeV3Files(promotion) {
  const maintenance = promotion.release === 'ENG-V3-RELEASE-01';
  const challenges = promotion.release === 'ENG-V3-CHALLENGES-01';
  return promotion.files.filter(({ path }) =>
    !/^(v[123]|models|data)\//.test(path) && path !== 'assets/index-rlszSye5.js' &&
    !((challenges || maintenance) && pr29.includes(path)) &&
    !(maintenance && pr30.includes(path)));
}

export function readMaintenanceLocks(read = path => readFileSync(join(repoRoot, path))) {
  assert.equal(MAINTENANCE.path, 'scripts/locks/releases/' + 'eng-v3-release-01.files.json', 'Wrong maintenance selection');
  const prior = readChallengeLocks(read);
  const bytes = read(MAINTENANCE.path);
  const next = JSON.parse(bytes);
  assert.deepEqual(Object.keys(next), Object.keys(prior.promotion));
  assert.equal(next.release, 'ENG-V3-RELEASE-01');
  assert.equal(next.previousCommit, '2abc7d7b1352bd66d94dde14417d2a8b2bafec2f');
  assert.equal(prior.promotionSha256, '9fe3a49ec12436f1fd615ee0e8a711bd17efd81bdcdef6a2ba373ebf680e31df');
  assert.equal(next.previousRecordSha256, prior.promotionSha256);
  assert.equal(next.previousFilesSha256, prior.promotion.filesSha256);
  assert.match(next.sourceTree, /^[0-9a-f]{40}$/);
  validateFiles(next.files, MAINTENANCE.count);
  assert(bytes.equals(Buffer.from(jsonText(next))));
  assert.equal(sha256(JSON.stringify(next.files)), MAINTENANCE.filesSha256);
  assert.equal(next.filesSha256, MAINTENANCE.filesSha256);
  const byPath = new Map(next.files.map(row => [row.path, row]));
  for (const file of prior.promotion.files) {
    if (file.path !== 'index.html') assert.deepEqual(byPath.get(file.path), file);
  }
  assert.equal(sha256(JSON.stringify(activeV3Files(next))), '785d96ff0614c85a9db64046638544862a17c87edfce03c9a4d51edd40cf53fb');
  return { ...prior, promotion: next, promotionSha256: sha256(bytes) };
}
