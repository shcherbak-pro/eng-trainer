// Compiled v3 + real pinned Worker. Only the supplied synthetic WAV feeds the worklet.
// Record digests, counts and UI screenshots only. No raw or prepared PCM is written.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { HOST, startPrototypeServer, createPrototypeHandler } from '../prototype/server.mjs';
import { installSyntheticCapture, waitForCapture } from './synthetic-capture.mjs';
import { checkPreparedPcm, startWriteObservation } from './speech-timing.mjs';

const [engine, output, fixture, previous] = process.argv.slice(2);
const launcher = createRequire(import.meta.url)(process.env.PROBE_PLAYWRIGHT)[engine];
const wav = readFileSync(fixture);
const digest = createHash('sha256').update(wav).digest('hex');
assert.equal(digest, 'de860e43b8c3d779982df8e2800aa0d39dceac142576f2c8097e4efc928e6b49');
const offset = wav.indexOf(Buffer.from('data'));
assert(offset > 0);
const count = wav.readUInt32LE(offset + 4) / 2;
const samples = new Float32Array(count + 16000);
for (let i = 0; i < count; i++) samples[i + 8000] = wav.readInt16LE(offset + 8 + i * 2) / 32768;
mkdirSync(output, { recursive: true });
mkdirSync('.local/p', { recursive: true });
const profile = mkdtempSync(resolve('.local/p', engine[0] + '-'));
let oldHandler;
const server = await startPrototypeServer({ port: 0, root: resolve('.'),
  intercept: async ({ request, response }) => {
    if (!oldHandler) return false;
    await oldHandler(request, response);
    return true;
  }
});
const origin = 'http://' + HOST + ':' + server.address().port;
const url = origin + '/eng-trainer/v3/#pronunciation';
const prefix = 'eng-trainer.v3.pronunciation.layout.v1.';
const panel = '[data-layout-panel="self-listening"]';
const report = { engine, digest, profile, profileChars: profile.length, attempts: [], checks: [], layouts: [], errors: [], screens: [] };
const check = (id, passed) => { assert(passed, id); report.checks.push(id); };
let context, page, observedRequests;
const action = name => page.locator('[data-action="' + name + '"]');
const phase = name => page.locator('[data-experimental-feature][data-phase="' + name + '"]').waitFor({ timeout: 90000 });
const layout = () => page.locator('[data-layout-actions]');
const summary = () => page.locator(panel + ' > summary');
const saved = () => page.evaluate(p => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith(p)).sort()), prefix);
const hasAudio = async () => (await action('play-recording').count()) > 0;
const isOpen = () => page.locator(panel).evaluate(el => el.open);
const outputCount = () => page.evaluate(() => window.__outputs.length);
const idle = () => page.waitForFunction(() => !window.__speaking && window.__outputs.every(o => o.context.state === 'closed'));
const endVoice = () => page.evaluate(() => { window.__speaking = false; window.__utterance.onend(); });

function observeAudio() {
  // Local voice stub controls completion and error ordering. Web Audio output is real.
  window.__outputs = [];
  window.__speaking = false;
  window.__utterance = null;
  window.__transfers = [];
  window.__overlap = [];
  window.__exports = [];
  const busy = () => ['starting', 'recording', 'recognizing'].includes(document.querySelector('[data-phase]')?.dataset.phase);
  const playing = () => window.__outputs.some(o => !o.stopped && !o.ended);
  speechSynthesis.getVoices = () => [{ name: 'Local English', lang: 'en-US', localService: true, default: true }];
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  speechSynthesis.speak = item => {
    if (playing() || busy() || window.__speaking || !item.voice.localService) window.__overlap.push('reference');
    window.__utterance = item;
    window.__speaking = true;
  };
  speechSynthesis.cancel = () => { window.__speaking = false; };
  const mic = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = (...args) => {
    if (playing() || window.__speaking) window.__overlap.push('mic');
    return mic(...args);
  };
  const RealWorker = window.Worker;
  window.Worker = class extends RealWorker {
    postMessage(message, transfer) {
      if (message.type !== 'transcribe') return super.postMessage(message, transfer);
      window.__preparedDigest = crypto.subtle.digest('SHA-256', message.samples);
      const original = message.samples.buffer;
      const sent = super.postMessage(message, transfer);
      window.__transfers.push(original.byteLength);
      return sent;
    }
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    if (window.__players.includes(this.context)) return start.apply(this, args);
    if (window.__speaking || busy() || playing()) window.__overlap.push('playback');
    const { buffer, context } = this;
    const out = { context, stopped: false, ended: false,
      hash: crypto.subtle.digest('SHA-256', buffer.getChannelData(0)),
      count: buffer.length, rate: buffer.sampleRate, channels: buffer.numberOfChannels,
      speed: this.playbackRate.value, detune: this.detune.value, args };
    window.__outputs.push(out);
    const stop = this.stop.bind(this);
    this.stop = (...args) => { out.stopped = true; return stop(...args); };
    this.addEventListener('ended', () => { out.ended = true; });
    return start.apply(this, args);
  };
  const url = URL.createObjectURL;
  URL.createObjectURL = function(blob) {
    if (blob.type !== 'text/javascript' && !blob.type.includes('javascript')) window.__exports.push(blob.type);
    return url.call(this, blob);
  };
}

