// Compiled local v3 only. Synthetic stream + real 16 kHz collector, local TTS and Web Audio.
// Neither a normal profile nor the computer's microphone can be selected.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, realpathSync, rmSync, existsSync } from 'node:fs';
import { join, resolve, dirname, basename } from 'node:path';
import { HOST, startPrototypeServer } from '../prototype/server.mjs';
import { installSyntheticCapture } from './synthetic-capture.mjs';
import { startWriteObservation } from './speech-timing.mjs';

const [engine, label, fixture] = process.argv.slice(2);
assert(['chromium', 'firefox'].includes(engine) && /^[a-z0-9-]+$/.test(label));
const browser = createRequire(import.meta.url)(process.env.PROBE_PLAYWRIGHT)[engine];
const wav = readFileSync(fixture);
const digest = createHash('sha256').update(wav).digest('hex');
assert.equal(digest, '7e33f3c88c2f9ec57ada7be35be766b5b2ceda58ca6bad36f8d6754facc770d5');
const offset = wav.indexOf(Buffer.from('data'));
assert(offset > 0 && wav.readUInt32LE(24) === 16000 && wav.readUInt16LE(22) === 1 && wav.readUInt16LE(34) === 16);
const count = wav.readUInt32LE(offset + 4) / 2;
const samples = new Float32Array(count + 12800);
for (let i = 0; i < count; i++) samples[i + 6400] = wav.readInt16LE(offset + 8 + i * 2) / 32768;
const out = resolve('.local', 'shadowing-' + label + '-' + engine);
mkdirSync(out);
const base = resolve('.local/p');
mkdirSync(base, { recursive: true });
assert.equal(realpathSync.native(base), base);
const profile = mkdtempSync(join(base, engine[0] + '-'));
assert(profile.length < 110);
const report = { engine, digest, profileChars: profile.length, passed: false, checks: [], attempts: [], screens: [], errors: [] };
const check = (name, result) => { assert(result, name); report.checks.push(name); };
let context, server, page, monitoring = false, requests = 0;

function observe() {
  const bytes = async b => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b)),
    v => v.toString(16).padStart(2, '0')).join('');
  const live = () => __streams.some(s => s.getTracks().some(t => t.readyState === 'live'));
  const frames = () => __raw.reduce((n, b) => n + b.length, 0);
  const state = window.__audit = { workers: 0, messages: 0, reads: [], plays: [], violations: [], live, frames };
  const synthetic = navigator.mediaDevices.getUserMedia;
  if (!window.__fixtures || !synthetic) throw Error('Synthetic injection failed');
  navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'audioinput', label: 'Synthetic input', deviceId: 'fixture' }];
  navigator.mediaDevices.getUserMedia = options => {
    if (live()) state.violations.push('second stream');
    if (speechSynthesis.speaking || speechSynthesis.pending) state.violations.push('preview at microphone request');
    if (options.video !== false) state.violations.push('video');
    return synthetic(options);
  };
  const Worker = window.Worker;
  window.Worker = class extends Worker {
    constructor(...args) { super(...args); state.workers++; }
    postMessage(...args) { state.messages++; return super.postMessage(...args); }
  };
  const speak = speechSynthesis.speak.bind(speechSynthesis);
  speechSynthesis.speak = u => {
    const info = { live: live(), frames: frames(), local: !!u.voice?.localService && !!u.voice.name,
      rate: u.rate, english: /^en[-_]|^en$/i.test(u.lang), started: false };
    state.reads.push(info);
    if (!info.local || !info.english || (info.live && !info.frames)) throw Error('Invalid reference');
    if (state.failVoice) throw Error('Injected voice failure');
    u.addEventListener('start', () => { info.started = true; });
    u.addEventListener('end', () => { info.end = frames(); });
    state.last = u;
    speak(u);
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function(...args) {
    if (!__players.includes(this.context)) {
      const b = this.buffer;
      if (live() || speechSynthesis.speaking) state.violations.push('unrelated playback');
      state.plays.push({ length: b.length, rate: b.sampleRate, channels: b.numberOfChannels, hash: bytes(b.getChannelData(0)),
        speed: this.playbackRate.value, detune: this.detune.value, args: args.length, context: this.context });
    }
    return start.apply(this, args);
  };
  state.equivalence = async () => {
    const { hash, context, ...meta } = state.plays.at(-1);
    const raw = new Float32Array(frames());
    let i = 0;
    for (const chunk of __raw) { raw.set(chunk, i); i += chunk.length; }
    return { ...meta, recorded: raw.length, original: await bytes(raw), playback: await hash };
  };
  for (const [obj, methods] of [[navigator, ['sendBeacon']], [window, ['BroadcastChannel', 'MediaRecorder', 'WebSocket',
    'SpeechRecognition', 'webkitSpeechRecognition', 'showSaveFilePicker']], [HTMLAnchorElement.prototype, ['click']]]) {
    for (const name of methods) if (obj[name]) obj[name] = () => { state.violations.push(name); throw Error('Unexpected interface'); };
  }
}

