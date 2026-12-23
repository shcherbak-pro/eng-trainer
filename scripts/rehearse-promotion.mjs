// Local only. Rebuild the promoted release independently and compare with the
// production assembly, then restore PR #30, PR #29, PR #28 and check the historical control.
import { assemblePromotion, restorePriorSite } from './transition-assets.mjs';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { copyFile, mkdir } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { build } from 'vite';
import { REHEARSAL_WORK_DIR, removeGeneratedDir } from './generated-dirs.mjs';
import { PRODUCTION_SITE_DIR } from './site-assembly.mjs';
import { checkAssembledSite, entryAssetUrls } from './site-checks.mjs';
import { BACKUP_SCREEN, EXPERIMENTAL_TOKENS, FEATURE_TOKENS, SPEECH_SCREEN, compareInventory, gateExperimentalBackup, inventory, reportGates, runProductGates } from './product-gates.mjs';
import { readPromotionLocks } from './promotion-locks.mjs';
import { sha256 } from './content-build.mjs';
import { readChallengeLocks } from './challenge-locks.mjs';
import { activeV3Files, readMaintenanceLocks } from './maintenance-locks.mjs';
import { declaredPolicy, inlineScriptHashes, pagePolicy } from './pronunciation-policy.mjs';
import { checkV3RehearsalAttribution, checkV3RehearsalCatalog, prepareV3RehearsalContent } from './rehearsal-content.mjs';
import {
  EXPERIMENTAL_PRODUCT, LEGACY_PRODUCT, STABLE_PRODUCT,
  appProducts, loadSiteConfig, productBuild, repoRoot, routeOf, routeUrl, assertPromotion, rollbackSite
} from './site-config.mjs';

const WORK = REHEARSAL_WORK_DIR;
// Svelte derives scoped class names from file paths relative to the working directory.
process.chdir(realpathSync.native(repoRoot));

const committed = loadSiteConfig();
assertPromotion(committed);
const locks = readMaintenanceLocks();
// Source validation and expected bytes are independent of both generated arrangements.
const expectedV3 = await prepareV3RehearsalContent();
const problems = [];
const report = { promoted: {}, rollback: {} };
const check = (ok, message) => {
  console.log(`${ok ? 'pass' : 'FAIL'}  ${message}`);
  if (!ok) problems.push(message);
};