async function launch() {
  context = await launcher.launchPersistentContext(profile, {
    viewport: { width: 1280, height: 900 },
    firefoxUserPrefs: { 'media.autoplay.default': 0, 'media.autoplay.blocking_policy': 0 }
  });
  report.version = context.browser().version();
  context.on('request', req => {
    if (!req.url().startsWith(origin + '/') && !req.url().startsWith('blob:')) report.errors.push('external request');
    if (observedRequests) observedRequests.push({ method: req.method(), url: req.url() });
  });
  await context.addInitScript(installSyntheticCapture, { encoded: Buffer.from(samples.buffer).toString('base64') });
  await context.addInitScript(observeAudio);
  page = context.pages()[0] || await context.newPage();
  page.on('pageerror', err => report.errors.push(String(err)));
  page.on('download', () => report.errors.push('unexpected download'));
  page.setDefaultTimeout(15000);
  await page.goto(url);
  await phase('no-model');
  assert(!await hasAudio());
}

async function watch() {
  await startWriteObservation(page);
  await page.evaluate(() => {
    window.__exports = [];
    for (const [proto, names] of [[CacheStorage.prototype, ['delete']], [IDBFactory.prototype, ['deleteDatabase']],
      [IDBCursor.prototype, ['update', 'delete']], [globalThis.StorageManager?.prototype, ['getDirectory']]]) {
      for (const name of names) {
        if (!proto?.[name]) continue;
        const method = proto[name];
        proto[name] = function(...args) {
          window.__attemptWrites.push({ store: proto.constructor.name, method: name, key: typeof args[0] === 'string' ? args[0] : null });
          return method.apply(this, args);
        };
      }
    }
  });
}
const writes = () => page.evaluate(() => window.__attemptWrites.splice(0));
async function clean() {
  assert.deepEqual(await writes(), []);
  assert.deepEqual(await page.evaluate(() => [window.__overlap, window.__exports]), [[], []]);
}
async function gesture(scope, how) {
  await clean();
  const before = await saved();
  if (how === 'toggle') await summary().press('Enter');
  else await layout().selectOption(how);
  const key = prefix + scope;
  const trace = await writes();
  assert.deepEqual(trace, [{ db: null, store: 'Storage', key, method: how === 'reset' ? 'removeItem' : 'setItem' }]);
  const after = await saved();
  const expected = { ...before };
  if (how === 'reset') delete expected[key];
  else {
    expected[key] = after[key];
    const row = JSON.parse(after[key]);
    assert.deepEqual(Object.keys(row).sort(), ['panels', 'version']);
    assert.equal(row.version, 1);
    assert(Object.keys(row.panels).every(k => ['voice','model','preview','transcript','timing','intervals','explanation','guide','sources','self-listening','intonation'].includes(k)));
    assert(Object.values(row.panels).every(v => typeof v === 'boolean'));
    assert.equal(row.panels['self-listening'], how === 'toggle' ? await isOpen() : how === 'expand');
  }
  assert.deepEqual(after, expected);
  report.layouts.push({ scope, how, trace, value: after[key] });
}
async function shot(name) {
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: width === 320 ? 800 : 900 });
    await page.evaluate(() => document.fonts.ready);
    await page.locator(panel).evaluate(e => e.scrollIntoView({ block: 'center' }));
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const file = engine + '-' + name + '-' + width + '.png';
    await page.screenshot({ path: join(output, file) });
    report.screens.push(file);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
}