const loc = s => page.locator(s);
const action = name => loc('[data-action="' + name + '"]');
const method = name => loc('[data-method="' + name + '"]');
const panel = '[data-layout-panel="self-listening"]';
const visible = phase => loc('[data-shadow-state="' + phase + '"]').waitFor();
const ready = () => visible('ready');
const scopeTitle = { 'word-stress': 'Word Stress', 'sentence-stress': 'Sentence Stress' };
const snapshot = () => page.evaluate(() => ({
  requests: __requests.length, live: __audit.live(), voices: __audit.reads.length, outputs: __audit.plays.length,
  workers: __audit.workers, messages: __audit.messages, violations: __audit.violations, writes: __attemptWrites.length
}));
const idle = () => page.waitForFunction(() => !__audit.live() && !speechSynthesis.speaking &&
  !speechSynthesis.pending && __audit.plays.every(item => item.context.state === 'closed'));
const clearWrites = () => page.evaluate(() => { __attemptWrites.length = 0; });
let before;
async function beginWatch() {
  await clearWrites();
  requests = 0;
  before = await snapshot();
  monitoring = true;
}
async function clean(label) {
  await idle();
  const after = await snapshot();
  monitoring = false;
  check(label + ' no model operations', before.workers === after.workers && before.messages === after.messages);
  check(label + ' zero writes or requests', !after.writes && !requests);
  assert.deepEqual(after.violations, []);
  report.lastClean = label;
}
async function shot(name, width) {
  await page.setViewportSize({ width, height: width === 320 ? 810 : 910 });
  await page.evaluate(() => document.fonts.ready);
  const target = name === 'replay' ? loc(panel) : loc('[data-practice-method]');
  if (name !== 'active' || width !== 320) {
    await target.evaluate(e => e.scrollIntoView({ block: 'center' }));
    if (name === 'ready' && width === 320) await page.evaluate(() => window.scrollBy(0, 140));
  }
  const metrics = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, viewport: innerWidth }));
  check(name + ' fits ' + width, metrics.w <= metrics.viewport);
  const file = name + '-' + width + '.png';
  await page.screenshot({ path: join(out, file) });
  report.screens.push(file);
}
async function select(scope) {
  const activity = scopeTitle[scope] ? 'stress' : scope;
  await loc('[data-activity="' + activity + '"]').click();
  if (scopeTitle[scope]) await page.getByRole('button', { name: scopeTitle[scope], exact: true }).click();
  if (scope === 'rhythm') {
    assert.equal(await method('shadowing').count(), 0);
    await action('rhythm-groups').click();
    await action('rhythm-next').click();
    await action('rhythm-whole').click();
    await loc('[data-rhythm] input[type="checkbox"]').check();
    assert.equal(await loc('[data-rhythm-phrase]').count(), 0);
  } else if (scope !== 'practice') {
    const parent = scopeTitle[scope] ? '[data-stress]' : '[data-connected]';
    await loc(parent + ' [data-mode="practise"]').click();
    assert.equal(await loc('[data-practice-method], [data-connected-guide], [data-stress-guide]').count(), 0);
    await loc(parent + ' [data-mode="speak"]').click();
  }
  await method('echo').waitFor();
  check(scope + ' default Echo', await method('echo').getAttribute('aria-pressed') === 'true');
  await loc('[data-layout-actions]').selectOption('collapse');
  const initial = await snapshot();
  await method('shadowing').press('Enter');
  await ready();
  check(scope + ' no implicit acquisition', (await snapshot()).requests === initial.requests);
  assert.equal(await loc('[data-outcome], [data-speech-timing], [data-comparison], [data-heard-text]').count(), 0);
  assert(!await loc(panel).evaluate(el => el.open));
}
async function attempt(scope, loaded = false) {
  await beginWatch();
  await action('start-shadowing').evaluate(el => el.click());
  assert.equal((await snapshot()).requests, before.requests);
  await action('start-shadowing').press('Enter');
  await visible('speaking');
  const live = await snapshot();
  check(scope + ' one live input and speech', live.live && live.requests === before.requests + 1 && live.voices === before.voices + 1);
  assert(await action('cancel').isVisible() && await action('stop').isVisible());
  assert(!await loc('details [data-record-status]').count());
  if (scope === 'practice' && !loaded) await shot('active', 1280);
  if (scope === 'rhythm') {
    check('hidden guidance remains concealed', !await loc('[data-rhythm-phrase], [data-rhythm-translation]').count());
    await shot('rhythm', 1280);
  }
  await visible('tail');
  await page.waitForFunction(size => __audit.frames() >= size, samples.length);
  const speech = await page.evaluate(() => __audit.reads.at(-1));
  assert(speech.started && speech.live && speech.local && speech.english && speech.frames > 0 && speech.end > speech.frames);
  assert((await snapshot()).live);
  await action('stop').press('Enter');
  await ready();
  check(scope + ' Stop leaves panel closed, no autoplay', !await loc(panel).evaluate(el => el.open) &&
    (await snapshot()).outputs === before.outputs && !await loc('[data-outcome], [data-speech-timing], [data-comparison]').count());
  await clean(scope + ' capture');
  const stopped = await page.evaluate(() => ({
    error: document.querySelector('[data-shadow-error]')?.textContent ?? null,
    canReplay: Boolean(document.querySelector('[data-action="play-recording"]')),
    frames: __audit.frames()
  }));
  (report.stops ??= []).push({ scope, loaded, ...stopped });
  check(scope + ' valid Stop retains a replayable clip', !stopped.error && stopped.canReplay);
  await loc(panel + ' summary').press('Enter');
  assert.equal(await page.evaluate(() => __attemptWrites.length), 1);
  await beginWatch();
  await action('play-recording').press('Enter');
  await page.waitForFunction(n => __audit.plays.length > n, before.outputs);
  const pcm = await page.evaluate(() => __audit.equivalence());
  check(scope + ' raw PCM', pcm.original === pcm.playback && pcm.recorded === pcm.length && pcm.rate === 16000 &&
    pcm.length <= 320000 && pcm.channels === 1 && pcm.speed === 1 && pcm.detune === 0 && !pcm.args);
  report.attempts.push({ scope, loaded, speech, pcm });
  await action('stop-playback').click();
  if (scope === 'practice' && !loaded) {
    await shot('replay', 320);
    await shot('replay', 1280);
    await action('compare-recording').click();
    await page.waitForFunction(n => __audit.plays.length === n + 2, before.outputs);
    const comparison = await page.evaluate(() => __audit.equivalence());
    assert.deepEqual(comparison, pcm);
    await action('stop-playback').click();
  }
  await clean(scope + ' explicit replay');
}
async function faults() {
  await beginWatch();
  await page.evaluate(() => { window.__holdMic = true; });
  await action('record-again').press('Enter');
  await visible('permission');
  assert(!await action('play-recording').count());
  await action('cancel').press('Enter');
  await page.evaluate(() => { window.__holdMic = false; __releaseMic(); });
  await page.waitForFunction(() => __requests.length === __streams.length && !__audit.live());
  check('late grant released without reference', (await snapshot()).voices === before.voices);
  await page.evaluate(() => { window.__rejectMic = true; });
  await action('start-shadowing').click();
  await loc('[data-shadow-error]').waitFor();
  await checkRecovery('permission denial');
  await page.evaluate(() => { window.__rejectMic = false; __audit.failVoice = true; });
  await action('start-shadowing').click();
  await page.waitForFunction(() => document.querySelector('[data-shadow-error]')?.textContent.includes('local reference'));
  await checkRecovery('reference startup failure');
  await page.evaluate(() => { __audit.failVoice = false; });
  await idle();
  await page.setViewportSize({ width: 320, height: 810 });
  await action('start-shadowing').click();
  await visible('speaking');
  await shot('active', 320);
  for (const id of ['stop','cancel']) check('reachable at 320 ' + id, await action(id).evaluate(el => {
    const b = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
  }));
  await action('cancel').click();
  await page.evaluate(() => { __audit.last.onend?.(); __audit.last.onstart?.(); });
  await idle();
  check('Cancel and stale callbacks leave no replay', !await action('play-recording').count());
  await page.setViewportSize({ width: 1280, height: 910 });
  await action('start-shadowing').click();
  await visible('speaking');
  await page.evaluate(() => { __fixtures.at(-1).source.loop = true; });
  await loc('[data-shadow-error]').waitFor({ timeout: 23500 });
  await checkRecovery('cutoff');
  report.cutoff = await page.evaluate(() => ({ samples: __audit.frames(), reason: document.querySelector('[data-shadow-error]').textContent }));
  check('20 second limit releases without retaining', report.cutoff.samples >= 315000 && report.cutoff.samples <= 320000 &&
    report.cutoff.reason.includes('limit') && !await action('play-recording').count());
  await idle();
  await action('start-shadowing').click();
  await visible('speaking');
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await method('echo').waitFor();
  await idle();
  assert.equal(await method('echo').getAttribute('aria-pressed'), 'true');
  await clean('permission / failure / Cancel / pagehide');
}

