// Fail-closed gates on the products of this repository (ENG-V3-01).
//
// They examine the assembled site, the folder that is uploaded to GitHub Pages, and the
// build of the experimental product. scripts/check-products.mjs runs them before the
// upload; scripts/check-negative.mjs proves on deliberately broken copies that each
// gate fails when it should.
//
// The selected release pins stable output. The independent ENG-V2-03 lock is frozen.
// Only a separately reviewed stable release may change the selection.
//
// A published experimental route (ENG-V3-PREVIEW-01) adds two things below its own path,
// and the gates know both exactly: the files of the experimental build, and the declared
// model-assets directory (scripts/model-assets.mjs). Everything outside that path is
// still compared with the lock, file by file.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { assembleMaterials } from '../src/content/packFormat.js';
import { jsonText } from './content-build.mjs';
import { buildProductContent } from './product-content.mjs';
import { MODEL_ASSETS_FOLDER, declaredModelAssets } from './model-assets.mjs';
import { declaredPolicy, inlineScriptHashes, pagePolicy } from './pronunciation-policy.mjs';
import { readPinned } from './prototype/model-files.mjs';
import { listFiles } from './site-assembly.mjs';
import { entryAssetUrls } from './site-checks.mjs';
import { assertPromotion, EXPERIMENTAL_PRODUCT, LEGACY_PRODUCT, STABLE_PRODUCT, repoRoot, routeOf, routeUrl } from './site-config.mjs';

// Historical API for the original ENG-V2-03 equality test and archived evidence.
export { SITE_LOCK_FILE, CATALOG_LOCK_FILE, readHistoricalLocks as readLocks } from './release-locks.mjs';

/** Marker attribute of experimental-only screens. It must never reach the stable output. */
export const EXPERIMENTAL_MARKER = 'data-experimental-feature';

/**
 * Speech, model, Worker and remote-runtime tokens. The released stable output contains
 * none of them. In the experimental output the entry script contains none either: the
 * speech feature (ENG-V3-02, stage A) lives in lazily loaded files only.
 */
export const FEATURE_TOKENS = [
  'getUserMedia', 'mediaDevices', 'AudioWorklet', 'AudioContext', 'MediaRecorder', 'SpeechRecognition',
  'onnx', 'transformers', 'wasm', 'WebAssembly', 'new Worker', 'importScripts', 'SharedArrayBuffer',
  'serviceWorker', 'caches.open', 'huggingface', 'jsdelivr'
];

/** Traces of the experimental product, and of a build that lost its compile-time constants. */
export const EXPERIMENTAL_TOKENS = ['eng-trainer-v3', 'experimental-v3', '/v3/', EXPERIMENTAL_MARKER, 'PronunciationPage', 'ChallengesPage', 'challengeLibrary', 'BackupPage', 'recoveryWriter', 'eng-trainer-backup', '__ENG_', '__SITE_BASE__'];

/**
 * Tokens of the browser's key-value storage and of the first version's records. The released
 * stable output holds none: the stable product keeps everything in its own database.
 */
export const STABLE_STORAGE_TOKENS = ['localStorage', 'sessionStorage', 'englishAssessmentTrainer'];

/** Names of model hubs and public script hosts. No file of the experimental build may name one. */
export const REMOTE_HOST_TOKENS = ['huggingface', 'jsdelivr', 'unpkg', 'cdnjs', 'googleapis', 'gstatic'];

/**
 * Hosts that the experimental build's code may spell out, each for a reason that is not a
 * request: XML namespace names, and links inside error messages of Svelte and of the
 * WebAssembly runtime. A new host fails the gate until it has been looked at.
 */
export const KNOWN_TEXT_HOSTS = ['www.w3.org', 'svelte.dev', 'web.dev'];

/**
 * The address for reporting a problem (ENG-V3-PREVIEW-01):
 * where a tester reports a problem. It is a link that a person follows. The page policy
 * still allows requests to this origin only. The gate accepts exactly this address, and
 * only in the file of the Pronunciation screen, which holds the first-use guidance.
 */
export const REPORT_ADDRESS = 'https://github.com/shcherbak-pro/eng-trainer/issues';

/** Reviewed attribution links, used only by the lazy phonetic lesson UI. The dictionary
 * base is concatenated with reviewed words; these are navigation links, not requests.
 * CSP and the source-level fetch inventory remain unchanged. */
export const PHONETIC_ATTRIBUTION_ADDRESSES = [
  'https://en.wiktionary.org/wiki/',
  'https://creativecommons.org/licenses/by-sa/4.0/'
];

/** The marker of the banner that the entry page of the experimental build shows above the application. */
export const PREVIEW_BANNER = 'data-preview-banner';

/** The build's own files of the speech feature, by the names the bundler gives them. */
const WORKER_FILE = /^assets\/recognizer\.worker-[\w-]+\.js$/;
const WORKLET_FILE = /^assets\/pcm-collector\.worklet-[\w-]+\.js$/;

/**
 * The recovery writer for the other two products (ENG-V3-R1A-RC1), by the name the bundler
 * gives it. It is one lazily loaded file, and only the Backup screen's file loads it.
 */
export const RECOVERY_WRITER_FILE = /^assets\/recoveryWriter-[\w-]+\.js$/;
/** How any file would name the writer in order to load it. */
export const RECOVERY_WRITER_NAME = 'recoveryWriter-';

/** The two experimental screens, by the value of their marker attribute. Each is one lazily loaded file. */
export const SPEECH_SCREEN = `${EXPERIMENTAL_MARKER}="pronunciation-prototype"`;
export const BACKUP_SCREEN = `${EXPERIMENTAL_MARKER}="backup-recovery"`;

/** The name of the stable product's database, and the prefix of the two records of the first version. */
const STABLE_DATABASE = 'eng-trainer-v2';
const LEGACY_RECORD_PREFIX = 'englishAssessmentTrainer';

/**
 * Tokens of the other products' storage (ENG-V3-R1A). The experimental product reaches that
 * storage in two files and nowhere else: the Backup screen's file reads it, and the
 * recovery writer writes it (ENG-V3-R1A-RC1).
 */
export const OTHER_STORAGE_TOKENS = [STABLE_DATABASE, LEGACY_RECORD_PREFIX, 'localStorage'];

/**
 * The recovery writer writes legacy records. The speech screen has one additional
 * write bound to its versioned layout namespace.
 */
export const KEY_VALUE_WRITE_TOKEN = 'setItem';