const practice = 'practice';
const activities = [practice, 'phonetic', 'rhythm', 'word-stress', 'sentence-stress', 'connected-speech'];
const playLesson = ['listen', 'phonetic-reference', 'rhythm-play', 'stress-play', 'stress-play', 'connected-play'];
const mode = (scope, value) => page.locator(scope === 'phonetic' ? '[data-phonetic-mode="' + value + '"]' :
  (scope === 'connected-speech' ? '[data-connected]' : '[data-stress]') + ' [data-mode="' + value + '"]').click();

async function select(scope) {
  const activity = scope.endsWith('-stress') ? 'stress' : scope;
  await page.locator('[data-activity="' + activity + '"]').click();
  if (activity === 'stress') await page.getByRole('button', { name: scope === 'word-stress' ? 'Word Stress' : 'Sentence Stress', exact: true }).click();
  if (scope === 'rhythm') {
    await action('rhythm-groups').click();
    await action('rhythm-next').click();
    await action('rhythm-whole').click();
  } else if (scope !== practice) await mode(scope, 'speak');
  await action('record').waitFor();
  assert(!await hasAudio());
}

async function noRestoration(scope) {
  assert(!await hasAudio(), 'stale recording in ' + scope);
  assert.equal(await page.locator('[data-heard-text]').count(), 0);
  await idle();
}
async function verifyBuffer(id, facts) {
  const playback = await page.evaluate(async () => {
    const { context, hash, stopped, ended, ...meta } = window.__outputs.at(-1);
    const raw = Float32Array.from(window.__raw.flatMap(part => Array.from(part)));
    const hex = bytes => Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
    return { ...meta, played: hex(await hash), captured: hex(await crypto.subtle.digest('SHA-256', raw)),
      recorded: raw.length, capturedRate: window.__collectors.at(-1).context.sampleRate };
  });
  check(id + ' original PCM', playback.count === playback.recorded && playback.rate === playback.capturedRate &&
    playback.rate === 16000 && playback.channels === 1 && playback.speed === 1 && playback.detune === 0 &&
    playback.args.length === 0 && playback.played === playback.captured);
  assert.equal(facts.preparedPcm.originalSamples, playback.count);
  assert((await summary().textContent()).includes((playback.count / playback.rate).toFixed(2) + ' s'));
  facts.playback = playback;
}