function generateContent(productId) {
  const result = spawnSync(process.execPath, [join(repoRoot, 'scripts', 'generate-content.mjs'), productId], { cwd: process.cwd(), stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`Content generation failed for ${productId}`);
}

/** Builds one product for an arrangement. Only the address and the links between versions differ from a normal build. */
async function buildProduct(site, productId, outDir) {
  const settings = productBuild(site, productId);
  process.env.ENG_PRODUCT = productId;
  try {
    await build({
      root: repoRoot,
      configFile: join(repoRoot, 'vite.config.ts'),
      logLevel: 'error',
      base: settings.base,
      define: settings.define,
      build: { outDir, emptyOutDir: true }
    });
  } finally {
    delete process.env.ENG_PRODUCT;
  }
}

async function buildArrangement(site, name) {
  const buildDirs = {};
  for (const productId of appProducts(site)) {
    buildDirs[productId] = `${WORK}/${name}/build/${productId}`;
    await buildProduct(site, productId, buildDirs[productId]);
  }
  return buildDirs;
}

const codeOf = (dir, files) => files.filter((file) => /\.(?:html|js|css)$/.test(file.path)).map((file) => ({ path: file.path, text: readFileSync(join(dir, file.path), 'utf8') }));
const containing = (code, token) => code.filter((file) => file.text.includes(token)).map((file) => file.path);

for (const required of [PRODUCTION_SITE_DIR, committed.products[STABLE_PRODUCT].outDir, committed.products[LEGACY_PRODUCT].outDir, committed.products[EXPERIMENTAL_PRODUCT].outDir]) {
  if (!existsSync(join(repoRoot, required, 'index.html'))) {
    console.error(`Missing ${required}/index.html. Run first: npm run prototype:model && npm run build:site`);
    process.exit(1);
  }
}

await removeGeneratedDir(repoRoot, WORK, ['work']);
await mkdir(join(repoRoot, WORK), { recursive: true });
for (const productId of appProducts(committed)) generateContent(productId);

// ---------------------------------------------------------------- promotion
console.log('\nPromotion: experimental-v3 at the site root, stable-v2 at v2/, legacy-v1 unchanged at v1/');
const promoted = committed;
const promotedBuilds = await buildArrangement(promoted, 'promotion');
const promotedSite = `${WORK}/promotion/site`;
await assemblePromotion({ site: promoted, target: promotedSite, buildDirs: promotedBuilds });

const structure = await checkAssembledSite({ site: promoted, routes: promoted.routes, siteDir: promotedSite });
check(structure.problems.length === 0, `promoted site: every product has its entry page, assets, fonts and content under its own base path${structure.problems.length ? `: ${structure.problems.join('; ')}` : ''}`);

const siteBase = promoted.base;
const v1Url = routeUrl(promoted, routeOf(promoted, LEGACY_PRODUCT));
const promotedFiles = await inventory(join(repoRoot, promotedSite));
const normal = await inventory(join(repoRoot, PRODUCTION_SITE_DIR));
const differences = compareInventory(promotedFiles, normal);
check(!differences.length, 'promotion reproduces the complete normal assembly ' + differences.join('; '));
const promotedGates = await runProductGates({
  site: promoted, siteDir: promotedSite, experimentalDir: promotedBuilds[EXPERIMENTAL_PRODUCT], locks
});
check(reportGates(promotedGates), 'recompiled promotion passes all gates and the full promoted inventory');
report.promoted.files = promotedFiles;
const under = (path) => promotedFiles.filter((file) => file.path.startsWith(path)).map((file) => ({ ...file, path: file.path.slice(path.length) }));
const releasedCatalog = [
  { path: 'data/manifest.json', bytes: locks.catalogLock.manifestBytes, sha256: locks.catalogLock.manifestSha256 },
  ...locks.catalogLock.packs.map((pack) => ({ path: `data/${pack.url}`, bytes: pack.bytes, sha256: pack.sha256 }))
];

// Archived stable product at v2/: same product, same database, same content; only its address changed.
{
  const dir = join(repoRoot, promotedSite, 'v2');
  const files = under('v2/');
  const code = codeOf(dir, files);
  const scripts = files.filter((file) => file.path.endsWith('.js'));
  const stylesheets = files.filter((file) => file.path.endsWith('.css'));
  check(containing(code, 'eng-trainer-v2').length > 0 && containing(code, 'eng-trainer-v3').length === 0, 'stable-v2 at v2/: still uses the database eng-trainer-v2 and never names eng-trainer-v3');
  check(scripts.length === 1 && stylesheets.length === 1, `stable-v2 at v2/: one script and one stylesheet, no lazy chunk (${scripts.length} script, ${stylesheets.length} stylesheet)`);
  const tokens = [...FEATURE_TOKENS, ...EXPERIMENTAL_TOKENS].filter((token) => containing(code, token).length);
  check(tokens.length === 0, `stable-v2 at v2/: no speech, model, Worker or experimental-product token${tokens.length ? ` (found ${tokens.join(', ')})` : ''}`);
  check(compareInventory(files.filter((file) => file.path.startsWith('data/')), releasedCatalog).length === 0, 'stable-v2 at v2/: the released manifest and all 14 packs');
  check(containing(code, `"${v1Url}"`).length > 0 && containing(code, `${siteBase}v2/v1/`).length === 0, `stable-v2 at v2/: links to v1 at the site base (${v1Url}), not below its own path`);
  check(containing(code, `${siteBase}v2/#index`).length > 0, `stable-v2 at v2/: the brand link is ${siteBase}v2/#index`);
  check(containing(code, `${siteBase}v2/data/`).length > 0, `stable-v2 at v2/: content is loaded from ${siteBase}v2/data/`);
  // Only the files with compiled-in addresses differ from the released ones.
  const released = locks.siteLock.files.filter((file) => !file.path.startsWith('v1/'));
  const changed = compareInventory(files, released).map((problem) => problem.split(' (')[0]);
  const expectedChanges = new Set(['index.html', ...scripts.map((file) => file.path), ...stylesheets.map((file) => file.path)]);
  const beyond = changed.filter((problem) => {
    const path = problem.replace(/^(?:changed|extra|missing) file: /, '');
    return !(expectedChanges.has(path) || (problem.startsWith('missing file: assets/index-') && /\.(?:js|css)$/.test(path)));
  });
  check(beyond.length === 0, `stable-v2 at v2/: fonts, licences, icon and content are byte-identical to the release; only the entry page, script and stylesheet carry the new address${beyond.length ? ` (unexpected: ${beyond.join('; ')})` : ''}`);
  report.promoted[STABLE_PRODUCT] = { path: 'v2/', script: scripts[0]?.path, stylesheet: stylesheets[0]?.path, files: files.length };
}

// Experimental product at the site root: same product and database as under v3/.
{
  const dir = join(repoRoot, promotedSite);
  const files = await inventory(join(repoRoot, promotedBuilds[EXPERIMENTAL_PRODUCT]));
  const normalBuild = await inventory(join(repoRoot, committed.products[EXPERIMENTAL_PRODUCT].outDir));
  check(!compareInventory(files, normalBuild).length, 'v3 build reproduced independently');
  const code = codeOf(dir, files);
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  const entryScripts = entryAssetUrls(html).filter((url) => url.endsWith('.js')).map((url) => url.slice(siteBase.length));
  const lazy = code.filter((file) => file.path.endsWith('.js') && !entryScripts.includes(file.path));
  // The other products' storage is reached for a backup and for a confirmed recovery (ENG-V3-R1A,
  // ENG-V3-R1A-RC1): in the Backup screen's lazily loaded file and in the recovery writer that it
  // loads, and nowhere else. A route change moves no data and changes no database name.
  const backupFiles = lazy.filter((file) => file.text.includes(BACKUP_SCREEN));
  const storageProblems = gateExperimentalBackup({ site: promoted, experimentalDir: dir, experimentalFiles: files });
  check(containing(code, 'eng-trainer-v3').length > 0 && storageProblems.length === 0,
    `experimental-v3 at the root: backup, recovery and layout storage satisfy the same isolation gate as the preview${storageProblems.length ? ' (' + storageProblems.join('; ') + ')' : ''}`);
  check(html.includes(`<meta name="eng-trainer-product" content="${EXPERIMENTAL_PRODUCT}">`), 'experimental-v3 at the root: the entry page still names its product');
  check(lazy.filter((file) => file.text.includes(SPEECH_SCREEN)).length === 1, 'experimental-v3 at the root: the Pronunciation screen is still a lazily loaded file');
  check(backupFiles.length === 1 && containing(backupFiles, 'eng-trainer-v2').length === 1, 'experimental-v3 at the root: the Backup screen is still a lazily loaded file, and still reads the stable database by its name');
  const contentProblems = checkV3RehearsalCatalog(files, expectedV3, 'data-v3');
  check(contentProblems.length === 0, `experimental-v3 at the root: exact manifest and all ${expectedV3.catalog.length - 1} packs from the independently validated v3 sources${contentProblems.length ? ` (${contentProblems.join('; ')})` : ''}`);
  const attributionProblems = await checkV3RehearsalAttribution({ dir, files, base: siteBase, expected: expectedV3 });
  check(attributionProblems.length === 0, `experimental-v3 at the root: both content attribution links follow its base; content and model/runtime notices match their sources${attributionProblems.length ? ` (${attributionProblems.join('; ')})` : ''}`);
  check(containing(code, `"${v1Url}"`).length > 0, `experimental-v3 at the root: links to v1 at ${v1Url}`);
  check(containing(code, siteBase + '#index').length > 0 && !containing(code, siteBase + 'v3/').length &&
    containing(code, siteBase + 'data-v3/').length > 0, 'v3 uses the root and its distinct catalog, without links back to the compatibility entry');
  const stableLink = `href:"${siteBase}v2/"`;
  check(lazy.some((file) => file.text.includes(stableLink)), `experimental-v3 at the root: its link to the stable version follows the route list (${siteBase}v2/)`);
  const entryCode = code.filter((file) => entryScripts.includes(file.path));
  const tokens = FEATURE_TOKENS.filter((token) => containing(entryCode, token).length);
  check(entryCode.length > 0 && tokens.length === 0, `experimental-v3 at the root: its entry script holds no speech, model or Worker code${tokens.length ? ` (found ${tokens.join(', ')})` : ''}`);
  check(declaredPolicy(html) === pagePolicy(inlineScriptHashes(html)), 'experimental-v3 at the root: the page still declares the committed Content-Security-Policy');
  // At the site root a service worker would also control v1/ and v2/.
  check(containing(code, 'serviceWorker').length === 0, 'experimental-v3 at the root: nothing names a service worker');
  report.promoted[EXPERIMENTAL_PRODUCT] = { path: '', script: entryScripts[0], lazy: lazy.map((file) => file.path), files: files.length };
}

// Frozen v1: byte-identical to the release.
{
  const released = locks.siteLock.files.filter((file) => file.path.startsWith('v1/'));
  const found = promotedFiles.filter((file) => file.path.startsWith('v1/'));
  const differences = compareInventory(found, released, join(repoRoot, promotedSite));
  check(differences.length === 0, `legacy-v1 at v1/: all ${released.length} files byte-identical to the release${differences.length ? ` (${differences.join('; ')})` : ''}`);
  report.promoted[LEGACY_PRODUCT] = { path: 'v1/', files: found.length };
}
report.promoted.siteFiles = promotedFiles.length;

// Restore the immediate predecessor from its verified asset graph. The
// displaced root HTML is a test fixture only, never an extra public entry.
{
  await restoreRootRelease('pr30', readChallengeLocks());
  await restoreRootRelease('pr29', readPromotionLocks());
}

async function restoreRootRelease(folder, prior) {
  const siteDir = WORK + '/' + folder + '/site';
  const experimentalDir = WORK + '/' + folder + '/build/experimental-v3';
  const activePaths = new Set(activeV3Files(prior.promotion).map(row => row.path));
  for (const row of prior.promotion.files) {
    const bytes = row.path === 'index.html'
      ? gunzipSync(readFileSync(join(repoRoot, 'scripts/fixtures', folder, 'index.html.gz')), { maxOutputLength: row.bytes })
      : readFileSync(join(repoRoot, promotedSite, row.path));
    if (bytes.length !== row.bytes || sha256(bytes) !== row.sha256) throw new Error('Invalid ' + folder + ' input: ' + row.path);
    const active = activePaths.has(row.path);
    for (const dir of active ? [siteDir, experimentalDir] : [siteDir]) {
      const target = join(repoRoot, dir, row.path);
      await mkdir(dirname(target), { recursive: true });
      writeFileSync(target, bytes, { flag: 'wx' });
    }
  }
  const files = await inventory(join(repoRoot, siteDir));
  const delta = compareInventory(files, prior.promotion.files);
  check(!delta.length, folder + ' rollback: all ' + files.length + ' files match by path, size and SHA-256 ' + delta.join('; '));
  const structure = await checkAssembledSite({ site: committed, routes: committed.routes, siteDir });
  check(!structure.problems.length, folder + ' routes, entries and assets ' + structure.problems.join('; '));
  const gates = await runProductGates({ site: committed, siteDir, experimentalDir, locks: prior });
  check(reportGates(gates), folder + ' rollback passes all gates');
  report[folder] = { files, gates: gates.map(gate => ({ id: gate.id, ok: !gate.problems.length })) };
}


// Rollback uses the verified repaired release itself. Recompiling with the
// newly promoted sources would silently change its UI, paths and model policy.
const rollbackSiteDir = `${WORK}/rollback/site`;
const rollbackBuild = `${WORK}/rollback/build/${EXPERIMENTAL_PRODUCT}`;
await restorePriorSite(promotedSite, rollbackSiteDir, rollbackBuild);
const previous = rollbackSite(committed);
const oldChecks = await checkAssembledSite({ site: previous, routes: previous.routes, siteDir: rollbackSiteDir });
check(!oldChecks.problems.length, 'rollback routes, content, assets and identities ' + oldChecks.problems.join('; '));
const gates = await runProductGates({
  site: previous, siteDir: rollbackSiteDir, experimentalDir: rollbackBuild,
  locks: { siteLock: locks.siteLock, catalogLock: locks.catalogLock }
});
check(reportGates(gates), 'rollback passes all original product gates');
{
  const rebuilt = await inventory(join(repoRoot, rollbackBuild));
  const contentProblems = checkV3RehearsalCatalog(rebuilt, expectedV3);
  check(!contentProblems.length, 'rollback retains the corrected v3 catalog ' + contentProblems.join('; '));
  const attribution = await checkV3RehearsalAttribution({
    dir: join(repoRoot, rollbackBuild), files: rebuilt, base: productBuild(previous, EXPERIMENTAL_PRODUCT).base, expected: expectedV3
  });
  check(!attribution.length, 'rollback retains content and model notices ' + attribution.join('; '));
  const site = await inventory(join(repoRoot, rollbackSiteDir));
  const differences = compareInventory(site, locks.rollback);
  check(!differences.length, 'rollback: all 83 repaired PR #28 files match by path, size and SHA-256 ' + differences.join('; '));
  report.rollback = { siteFiles: site.length, files: site, experimentalFiles: rebuilt.length, gates: gates.map(gate => ({ id: gate.id, ok: !gate.problems.length })) };
}

// Restore the two displaced files from the authenticated historical artifact.
// The other 31 come from this rebuild. Never execute or publish the old bundle.
{
  const target = join(repoRoot, WORK, 'historical/site');
  const { changed, removed } = locks.siteLock.delta;
  for (const { path, bytes } of locks.historicalLock.files) {
    const destination = join(target, path);
    await mkdir(dirname(destination), { recursive: true });
    if (changed.includes(path) || removed.includes(path)) {
      const compressed = readFileSync(join(repoRoot, 'scripts/fixtures/eng-v2-03', basename(path) + '.gz'));
      writeFileSync(destination, gunzipSync(compressed, { maxOutputLength: bytes }));
    } else {
      await copyFile(join(repoRoot, rollbackSiteDir, path), destination);
    }
  }
  const files = await inventory(target);
  const differences = compareInventory(files, locks.historicalLock.files);
  check(differences.length === 0, `historical rollback: all ${files.length} ENG-V2-03 files match by path, size and SHA-256 ${differences.join('; ')}`);
  report.historical = { siteFiles: files.length, files };
}

report.ok = problems.length === 0;
report.expectedV3 = expectedV3;
report.problems = problems;
writeFileSync(join(repoRoot, WORK, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);

if (problems.length) {
  console.error(`\nPromotion rehearsal failed: ${problems.length} check(s).`);
  process.exit(1);
}
console.log('\nPromotion and rollback rehearsal passed. Nothing was published and site.config.json is unchanged.');
