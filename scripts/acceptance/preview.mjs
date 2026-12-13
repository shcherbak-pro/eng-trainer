// First-use test of the published test preview (ENG-V3-PREVIEW-01).
//
// It runs the first-use flow of the experimental product in a real browser, from the
// files of the production assembly and under the real path of the site. Every browser
// profile is new and is thrown away, all learning data in it is made up by this script,
// and the speech is a synthetic clip.
//
//   node scripts/acceptance/preview.mjs <chromium|firefox> --audio <clip.wav> --expect "<the words in the clip>" [mode] [--out <result.json>]
//
// Modes, one of:
//   (none)                site-dist/ on a local server that sends no policy header, as GitHub Pages does
//   --rehearse-origin     Firefox only. site-dist/ answered by this script at the address of the approved
//                         deployment: the browser sees the real origin, scheme and path, and every request
//                         is answered here or refused. Chromium asks for the recorder's worklet script past
//                         the test's interception, so it cannot run this mode to its end.
//   --live                the published site itself, at the address of the approved deployment
//
// Before the first two: npm run build && npm run build:v3 && npm run build:v1 && npm run prototype:model && npm run assemble
//
// Playwright is not a dependency of this repository. Name an installed copy:
//   PROBE_PLAYWRIGHT=<folder of a "playwright" package>   and, if needed, PLAYWRIGHT_BROWSERS_PATH
//
// What it shows: direct navigation and reload, the notice and the first-use guidance, the
// page policy, the first installation from an empty model cache out of the hosted files,
// a cancelled download, recognition of the clip, a cancelled recording, the release of the
// microphone, reuse of the cache after a reload, removal of the model, learning data that
// stays as it was, and that no request leaves the site's origin. It ends with a short look
// at the stable product and at v1.
//
// It exits with 1 when a check fails. It changes no tracked file and no build.
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { PRODUCTION_SITE_DIR } from '../generated-dirs.mjs';
import { declaredModelAssets } from '../model-assets.mjs';
import { declaredPolicy, inlineScriptHashes, pagePolicy } from '../pronunciation-policy.mjs';
import { readPinned } from '../prototype/model-files.mjs';
import { repoRoot } from '../site-config.mjs';

// ---- Arguments -----------------------------------------------------------------------

const DEPLOYMENT = 'https://shcherbak-pro.github.io';
const SITE_BASE = '/eng-trainer/';
const [engine, ...rest] = process.argv.slice(2);
const option = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : undefined);
const audioFile = option('--audio');
const expectedWords = option('--expect');
const outFile = option('--out');
const mode = rest.includes('--live') ? 'live' : rest.includes('--rehearse-origin') ? 'rehearse-origin' : 'local';
if (!['chromium', 'firefox'].includes(engine) || !audioFile || !expectedWords || !process.env.PROBE_PLAYWRIGHT || (rest.includes('--live') && rest.includes('--rehearse-origin'))) {
  console.error('Usage: PROBE_PLAYWRIGHT=<playwright package> node scripts/acceptance/preview.mjs <chromium|firefox> --audio <clip.wav> --expect "<words>" [--rehearse-origin | --live] [--out <result.json>]');
  process.exit(2);
}
if (mode === 'rehearse-origin' && engine !== 'firefox') {
  console.error('--rehearse-origin runs in Firefox only: Chromium asks for the recorder\'s worklet script past the interception of this test, so the request would go to the real site.');
  process.exit(2);
}
const siteDir = join(repoRoot, PRODUCTION_SITE_DIR);
if (mode !== 'live' && !existsSync(join(siteDir, 'v3', 'index.html'))) {
  console.error(`${PRODUCTION_SITE_DIR}/v3/ is missing. Build and assemble first: npm run build && npm run build:v3 && npm run build:v1 && npm run prototype:model && npm run assemble`);
  process.exit(2);
}

const playwright = createRequire(import.meta.url)(process.env.PROBE_PLAYWRIGHT);
const pinned = readPinned();
const clip = readFileSync(resolve(audioFile));
const clipSeconds = (clip.length - 44) / 2 / 16000;
const recordSeconds = Math.min(18, Math.ceil(clipSeconds) + 1);
const words = (text) => text.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').trim().split(/\s+/).join(' ');
const sha256Of = (bytes) => createHash('sha256').update(bytes).digest('hex');
const delay = (ms) => new Promise((done) => setTimeout(done, ms));

// ---- Results --------------------------------------------------------------------------

const checks = [];
const notes = [];
function check(id, title, pass, detail = '') {
  checks.push({ id, title, pass: Boolean(pass), detail: String(detail).slice(0, 700) });
  console.log(`${pass ? 'pass' : 'FAIL'}  ${id}  ${title}${pass ? '' : `\n        ${String(detail).slice(0, 700)}`}`);
}
function note(text) {
  notes.push(text);
  console.log(`note  ${text}`);
}