async function attempt(scope, label = scope) {
  const lesson = playLesson[activities.indexOf(scope)];
  const facts = { label };
  report.attempts.push(facts);
  await clean();
  const initiallyOpen = await isOpen();
  const before = await outputCount();
  const transfers = await page.evaluate(() => window.__transfers.length);
  assert.equal(await page.locator('[data-recording-privacy]').innerText(),
    'Your latest recording is kept temporarily in this page so you can listen to it. It is not saved or uploaded.');
  observedRequests = [];
  await action(lesson).click();
  facts.reference = await page.evaluate(() => window.__utterance.text);
  if (scope === 'rhythm') await page.locator('[data-rhythm] input[type="checkbox"]').check();
  await action('record').press('Enter');
  await phase('recording');
  check(label + ' exclusive microphone', await action('stop').isVisible() && await action('cancel').isVisible() &&
    await action(lesson).isDisabled() && !await hasAudio());
  facts.capture = await waitForCapture(page);
  await action('stop').press('Enter');
  await phase('ready');
  await page.locator('[data-outcome="heard"]').waitFor();
  assert.equal(await outputCount(), before, 'autoplay');
  assert(await hasAudio());
  assert.equal(await action('record-again').count(), 1);
  assert.equal(await isOpen(), initiallyOpen);
  assert.equal(await page.locator('[data-layout-panel="transcript"][open], [data-layout-panel="timing"][open]').count(), 0);
  const detached = await page.evaluate(() => window.__transfers);
  assert.equal(detached.length, transfers + 1);
  assert(detached.every(n => n === 0));
  await checkPreparedPcm(page, (key, pass) => check(label + ' ' + key, pass), facts, scope === 'phonetic');
  facts.transfer = 'detached';
  await clean();
  if (!initiallyOpen) await gesture(scope, 'toggle');
  assert(await action('play-recording').isVisible());
  if (scope === 'rhythm') {
    assert.equal(await page.locator('[data-rhythm-phrase], [data-rhythm-translation], [data-comparison]').count(), 0);
    assert(!(await page.locator(panel).innerText()).includes(facts.reference));
  }
  await action('play-reference').press('Enter');
  assert.equal(await page.evaluate(() => window.__utterance.text), facts.reference);
  await action('play-recording').press('Space');
  await page.waitForFunction(n => window.__outputs.length > n, before);
  await verifyBuffer(label, facts);
  await action(lesson).click();
  await page.waitForFunction(() => window.__speaking && window.__outputs.at(-1).stopped);
  await action('compare-recording').press('Enter');
  assert.equal(await page.evaluate(() => window.__utterance.text), facts.reference);
  assert.equal(await outputCount(), before + 1);
  await endVoice();
  await page.waitForFunction(n => window.__outputs.length === n + 2, before);
  await verifyBuffer(label + ' comparison', facts);
  if (scope === practice) {
    await page.waitForFunction(() => window.__outputs.at(-1).ended);
    await idle();
    assert(await action('stop-playback').isDisabled());
    await action('play-recording').press('Enter');
    await page.waitForFunction(n => window.__outputs.length === n + 3, before);
    await gesture(scope, 'toggle');
    await idle();
    assert(await hasAudio());
    await gesture(scope, 'toggle');
    await action('compare-recording').click();
    const n = await outputCount();
    await action('stop-playback').press('Enter');
    assert(await action('play-recording').evaluate(el => el === document.activeElement));
    await page.evaluate(() => window.__utterance.onend());
    await action('compare-recording').click();
    await page.evaluate(() => { window.__speaking = false; window.__utterance.onerror(); window.__utterance.onend(); });
    await page.getByText('Playback failed: the local reference voice could not play. Check Reference voice and speed, then try again. You can try “Play your recording” separately.', { exact: true }).waitFor();
    assert.equal(await outputCount(), n, 'late callback revived audio');
    if (label === scope) {
      await shot('reference-failed');
      // Fail this output request alone. Reference errors must not be reported for it.
      await page.evaluate(() => {
        const original = window.AudioContext;
        window.AudioContext = class {
          constructor() {
            window.AudioContext = original;
            throw new Error('Simulated output failure');
          }
        };
      });
      await action('play-recording').click();
      await page.getByText('Playback failed: audio output could not start or was interrupted. Check your speakers or headset, then try again.', { exact: true }).waitFor();
      assert.equal(await outputCount(), n);
      assert(await hasAudio());
      await shot('output-failed');
    }
    await action('play-reference').click();
    await endVoice();
  } else {
    await action('stop-playback').press('Enter');
  }
  await idle();
  await clean();
  facts.writesOutsideGestures = [];
  facts.requests = observedRequests;
  observedRequests = null;
  assert.deepEqual(facts.requests, []);
  if (label === scope) await shot(label);
  console.log(label, 'validated', facts.playback.count, facts.preparedPcm.preparedSamples);
}

async function mixedTabs() {
  const old = await context.newPage();
  oldHandler = createPrototypeHandler({ root: resolve(previous) });
  try {
    await old.goto(url.replace('#', '?old=#'));
    await old.locator('[data-action="listen"]').waitFor();
    const entry = await old.locator('script[type="module"][src]').getAttribute('src');
    assert(readFileSync(join(previous, '.site-test/v3/index.html'), 'utf8').includes('src="' + entry + '"'));
    assert.equal(await old.locator(panel).count(), 0);
    report.oldEntry = entry;
  } finally { oldHandler = undefined; }
  const before = await saved();
  const key = prefix + practice;
  const panels = JSON.parse(before[key]).panels;
  assert(panels['self-listening']);
  await old.locator('[data-layout-panel="voice"] summary').click();
  await page.waitForFunction(selector => !document.querySelector(selector).open, panel);
  const after = await saved();
  const legacy = { ...panels, voice: !panels.voice };
  delete legacy['self-listening'];
  delete legacy.intonation;
  assert.deepEqual(JSON.parse(after[key]), { version: 1, panels: legacy });
  assert.deepEqual(after, { ...before, [key]: after[key] });
  report.mixedVersion = { before, after };
  await old.close();
  await page.bringToFront();
  await clean();
}
async function backup(peer) {
  await peer.goto(url.replace('#pronunciation', '#backup'));
  const make = peer.locator('[data-backup-action="make"]');
  await make.waitFor();
  // Inspect the in-memory learning backup without saving a file.
  await peer.evaluate(() => {
    const real = URL.createObjectURL;
    URL.createObjectURL = blob => {
      if (blob.type.includes('application/json')) window.__backup = blob.text();
      return real.call(URL, blob);
    };
    HTMLAnchorElement.prototype.click = function() { if (!this.download) throw Error('unexpected link'); };
  });
  await make.click();
  await peer.locator('[data-export-phase="done"]').waitFor();
  const result = await peer.evaluate(async () => {
    const raw = await window.__backup;
    return { keys: Object.keys(JSON.parse(raw)), size: raw.length,
      speechData: /onnx|wasm|model-cache|audio\/|recording|self-listening|recogniz|sampleRate|Float32Array|clarify the requirements/i.test(raw) };
  });
  assert.equal(result.speechData, false);
  return result;
}