async function checkRecovery(reason) {
  const state = await page.evaluate(() => ({
    focused: document.activeElement?.getAttribute('data-action'),
    alert: document.querySelector('[data-shadow-error][role="alert"]')?.textContent,
    live: __audit.live()
  }));
  (report.recovery ??= []).push({ reason, ...state });
  check(reason + ' restores Start with visible error and released input',
    state.focused === 'start-shadowing' && state.alert && !state.live && await loc('[data-shadow-error]').isVisible());
}

async function advance(scope) {
  // These clicks replace a complete clip while explicit private replay is active.
  await beginWatch();
  await action('play-recording').press('Enter');
  await page.waitForFunction(n => __audit.plays.length > n, before.outputs);
  const identity = scope === 'practice' ? '[data-target-text]' :
    scope === 'rhythm' ? '[data-control="rhythm-lesson"]' :
    scope === 'connected-speech' ? '[data-connected] select' : '[data-stress] select';
  const target = () => loc(identity).first().evaluate(e => e.value ?? e.textContent);
  const previous = await target();
  await action('next-after-result').press('Enter');
  await ready();
  await idle();
  const after = await snapshot();
  check(scope + ' Next changes target and keeps Shadowing', previous !== await target() &&
    await method('shadowing').getAttribute('aria-pressed') === 'true' && await action('start-shadowing').isEnabled());
  check(scope + ' Next clears audio without automatic input or output', !await action('play-recording').count() &&
    !after.live && after.requests === before.requests && after.voices === before.voices && after.outputs === before.outputs + 1);
  await clean(scope + ' Next');
  if (scope === 'practice') await shot('next', 1280);
}