/**
 * Storage operations forbidden outside the layout reset exception. Recovery still
 * writes into an empty destination and removes nothing.
 */
export const FORBIDDEN_STORAGE_TOKENS = ['removeItem', 'sessionStorage', 'document.cookie', 'deleteDatabase'];

/** Network interfaces. Neither the Backup screen's file nor the recovery writer uses one: a backup is made, read and recovered in the browser. */
export const NETWORK_TOKENS = ['fetch(', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'sendBeacon'];

/** A request for another file of the build. The Backup screen's file holds one, for the recovery writer. The writer holds none. */
export const DYNAMIC_IMPORT_TOKEN = 'import(';

/**
 * The three questions to the browser's storage manager (ENG-V3-R1B): its estimate of the
 * site's storage, whether it keeps the site's data, and the request to keep it. In the
 * experimental build one file holds each of them, once: the lazily loaded Pronunciation
 * screen. The released stable output holds none.
 */
export const STORAGE_MANAGER_CALLS = ['.estimate(', '.persisted(', '.persist('];
/** The option of the one request for a browser lock: the lock of the model cache is taken at once or not at all. */
export const LOCK_REQUEST_TOKEN = 'ifAvailable';
export const MODEL_STORAGE_TOKENS = [...STORAGE_MANAGER_CALLS, LOCK_REQUEST_TOKEN];
/** The name of the model cache, and of the lock that guards a change of it. */
export const MODEL_CACHE_TOKEN = 'eng-trainer-v3-models';
/** The confirmation of a download, as the bundler writes it. One place of the build gives it. */
export const CONFIRMED_DOWNLOAD_TOKEN = 'confirmed:!0';
/** Other storage of a site that no file of the experimental build uses: its private file system and storage buckets. */
export const OTHER_SITE_STORAGE_TOKENS = ['getDirectory', 'storageBuckets'];

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const isCode = (path) => /\.(?:html|js|mjs|css)$/.test(path);

/** Path, size and SHA-256 of every file below a folder, hidden files included. */
export async function inventory(dir) {
  return (await listFiles(dir)).map((path) => {
    const bytes = readFileSync(join(dir, path));
    return { path, bytes: bytes.length, sha256: sha256(bytes) };
  });
}

/**
 * Compares a file list with the expected one: nothing extra, nothing missing, nothing changed.
 * `dir` lets a changed file be classified: a file that differs only by carriage returns
 * comes from a checkout with CRLF line endings. It still fails. CI builds from LF.
 */
export function compareInventory(found, expected, dir) {
  const problems = [];
  const wanted = new Map(expected.map((file) => [file.path, file]));
  const present = new Map(found.map((file) => [file.path, file]));
  for (const file of found) if (!wanted.has(file.path)) problems.push(`extra file: ${file.path}`);
  for (const file of expected) if (!present.has(file.path)) problems.push(`missing file: ${file.path}`);
  for (const file of found) {
    const want = wanted.get(file.path);
    if (!want || (want.sha256 === file.sha256 && want.bytes === file.bytes)) continue;
    let hint = '';
    if (dir) {
      const stripped = Buffer.from(readFileSync(join(dir, file.path)).filter((byte) => byte !== 13));
      if (sha256(stripped) === want.sha256) hint = ' It differs only by carriage returns: this build comes from a checkout with CRLF line endings. Build from LF files, as CI does.';
    }
    problems.push(`changed file: ${file.path} (${file.bytes} bytes, SHA-256 ${file.sha256.slice(0, 16)}…; released: ${want.bytes} bytes, ${want.sha256.slice(0, 16)}…).${hint}`);
  }
  return problems;
}

/** The files of one product inside an assembled site: its route, without the routes nested in it. */
function productFiles(site, files, productId) {
  const own = routeOf(site, productId).path;
  const nested = site.routes.map((route) => route.path).filter((path) => path !== own && path.startsWith(own));
  return files.filter((file) => file.path.startsWith(own) && !nested.some((path) => file.path.startsWith(path)));
}

function scanTokens(dir, files, tokens) {
  const hits = [];
  for (const file of files.filter((item) => isCode(item.path))) {
    const text = readFileSync(join(dir, file.path), 'utf8');
    for (const token of tokens) if (text.includes(token)) hits.push(`${file.path} contains "${token}"`);
  }
  return hits;
}

/**
 * Gate 1. The assembled site is exactly the released site, plus only what a published
 * experimental route adds below its own path: the files of its build, and the declared
 * model assets (the pinned model files and their licence notice, each by path, size and
 * SHA-256). A model file that is missing, changed, extra or placed anywhere else fails.
 */
export function gateReleasedSite({ site, siteFiles, siteDir, experimentalFiles, siteLock, modelAssets, promotion }) {
  if (promotion) {
    assertPromotion(site);
    // A matching pair of tampered builds and site files must fail too. Compare
    // the assembled bytes, the independent v3 build and the declared model.
    const primary = promotion.files.filter(f =>
      !/^(v[123]|models|data)\//.test(f.path) && f.path !== 'assets/index-rlszSye5.js' &&
      !(promotion.release === 'ENG-V3-CHALLENGES-01' && ['assets/index-Cwoh-vU5.js',
        'assets/PronunciationPage-Dktypxq_.js','assets/BackupPage-LoP9OZiH.js',
        'assets/recoveryWriter-KAW8_HGD.js'].includes(f.path)));
    return [
      ...compareInventory(siteFiles, promotion.files, siteDir),
      ...compareInventory(experimentalFiles, primary).map(problem => 'v3 build: ' + problem),
      ...compareInventory(siteFiles.filter(f => f.path.startsWith('models/')), modelAssets)
        .map(problem => 'v3 model assets: ' + problem)
    ];
  }
  const problems = [];
  const stable = routeOf(site, STABLE_PRODUCT);
  const legacy = routeOf(site, LEGACY_PRODUCT);
  if (stable.path !== '' || !stable.publish || legacy.path !== 'v1/' || !legacy.publish) {
    problems.push('the released-site lock describes stable-v2 at the site root and legacy-v1 at v1/. A different arrangement needs its own approved lock.');
    return problems;
  }

  let locked = siteFiles;
  const experimental = site.routes.find((route) => route.product === EXPERIMENTAL_PRODUCT);
  if (experimental?.publish) {
    // A published experimental route may add its own build and its declared model assets
    // under its path, and nothing else. Both lists are exact.
    const added = siteFiles.filter((file) => file.path.startsWith(experimental.path));
    locked = siteFiles.filter((file) => !file.path.startsWith(experimental.path));
    const below = (file) => ({ ...file, path: `${experimental.path}${file.path}` });
    const modelFolder = `${experimental.path}${MODEL_ASSETS_FOLDER}/`;
    const isModelPath = (file) => file.path.startsWith(modelFolder);
    problems.push(...compareInventory(added.filter((file) => !isModelPath(file)), experimentalFiles.map(below)).map((problem) => `${EXPERIMENTAL_PRODUCT}: ${problem}`));
    problems.push(...compareInventory(added.filter(isModelPath), modelAssets.map(below)).map((problem) => `${EXPERIMENTAL_PRODUCT} model assets: ${problem}`));
  }
  problems.push(...compareInventory(locked, siteLock.files, siteDir));
  return problems;
}