// ---- Where the site is ----------------------------------------------------------------

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream'
};

/** The file of the assembled site for a path of the site, or null. A folder answers with its index.html, as on GitHub Pages. */
function siteFile(pathname) {
  if (!pathname.startsWith(SITE_BASE)) return null;
  let relative;
  try {
    relative = decodeURIComponent(pathname.slice(SITE_BASE.length));
  } catch {
    return null;
  }
  const full = normalize(join(siteDir, relative));
  if (full !== siteDir && !full.startsWith(siteDir + sep)) return null;
  if (existsSync(full) && statSync(full).isDirectory()) {
    // A folder without its trailing slash is a redirect on GitHub Pages. The test never asks for one.
    const index = join(full, 'index.html');
    return pathname.endsWith('/') && existsSync(index) ? index : null;
  }
  return existsSync(full) ? full : null;
}

let server = null;
let origin = DEPLOYMENT;
if (mode === 'local') {
  // Static files and nothing else: no Content-Security-Policy, COOP or COEP header, as on GitHub Pages.
  server = createServer((request, response) => {
    const file = siteFile(new URL(request.url, 'http://localhost').pathname);
    if (!file || !['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Not found');
      return;
    }
    const bytes = readFileSync(file);
    response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Content-Length': bytes.length });
    response.end(request.method === 'HEAD' ? undefined : bytes);
  });
  origin = await new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${server.address().port}`)));
}
const siteUrl = `${origin}${SITE_BASE}`;
const previewUrl = `${siteUrl}v3/`;
const MODEL_PATH = `${SITE_BASE}v3/models/${pinned.model.id}/`;

// ---- Browser --------------------------------------------------------------------------

/** A synthetic microphone for Firefox: the clip, played into a stream. Chromium plays the file itself. */
const syntheticMicrophone = `(() => {
  const clip = Uint8Array.from(atob(${JSON.stringify(clip.toString('base64'))}), (c) => c.charCodeAt(0));
  const view = new DataView(clip.buffer);
  const samples = new Float32Array((clip.length - 44) / 2);
  for (let i = 0; i < samples.length; i += 1) samples[i] = view.getInt16(44 + i * 2, true) / 32768;
  const Context = window.AudioContext;
  navigator.mediaDevices.getUserMedia = async () => {
    const context = new Context();
    const buffer = context.createBuffer(1, samples.length, 16000);
    buffer.copyToChannel(samples, 0);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const destination = context.createMediaStreamDestination();
    source.connect(destination);
    source.start();
    return destination.stream;
  };
})();`;

/** Counts microphone requests, keeps the tracks and the recorder's audio contexts, and collects policy violations. */
const instrumentation = `(() => {
  window.__microphoneRequests = 0;
  window.__tracks = [];
  window.__contexts = [];
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (constraints) => {
    window.__microphoneRequests += 1;
    const stream = await real(constraints);
    window.__tracks.push(...stream.getTracks());
    return stream;
  };
  const Real = window.AudioContext;
  window.AudioContext = class extends Real {
    constructor(options) {
      super(options);
      if (options && options.sampleRate === 16000) window.__contexts.push(this);
    }
  };
  window.__violations = [];
  document.addEventListener('securitypolicyviolation', (event) => window.__violations.push({ directive: event.effectiveDirective, blocked: event.blockedURI }));
})();`;

async function launch() {
  if (engine === 'chromium') {
    // The file is the microphone, and the permission question is answered with "allow".
    return playwright.chromium.launch({ args: ['--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${resolve(audioFile)}%noloop`, '--use-fake-ui-for-media-stream'] });
  }
  return playwright.firefox.launch({ firefoxUserPrefs: { 'media.navigator.streams.fake': true, 'media.navigator.permission.disabled': true, 'media.autoplay.default': 0, 'media.autoplay.blocking_policy': 0 } });
}

const browser = await launch();
const browserVersion = browser.version();
/** Every request of the profile: address, kind, and the answer's status once it is known. */
const requests = [];
/** Requests that were not answered from this computer although the mode allows none to leave it. */
const escaped = [];
const violations = [];
const consoleLines = [];