try {
  await launch();
  await watch();
  assert.deepEqual(await saved(), {});
  for (const scope of activities) {
    const activity = scope.endsWith('-stress') ? 'stress' : scope;
    await page.locator('[data-activity="' + activity + '"]').click();
    if (scope === 'sentence-stress') await page.getByRole('button', {name: 'Sentence Stress', exact: true}).click();
    await gesture(scope, 'expand');
    await gesture(scope, 'reset');
    await gesture(scope, 'collapse');
  }
  await page.locator('[data-activity="practice"]').click();
  await gesture(practice, 'toggle');
  await mixedTabs();
  check('model-free layout actions', !await isOpen() && await page.evaluate(() => !window.__requests.length));
  await action('install-model').click();
  await page.locator('[data-control="backup-acknowledged"]').check();
  await action('confirm-install').click();
  await phase('ready');
  const peer = await context.newPage();
  await peer.goto(url);
  await peer.locator(panel).waitFor();
  await page.bringToFront();
  // Keep the initial observer installed once. Only the explicit model setup
  // interval precedes the recording trace.
  report.setupWrites = await writes();
  assert(await page.evaluate(() => !window.__requests.length));
  await page.evaluate(() => { window.__exports = []; });
  for (const scope of activities) {
    await select(scope);
    await attempt(scope);
    if (scope === practice) {
      assert.equal(await peer.locator('[data-action="play-recording"]').count(), 0);
      await peer.waitForFunction(s => document.querySelector(s).open, panel);
      await action('play-recording').click();
      await page.waitForFunction(() => !window.__outputs.at(-1).stopped);
      await peer.locator(panel + ' > summary').click();
      await page.waitForFunction(s => !document.querySelector(s).open, panel);
      await idle();
      check('cross-tab collapse stops only output', await hasAudio());
      await gesture(scope, 'toggle');
      await page.bringToFront();
      const transcript = await page.locator('[data-heard-text]').textContent();
      const timing = await page.locator('[data-duration]').textContent();
      await action('discard-recording').press('Enter');
      check('discard preserves feedback and keyboard focus', !await hasAudio() &&
        await summary().evaluate(e => document.activeElement === e) &&
        await page.locator('[data-heard-text]').textContent() === transcript &&
        await page.locator('[data-duration]').textContent() === timing);
      await gesture(scope, 'toggle');
    } else if (scope === 'phonetic') {
      await action('compare-recording').click();
      await mode(scope, 'listen');
      await page.evaluate(() => window.__utterance.onend());
      assert.equal(await page.locator('[data-listening-result], [data-contrast-guidance]').count(), 0);
      await mode(scope, 'speak');
      await noRestoration(scope);
    } else if (scope === 'rhythm') {
      await action('play-recording').click();
      await action('rhythm-back').click();
      await action('rhythm-whole').click();
      await noRestoration(scope);
    } else if (scope === 'word-stress') {
      await mode(scope, 'practise');
      await page.locator('[aria-label="Written exercise"] button').nth(1).press('Enter');
      assert.equal(await page.locator('[data-stress-guide], [data-stress] [data-layout-panel="explanation"]').count(), 0);
      await mode(scope, 'speak');
      await noRestoration(scope);
    } else if (scope === 'sentence-stress') {
      await action('play-recording').click();
      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
        document.dispatchEvent(new Event('visibilitychange'));
        delete document.visibilityState;
      });
      await noRestoration(scope);
    } else {
      report.backup = await backup(peer);
      await peer.close();
      await page.bringToFront();
      assert(await hasAudio());
      await action('compare-recording').click();
      await page.evaluate(() => {
        window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
        window.__utterance.onend();
      });
      await noRestoration(scope);
      await mode(scope, 'practise');
      await page.locator('[aria-labelledby="connected-question"] button').first().press('Enter');
      assert.equal(await page.locator('[data-connected-guide], [data-connected-phrase] strong').count(), 0);
      assert.equal(await page.getByRole('button', { name: 'Continue to Listen and Echo' }).count(), 0);
      await mode(scope, 'speak');
      await noRestoration(scope);
    }
    await clean();
  }
  await select(practice);
  await attempt(practice, 'replacement');
  await page.evaluate(() => { window.__holdMic = true; });
  await action('play-recording').click();
  await page.locator(panel).locator('[data-action="record-again"]').press('Enter');
  await phase('starting');
  assert(await action('cancel').evaluate(el => el === document.activeElement));
  assert(!await hasAudio());
  await idle();
  await action('cancel').click();
  await page.evaluate(() => window.__releaseMic());
  await page.waitForFunction(() => window.__requests.length === window.__streams.length &&
    window.__streams.every(s => s.getTracks().every(t => t.readyState === 'ended')));
  await noRestoration('late grant');
  await page.evaluate(() => { window.__holdMic = false; });
  await attempt(practice, 'before-reload');
  await clean();
  const beforeReload = await saved();
  await page.reload();
  await phase('no-model');
  assert.deepEqual(await saved(), beforeReload);
  check('reload drops audio but retains panel', !await hasAudio() && await isOpen());
  await action('load-model').click();
  await phase('ready');
  await watch();
  await attempt(practice, 'before-close');
  await gesture(practice, 'toggle');
  assert(await hasAudio());
  report.beforeClose = await saved();
  await clean();
  await context.close();
  await launch();
  assert.deepEqual(await saved(), report.beforeClose);
  check('reopening keeps six layout choices and restores no sound', !await isOpen() &&
    !await hasAudio() && Object.keys(report.beforeClose).length === 6);
  await action('load-model').click();
  await phase('ready');
  await watch();
  await attempt(practice, 'reopened');
  await action('play-recording').click();
  await page.locator('[data-layout-panel="model"] summary').click();
  assert.deepEqual(await writes(), [{ db: null, store: 'Storage', key: prefix + practice, method: 'setItem' }]);
  await clean();
  const modelKeys = await page.evaluate(async () => {
    const cache = await caches.open('eng-trainer-v3-models');
    window.__removedKeys = [];
    const remove = Cache.prototype.delete;
    Cache.prototype.delete = function(request, ...args) {
      window.__removedKeys.push(request.url);
      return remove.call(this, request, ...args);
    };
    return (await cache.keys()).map(request => request.url).sort();
  });
  assert.equal(modelKeys.length, 7);
  assert(modelKeys.every(k => k.startsWith(origin + '/eng-trainer/model-cache/')));
  await action('delete-model').click();
  await phase('no-model');
  await noRestoration('model removal');
  report.removalWrites = await writes();
  report.removedKeys = await page.evaluate(() => window.__removedKeys.sort());
  assert.deepEqual(report.removedKeys, modelKeys);
  assert.deepEqual(report.removalWrites, [
    ...modelKeys.map(() => ({ db: null, store: 'Cache', method: 'delete', key: null })),
    { store: 'CacheStorage', method: 'delete', key: 'eng-trainer-v3-models' }
  ]);
  await clean();
  report.cleanup = await page.evaluate(() => window.__cleanupCapture());
  assert.deepEqual(report.cleanup, { tracksEnded: true, playersClosed: true, collectorsClosed: true });
  // Prove the zero-write assertion refuses even a single extra write. No audio in the canary.
  await page.evaluate(() => sessionStorage.setItem('observer-control', 'fixture'));
  const trace = await writes();
  assert.deepEqual(trace, [{ db: null, store: 'Storage', key: 'observer-control', method: 'setItem' }]);
  assert.throws(() => assert.deepEqual(trace, []), assert.AssertionError);
  report.negativeControl = trace;
  assert.deepEqual(report.errors, []);
  report.passed = true;
} finally {
  await context?.close();
  await new Promise(done => server.close(done));
  writeFileSync(join(output, engine + '.json'), JSON.stringify(report, null, 2));
}