/** Gate 2. Nothing is published at the path of a route whose committed flag says "publish": false. */
function gateUnpublished({ site, siteFiles }) {
  const problems = [];
  for (const route of site.routes.filter((item) => !item.publish)) {
    const segment = route.path.slice(0, -1);
    const leaked = siteFiles.filter((file) => file.path === segment || file.path.startsWith(route.path));
    if (leaked.length) problems.push(`"${route.product}" is not published, but the site has ${leaked.length} file(s) at ${route.path}, for example ${leaked[0].path}`);
  }
  return problems;
}

/** Gate 3. The stable product is one script and one stylesheet: no lazy feature chunk. */
function gateStableChunks({ stableDir, stableFiles }) {
  const problems = [];
  const scripts = stableFiles.filter((file) => /\.m?js$/.test(file.path)).map((file) => file.path);
  const stylesheets = stableFiles.filter((file) => file.path.endsWith('.css')).map((file) => file.path);
  if (scripts.length !== 1) problems.push(`expected exactly one script, found ${scripts.length}: ${scripts.join(', ')}`);
  if (stylesheets.length !== 1) problems.push(`expected exactly one stylesheet, found ${stylesheets.length}: ${stylesheets.join(', ')}`);
  const indexPath = join(stableDir, 'index.html');
  if (!existsSync(indexPath)) return [...problems, 'index.html is missing'];
  const referenced = entryAssetUrls(readFileSync(indexPath, 'utf8')).map((url) => url.split('/').pop()).sort();
  const built = [...scripts, ...stylesheets].map((path) => path.split('/').pop()).sort();
  if (referenced.join() !== built.join()) problems.push(`index.html names ${referenced.join(', ') || 'nothing'}, but the build has ${built.join(', ') || 'nothing'}`);
  return problems;
}

// Ordered stable IDs and links, in the authenticated FINAL-02 inventory order.
// Only parse the manifest and packs once their bytes match the catalog.
function stableContentProblems(files, dir, catalogLock) {
  const problems = contentProblems(files, dir, catalogLock);
  if (problems.length) return problems;
  const read = path => JSON.parse(readFileSync(join(dir, 'data', path)));
  const material = assembleMaterials(read('manifest.json'), catalogLock.packs.map(pack => read(pack.url)));
  const identities = {};
  for (const key of ['blocks', 'phrases', 'wordIndex', 'irregularVerbs', 'topics', 'patterns', 'answers', 'drills']) {
    const rows = material[key].map(item => [item.id ?? null, item.sourcePhraseId ?? null, item.blockId ?? null]);
    identities[key] = { count: rows.length, sha256: sha256(JSON.stringify(rows)) };
  }
  if (sha256(JSON.stringify(identities)) !== '6e9dc7e07a144a2affb4e8abdb92d0a22b08fac224445d051ff2fbbe2e52bb12') {
    problems.push('Stable learning identities or links changed');
  }
  return problems;
}

/** Gates 5 and 6: stable matches the release lock; v3 matches the validated correction ledger. */
function contentProblems(files, dir, catalogLock, folder = 'data') {
  const expected = [
    { path: folder + '/manifest.json', bytes: catalogLock.manifestBytes, sha256: catalogLock.manifestSha256 },
    ...catalogLock.packs.map((pack) => ({ path: `${folder}/${pack.url}`, bytes: pack.bytes, sha256: pack.sha256 }))
  ];
  return compareInventory(files.filter((file) => file.path.startsWith(folder + '/')), expected, dir);
}

/**
 * Gate 7. The experimental build is its own product. Its speech feature (ENG-V3-02, stage A)
 * is loaded lazily, runs under the page policy, brings the pinned runtime and no model
 * file, and names no other host.
 */