async function newProfile() {
  const context = await browser.newContext();
  context.on('request', (request) => requests.push({ url: request.url(), type: request.resourceType(), at: requests.length }));
  context.on('response', (response) => {
    const entry = [...requests].reverse().find((item) => item.url === response.url() && item.status === undefined);
    if (entry) entry.status = response.status();
  });
  if (mode === 'rehearse-origin') {
    // The approved deployment, answered from the assembled files. Nothing else is answered at all.
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== DEPLOYMENT) {
        escaped.push(route.request().url());
        await route.abort();
        return;
      }
      const file = siteFile(url.pathname);
      if (!file) {
        await route.fulfill({ status: 404, contentType: 'text/plain; charset=utf-8', body: 'Not found' });
        return;
      }
      await route.fulfill({ status: 200, contentType: TYPES[extname(file)] ?? 'application/octet-stream', body: readFileSync(file) });
    });
  }
  if (engine === 'firefox') await context.addInitScript(syntheticMicrophone);
  await context.addInitScript(instrumentation);
  const page = await context.newPage();
  page.on('console', (message) => consoleLines.push(`${message.type()}: ${message.text()}`.slice(0, 300)));
  page.on('pageerror', (error) => consoleLines.push(`pageerror: ${String(error).slice(0, 300)}`));
  return { context, page };
}