try {
  server = await startPrototypeServer({ port: 0, root: resolve('.') });
  const origin = 'http://' + HOST + ':' + server.address().port;
  const url = origin + '/eng-trainer/v3/#pronunciation';
  context = await browser.launchPersistentContext(profile, {
    args: engine === 'chromium' ? ['--use-fake-device-for-media-stream'] : [],
    firefoxUserPrefs: { 'media.navigator.streams.fake': true, 'media.navigator.permission.fake': false,
      'media.autoplay.default': 0, 'media.autoplay.blocking_policy': 0 },
    viewport: { width: 1280, height: 910 }, acceptDownloads: false
  });
  report.version = context.browser().version();
  context.on('request', req => {
    if (monitoring) requests++;
    if (!req.url().startsWith(origin + '/') && !req.url().startsWith('blob:')) report.errors.push('external request');
  });
  await context.addInitScript(installSyntheticCapture, { encoded: Buffer.from(samples.buffer).toString('base64') });
  // Wrap the injected input only after page initialization. Observe workers from navigation.
  page = context.pages()[0] || await context.newPage();
  let workerCount = 0;
  page.on('worker', () => workerCount++);
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => report.errors.push(e.name));
  page.on('download', () => report.errors.push('download'));
  await page.goto(url);
  await loc('[data-phase="no-model"]').waitFor();
  await page.evaluate(observe);
  await startWriteObservation(page);
  await page.evaluate(() => sessionStorage.setItem('shadow-control', 'fixture'));
  check('write canary detected', (await snapshot()).writes === 1);
  await page.evaluate(() => sessionStorage.removeItem('shadow-control'));
  await clearWrites();
  await method('echo').waitFor();
  await page.waitForFunction(() => !document.querySelector('[data-action="listen"]')?.disabled && !!document.querySelector('[data-action="listen"]'));
  await select('practice');
  await shot('ready', 320);
  await shot('ready', 1280);
  await attempt('practice');
  await faults();
  for (const scope of ['rhythm', 'word-stress', 'sentence-stress', 'connected-speech']) {
    await select(scope);
    await attempt(scope);
    await advance(scope);
    await beginWatch();
    await action('start-shadowing').press('Enter');
    await visible('speaking');
    await page.waitForFunction(() => __audit.frames() >= 37000);
    await action('stop').click();
    await ready();
    await idle();
    await action('discard-recording').click();
    assert(!await action('play-recording').count());
    await clean(scope + ' second attempt and discard');
  }
  check('model-free all scopes', !workerCount && !(await snapshot()).workers && !(await snapshot()).messages);
  await loc('[data-activity="phonetic"]').click();
  await loc('[data-phonetic-mode="speak"]').click();
  assert(!await method('shadowing').count());
  await loc('[data-activity="practice"]').click();
  await action('install-model').click();
  await loc('[data-control="backup-acknowledged"]').check();
  await action('confirm-install').click();
  await loc('[data-phase="ready"]').waitFor({ timeout: 90000 });
  check('ordinary model control is live', (await snapshot()).workers > 0 && (await snapshot()).messages > 0);
  await select('practice');
  await attempt('practice', true);
  await advance('practice');
  await beginWatch();
  await action('start-shadowing').press('Enter');
  await visible('speaking');
  await action('next').press('Enter');
  await ready();
  await idle();
  const advanced = await snapshot();
  check('advancing while speaking revokes both operations', !advanced.live &&
    advanced.requests === before.requests + 1 && advanced.voices === before.voices + 1 && !await action('play-recording').count());
  await clean('active Next');
  await beginWatch();
  await action('start-shadowing').press('Enter');
  await visible('speaking');
  await page.waitForFunction(() => __audit.frames() >= 37000);
  await action('stop').click();
  await ready();
  await idle();
  await action('discard-recording').click();
  check('explicit discard clears repeated attempt', !await action('play-recording').count());
  await clean('repeat and discard');
  await beginWatch();
  await action('start-shadowing').press('Enter');
  await visible('speaking');
  await page.waitForFunction(() => __audit.frames() >= 37000);
  await action('stop').click();
  await ready();
  await action('play-recording').waitFor();
  await clean('repeat before Echo');
  await method('echo').press('Enter');
  check('Echo transition drops audio', !await action('play-recording').count());
  await beginWatch();
  await action('listen').click();
  await action('record').click();
  report.previewRetry = !!await loc('[data-echo-wait]').count();
  if (report.previewRetry) {
    await idle();
    check('preview cancellation requires fresh click', (await snapshot()).requests === before.requests);
    await action('record').press('Enter');
  }
  await loc('[data-phase="recording"]').waitFor();
  assert(await action('listen').isDisabled());
  await page.waitForFunction(() => __audit.frames() >= 37000);
  await action('stop').click();
  await loc('[data-phase="ready"]').waitFor({ timeout: 60000 });
  monitoring = false;
  check('Echo alone submitted samples', (await snapshot()).messages > before.messages && !requests && !(await snapshot()).writes);
  assert.deepEqual((await snapshot()).violations, []);
  await method('shadowing').click();
  await ready();
  check('no old results on re-entry', !await loc('[data-outcome], [data-speech-timing], [data-comparison], [data-heard-text]').count());
  await beginWatch();
  await action('start-shadowing').click();
  await visible('speaking');
  await page.evaluate(() => { location.hash = '#backup'; });
  await page.waitForFunction(() => !document.querySelector('[data-shadow-state]'));
  await idle();
  monitoring = false; // Navigation loads the separate backup route.
  check('no submission on navigation', (await snapshot()).messages === before.messages);
  check('navigation released all input', await page.evaluate(() => __streams.every(s => !s.active)));
  report.cleanup = await page.evaluate(() => __cleanupCapture());
  assert(Object.values(report.cleanup).every(Boolean));
  await page.evaluate(() => { location.hash = '#pronunciation'; });
  await method('echo').waitFor();
  check('returning to Pronunciation resets the method', await method('echo').getAttribute('aria-pressed') === 'true');
  await method('shadowing').click();
  await ready();
  await page.reload();
  await method('echo').waitFor();
  check('reload restores Echo without recording or output', await method('echo').getAttribute('aria-pressed') === 'true' &&
    !await action('play-recording').count() && await page.evaluate(() => !__requests.length && !speechSynthesis.speaking && !speechSynthesis.pending));
  assert.deepEqual(report.errors, []);
  report.passed = true;
} catch (error) {
  report.failure = error.message.slice(0, 280);
  report.state = await page?.evaluate(() => ({
    fixture: window.__captureStatus?.(),
    phase: document.querySelector('[data-shadow-state]')?.dataset.shadowState,
    issue: document.querySelector('[data-shadow-error]')?.textContent
  })).catch(() => null);
  report.line = error.stack?.split('\n').filter(line => line.includes('shadowing.mjs:')).map(line => line.split('shadowing.mjs:').pop());
  throw error;
} finally {
  await context?.close();
  if (server) await new Promise(done => { server.close(done); server.closeAllConnections(); });
  assert.equal(realpathSync.native(profile), profile);
  assert.equal(dirname(profile), base);
  assert.match(basename(profile), /^[cf]-[A-Za-z0-9]{6}$/);
  rmSync(profile, { recursive: true, maxRetries: 5, retryDelay: 200 });
  report.profileRemoved = !existsSync(profile);
  writeFileSync(join(out, 'result.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(engine, report.passed, report.checks.length, report.attempts.length, report.profileRemoved);
}
