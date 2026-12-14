import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { MODEL_ASSETS_FOLDER, MODEL_LICENCE_NAME, MODEL_LICENCE_SOURCE, declaredModelAssets, modelAssetsDir, readModelAssets, writeModelAssets } from './model-assets.mjs';
import { REPORT_ADDRESS, gateReleasedSite } from './product-gates.mjs';
import { PINNED_LIST_FILE, localModelDir, readPinned, sha256 } from './prototype/model-files.mjs';
import { PRODUCTION_SITE_DIR, TEST_SITE_DIR, assemblePublishedSite, assembleRoutes, listFiles } from './site-assembly.mjs';
import { EXPERIMENTAL_PRODUCT, LEGACY_PRODUCT, RESERVED_ROUTE_SEGMENTS, STABLE_PRODUCT, loadSiteConfig, publishedRoutes, repoRoot, routeOf, routeUrl, validateSiteConfig } from './site-config.mjs';

// The published test preview (ENG-V3-PREVIEW-01): the model-assets directory of the
// experimental route, the gate that knows it exactly, the licence notices, and the one
// approved place where the application offers a download.
//
// Small synthetic files in temporary folders. No model is downloaded, and no host is contacted.

import { rollbackSite } from './site-config.mjs';

// Retain the original route and negative tests on their pre-promotion arrangement.
const site = rollbackSite(loadSiteConfig());
const COMMIT = 'b'.repeat(40);
const read = (path) => readFile(join(repoRoot, path), 'utf8');

async function write(root, files) {
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
}

/**
 * A temporary root with minimal builds of the three products, a small pinned list, its
 * model files in the local folder, and a licence notice. `extra` adds or replaces files.
 */