const SCREEN = '[data-experimental-feature="pronunciation-prototype"]';
const textOf = async (page, selector) => ((await page.textContent(selector).catch(() => '')) ?? '').replace(/\s+/g, ' ').trim();
async function waitPhase(page, name, timeout = 30000) {
  try {
    await page.waitForSelector(`${SCREEN}[data-phase="${name}"]`, { timeout });
  } catch (error) {
    const seen = await page.evaluate(() => ({
      phase: document.querySelector('[data-experimental-feature]')?.getAttribute('data-phase') ?? 'the screen is not shown',
      model: (document.querySelector('[data-model-state]')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      notice: (document.querySelector('.notice--error')?.textContent ?? '').replace(/\s+/g, ' ').trim()
    })).catch(() => ({ phase: 'the page did not answer' }));
    throw new Error(`The screen did not reach "${name}" in ${timeout / 1000} s. It shows: ${JSON.stringify(seen)}. (${String(error).split('\n')[0]})`);
  }
}
async function collectViolations(page) {
  violations.push(...(await page.evaluate(() => window.__violations.splice(0)).catch(() => [])));
}
/** Goes to an address of the site. Violations of the page that is left are collected first. */
async function go(page, url) {
  await collectViolations(page);
  await page.goto(url);
}
async function reload(page) {
  await collectViolations(page);
  await page.reload();
}
const settledScreen = (page) => page.waitForSelector(`${SCREEN}:not([data-phase="checking"])`, { timeout: 30000 });
const requestsSince = (from) => requests.slice(from).map((entry) => entry.url).filter((url) => !/^(?:blob|data):/.test(url));
const pathsSince = (from) => requestsSince(from).map((url) => new URL(url).pathname);
const modelPathsSince = (from) => pathsSince(from).filter((path) => path.startsWith(MODEL_PATH)).map((path) => path.slice(MODEL_PATH.length));

const cacheState = (page) => page.evaluate(async () => {
  const entries = {};
  for (const name of await caches.keys()) entries[name] = (await (await caches.open(name)).keys()).length;
  return entries;
});
const snapshotDatabase = (page, name) => page.evaluate(async (databaseName) => {
  if (!(await indexedDB.databases()).some((db) => db.name === databaseName)) return null;
  const db = await new Promise((resolveOpen, reject) => { const request = indexedDB.open(databaseName); request.onsuccess = () => resolveOpen(request.result); request.onerror = () => reject(request.error); });
  const stores = {};
  for (const store of [...db.objectStoreNames].sort()) {
    const transaction = db.transaction(store, 'readonly');
    const read = (request) => new Promise((resolveRead, reject) => { request.onsuccess = () => resolveRead(request.result); request.onerror = () => reject(request.error); });
    const keys = await read(transaction.objectStore(store).getAllKeys());
    const values = await read(transaction.objectStore(store).getAll());
    stores[store] = keys.map((key, index) => [String(key), values[index]]);
  }
  const version = db.version;
  db.close();
  return JSON.stringify({ version, stores });
}, name);
const digest = (value) => sha256Of(JSON.stringify(value)).slice(0, 16);
/**
 * The learning data of every version, as one digest per record: the database of the stable
 * product, the database of the preview, and the key-value storage, which v1 uses.
 */
async function learningData(page) {
  const records = {};
  for (const [label, name] of [['v2', 'eng-trainer-v2'], ['v3', 'eng-trainer-v3']]) {
    const stored = await snapshotDatabase(page, name);
    if (stored === null) continue;
    const { version, stores } = JSON.parse(stored);
    records[`${label} version`] = String(version);
    for (const [store, rows] of Object.entries(stores)) for (const [key, value] of rows) records[`${label} ${store}/${key}`] = digest(value);
  }
  for (const [key, value] of await page.evaluate(() => Object.entries(localStorage))) records[`key-value ${key}`] = digest(value);
  return records;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** The records that differ between two readings of the learning data. */
const changedRecords = (before, after) => [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => before[key] !== after[key]).sort();
const dataSummary = (records) => `${Object.keys(records).filter((key) => key.startsWith('v2 ')).length} records of the stable product, ${Object.keys(records).filter((key) => key.startsWith('v3 ')).length} of the preview, ${Object.keys(records).filter((key) => key.startsWith('key-value ')).length} in the key-value storage`;
const released = (page) => page.evaluate(() => ({ tracks: window.__tracks.map((track) => track.readyState), contexts: window.__contexts.map((context) => context.state), requests: window.__microphoneRequests }));

/** Marks the first phrase of the Phrases screen as learned, and waits until it is saved. */
async function markLearned(page) {
  const mark = page.getByRole('button', { name: 'Mark as learned', exact: true }).first();
  await mark.waitFor({ timeout: 30000 });
  await mark.click();
  await page.getByRole('button', { name: 'Mark as not learned', exact: true }).first().waitFor({ timeout: 15000 });
  // Longer than a save takes.
  await page.waitForTimeout(1500);
}

async function startDownload(page) {
  await page.click('[data-action="install-model"]');
  await page.waitForSelector('dialog[data-install-confirm="open"]', { timeout: 15000 });
  await page.check('[data-control="backup-acknowledged"]');
  await page.click('[data-action="confirm-install"]');
}

/** Records the clip and returns the outcome. A recording that gives other words is tried again, and every attempt is reported. */
async function recognizeClip(page, id) {
  const attempts = [];
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await page.click('[data-action="record"]');
    await waitPhase(page, 'recording', 20000);
    if (attempt === 1) {
      await page.waitForSelector('[data-input-state="sound"]', { timeout: 8000 }).catch(() => undefined);
      attempts.input = await page.getAttribute('[data-input-level]', 'data-input-state').catch(() => null);
      attempts.microphone = await textOf(page, '[data-active-microphone]');
    }
    await page.waitForTimeout(recordSeconds * 1000);
    await page.click('[data-action="stop"]');
    await waitPhase(page, 'ready', 90000);
    const outcome = { kind: await page.getAttribute('[data-outcome]', 'data-outcome'), text: await textOf(page, '[data-heard-text]'), timing: await textOf(page, '[data-timing]') };
    attempts.push(outcome);
    if (outcome.kind === 'heard' && words(outcome.text) === words(expectedWords)) break;
  }
  if (attempts.length > 1) note(`${id}: the clip was recognized at attempt ${attempts.length} of 3. Earlier attempts: ${JSON.stringify(attempts.slice(0, -1))}`);
  return attempts;
}

// ---- The first-use flow ---------------------------------------------------------------

let failure = null;
try {
  const { context, page } = await newProfile();

  // Learning data first, so that its preservation can be shown: one phrase marked as learned in the
  // stable product and one in the preview. Both databases then exist in this profile.
  await page.goto(`${siteUrl}#phrases`);
  await markLearned(page);

  // P1: direct navigation to the preview's address.
  const start = requests.length;
  const response = await page.goto(previewUrl);
  await page.waitForSelector('.app-shell', { timeout: 30000 });
  const html = await (mode === 'rehearse-origin' ? Promise.resolve(readFileSync(join(siteDir, 'v3', 'index.html'), 'utf8')) : (await fetch(previewUrl)).text());
  const banner = await textOf(page, '[data-preview-banner]');
  check('P1', 'direct navigation to the preview opens the application, with its title and its "Experimental v3" banner',
    response.status() === 200 && (await page.title()) === 'English Assessment Trainer (experimental v3)' && banner.startsWith('Experimental v3. A public test preview, not the stable trainer.') && (await page.isVisible('[data-preview-banner]')),
    `status ${response.status()}, title "${await page.title()}", banner "${banner}"`);
  check('P2', 'the entry page names its product, asks not to be listed, and declares exactly the committed page policy before its first script',
    html.includes('<meta name="eng-trainer-product" content="experimental-v3">') && html.includes('<meta name="robots" content="noindex, nofollow">') && declaredPolicy(html) === pagePolicy(inlineScriptHashes(html)) && html.indexOf('http-equiv="Content-Security-Policy"') < html.indexOf('<script'),
    `declared: ${declaredPolicy(html)}`);
  check('P3', 'every file of the entry page comes from below the preview\'s own path',
    pathsSince(start).length > 3 && pathsSince(start).every((path) => path.startsWith(`${SITE_BASE}v3/`)), pathsSince(start).join(', '));

  await go(page, `${previewUrl}#phrases`);
  await markLearned(page);
  const seeded = await learningData(page);
  check('P4', 'the profile holds made-up learning data of the stable product and of the preview before anything is installed', 'v2 version' in seeded && 'v3 version' in seeded && Object.keys(seeded).some((key) => /^v2 progress\//.test(key)) && Object.keys(seeded).some((key) => /^v3 progress\//.test(key)), dataSummary(seeded));

  // P5, P6: the banner leads to the screen; the screen survives a reload; notice and guidance.
  await page.click('[data-preview-banner] a[href="#pronunciation"]');
  await settledScreen(page);
  await reload(page);
  await settledScreen(page);
  check('P5', 'the banner\'s link opens the Pronunciation screen, and a reload of that address shows it again',
    new URL(page.url()).hash === '#pronunciation' && (await page.isVisible('[data-preview-banner]')) && (await page.getAttribute(SCREEN, 'data-phase')) === 'no-model', `${page.url()} phase ${await page.getAttribute(SCREEN, 'data-phase')}`);
  // The reading that everything later is compared with. It is taken on this screen, because the
  // application remembers the screen that was open last, as one of its settings.
  await page.waitForTimeout(1500);
  const dataBefore = await learningData(page);
  const guide = Object.fromEntries(await page.$$eval('[data-first-use] [data-guide]', (items) => items.map((item) => [item.getAttribute('data-guide'), item.textContent.replace(/\s+/g, ' ').trim()])));
  const noticeText = await textOf(page, `${SCREEN} .notice`);
  check('P6', 'the screen opens with the "Experimental v3" notice: experimental, a public address, recognized on this device, a result can be empty or wrong and is not a score',
    noticeText.includes('Experimental v3: a test preview') && noticeText.includes('Its address is public') && noticeText.includes('Only the latest recording is held in this page for replay. It is not saved or uploaded.') && noticeText.includes('It can be empty or wrong, also when you spoke clearly. It is not a score of your pronunciation.'), noticeText);
  check('P7', 'the first-use guidance names the profile and the backup, the size of the download, the microphone, the tested browsers, the limits and where to report',
    same(Object.keys(guide), ['profile', 'model', 'microphone', 'browsers', 'limits', 'report']) && guide.profile.includes('use a separate browser profile') && guide.profile.includes('save a backup file first') && guide.model.includes('one download of 46.8 MB from this site') && guide.browsers.includes('Safari and phones have not been tested') &&
      (await page.getAttribute('[data-guide-link="backup"]', 'href')) === '#backup' && (await page.getAttribute('[data-guide-link="report"]', 'href')) === 'https://github.com/shcherbak-pro/eng-trainer/issues', JSON.stringify(guide));
  const licences = await page.$$eval('[data-model-fact="licences"] a', (links) => links.map((link) => link.href));
  const licenceAnswers = [];
  for (const href of licences) licenceAnswers.push(await page.evaluate(async (address) => { const answer = await fetch(address); return { status: answer.status, begins: (await answer.text()).slice(0, 44).replace(/\s+/g, ' ') }; }, href));
  check('P8', 'the three licence notices are files of the site, and each answers with its text',
    licences.length === 3 && licences.every((href) => href.startsWith(`${previewUrl}assets/`)) && licenceAnswers.every((answer) => answer.status === 200) && licenceAnswers[0].begins.startsWith('Moonshine Tiny (English)') && licenceAnswers[1].begins.startsWith('MIT License Copyright (c) Microsoft') && licenceAnswers[2].begins.startsWith('THIRD PARTY SOFTWARE NOTICES'),
    JSON.stringify(licenceAnswers));

  // P9: before a download nothing of the model is in the profile, and nothing was asked for.
  const emptyCache = await cacheState(page);
  check('P9', 'before a download the model cache is empty, no model file was requested and the microphone was not asked for',
    Object.values(emptyCache).every((count) => count === 0) && modelPathsSince(0).length === 0 && (await released(page)).requests === 0 && !requests.some((entry) => /\.wasm$|recognizer\.worker-/.test(new URL(entry.url).pathname)),
    `${JSON.stringify(emptyCache)}; model requests: ${modelPathsSince(0).join(', ') || 'none'}`);
  const offer = await textOf(page, '[data-action="install-model"]');
  check('P10', 'the download is offered at this address, with its size', offer === 'Download and install (46.8 MB)', `button: "${offer}"; model state: ${await textOf(page, '[data-model-state]')}`);

  // P11: the question, closed without a download.
  await page.click('[data-action="install-model"]');
  await page.waitForSelector('dialog[data-install-confirm="open"]', { timeout: 15000 });
  const confirmDisabled = await page.isDisabled('[data-action="confirm-install"]');
  await page.click('[data-action="cancel-install-confirm"]');
  await page.waitForSelector('dialog[data-install-confirm="closed"]', { state: 'attached', timeout: 15000 });
  check('P11', 'the download starts only after the confirmation: the question can be closed, its button is disabled until the statement about a backup, and nothing was requested',
    confirmDisabled && modelPathsSince(0).length === 0 && (await page.getAttribute(SCREEN, 'data-phase')) === 'no-model', `disabled ${confirmDisabled}; model requests ${modelPathsSince(0).length}`);

  // P12: a download that is cancelled leaves nothing usable. One file is held back so that the cancellation always comes in time.
  let held = null;
  const MODEL_FILES = `**${MODEL_PATH}**`;
  const holdFirst = async (route) => {
    if (held) return route.fallback();
    held = route;
  };
  await page.route(MODEL_FILES, holdFirst);
  let from = requests.length;
  await startDownload(page);
  await waitPhase(page, 'installing', 20000);
  for (let waited = 0; waited < 300 && !held; waited += 1) await delay(100);
  await page.click('[data-action="cancel-install"]');
  await waitPhase(page, 'no-model', 30000);
  await held?.abort().catch(() => undefined);
  await page.unroute(MODEL_FILES, holdFirst);
  await page.waitForTimeout(500);
  const afterCancel = await cacheState(page);
  const cancelledState = await textOf(page, '[data-storage-fact="installation"]');
  const offeredAgain = await page.isVisible('[data-action="install-model"]');
  const changedByCancel = changedRecords(dataBefore, await learningData(page));
  check('P12', 'a cancelled download leaves no model in the browser, the download is offered again, and the learning data is as it was',
    Boolean(held) && Object.values(afterCancel).every((count) => count === 0) && cancelledState === 'Not in this browser.' && offeredAgain && changedByCancel.length === 0,
    `held ${held ? new URL(held.request().url()).pathname.slice(MODEL_PATH.length) : 'nothing'}; cache ${JSON.stringify(afterCancel)}; "${cancelledState}"; offered again: ${offeredAgain}; changed records: ${changedByCancel.join(', ') || 'none'}; asked: ${modelPathsSince(from).join(', ')}`);

  // P13: the first installation, from the hosted files, into the empty cache.
  from = requests.length;
  const installStarted = Date.now();
  await startDownload(page);
  await waitPhase(page, 'ready', 240000);
  const installSeconds = Math.round((Date.now() - installStarted) / 100) / 10;
  const asked = modelPathsSince(from);
  const expectedFiles = pinned.model.files.map((file) => file.path);
  const runtimeAsked = pathsSince(from).filter((path) => path.endsWith('.wasm'));
  const statuses = requests.slice(from).filter((entry) => new URL(entry.url).pathname.startsWith(MODEL_PATH) || entry.url.endsWith('.wasm')).map((entry) => entry.status);
  check('P13', 'the first installation downloads exactly the pinned files from the preview\'s own path, each once, and the model loads',
    same([...asked].sort(), [...expectedFiles].sort()) && runtimeAsked.length === 1 && runtimeAsked[0].startsWith(`${SITE_BASE}v3/assets/ort-wasm-simd-threaded-`) && statuses.every((status) => status === 200),
    `asked: ${asked.join(', ')}; runtime: ${runtimeAsked.join(', ')}; statuses: ${statuses.join(', ')}`);
  note(`${mode}: the installation took ${installSeconds} s (${engine} ${browserVersion}).`);
  const installedCache = await cacheState(page);
  const installation = await textOf(page, '[data-storage-fact="installation"]');
  check('P14', 'the installed model is in the one model cache, complete',
    same(Object.keys(installedCache), ['eng-trainer-v3-models']) && installedCache['eng-trainer-v3-models'] >= expectedFiles.length + 1 && installation.startsWith('Installed, 46.8 MB.'), `${JSON.stringify(installedCache)}; "${installation}"`);
  await page.click('[data-action="check-files"]');
  await page.waitForSelector('[data-files-checked], [data-file-problems]', { timeout: 120000 });
  check('P15', 'a check of the installed files finds every one to be the pinned file, by size and SHA-256', await page.isVisible('[data-files-checked]'), await textOf(page, '[data-files-checked], [data-file-problems]'));
  const workerScripts = pathsSince(0).filter((path) => /recognizer\.worker-/.test(path));
  check('P16', 'the recognizer\'s Worker was started from the preview\'s own path, and one Worker runs',
    workerScripts.length >= 1 && workerScripts.every((path) => /^\/eng-trainer\/v3\/assets\/recognizer\.worker-[\w-]+\.js$/.test(path)) && page.workers().length === 1, `${workerScripts.join(', ')}; workers: ${page.workers().length}`);

  // P17 to P19: recognition of the clip, on the device.
  from = requests.length;
  const first = await recognizeClip(page, 'P17');
  const heard = first.at(-1);
  check('P17', `the synthetic clip is recognized: "${expectedWords}"`, heard.kind === 'heard' && words(heard.text) === words(expectedWords), JSON.stringify(first));
  check('P18', 'while recording, the screen names the microphone and shows that sound arrives', first.input === 'sound' && first.microphone.startsWith('Recording from:'), `input "${first.input}", "${first.microphone}"`);
  check('P19', 'recording and recognizing made no request at all: the audio stays on the device', requestsSince(from).length === 0, requestsSince(from).join(', '));
  let state = await released(page);
  check('P20', 'after a recording the microphone is released: its track has ended and the recorder\'s audio context is paused',
    state.requests === 1 && state.tracks.length > 0 && state.tracks.every((track) => track === 'ended') && state.contexts.every((item) => item !== 'running'), JSON.stringify(state));

  // P21: a recording that is cancelled.
  await page.click('[data-action="record"]');
  await waitPhase(page, 'recording', 20000);
  await page.waitForTimeout(1200);
  await page.click('[data-action="cancel"]');
  await waitPhase(page, 'ready', 20000);
  state = await released(page);
  check('P21', 'a cancelled recording gives no result and releases the microphone',
    (await page.getAttribute('[data-outcome]', 'data-outcome')) === 'none' && state.tracks.every((track) => track === 'ended') && state.contexts.every((item) => item !== 'running'), `${await page.getAttribute('[data-outcome]', 'data-outcome')} ${JSON.stringify(state)}`);

  // P22: leaving the screen ends the Worker.
  await page.evaluate(() => { window.location.hash = '#index'; });
  await page.waitForSelector(SCREEN, { state: 'detached', timeout: 15000 });
  await page.waitForTimeout(500);
  state = await released(page);
  check('P22', 'leaving the screen ends the recognizer\'s Worker and closes the recorder\'s audio context',
    page.workers().length === 0 && state.contexts.length > 0 && state.contexts.every((item) => item === 'closed') && state.tracks.every((track) => track === 'ended'), `workers: ${page.workers().length}; ${JSON.stringify(state)}`);

  // P23, P24: after a reload the installed model is used again, and nothing is downloaded.
  await go(page, `${previewUrl}#pronunciation`);
  await reload(page);
  await settledScreen(page);
  from = requests.length;
  const afterReload = { load: await page.isVisible('[data-action="load-model"]'), install: await page.isVisible('[data-action="install-model"]') };
  await page.click('[data-action="load-model"]');
  await waitPhase(page, 'ready', 120000);
  check('P23', 'after a reload the model is loaded from the browser\'s cache: no download is offered, and no model file and no runtime is requested',
    afterReload.load && !afterReload.install && modelPathsSince(from).length === 0 && pathsSince(from).every((path) => !path.endsWith('.wasm')), `${JSON.stringify(afterReload)}; requests: ${pathsSince(from).join(', ') || 'none'}`);
  const second = await recognizeClip(page, 'P24');
  check('P24', 'after the reload the clip is recognized again', second.at(-1).kind === 'heard' && words(second.at(-1).text) === words(expectedWords), JSON.stringify(second));

  // P25, P26: removal, and the learning data.
  await page.click('[data-action="delete-model"]');
  await page.waitForSelector(`${SCREEN}[data-phase="no-model"] [data-action="install-model"]`, { timeout: 30000 });
  const removed = await cacheState(page);
  check('P25', 'deleting the model empties the model cache, ends the Worker and offers the download again',
    Object.values(removed).every((count) => count === 0) && (await textOf(page, '[data-storage-fact="installation"]')) === 'Not in this browser.' && page.workers().length === 0, `${JSON.stringify(removed)}; workers ${page.workers().length}`);
  const dataAfter = await learningData(page);
  const changed = changedRecords(dataBefore, dataAfter);
  check('P26', 'after two installations, the recordings and the removal, every record of learning data is what it was before the first download', changed.length === 0 && Object.keys(dataAfter).length === Object.keys(dataBefore).length,
    changed.length ? `changed records: ${changed.join(', ')}` : dataSummary(dataAfter));

  // P27: the stable product and v1, briefly.
  from = requests.length;
  await go(page, siteUrl);
  await page.waitForSelector('.app-shell', { timeout: 30000 });
  const stable = { title: await page.title(), banner: await page.$('[data-preview-banner]'), previewLinks: await page.$$eval('a[href]', (links) => links.map((link) => link.getAttribute('href')).filter((href) => /\/v3\//.test(href))) };
  const stablePaths = pathsSince(from);
  check('P27', 'the stable product opens as before: its own title, no banner, no link to the preview, and no file of the preview or of the speech feature',
    stable.title === 'English Assessment Trainer' && stable.banner === null && stable.previewLinks.length === 0 && stablePaths.every((path) => !path.startsWith(`${SITE_BASE}v3/`) && !/\.wasm$|recognizer|PronunciationPage|\/models\//.test(path)), `${JSON.stringify({ title: stable.title, links: stable.previewLinks })}; ${stablePaths.join(', ')}`);
  const beforeV1 = requests.length;
  await go(page, `${siteUrl}v1/`);
  // v1 shows a short loading line first and its screens a moment later: wait for the screens.
  await page.waitForFunction(() => document.body.innerText.trim().length > 200, null, { timeout: 30000 }).catch(() => undefined);
  const v1 = await page.evaluate(() => ({ text: document.body.innerText.replace(/\s+/g, ' ').trim(), toPreview: [...document.querySelectorAll('a[href]')].map((link) => link.getAttribute('href')).filter((href) => /\/v3\//.test(href)) }));
  check('P28', 'the previous version (v1) opens with its screens, and has no link to the preview', (await page.title()).length > 0 && v1.text.length > 200 && v1.toPreview.length === 0 && (await page.$('[data-preview-banner]')) === null,
    `title "${await page.title()}", ${v1.text.length} characters of text, links to the preview: ${v1.toPreview.join(', ') || 'none'}`);
  await collectViolations(page);

  // P29, P30: the whole session.
  const elsewhere = (list) => list.map((entry) => entry.url).filter((url) => !/^(?:blob|data):/.test(url) && new URL(url).origin !== origin);
  const offOrigin = elsewhere(requests.slice(0, beforeV1));
  check('P29', 'the preview and the stable product made no request to another origin than the site\'s own, in the whole session', beforeV1 > 20 && offOrigin.length === 0, offOrigin.join(', '));
  // v1 is the released page as it is: it asks for its icon font at Google Fonts, and always did. Not part of this change.
  const v1Elsewhere = [...new Set(elsewhere(requests.slice(beforeV1)).map((url) => new URL(url).origin))];
  if (v1Elsewhere.length) note(`v1 asked other origins, as its released files always did: ${v1Elsewhere.join(', ')}`);
  check('P30', 'the page policy was never violated', violations.length === 0, JSON.stringify(violations));
  const errors = consoleLines.filter((line) => /^(?:error|pageerror)/.test(line));
  if (errors.length) note(`console errors during the session: ${JSON.stringify(errors.slice(0, 8))}`);
  await context.close();
} catch (error) {
  failure = String(error?.stack ?? error).split('\n').slice(0, 4).join(' | ');
  check('RUN', 'the flow ran to its end', false, failure);
} finally {
  await browser.close();
}

// ---- The hosted files themselves --------------------------------------------------------

if (mode !== 'rehearse-origin') {
  // Asked with this program's own requests, not through the browser: path, size and SHA-256 of every declared model file.
  const results = [];
  for (const file of declaredModelAssets(pinned)) {
    const answer = await fetch(`${previewUrl}${file.path}`, { redirect: 'manual' });
    const bytes = Buffer.from(await answer.arrayBuffer());
    results.push({ path: file.path, status: answer.status, bytes: bytes.length, ok: answer.status === 200 && bytes.length === file.bytes && sha256Of(bytes) === file.sha256 });
  }
  check('H1', `the ${results.length} declared model files are served below ${MODEL_PATH}, each with the pinned size and SHA-256`, results.every((result) => result.ok), JSON.stringify(results));
  const absent = [];
  for (const path of [`${siteUrl}models/${pinned.model.id}/config.json`, `${previewUrl}models/${pinned.model.id}/onnx/decoder_model.onnx`, `${previewUrl}models/`]) absent.push({ path: new URL(path).pathname, status: (await fetch(path, { redirect: 'manual' })).status });
  check('H2', 'no model file is served anywhere else, and the folder gives no listing', absent.every((item) => item.status === 404), JSON.stringify(absent));
}

server?.close();

const failed = checks.filter((item) => !item.pass);
const result = {
  milestone: 'ENG-V3-PREVIEW-01',
  what: 'First-use flow of the published test preview. New browser profiles, made-up learning data and synthetic speech only.',
  ranAtUtc: new Date().toISOString(),
  mode,
  site: mode === 'local' ? `${PRODUCTION_SITE_DIR}/ on a local server without policy headers, under ${SITE_BASE}` : mode === 'live' ? siteUrl : `${PRODUCTION_SITE_DIR}/ answered by the test at ${siteUrl}`,
  browser: { engine, version: browserVersion },
  model: { id: pinned.model.id, revision: pinned.model.revision, runtime: `${pinned.runtime.package} ${pinned.runtime.version}` },
  checks: { total: checks.length, passed: checks.length - failed.length, failed: failed.map((item) => item.id) },
  list: checks,
  notes
};
if (outFile) writeFileSync(resolve(outFile), `${JSON.stringify(result, null, 2)}\n`);
console.log(`\n${engine} ${browserVersion}, ${mode}: ${checks.length - failed.length} of ${checks.length} checks passed.`);
process.exit(failed.length ? 1 : 0);