function gateExperimentalBuild({ site, experimentalDir, experimentalFiles, pinned }) {
  const problems = [];
  const indexPath = join(experimentalDir, 'index.html');
  if (!existsSync(indexPath)) return ['index.html is missing'];
  const html = readFileSync(indexPath, 'utf8');
  if (!html.includes(`<meta name="eng-trainer-product" content="${EXPERIMENTAL_PRODUCT}">`)) problems.push('index.html does not name its product');
  if (routeOf(site, EXPERIMENTAL_PRODUCT).path === '') {
    if (/noindex|data-preview-banner|Experimental v3/i.test(html)) problems.push('Preview branding or noindex at root');
    if (!html.includes('<p class="version-bar" data-version-banner><strong>Eng Trainer v3</strong>') ||
        !html.includes('<a data-continue href="/eng-trainer/v2/">Continue in v2</a>') ||
        !html.includes('href="/eng-trainer/v1/"')) problems.push('Missing stable navigation');
  } else {
    if (!html.includes('<meta name="robots" content="noindex, nofollow">')) problems.push('index.html has no noindex marker');
    if (!html.includes(`<p class="preview-banner" ${PREVIEW_BANNER}><strong>Experimental v3.</strong>`)) problems.push('index.html has no "Experimental v3" banner above the application');
  }

  const prefix = `${routeUrl(site, routeOf(site, EXPERIMENTAL_PRODUCT))}assets/`;
  const entryUrls = entryAssetUrls(html);
  for (const url of entryUrls) if (!url.startsWith(prefix)) problems.push(`${url} is outside ${prefix}`);

  const code = experimentalFiles.filter((file) => isCode(file.path));
  const text = (file) => readFileSync(join(experimentalDir, file.path), 'utf8');
  if (!code.some((file) => text(file).includes('eng-trainer-v3'))) problems.push('the build does not use the database eng-trainer-v3');

  // Each experimental screen is a lazy chunk of its own: the entry script must not contain one.
  const entryScripts = entryUrls.filter((url) => url.endsWith('.js')).map((url) => `assets/${url.slice(prefix.length)}`);
  const scripts = code.filter((file) => file.path.endsWith('.js'));
  const lazy = scripts.filter((file) => !entryScripts.includes(file.path));
  if (lazy.filter((file) => text(file).includes(SPEECH_SCREEN)).length !== 1) problems.push('expected exactly one lazy chunk that holds the Pronunciation screen');
  for (const file of scripts.filter((item) => entryScripts.includes(item.path))) {
    if (text(file).includes(EXPERIMENTAL_MARKER)) problems.push(`${file.path}: the entry script contains an experimental screen; it must be loaded lazily`);
  }
  // The entry script has no speech, model or Worker code: the other screens never load it.
  problems.push(...scanTokens(experimentalDir, experimentalFiles.filter((file) => entryScripts.includes(file.path)), FEATURE_TOKENS));

  // Page policy: exactly the committed text, with the hash of the page's inline script,
  // declared once and before the first script, so it governs every script of the page.
  const expectedPolicy = pagePolicy(inlineScriptHashes(html));
  const declared = declaredPolicy(html);
  if (declared === null) problems.push('index.html declares no Content-Security-Policy');
  else if (declared !== expectedPolicy) problems.push(`index.html declares another Content-Security-Policy than scripts/pronunciation-policy.mjs. Found: ${declared}`);
  if ((html.match(/http-equiv="Content-Security-Policy"/g) ?? []).length > 1) problems.push('index.html declares more than one Content-Security-Policy');
  if (declared !== null && html.indexOf('http-equiv="Content-Security-Policy"') > html.indexOf('<script')) problems.push('index.html: the Content-Security-Policy must come before the first script');

  // Workers: one file starts one, through a blob: address (bootstrap.ts). The Worker and the
  // worklet are single files. Nothing registers a service worker.
  const workers = scripts.filter((file) => WORKER_FILE.test(file.path));
  const worklets = scripts.filter((file) => WORKLET_FILE.test(file.path));
  if (workers.length !== 1) problems.push(`expected exactly one recognizer Worker file, found ${workers.length}`);
  if (worklets.length !== 1) problems.push(`expected exactly one recording worklet file, found ${worklets.length}`);
  const starters = scripts.filter((file) => !WORKER_FILE.test(file.path) && text(file).includes('new Worker'));
  if (starters.length !== 1 || text(starters[0]).split('new Worker').length !== 2) problems.push(`expected exactly one place that starts a Worker, outside the Worker itself. Found: ${starters.map((file) => file.path).join(', ') || 'none'}`);
  for (const file of code) if (text(file).includes('serviceWorker')) problems.push(`${file.path} names a service worker. This product registers none.`);

  // The microphone is asked for in the lazy Pronunciation screen only.
  for (const file of scripts.filter((item) => text(item).includes('getUserMedia'))) {
    if (!text(file).includes(SPEECH_SCREEN)) problems.push(`${file.path} asks for the microphone outside the experimental screen`);
  }

  // No other host: no model hub, no public script host, and no host name that has not been looked at.
  // Only exact report/attribution strings are accepted, in the Pronunciation screen's file.
  problems.push(...scanTokens(experimentalDir, experimentalFiles, REMOTE_HOST_TOKENS));
  for (const file of code) {
    const source = text(file);
    for (const match of source.matchAll(/https?:\/\/([A-Za-z0-9.-]+)/g)) {
      if (KNOWN_TEXT_HOSTS.includes(match[1])) continue;
      const isReviewedLink = [REPORT_ADDRESS, ...PHONETIC_ATTRIBUTION_ADDRESSES].some((address) =>
        source.startsWith(address, match.index) && !/[\w/.?#%:@-]/.test(source.charAt(match.index + address.length)));
      if (isReviewedLink && /^assets\/PronunciationPage-[\w-]+\.js$/.test(file.path) && source.includes(SPEECH_SCREEN)) continue;
      problems.push(`${file.path} names the host "${match[1]}"`);
    }
  }

  // The WebAssembly runtime is the pinned file, once. No model file is part of a build:
  // the model is added by the production assembly, in the declared model-assets directory
  // of a published route (scripts/model-assets.mjs), and by the local prototype server.
  const binaries = experimentalFiles.filter((file) => file.path.endsWith('.wasm'));
  const runtime = pinned.runtime.file;
  if (binaries.length !== 1) problems.push(`expected exactly one WebAssembly file, found ${binaries.length}`);
  for (const file of binaries) {
    if (file.bytes !== runtime.bytes || file.sha256 !== runtime.sha256) problems.push(`${file.path} is not the pinned runtime ${pinned.runtime.package} ${pinned.runtime.version} (${runtime.path})`);
  }
  const modelHashes = new Set(pinned.model.files.map((file) => file.sha256));
  for (const file of experimentalFiles) {
    if (modelHashes.has(file.sha256) || /\.onnx$/.test(file.path) || /(?:^|\/)models\//.test(file.path) || /(?:^|\/)tokenizer\.json$/.test(file.path)) {
      problems.push(`${file.path} is a model file. A build must not contain one.`);
    }
  }
  return problems;
}

// PCM modules need none of these interfaces. The compiled page also contains
// the pinned installer and the Worker bootstrap, with two narrow exceptions.
// Inspect syntax, including literal bracket access, without evaluating a bundle.
export function recordingInterfaces(source, { bundled = false } = {}) {
  const file = ts.createSourceFile('speech.ts', source, ts.ScriptTarget.Latest, true);
  if (file.parseDiagnostics.length) return ['unparseable code'];
  const prohibited = new Set(['createObjectURL', 'BroadcastChannel', 'sendBeacon', 'fetch', 'console']);
  const found = new Set();
  let allowedDownload = bundled;
  let allowedBootstrap = bundled;

  // Follow the local binding within its block, irrespective of minified names.
  function usesOf(initializer) {
    const declaration = initializer.parent;
    if (!ts.isVariableDeclaration(declaration) || !ts.isIdentifier(declaration.name)) return [];
    const block = ts.findAncestor(declaration, ts.isBlock);
    const uses = [];
    function visit(node) {
      if (ts.isIdentifier(node) && node !== declaration.name && node.text === declaration.name.text) uses.push(node);
      ts.forEachChild(node, visit);
    }
    if (block) visit(block);
    return uses;
  }

  function modelDownload(node) {
    const fallback = node.parent;
    if (!ts.isBinaryExpression(fallback) || fallback.right !== node ||
        fallback.operatorToken.kind !== ts.SyntaxKind.QuestionQuestionToken ||
        !ts.isPropertyAccessExpression(fallback.left) || fallback.left.name.text !== 'fetchFile') return false;
    const uses = usesOf(fallback);
    if (uses.length !== 1) return false;
    const call = uses[0].parent;
    if (!ts.isCallExpression(call) || call.expression !== uses[0] || call.arguments.length !== 2 ||
        !ts.isIdentifier(call.arguments[0])) return false;
    const options = call.arguments[1];
    // The installer has no body, method override, spread or second use.
    if (!ts.isObjectLiteralExpression(options) || options.properties.length !== 4 ||
        !options.properties.every(ts.isPropertyAssignment)) return false;
    const fields = new Map(options.properties.map(p => [p.name.text, p.initializer]));
    const signal = fields.get('signal');
    return fields.get('redirect')?.text === 'manual' && fields.get('cache')?.text === 'no-store' &&
      fields.get('credentials')?.text === 'omit' && signal && ts.isPropertyAccessExpression(signal) &&
      signal.name.text === 'signal';
  }

  function workerBootstrap(node) {
    const access = node.parent;
    if (!ts.isPropertyAccessExpression(access) || access.expression.getText(file) !== 'URL') return false;
    const call = access.parent;
    if (!ts.isCallExpression(call) || call.expression !== access || call.arguments.length !== 1) return false;
    const blob = call.arguments[0];
    if (!ts.isNewExpression(blob) || blob.expression.getText(file) !== 'Blob' || blob.arguments?.length !== 2) return false;
    const [parts, options] = blob.arguments;
    if (!ts.isArrayLiteralExpression(parts) || parts.elements.length !== 1 || !ts.isCallExpression(parts.elements[0]) ||
        !ts.isObjectLiteralExpression(options) || options.properties.length !== 1) return false;
    const type = options.properties[0];
    if (!ts.isPropertyAssignment(type) || type.name.text !== 'type' || type.initializer.text !== 'text/javascript') return false;
    const uses = usesOf(call);
    return uses.length === 2 && uses.every(use => use.parent.arguments?.[0] === use) &&
      uses.some(use => ts.isNewExpression(use.parent) && use.parent.expression.getText(file) === 'Worker') &&
      uses.some(use => ts.isCallExpression(use.parent) && use.parent.expression.getText(file) === 'URL.revokeObjectURL');
  }

  function inspect(node) {
    const key = ts.isIdentifier(node) || (ts.isStringLiteralLike(node) &&
      (ts.isElementAccessExpression(node.parent) || ts.isComputedPropertyName(node.parent)));
    if (key && prohibited.has(node.text)) {
      if (bundled && node.text === 'createObjectURL' && ts.isPropertyAccessExpression(node.parent) &&
          node.parent.expression.getText(file) === 'URL' && ts.isTypeOfExpression(node.parent.parent)) return;
      if (node.text === 'fetch' && allowedDownload && modelDownload(node)) {
        allowedDownload = false;
        return;
      }
      if (node.text === 'createObjectURL' && allowedBootstrap && workerBootstrap(node)) {
        allowedBootstrap = false;
        return;
      }
      found.add(node.text);
    }
    ts.forEachChild(node, inspect);
  }
  inspect(file);
  return [...found];
}

/**
 * Follow the compiled page's layout selection without depending on the names
 * assigned by the minifier. Only Stress can translate an activity into a different
 * scope. The same value must reach hydration, the panel context and both bulk
 * operations. Parse the bundle as data, never execute it in the release check.
 */
export function hasIndependentLayoutScopes(source) {
  const file = ts.createSourceFile('page.js', source, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  const calls = [];
  function visit(node) {
    if (ts.isCallExpression(node)) calls.push(node);
    ts.forEachChild(node, visit);
  }
  visit(file);
  const literal = (node, value) => node && ts.isStringLiteral(node) && node.text === value;
  const method = (call, name) => ts.isPropertyAccessExpression(call.expression) && call.expression.name.text === name;
  const tests = (node, value) => ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken && literal(node.right, value);

  // Svelte compiles the reactive assignment to set(scope, activity === 'stress' ? ... : activity).
  const assignments = calls.filter(({ arguments: [, choice] }) => choice && ts.isConditionalExpression(choice) &&
    ts.isConditionalExpression(choice.whenTrue) && literal(choice.whenTrue.whenTrue, 'word-stress') &&
    literal(choice.whenTrue.whenFalse, 'sentence-stress'));
  if (assignments.length !== 1) return false;
  const [scope, choice] = assignments[0].arguments;
  const section = choice.whenTrue.condition;
  if (!ts.isIdentifier(scope) || !tests(section, 'word') || !ts.isPropertyAccessExpression(section.left) ||
      section.left.name.text !== 'section' || !tests(choice.condition, 'stress')) return false;
  const activity = choice.condition.left;
  if (!ts.isCallExpression(activity) || activity.arguments.length !== 1 || !ts.isIdentifier(activity.arguments[0]) ||
      choice.whenFalse.getText(file) !== activity.getText(file)) return false;

  const readsScope = node => node && ts.isCallExpression(node) && node.arguments.length === 1 &&
    node.expression.getText(file) === activity.expression.getText(file) && node.arguments[0].getText(file) === scope.text;
  const hydration = calls.filter(call => method(call, 'hydrate'));
  if (hydration.length !== 1 || !readsScope(hydration[0].arguments[0])) return false;
  const store = hydration[0].expression.expression.getText(file);
  const changes = calls.filter(call => method(call, 'change') && call.expression.expression.getText(file) === store);
  return calls.some(call => method(call, 'set') && readsScope(call.arguments[0])) &&
    ['reset', 'all'].every(operation => {
      const matches = changes.filter(call => literal(call.arguments[1], operation));
      return matches.length === 1 && readsScope(matches[0].arguments[0]);
    });
}

/**
 * Gate 8. Backup and recovery of the experimental build (ENG-V3-R1A, ENG-V3-R1A-RC1).
 *
 * The experimental product reads the stable database and the two records of the first
 * version for a backup and for the preview of a recovery. After the learner confirmed, it
 * writes them through one recovery writer. This gate keeps both in their files:
 *
 * - one file holds the Backup screen, and it is not an entry script;
 * - one more file is the recovery writer. Only the Backup screen's file names it, and that
 *   file holds exactly one request for another file: the one for the writer;
 * - only those two files name the stable database or first-version records. Each reaches
 *   browser key-value storage in one place. Pronunciation may access its layout namespace;
 * - the Backup screen's file cannot write another product: it holds no call that writes a
 *   key-value record, creates no object store, opens a database without a version, and
 *   starts exactly one read-write transaction (the recovery into this product's own database);
 * - the writer holds exactly one call that writes a key-value record and one read-write
 *   transaction. It requests no database itself and creates no object store: it opens the
 *   stable database through the reader's request, which names no version, so it can neither
 *   create nor upgrade a database;
 * - only a layout reset removes a key-value record. Database deletion stays forbidden;
 * - neither file makes a request or holds speech, model or Worker code.
 *
 * A gate on built files cannot see which database a transaction belongs to, or which key a
 * record is written under. The tests of the feature and the browser acceptance test show
 * that: they compare every product's storage before and after.
 */
export function gateExperimentalBackup({ site, experimentalDir, experimentalFiles }) {
  const problems = [];
  const indexPath = join(experimentalDir, 'index.html');
  if (!existsSync(indexPath)) return ['index.html is missing'];
  const prefix = `${routeUrl(site, routeOf(site, EXPERIMENTAL_PRODUCT))}assets/`;
  const entryScripts = entryAssetUrls(readFileSync(indexPath, 'utf8')).filter((url) => url.endsWith('.js')).map((url) => `assets/${url.slice(prefix.length)}`);
  const code = experimentalFiles.filter((file) => isCode(file.path));
  const text = (file) => readFileSync(join(experimentalDir, file.path), 'utf8');
  const occurrences = (file, token) => text(file).split(token).length - 1;

  const screens = code.filter((file) => text(file).includes(BACKUP_SCREEN));
  if (screens.length !== 1) problems.push(`expected exactly one file that holds the Backup screen, found ${screens.length}`);
  for (const file of screens) if (entryScripts.includes(file.path)) problems.push(`${file.path}: the entry script contains the Backup screen; it must be loaded lazily`);

  const writers = code.filter((file) => RECOVERY_WRITER_FILE.test(file.path));
  if (writers.length !== 1) problems.push(`expected exactly one recovery writer file, found ${writers.length}`);
  const reaching = [...screens, ...writers];

  // Only the lazy Pronunciation bundle may access the versioned layout record.
  // Consume one exact receiver and one prefix-bound call per operation. Every
  // remaining storage token still goes through the original cross-product gates.
  const checkedText = new Map(code.map(file => [file, text(file)]));
  for (const file of code.filter(file => /^assets\/PronunciationPage-[\w-]+\.js$/.test(file.path) ||
    (file.path.endsWith('.js') && checkedText.get(file).includes(SPEECH_SCREEN)))) {
    let body = text(file);
    for (const api of recordingInterfaces(body, { bundled: true })) {
      problems.push(`${file.path}: unexpected recording interface ${api}`);
    }
    // The model uses Cache Storage. No pronunciation page has a reason to
    // open a database, persist a recording in the origin file system or export it.
    if (/\b(?:indexedDB|getDirectory|showSaveFilePicker|MediaRecorder)\b/.test(body)) {
      problems.push(`${file.path}: unexpected recording storage or export interface`);
    }
    if (!body.includes('localStorage')) continue; // Earlier v3 bundles have no layout store.
    // A word boundary would drop a leading "$" and could then accept its suffix.
    const prefix = body.match(/(?<![\w$])([A-Za-z_$][\w$]*)="eng-trainer\.v3\.pronunciation\.layout\.v1\."/);
    if (!prefix || !body.includes(SPEECH_SCREEN)) {
      problems.push(`${file.path}: missing pronunciation layout namespace or screen`);
      continue;
    }
    // The activity must use the existing registry and its single shared prefix.
    if (body.includes('data-connected-phrase')) {
      if (!hasIndependentLayoutScopes(body)) problems.push(`${file.path}: unexpected effective layout scope for pronunciation activities`);
      const names = body.match(/"connected-speech":"Connected Speech"/g);
      const panels = body.match(/"connected-speech":\[\.\.\.[\w$]+,"guide","sources","timing","intervals"\]/g);
      if (names?.length !== 1 || panels?.length !== 1 || body.split('eng-trainer.v3.pronunciation.layout.').length !== 2) {
        problems.push(`${file.path}: unexpected connected speech layout registry or namespace`);
      }
    }
    // Escape a possible dollar sign in the bundler's local identifier.
    const name = prefix[1].replaceAll('$', '\\$');
    const receivers = ['window.localStorage'];
    for (const [method, end] of [['getItem', '\\)'], ['setItem', ','], ['removeItem', '\\)']]) {
      const call = new RegExp('\\.' + method + '\\(' + name + '\\+[\\w$]+' + end);
      const match = body.match(call);
      if (!match) problems.push(`${file.path}: missing namespace-bound layout ${method} call`);
      else receivers.push(match[0]);
    }
    for (const token of receivers) {
      if (!body.includes(token)) problems.push(`${file.path}: missing layout storage access ${token}`);
      else body = body.replace(token, '');
    }
    if (/\bgetItem\b/.test(body)) problems.push(`${file.path}: extra layout storage read`);
    checkedText.set(file, body);
  }

  for (const file of code.filter((item) => !reaching.includes(item))) {
    for (const token of OTHER_STORAGE_TOKENS) {
      if (checkedText.get(file).includes(token)) problems.push(`${file.path} names "${token}" outside the Backup screen and its recovery writer. Only they may reach another product's storage.`);
    }
    if (text(file).includes(RECOVERY_WRITER_NAME)) problems.push(`${file.path} names the recovery writer. Only the Backup screen's file loads it, after a confirmation.`);
  }
  for (const file of code) {
    for (const token of FORBIDDEN_STORAGE_TOKENS) {
      if (checkedText.get(file).includes(token)) problems.push(`${file.path} contains "${token}" outside permitted storage operations.`);
    }
  }
  for (const file of code.filter((item) => !writers.includes(item))) {
    if (checkedText.get(file).includes(KEY_VALUE_WRITE_TOKEN)) problems.push(`${file.path} contains "${KEY_VALUE_WRITE_TOKEN}" outside permitted storage operations.`);
  }

  for (const file of screens) {
    if (!text(file).includes(STABLE_DATABASE)) problems.push(`${file.path} does not name the stable database, so a backup would not hold the stable product's data`);
    if (!text(file).includes(LEGACY_RECORD_PREFIX)) problems.push(`${file.path} does not name the records of the first version, so a backup would not hold them`);
    if (occurrences(file, '.localStorage') !== 1) problems.push(`${file.path}: expected exactly one place that reaches the browser's key-value storage, found ${occurrences(file, '.localStorage')}`);
    if (occurrences(file, '"readwrite"') !== 1) problems.push(`${file.path}: expected exactly one read-write transaction (the recovery into this product's own database), found ${occurrences(file, '"readwrite"')}`);
    if (text(file).includes('createObjectStore')) problems.push(`${file.path} creates an object store. The Backup screen's file creates no database: only the recovery writer may.`);
    // One argument: the database is opened at the version it has, so this file can neither create nor upgrade one.
    const opens = [...text(file).matchAll(/indexedDB\.open\(([^()]*)\)/g)].map((match) => match[1]);
    if (occurrences(file, 'indexedDB.open(') !== 1 || opens.length !== 1 || opens[0].includes(',')) problems.push(`${file.path}: expected exactly one request that opens a database, without a version. Found: ${opens.join(' | ') || 'none'}`);
    // The only other file this one asks for is the recovery writer.
    const requested = [...text(file).matchAll(/import\("\.\/([^"]+)"\)/g)].map((match) => `assets/${match[1]}`);
    if (occurrences(file, DYNAMIC_IMPORT_TOKEN) !== 1 || requested.length !== 1 || !writers.some((writer) => writer.path === requested[0])) {
      problems.push(`${file.path}: expected exactly one dynamic import, of the recovery writer. Found ${occurrences(file, DYNAMIC_IMPORT_TOKEN)}: ${requested.join(', ') || 'none that names a file of this build'}`);
    }
  }
  for (const file of writers) {
    if (entryScripts.includes(file.path)) problems.push(`${file.path}: the recovery writer is an entry script; it must be loaded after a confirmation`);
    if (text(file).includes(EXPERIMENTAL_MARKER)) problems.push(`${file.path}: the recovery writer holds an experimental screen. It is a writer and nothing else.`);
    if (occurrences(file, KEY_VALUE_WRITE_TOKEN) !== 1 || occurrences(file, '.setItem(') !== 1) problems.push(`${file.path}: expected exactly one call that writes a key-value record, found ${occurrences(file, KEY_VALUE_WRITE_TOKEN)}`);
    if (occurrences(file, '.localStorage') !== 1) problems.push(`${file.path}: expected exactly one place that reaches the browser's key-value storage, found ${occurrences(file, '.localStorage')}`);
    if (occurrences(file, '"readwrite"') !== 1) problems.push(`${file.path}: expected exactly one read-write transaction (the recovery into the stable database), found ${occurrences(file, '"readwrite"')}`);
    if (text(file).includes('indexedDB')) problems.push(`${file.path}: the recovery writer requests a database itself. It may only use the reader's request, which names no version, so that it can neither create nor upgrade a database.`);
    if (text(file).includes('createObjectStore')) problems.push(`${file.path} creates an object store. The recovery writer creates no database: only the product that owns it does.`);
  }
  problems.push(...scanTokens(experimentalDir, screens, [...NETWORK_TOKENS, ...FEATURE_TOKENS]));
  problems.push(...scanTokens(experimentalDir, writers, [...NETWORK_TOKENS, DYNAMIC_IMPORT_TOKEN, ...FEATURE_TOKENS]));
  return problems;
}

/**
 * Gate 9. Model storage of the experimental build (ENG-V3-R1B).
 *
 * The speech model shares the browser's storage for this site with the learning data of
 * every version. This gate keeps what touches that storage in its files:
 *
 * - one file asks the browser's storage manager, and it is the Pronunciation screen's
 *   file: one estimate, one question whether the data is kept, and one request to keep it;
 * - the same file holds the one request for a browser lock and the one place that
 *   confirms a download;
 * - the model cache is named in that file and in the recognizer's Worker, and nowhere
 *   else, and no other file names the browser's cache storage at all;
 * - no file calls the cache storage by its global name: every use goes through the model
 *   store, which names the one model cache, so no file lists the site's caches, and none
 *   opens or deletes another one;
 * - no file uses the site's private file system or a storage bucket.
 *
 * A gate on built files cannot see which entry a call removes, or whether a number was
 * compared before a download. The tests of the feature and the browser acceptance test
 * show that: they compare the whole storage of the site before and after.
 */
function gateModelStorage({ experimentalDir, experimentalFiles }) {
  const problems = [];
  const code = experimentalFiles.filter((file) => isCode(file.path));
  const text = (file) => readFileSync(join(experimentalDir, file.path), 'utf8');
  const occurrences = (file, token) => text(file).split(token).length - 1;
  const matches = (file, pattern) => (text(file).match(pattern) ?? []).length;

  const screens = code.filter((file) => text(file).includes(SPEECH_SCREEN));
  if (screens.length !== 1) problems.push(`expected exactly one file that holds the Pronunciation screen, found ${screens.length}`);
  const workers = code.filter((file) => WORKER_FILE.test(file.path));

  for (const file of code.filter((item) => !screens.includes(item))) {
    for (const token of MODEL_STORAGE_TOKENS) {
      if (text(file).includes(token)) problems.push(`${file.path} contains "${token}". Only the Pronunciation screen's file asks the browser about this site's storage and takes the lock of the model cache.`);
    }
    if (/navigator\??\.(?:storage|locks)\b/.test(text(file))) problems.push(`${file.path} reaches the browser's storage manager or lock manager. Only the Pronunciation screen's file does.`);
  }
  for (const file of screens) {
    for (const token of STORAGE_MANAGER_CALLS) {
      if (occurrences(file, token) !== 1) problems.push(`${file.path}: expected exactly one "${token}", found ${occurrences(file, token)}`);
    }
    const managers = matches(file, /navigator\??\.storage\b/g);
    if (managers !== 1) problems.push(`${file.path}: expected exactly one place that reaches the browser's storage manager, found ${managers}`);
    const lockManagers = matches(file, /navigator\??\.locks\b/g);
    if (lockManagers !== 1) problems.push(`${file.path}: expected exactly one place that reaches the browser's lock manager, found ${lockManagers}`);
    if (occurrences(file, LOCK_REQUEST_TOKEN) !== 1) problems.push(`${file.path}: expected exactly one request for a browser lock, found ${occurrences(file, LOCK_REQUEST_TOKEN)}`);
    if (occurrences(file, CONFIRMED_DOWNLOAD_TOKEN) !== 1) problems.push(`${file.path}: expected exactly one place that confirms a download, found ${occurrences(file, CONFIRMED_DOWNLOAD_TOKEN)}`);
  }

  for (const file of code.filter((item) => !screens.includes(item) && !workers.includes(item))) {
    if (text(file).includes(MODEL_CACHE_TOKEN)) problems.push(`${file.path} names the model cache. Only the Pronunciation screen's file and the recognizer's Worker do.`);
    if (/\bcaches\b/.test(text(file))) problems.push(`${file.path} names the browser's cache storage. Only the Pronunciation screen's file and the recognizer's Worker use it, for the model cache.`);
  }
  for (const file of [...screens, ...workers]) {
    if (!text(file).includes(MODEL_CACHE_TOKEN)) problems.push(`${file.path} does not name the model cache, so it would use another one`);
  }
  for (const file of code) {
    if (/\bcaches\s*\.\s*[A-Za-z_$]/.test(text(file))) problems.push(`${file.path} calls the browser's cache storage by its global name. Every use goes through the model store, which names the one model cache: no file lists, opens or deletes a cache directly.`);
    for (const token of OTHER_SITE_STORAGE_TOKENS) {
      if (text(file).includes(token)) problems.push(`${file.path} contains "${token}". This product keeps nothing in the site's private file system or in a storage bucket.`);
    }
  }
  return problems;
}

/**
 * Runs every gate. `siteDir` is the assembled site and `experimentalDir` the build of
 * the experimental product; both are relative to `root`.
 */
export async function runProductGates({ site, siteDir, experimentalDir, locks, root = repoRoot }) {
  const { siteLock, catalogLock, promotion } = locks;
  // The pinned list of the checked-out sources, also when the builds lie in another folder.
  const pinned = readPinned();
  const sitePath = join(root, siteDir);
  const experimentalPath = join(root, experimentalDir);
  const missing = [sitePath, experimentalPath].filter((path) => !existsSync(join(path, 'index.html')));
  if (missing.length) {
    return [{ id: 'inputs', title: 'Built and assembled inputs', problems: missing.map((path) => `missing ${join(path, 'index.html')}: build and assemble first (npm run build:site, npm run build:v3)`) }];
  }

  const siteFiles = await inventory(sitePath);
  const experimentalFiles = await inventory(experimentalPath);
  const stableRoute = routeOf(site, STABLE_PRODUCT);
  const publishedExperimental = site.routes.find((route) => route.product === EXPERIMENTAL_PRODUCT && route.publish);
  const stableDir = join(sitePath, stableRoute.path);
  const stableFiles = productFiles(site, siteFiles, STABLE_PRODUCT).map((file) => ({ ...file, path: file.path.slice(stableRoute.path.length) }));
  // Derive the v3 expectation from the checked-out sources, never from the build under test.
  // The stable release lock and the overlay's baseline pin are still enforced independently.
  const effective = await buildProductContent(EXPERIMENTAL_PRODUCT);
  const experimentalCatalog = {
    manifestBytes: Buffer.byteLength(jsonText(effective.manifest)),
    manifestSha256: sha256(jsonText(effective.manifest)),
    packs: effective.assets.map(asset => ({ url: asset.url, bytes: Buffer.byteLength(asset.text), sha256: sha256(asset.text) }))
  };

  return [
    {
      id: 'released-site-lock',
      title: promotion ? `Promoted site: ${promotion.files.length} files, exact paths, sizes and SHA-256, v3 build and pinned assets` : `Released-site lock: ${siteLock.files.length} files of ${siteLock.release.milestone ?? siteLock.release}, exact paths, sizes and SHA-256${publishedExperimental ? `; below ${publishedExperimental.path} exactly the experimental build and its ${declaredModelAssets(pinned).length} declared model files` : ''}`,
      problems: gateReleasedSite({ site, siteFiles, siteDir: sitePath, experimentalFiles, siteLock, promotion, modelAssets: declaredModelAssets(pinned) })
    },
    { id: 'unpublished-routes', title: 'No file at the path of an unpublished route', problems: gateUnpublished({ site, siteFiles }) },
    { id: 'stable-chunks', title: 'Stable product: exactly one script and one stylesheet, no lazy chunk', problems: gateStableChunks({ stableDir, stableFiles }) },
    {
      id: 'stable-tokens',
      title: 'Stable product: no speech, model, Worker, remote-runtime, key-value storage, storage-manager, lock or experimental-product token',
      problems: scanTokens(stableDir, stableFiles, [...FEATURE_TOKENS, ...EXPERIMENTAL_TOKENS, ...STABLE_STORAGE_TOKENS, ...MODEL_STORAGE_TOKENS])
    },
    { id: 'stable-content', title: `Stable product: released manifest, all ${catalogLock.packs.length} packs and ordered identities`, problems: stableContentProblems(stableFiles, stableDir, catalogLock) },
    {
      id: 'experimental-content',
      title: `Experimental product: exact manifest and all ${experimentalCatalog.packs.length} packs from the validated v3 field-correction ledger`,
      problems: contentProblems(experimentalFiles, experimentalPath, experimentalCatalog, promotion ? 'data-v3' : 'data')
    },
    {
      id: 'experimental-build',
      title: 'v3: own database and base path, entry navigation and page policy, lazy speech feature, pinned runtime, no model file in the build, only reviewed report and attribution links',
      problems: gateExperimentalBuild({ site, experimentalDir: experimentalPath, experimentalFiles, pinned })
    },
    {
      id: 'experimental-backup',
      title: 'Experimental product: backup in one lazy file, one recovery writer loaded by it alone, other products\' storage named in those two only, one legacy writer, namespace-bound layout preferences, no database deletion, no backup network request',
      problems: gateExperimentalBackup({ site, experimentalDir: experimentalPath, experimentalFiles })
    },
    {
      id: 'experimental-model-storage',
      title: 'Experimental product: storage manager, lock and download confirmation in the Pronunciation screen\'s file alone, the model cache named there and in the Worker only, no direct call on the cache storage',
      problems: gateModelStorage({ experimentalDir: experimentalPath, experimentalFiles })
    }
  ];
}

/** Prints the results and returns true when every gate passed. */
export function reportGates(results, log = console.log) {
  for (const gate of results) {
    log(`${gate.problems.length ? 'FAIL' : 'pass'}  ${gate.title}`);
    for (const problem of gate.problems) log(`      - ${problem}`);
  }
  return results.every((gate) => !gate.problems.length);
}