async function syntheticRoot(t, extra = {}) {
  const root = await mkdtemp(join(tmpdir(), 'eng-trainer-model-assets-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const files = { 'config.json': Buffer.from('{"model_type":"moonshine"}'), 'onnx/encoder.onnx': Buffer.from('encoder bytes'), 'tokenizer.json': Buffer.from('{}') };
  const runtime = Buffer.from('runtime bytes');
  const pinned = {
    version: `test-model-${COMMIT.slice(0, 12)}-ort-9.9.9`,
    model: {
      id: `test-model-${COMMIT.slice(0, 12)}`,
      name: 'Test model',
      repository: 'example-owner/example-model',
      revision: COMMIT,
      licence: 'MIT',
      files: Object.entries(files).map(([path, bytes]) => ({ path, bytes: bytes.length, sha256: sha256(bytes) }))
    },
    runtime: { package: 'onnxruntime-web', version: '9.9.9', licence: 'MIT', file: { path: 'runtime.wasm', bytes: runtime.length, sha256: sha256(runtime) } }
  };
  const local = localModelDir(pinned);
  await write(root, {
    'dist/index.html': 'stable',
    'dist/assets/app.js': 'stable script',
    'v1/dist/index.html': 'legacy',
    'dist-v3/index.html': 'experimental',
    'dist-v3/assets/app.js': 'experimental script',
    [PINNED_LIST_FILE]: JSON.stringify(pinned),
    [MODEL_LICENCE_SOURCE]: 'The licence notice of the test model.\n',
    ...Object.fromEntries(Object.entries(files).map(([path, bytes]) => [`${local}/${path}`, bytes])),
    ...extra
  });
  return { root, pinned, files, local };
}

const unpublished = () => {
  const raw = structuredClone(site);
  raw.routes.find((route) => route.product === EXPERIMENTAL_PRODUCT).publish = false;
  return validateSiteConfig(raw);
};

// ---- The declared directory -----------------------------------------------------------------

test('ENG-V3-PREVIEW-01: the experimental route is committed as published, and the stable product does not name it', () => {
  // Taking the preview down again is a change of site.config.json and of this test.
  assert.equal(routeOf(site, EXPERIMENTAL_PRODUCT).publish, true);
  assert.equal(routeUrl(site, routeOf(site, EXPERIMENTAL_PRODUCT)), '/eng-trainer/v3/');
  assert.deepEqual(publishedRoutes(site).map((route) => `${route.product}@${route.path}`), [`${STABLE_PRODUCT}@`, `${LEGACY_PRODUCT}@v1/`, `${EXPERIMENTAL_PRODUCT}@v3/`]);
  // A route cannot take the name of the folder that the assembly adds for the model.
  assert.ok(RESERVED_ROUTE_SEGMENTS.includes(MODEL_ASSETS_FOLDER));
});

test('the declared model assets are the pinned files and the licence notice, in the directory that the application asks for', async () => {
  const pinned = readPinned();
  const declared = declaredModelAssets(pinned);
  const dir = `models/${pinned.model.id}/`;
  assert.equal(modelAssetsDir(pinned), dir);
  assert.deepEqual(declared.map((file) => file.path), [...pinned.model.files.map((file) => `${dir}${file.path}`), `${dir}LICENSE.txt`]);
  for (const [index, file] of pinned.model.files.entries()) assert.deepEqual(declared[index], { path: `${dir}${file.path}`, bytes: file.bytes, sha256: file.sha256 });
  assert.equal(declared.slice(0, -1).reduce((sum, file) => sum + file.bytes, 0), 31_943_750);
  const notice = await readFile(join(repoRoot, MODEL_LICENCE_SOURCE));
  assert.deepEqual(declared.at(-1), { path: `${dir}${MODEL_LICENCE_NAME}`, bytes: notice.length, sha256: sha256(notice) });
  // No pinned path can be taken for the notice, or the other way round: pinned paths are lower-case.
  assert.ok(pinned.model.files.every((file) => file.path === file.path.toLowerCase()) && MODEL_LICENCE_NAME !== MODEL_LICENCE_NAME.toLowerCase());

  // The application asks for exactly this directory, on its own origin, below its own base path.
  const recognizer = await read('src/features/pronunciation/recognition/localMl.ts');
  assert.ok(recognizer.includes("const base = new URL('/eng-trainer/', page);"));
  assert.ok(recognizer.includes("new URL('models/' + MODEL.id + '/' + file.path, base).href"));
  assert.ok(recognizer.includes('!mayOfferDownload(page) || !PINNED_FILES.includes(file)'));
  assert.equal(MODEL_ASSETS_FOLDER, 'models');
});

test('the licence notices are committed: the model\'s names the pinned files, and the runtime\'s are the files of its release', async () => {
  const pinned = readPinned();
  assert.equal(pinned.model.licence, 'MIT');
  const model = await read(MODEL_LICENCE_SOURCE);
  assert.ok(model.includes(pinned.model.repository) && model.includes(pinned.model.revision));
  for (const file of pinned.model.files) assert.ok(model.includes(`  ${file.path}\n`), file.path);
  assert.match(model, /\nMIT License\n\nCopyright \(c\) 2025 Useful Sensors, Inc\. \(dba Moonshine AI\)\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\n/);
  assert.match(model, /The above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software\.\n/);
  assert.ok(model.endsWith('SOFTWARE.\n'));

  // The runtime's licence and third-party notices, as its release publishes them. A new
  // version of the package needs the files of that version: the pinned version is named here.
  assert.deepEqual([pinned.runtime.package, pinned.runtime.version, pinned.runtime.licence], ['onnxruntime-web', '1.31.1', 'MIT']);
  const licence = await readFile(join(repoRoot, 'src/features/pronunciation/licences/onnxruntime-LICENSE.txt'));
  assert.equal(sha256(licence), '2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c');
  assert.match(licence.toString('utf8'), /^MIT License\n\nCopyright \(c\) Microsoft Corporation\n/);
  const notices = await readFile(join(repoRoot, 'src/features/pronunciation/licences/onnxruntime-ThirdPartyNotices.txt'));
  assert.equal(sha256(notices), '143764b952fdb1a7c69ce653bfba74a7744d6a8a573bfb73e235fba356c83de3');
  assert.match(notices.toString('utf8'), /^THIRD PARTY SOFTWARE NOTICES AND INFORMATION\n/);
  for (const bytes of [licence, notices, Buffer.from(model)]) assert.equal(bytes.includes(13), false, 'line feeds only');

  // The screen links to all three, as files that the build gives an address on its own origin.
  const guide = await read('src/features/pronunciation/previewGuide.ts');
  for (const name of ['moonshine-LICENSE.txt', 'onnxruntime-LICENSE.txt', 'onnxruntime-ThirdPartyNotices.txt']) {
    assert.ok(guide.includes(`from './licences/${name}?url&no-inline';`), name);
  }
});

// ---- The assembly ---------------------------------------------------------------------------

test('the production assembly adds the model files below the published experimental route, each proved by size and SHA-256', async (t) => {
  const { root, pinned, files } = await syntheticRoot(t, { 'site-dist/stale.txt': 'old', 'site-dist/v3/models/old-model/config.json': 'old' });
  const dir = `v3/models/${pinned.model.id}/`;

  const { assembled, modelAssets } = await assemblePublishedSite({ site, target: PRODUCTION_SITE_DIR, root, sourceRoot: root });
  assert.deepEqual(assembled.map((route) => route.product), [STABLE_PRODUCT, LEGACY_PRODUCT, EXPERIMENTAL_PRODUCT]);
  assert.deepEqual(await listFiles(join(root, PRODUCTION_SITE_DIR)), [
    'assets/app.js', 'index.html', 'v1/index.html', 'v3/assets/app.js', 'v3/index.html',
    `${dir}LICENSE.txt`, `${dir}config.json`, `${dir}onnx/encoder.onnx`, `${dir}tokenizer.json`
  ]);
  for (const [path, bytes] of Object.entries(files)) assert.deepEqual(await readFile(join(root, PRODUCTION_SITE_DIR, dir, path)), bytes);
  assert.equal(await readFile(join(root, PRODUCTION_SITE_DIR, dir, 'LICENSE.txt'), 'utf8'), 'The licence notice of the test model.\n');
  // What was written is what the gate expects, path by path.
  assert.deepEqual(modelAssets, declaredModelAssets(pinned, root).map((file) => ({ ...file, path: `v3/${file.path}` })));
  // The local folder and the builds are only read.
  assert.deepEqual(await listFiles(join(root, 'dist-v3')), ['assets/app.js', 'index.html']);
  assert.deepEqual((await listFiles(join(root, '.local'))).length, 3);

  // The test assembly gets no model file: the local prototype server serves them itself.
  await assembleRoutes({ site, routes: site.routes, target: TEST_SITE_DIR, root });
  assert.deepEqual((await listFiles(join(root, TEST_SITE_DIR))).filter((path) => path.startsWith('v3/')), ['v3/assets/app.js', 'v3/index.html']);
});

test('the assembly refuses a missing or wrong model file, and a build with a "models" folder, before it deletes anything', async (t) => {
  const keep = { 'site-dist/keep.txt': 'still here' };
  const refused = async (prepare, pattern) => {
    const made = await syntheticRoot(t, keep);
    await prepare(made);
    await assert.rejects(assemblePublishedSite({ site, target: PRODUCTION_SITE_DIR, root: made.root, sourceRoot: made.root }), pattern);
    assert.deepEqual(await readdir(join(made.root, PRODUCTION_SITE_DIR)), ['keep.txt']);
  };
  await refused(({ root, local }) => rm(join(root, local, 'tokenizer.json')), /Missing \.local\/models\/test-model-b{12}\/tokenizer\.json\. .*npm run prototype:model/);
  await refused(({ root, local }) => rm(join(root, local), { recursive: true }), /Missing \.local\/models\/test-model-b{12}\/config\.json/);
  await refused(({ root, local }) => writeFile(join(root, local, 'onnx', 'encoder.onnx'), 'encoder bytes and more'), /onnx\/encoder\.onnx has 22 bytes, the pinned file has 13\. Nothing was copied/);
  // The same size with other bytes.
  await refused(({ root, local }) => writeFile(join(root, local, 'onnx', 'encoder.onnx'), 'ENCODER BYTES'), /onnx\/encoder\.onnx does not have the pinned SHA-256\. Nothing was copied/);
  await refused(({ root }) => rm(join(root, MODEL_LICENCE_SOURCE)), /ENOENT.*moonshine-LICENSE\.txt/);
  await refused(({ root }) => write(root, { 'dist-v3/models/other/config.json': '{}' }), /The build of "experimental-v3" contains "models"\. A build holds no model file/);
  await refused(({ root }) => rm(join(root, 'dist-v3'), { recursive: true }), /Build "experimental-v3" first: npm run build:v3/);
});

test('the model files are written into an assembled experimental route only, and only once', async (t) => {
  const { root } = await syntheticRoot(t);
  const { assets } = readModelAssets(root);
  // Not into a source folder, and not into a site that has no experimental route.
  await assert.rejects(writeModelAssets({ site, target: 'src', assets, root }), /"src" is not a generated folder of this repository/);
  await assert.rejects(writeModelAssets({ site, target: 'dist-v3', assets, root }), /"dist-v3" is a generated folder for "build"/);
  await assembleRoutes({ site, routes: publishedRoutes(site).filter((route) => route.product !== EXPERIMENTAL_PRODUCT), target: PRODUCTION_SITE_DIR, root });
  await assert.rejects(writeModelAssets({ site, target: PRODUCTION_SITE_DIR, assets, root }), /"site-dist\/v3\/" holds no assembled experimental-v3/);
  assert.equal(existsSync(join(root, PRODUCTION_SITE_DIR, 'v3')), false);

  await assemblePublishedSite({ site, target: PRODUCTION_SITE_DIR, root, sourceRoot: root });
  await assert.rejects(writeModelAssets({ site, target: PRODUCTION_SITE_DIR, assets, root }), /"site-dist\/v3\/models" exists already/);
});

test('with the route taken back to "publish": false, the assembly copies no experimental file and needs no model', async (t) => {
  const { root, local } = await syntheticRoot(t);
  await rm(join(root, local), { recursive: true });
  const { assembled, modelAssets } = await assemblePublishedSite({ site: unpublished(), target: PRODUCTION_SITE_DIR, root, sourceRoot: root });
  assert.deepEqual(assembled.map((route) => route.product), [STABLE_PRODUCT, LEGACY_PRODUCT]);
  assert.deepEqual(modelAssets, []);
  assert.deepEqual(await listFiles(join(root, PRODUCTION_SITE_DIR)), ['assets/app.js', 'index.html', 'v1/index.html']);
});

// ---- Gate 1 ---------------------------------------------------------------------------------

/** A made-up file of an inventory. Its SHA-256 follows from its path and a version, so a "changed" file is easy to make. */
const entry = (path, version = 1) => ({ path, bytes: 10 + version, sha256: sha256(`${path}#${version}`) });

test('gate 1: below a published experimental route the site holds exactly its build and its declared model files', () => {
  const siteLock = { files: [entry('index.html'), entry('assets/index-released.js'), entry('v1/index.html')] };
  const experimentalFiles = [entry('index.html', 3), entry('assets/index-v3.js'), entry('assets/runtime.wasm')];
  const modelAssets = [entry('models/model-1/config.json'), entry('models/model-1/onnx/encoder.onnx'), entry('models/model-1/LICENSE.txt')];
  const below = (file) => ({ ...file, path: `v3/${file.path}` });
  const complete = [...siteLock.files, ...experimentalFiles.map(below), ...modelAssets.map(below)];
  const gate = (siteFiles, config = site) => gateReleasedSite({ site: config, siteFiles, siteDir: '', experimentalFiles, siteLock, modelAssets });
  const without = (path) => complete.filter((file) => file.path !== path);

  assert.deepEqual(gate(complete), []);

  // The model files: missing, changed, extra, another model, and the same files anywhere else.
  assert.deepEqual(gate(without('v3/models/model-1/config.json')), ['experimental-v3 model assets: missing file: v3/models/model-1/config.json']);
  assert.deepEqual(gate(without('v3/models/model-1/LICENSE.txt')), ['experimental-v3 model assets: missing file: v3/models/model-1/LICENSE.txt']);
  assert.deepEqual(gate(complete.filter((file) => !file.path.startsWith('v3/models/'))).length, 3);
  const changed = gate([...without('v3/models/model-1/onnx/encoder.onnx'), below(entry('models/model-1/onnx/encoder.onnx', 2))]);
  assert.equal(changed.length, 1);
  assert.match(changed[0], /^experimental-v3 model assets: changed file: v3\/models\/model-1\/onnx\/encoder\.onnx /);
  assert.deepEqual(gate([...complete, entry('v3/models/model-1/onnx/decoder.onnx')]), ['experimental-v3 model assets: extra file: v3/models/model-1/onnx/decoder.onnx']);
  assert.deepEqual(gate([...complete, entry('v3/models/model-2/config.json')]), ['experimental-v3 model assets: extra file: v3/models/model-2/config.json']);
  assert.deepEqual(gate([...complete, entry('models/model-1/config.json')]), ['extra file: models/model-1/config.json']);
  assert.deepEqual(gate([...complete, entry('v1/models/model-1/config.json')]), ['extra file: v1/models/model-1/config.json']);
  assert.deepEqual(gate([...complete, entry('v3/assets/models/model-1/config.json')]), ['experimental-v3: extra file: v3/assets/models/model-1/config.json']);

  // The build below the route: exact as before.
  assert.deepEqual(gate([...complete, entry('v3/notes.txt')]), ['experimental-v3: extra file: v3/notes.txt']);
  assert.deepEqual(gate(without('v3/assets/runtime.wasm')), ['experimental-v3: missing file: v3/assets/runtime.wasm']);
  assert.match(gate([...without('v3/index.html'), entry('v3/index.html', 4)])[0], /^experimental-v3: changed file: v3\/index\.html /);

  // The released files: the lock is compared as before, and a published route excuses nothing outside its path.
  assert.deepEqual(gate(without('assets/index-released.js')), ['missing file: assets/index-released.js']);
  assert.deepEqual(gate([...complete, entry('notes.txt')]), ['extra file: notes.txt']);
  assert.match(gate([...without('index.html'), entry('index.html', 2)])[0], /^changed file: index\.html /);

  // Without the flag, every file below the route is an extra file, the model files included.
  const taken = gate(complete, unpublished());
  assert.equal(taken.length, experimentalFiles.length + modelAssets.length);
  assert.ok(taken.every((problem) => /^extra file: v3\//.test(problem)));
  assert.deepEqual(gate(siteLock.files, unpublished()), []);
});

// ---- Where a download is offered ------------------------------------------------------------

test('the application offers a download on the loopback address and on the one approved deployment, decided in one module and asked in one place', async () => {
  const location = await read('src/features/pronunciation/downloadLocation.ts');
  // The approved deployment is the published route of the experimental product on the Pages host of this repository.
  assert.match(location, /export const APPROVED_DEPLOYMENT = Object\.freeze\(\{ protocol: 'https:', hostname: 'shcherbak-pro\.github\.io', path: '\/eng-trainer\/' \}\);/);
  assert.equal(routeUrl(site, routeOf(site, EXPERIMENTAL_PRODUCT)), '/eng-trainer/v3/');
  assert.equal(routeUrl(loadSiteConfig(), routeOf(loadSiteConfig(), EXPERIMENTAL_PRODUCT)), '/eng-trainer/');
  const pages = new URL(REPORT_ADDRESS).pathname.split('/');
  assert.equal(`${pages[1]}.github.io`, 'shcherbak-pro.github.io');
  assert.equal(`/${pages[2]}/`, site.base);
  // Exact comparisons: no pattern, no list of hosts, no "ends with".
  assert.match(location, /return \(\s*location\.protocol === APPROVED_DEPLOYMENT\.protocol &&\s*location\.hostname === APPROVED_DEPLOYMENT\.hostname &&\s*location\.port === '' &&\s*\(location\.pathname === APPROVED_DEPLOYMENT\.path \|\| location\.pathname === APPROVED_DEPLOYMENT\.path \+ 'index\.html'\)\s*\);/);
  assert.match(location, /export function mayOfferDownload\(location: PageLocation\): boolean \{\s*return \(\(location\.protocol === 'http:' \|\| location\.protocol === 'https:'\) && isLoopbackHost\(location\.hostname\)\) \|\| isApprovedDeployment\(location\);\s*\}/);
  const code = location.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.doesNotMatch(code, /RegExp|startsWith|\.test\(|\.match\(|endsWith|includes\(|indexOf/);
  assert.equal(code.match(/github\.io/g).length, 1);

  // One place asks, with the page's own address, and the answer goes to the recognizer and to the session.
  const page = await read('src/features/pronunciation/PronunciationPage.svelte');
  assert.equal(page.match(/\bmayOfferDownload\(/g).length, 1);
  assert.match(page, /const downloadOffered = mayOfferDownload\(window\.location\);\s*return createPracticeSession\(\{\s*recognizer: createBrowserRecognizer\(\{ runtimeWasmUrl, workerModuleUrl, mayDownload: \(\) => downloadOffered \}\),/);
  assert.match(page, /\n      downloadOffered,\n/);
  // The recognizer still refuses a download that the page may not offer, before the installer is reached.
  const recognizer = await read('src/features/pronunciation/recognition/localMl.ts');
  assert.match(recognizer, /async install\(\{ confirmed, signal, onProgress \}\): Promise<void> \{\s*if \(!deps\.mayDownload\(\)\) throw new DownloadNotOffered\(\);/);
});

test('the workflow downloads the pinned model with the repository\'s own script, before the assembly and the gates', async () => {
  const workflow = await read('.github/workflows/deploy.yml');
  const steps = [...workflow.matchAll(/- name: (.+)/g)].map((match) => match[1]);
  const download = steps.indexOf('Download the pinned speech model (verified by size and SHA-256)');
  assert.ok(download > 0, 'the step exists');
  assert.ok(download < steps.indexOf('Assemble the site'));
  assert.ok(steps.indexOf('Assemble the site') < steps.indexOf('Check the products and the released-site lock'));
  assert.match(workflow, /- name: Download the pinned speech model \(verified by size and SHA-256\)\n\s+run: npm run prototype:model\n/);
  // The download is the script of the repository: no other address, no action that fetches a model, no cache of one.
  assert.doesNotMatch(workflow, /huggingface|hf\.co|curl|wget|actions\/cache@/);
  // The script asks the hub only, at the pinned commit, and keeps a file only when it is the pinned one.
  const fetcher = await read('scripts/prototype/fetch-model.mjs');
  assert.match(fetcher, /if \(!isHubAddress\(current\)\) throw permanent\(/);
  // A request that failed is tried again; a file that is not the pinned one never is, and is never written.
  assert.match(fetcher, /const bytes = await downloadWithRetries\(hubUrl\(pinned, file\), file\.path\);\s*const problem = mismatch\(file, bytes\);/);
  assert.equal(fetcher.match(/\bwriteFileSync\(/g).length, 1);
  assert.match(fetcher, /const problem = mismatch\(file, bytes\);\s*if \(problem\) throw new Error\(`\$\{problem\}\. The file was not written\.`\);/);
});
