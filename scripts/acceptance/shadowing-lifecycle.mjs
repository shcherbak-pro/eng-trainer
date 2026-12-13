// Adapted from Astra's independent ENG-V3-03D-05B-03 browser probe.
// The synthetic stream and fake-device flags are mandatory. Hold a grant on one
// recorder, switch modes, then deliver it while the other recorder is live.
// Run with the same arguments as shadowing.mjs against a compiled loopback assembly.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { HOST, startPrototypeServer } from '../prototype/server.mjs';
import { installSyntheticCapture } from './synthetic-capture.mjs';

const [engine, label, fixture] = process.argv.slice(2);
assert(['chromium', 'firefox'].includes(engine) && /^[a-z0-9-]+$/.test(label ?? ''));
const browserType = createRequire(import.meta.url)(process.env.PROBE_PLAYWRIGHT)[engine];
const wav = readFileSync(fixture);
assert.equal(createHash('sha256').update(wav).digest('hex'), '7e33f3c88c2f9ec57ada7be35be766b5b2ceda58ca6bad36f8d6754facc770d5');
const offset = wav.indexOf(Buffer.from('data'));
const count = wav.readUInt32LE(offset + 4) / 2;
const samples = new Float32Array(count + 12800);
for (let i = 0; i < count; i++) samples[i + 6400] = wav.readInt16LE(offset + 8 + i * 2) / 32768;

const worktree = resolve('.');
const out = join(worktree, 'docs/evidence/eng-v3-03d-05b-03/rc1', label + '-lifecycle-' + engine);
mkdirSync(out, { recursive: false });
const base = join(worktree, '.local', 'p');
mkdirSync(base, { recursive: true });
assert.equal(realpathSync.native(base), base);
const profile = mkdtempSync(join(base, engine[0] + '-'));
assert(profile.length < 105, profile.length);
const report = { engine, profileChars: profile.length, checks: [], notes: {}, errors: [], passed: false };
const check = (name, ok, detail) => { report.checks.push({ name, ok: Boolean(ok), ...(detail === undefined ? {} : { detail }) }); assert(ok, `${name} ${detail === undefined ? '' : JSON.stringify(detail)}`); };

function observe() {
  const A = window.__astra = { calls: [], held: [], hold: false, speaks: [], workers: 0, messages: 0, contexts: [], maxConnectedLive: 0, connectedLiveSeen: [] };
  const inner = navigator.mediaDevices.getUserMedia;
  const live = s => s.getTracks().some(t => t.readyState === 'live');
  A.connectedLive = () => A.calls.filter(c => c.connected && c.stream && live(c.stream)).map(c => c.id);
  A.liveCalls = () => A.calls.filter(c => c.stream && live(c.stream)).map(c => c.id);
  const sample = () => { const ids = A.connectedLive(); if (ids.length > A.maxConnectedLive) { A.maxConnectedLive = ids.length; A.connectedLiveSeen = ids; } };
  setInterval(sample, 5);
  navigator.mediaDevices.getUserMedia = constraints => {
    const call = { id: A.calls.length, requestedAt: performance.now(), held: A.hold, grantedAt: null, stoppedAt: null, connected: false, stream: null,
      speakingAtRequest: speechSynthesis.speaking || speechSynthesis.pending };
    A.calls.push(call);
    const run = () => inner(constraints).then(stream => {
      call.stream = stream;
      for (const track of stream.getTracks()) {
        const stop = track.stop.bind(track);
        track.stop = () => { if (call.stoppedAt === null) call.stoppedAt = performance.now(); stop(); };
      }
      // The moment the product receives the stream (the synthetic source warmed up before this).
      call.grantedAt = performance.now();
      queueMicrotask(() => queueMicrotask(() => { call.liveTwoMicrotasksLater = live(stream); }));
      setTimeout(() => { call.liveNextTask = live(stream); sample(); }, 0);
      return stream;
    });
    if (A.hold) return new Promise((ok, no) => A.held.push(() => run().then(ok, no)));
    return run();
  };
  const connect = AudioContext.prototype.createMediaStreamSource;
  AudioContext.prototype.createMediaStreamSource = function (stream) {
    const call = A.calls.find(c => c.stream === stream);
    if (call) call.connected = true;
    const node = connect.call(this, stream);
    sample();
    return node;
  };
  const Real = window.AudioContext;
  window.AudioContext = class extends Real {
    constructor(...args) { super(...args); A.contexts.push({ context: this, rate: this.sampleRate, synthetic: Boolean(new Error().stack?.includes('getUserMedia')) }); }
  };
  const Worker = window.Worker;
  window.Worker = class extends Worker {
    constructor(...args) { super(...args); A.workers++; }
    postMessage(...args) { A.messages++; return super.postMessage(...args); }
  };
  const speak = speechSynthesis.speak.bind(speechSynthesis);
  speechSynthesis.speak = u => { A.speaks.push({ live: A.liveCalls().length, connectedLive: A.connectedLive().length, at: performance.now() }); return speak(u); };
  A.release = () => { const next = A.held.shift(); if (!next) throw new Error('nothing held'); next(); };
  A.openProductContexts = () => A.contexts.filter(c => !window.__players.includes(c.context) && c.context.state !== 'closed').length;
  A.summary = () => ({ calls: A.calls.map(({ stream, ...c }) => ({ ...c, live: stream ? live(stream) : null })), speaks: A.speaks.length,
    workers: A.workers, messages: A.messages, maxConnectedLive: A.maxConnectedLive, connectedLiveSeen: A.connectedLiveSeen,
    openProductContexts: A.openProductContexts(), shadow: document.querySelector('[data-shadow-state]')?.getAttribute('data-shadow-state') ?? null,
    phase: document.querySelector('[data-phase]')?.getAttribute('data-phase'), error: document.querySelector('[data-shadow-error]')?.textContent ?? null });
}

let context, server, page;
const loc = s => page.locator(s);
const action = name => loc(`[data-action="${name}"]`);
const method = name => loc(`[data-method="${name}"]`);
const shadowState = phase => loc(`[data-shadow-state="${phase}"]`).waitFor();
const summary = () => page.evaluate(() => __astra.summary());
const settle = ms => page.waitForTimeout(ms);
const lateGrantHandled = (call, name) => {
  check(`${name}: late grant reached the page`, call.grantedAt !== null, call);
  check(`${name}: late stream stopped on arrival`, call.stoppedAt !== null && call.stoppedAt - call.grantedAt < 5 && call.liveNextTask === false, { stoppedAfterMs: call.stoppedAt - call.grantedAt });
  check(`${name}: late stream never connected`, !call.connected);
};

try {
  server = await startPrototypeServer({ port: 0, root: worktree });
  const origin = `http://${HOST}:${server.address().port}`;
  context = await browserType.launchPersistentContext(profile, {
    args: engine === 'chromium' ? ['--use-fake-device-for-media-stream'] : [],
    firefoxUserPrefs: { 'media.navigator.streams.fake': true, 'media.navigator.permission.fake': false, 'media.autoplay.default': 0, 'media.autoplay.blocking_policy': 0 },
    viewport: { width: 1280, height: 910 }, acceptDownloads: false
  });
  report.version = context.browser().version();
  context.on('request', req => { if (!req.url().startsWith(origin + '/') && !req.url().startsWith('blob:') && !req.url().startsWith('data:')) report.errors.push('external ' + req.url().slice(0, 60)); });
  await context.addInitScript(installSyntheticCapture, { encoded: Buffer.from(samples.buffer).toString('base64') });
  page = context.pages()[0] || await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', e => report.errors.push('pageerror ' + e.message.slice(0, 120)));
  await page.goto(`${origin}/eng-trainer/v3/#pronunciation`);
  await loc('[data-phase="no-model"]').waitFor();
  await page.evaluate(observe);
  await page.waitForFunction(() => !!document.querySelector('[data-action="listen"]') && !document.querySelector('[data-action="listen"]').disabled);
  check('Echo is the default method', await method('echo').getAttribute('aria-pressed') === 'true');

  // A. Model-free: rapid method switching requests nothing and leaves at most one prepared context.
  for (let i = 0; i < 6; i++) { await method('shadowing').click(); await method('echo').click(); }
  await settle(300);
  let s = await summary();
  check('A rapid switching: no microphone request, no speech, no Worker', s.calls.length === 0 && s.speaks === 0 && s.workers === 0, s);
  check('A rapid switching: every Shadowing recorder context closed after Echo', s.openProductContexts === 0, s.openProductContexts);

  // B. Model-free: Shadowing permission held, learner returns to Echo, then the grant arrives.
  await method('shadowing').click();
  await shadowState('ready');
  await page.evaluate(() => { __astra.hold = true; });
  await action('start-shadowing').click();
  await shadowState('permission');
  await action('start-shadowing').count().then(n => check('B no second Start while permission pending', n === 0));
  await method('echo').click();
  await page.waitForFunction(() => !document.querySelector('[data-shadow-state]'));
  await page.evaluate(() => { __astra.hold = false; __astra.release(); });
  await page.waitForFunction(() => __astra.calls[0].grantedAt !== null);
  await settle(250);
  s = await summary();
  lateGrantHandled(s.calls[0], 'B');
  check('B no reference spoken, no Worker', s.speaks === 0 && s.workers === 0, s);
  check('B no product context left open', s.openProductContexts === 0, s.openProductContexts);

  // C. Model-free: Shadowing permission held, page leaves the screen (navigation), then the grant arrives.
  await method('shadowing').click();
  await shadowState('ready');
  await page.evaluate(() => { __astra.hold = true; });
  await action('start-shadowing').click();
  await shadowState('permission');
  await page.evaluate(() => { location.hash = '#backup'; });
  await page.waitForFunction(() => !document.querySelector('[data-shadow-state]'));
  await page.evaluate(() => { __astra.hold = false; __astra.release(); });
  await page.waitForFunction(() => __astra.calls[1].grantedAt !== null);
  await settle(250);
  s = await summary();
  lateGrantHandled(s.calls[1], 'C');
  check('C nothing open after navigation', s.openProductContexts === 0 && s.speaks === 0, s);
  await page.evaluate(() => { location.hash = '#pronunciation'; });
  await loc('[data-phase="no-model"]').waitFor();

  // D. Install and load the ordinary model (positive control for the Worker counters).
  await action('install-model').click();
  await loc('[data-control="backup-acknowledged"]').check();
  await action('confirm-install').click();
  await loc('[data-phase="ready"]').waitFor({ timeout: 180000 });
  s = await summary();
  report.notes.afterLoad = { workers: s.workers, messages: s.messages };
  check('D model loaded through the ordinary control', s.workers > 0 && s.messages > 0, s);

  // E. Loaded model: Shadowing grant held, switch to Echo, record with Echo, then release the Shadowing grant.
  await method('shadowing').click();
  await shadowState('ready');
  await page.evaluate(() => { __astra.hold = true; });
  await action('start-shadowing').click();
  await shadowState('permission');
  await method('echo').click();
  await page.waitForFunction(() => !document.querySelector('[data-shadow-state]'));
  await page.evaluate(() => { __astra.hold = false; });
  await action('record').click();
  if (await loc('[data-echo-wait]').count()) await action('record').click();
  await loc('[data-phase="recording"]').waitFor();
  const echoCall = (await summary()).calls.length - 1;
  check('E Echo stream connected', (await summary()).calls[echoCall].connected);
  await page.evaluate(() => __astra.release());
  await page.waitForFunction(() => __astra.calls[2].grantedAt !== null);
  await settle(300);
  s = await summary();
  lateGrantHandled(s.calls[2], 'E');
  check('E Echo still recording from its own stream', s.phase === 'recording' && s.calls[echoCall].live, s);
  check('E never two connected live streams', s.maxConnectedLive <= 1, { max: s.maxConnectedLive, seen: s.connectedLiveSeen });
  await action('cancel').click();
  await loc('[data-phase="ready"]').waitFor();

  // F. Loaded model: Echo grant held; Shadowing stays locked; cancel Echo, run Shadowing, then release Echo's grant.
  await page.evaluate(() => { __astra.hold = true; });
  await action('record').click();
  if (await loc('[data-echo-wait]').count()) await action('record').click();
  await loc('[data-phase="starting"]').waitFor();
  check('F Shadowing locked while Echo waits for the microphone', await method('shadowing').isDisabled());
  await method('shadowing').click({ force: true }).catch(() => undefined);
  check('F forced click does not switch', !(await loc('[data-shadow-state]').count()));
  await action('cancel').click();
  await loc('[data-phase="ready"]').waitFor();
  await page.evaluate(() => { __astra.hold = false; });
  await method('shadowing').click();
  await shadowState('ready');
  const beforeShadow = await summary();
  await action('start-shadowing').click();
  await shadowState('speaking');
  const shadowCall = (await summary()).calls.length - 1;
  await page.evaluate(() => __astra.release());
  const heldEcho = beforeShadow.calls.length - 1;
  await page.waitForFunction(i => __astra.calls[i].grantedAt !== null, heldEcho);
  await settle(300);
  s = await summary();
  lateGrantHandled(s.calls[heldEcho], 'F');
  check('F Shadowing still owns its own stream', ['speaking', 'tail'].includes(s.shadow) && s.calls[shadowCall].live && s.calls[shadowCall].connected, s.shadow);
  check('F never two connected live streams', s.maxConnectedLive <= 1, { max: s.maxConnectedLive, seen: s.connectedLiveSeen });
  check('F no Worker traffic during the Shadowing attempt', s.workers === beforeShadow.workers && s.messages === beforeShadow.messages, { before: beforeShadow.messages, after: s.messages });
  await shadowState('tail');
  await action('stop').click();
  await shadowState('ready');
  s = await summary();
  check('F Stop: no Worker traffic, nothing live', s.messages === beforeShadow.messages && !s.calls.some(c => c.live), s);
  check('F Stop: recording retained, panel not opened, no autoplay', await loc('[data-layout-panel="self-listening"]').evaluate(el => !el.open) && !!(await loc('[data-layout-panel="self-listening"] summary').textContent()).match(/\d\.\d\d s/));

  // G. Repeated Start and Escape: one request per attempt; Escape cancels and discards.
  let beforeG = (await summary()).calls.length;
  await action('start-shadowing').dblclick();
  await settle(600);
  s = await summary();
  report.notes.doubleClick = { requests: s.calls.length - beforeG, state: s.shadow, error: s.error };
  check('G double activation makes at most one request', s.calls.length - beforeG <= 1, report.notes.doubleClick);
  if (s.shadow !== 'ready') { await action('cancel').click(); await shadowState('ready'); }
  await settle(200);
  beforeG = (await summary()).calls.length;
  await action('start-shadowing').focus();
  await page.keyboard.press('Enter');
  await shadowState('speaking');
  check('G one request for one keyboard activation', (await summary()).calls.length === beforeG + 1);
  check('G focus moved to Cancel', await page.evaluate(() => document.activeElement?.getAttribute('data-action')) === 'cancel');
  await page.keyboard.press('Escape');
  await shadowState('ready');
  await settle(200);
  s = await summary();
  check('G Escape released the input and kept no recording', !s.calls.some(c => c.live) && !(await loc('[data-action="play-recording"]').count()), s);
  report.notes.focusAfterEscape = await page.evaluate(() => document.activeElement?.getAttribute('data-action') ?? document.activeElement?.tagName);

  check('G Escape focus returns to Start', report.notes.focusAfterEscape === 'start-shadowing');

  // H. Automatic discard (input stalls): where does focus go?
  await action('start-shadowing').focus();
  await page.keyboard.press('Enter');
  await shadowState('speaking');
  // Suspend the product's running recorder context: the worklet then delivers no further frames.
  report.notes.suspended = await page.evaluate(() => {
    const running = __astra.contexts.filter(c => !__players.includes(c.context) && c.context.state === 'running');
    for (const c of running) void c.context.suspend();
    return running.length;
  });
  await loc('[data-shadow-error]').waitFor({ timeout: 8000 });
  s = await summary();
  report.notes.stall = { error: s.error, focus: await page.evaluate(() => document.activeElement?.getAttribute('data-action') ?? document.activeElement?.tagName) };
  check('H stalled input discards and releases', s.shadow === 'ready' && !s.calls.some(c => c.live), s);

  check('H stall restores Start and leaves the alert readable', report.notes.stall.focus === 'start-shadowing' &&
    !!report.notes.stall.error && await loc('[data-shadow-error][role="alert"]').isVisible(), report.notes.stall);
  await page.screenshot({ path: join(out, 'stall.png') });

  // Next while permission is outstanding. The new target is ready but idle.
  const prior = s;
  await page.evaluate(() => { __astra.hold = true; });
  await action('start-shadowing').press('Enter');
  await shadowState('permission');
  await action('next').press('Enter');
  await shadowState('ready');
  await page.evaluate(() => { __astra.hold = false; __astra.release(); });
  await page.waitForFunction(i => __astra.calls[i]?.liveNextTask !== undefined, prior.calls.length);
  s = await summary();
  lateGrantHandled(s.calls[prior.calls.length], 'Next');
  check('Next preserves method without starting speech, capture or inference',
    s.calls.length === prior.calls.length + 1 && !s.calls.some(c => c.live) && s.speaks === prior.speaks &&
    s.workers === prior.workers && s.messages === prior.messages && await method('shadowing').getAttribute('aria-pressed') === 'true');

  // A lost stream must not take focus back from another control.
  await action('start-shadowing').press('Enter');
  await shadowState('speaking');
  await method('echo').focus();
  await page.evaluate(() => {
    const track = __astra.calls.at(-1).stream.getAudioTracks()[0];
    track.stop();
    track.dispatchEvent(new Event('ended'));
  });
  await loc('[data-shadow-error]').waitFor();
  check('interruption keeps focus on the chosen control', await method('echo').evaluate(el => document.activeElement === el));
  await page.waitForFunction(() => !speechSynthesis.speaking && !speechSynthesis.pending);
  check('no late recognition, overlap or live capture after interruption', (await summary()).messages === prior.messages &&
    (await summary()).maxConnectedLive === 1 && !(await summary()).calls.some(c => c.live));

  // I. Leave while the Shadowing recorder prepares.
  await method('echo').click();
  await method('shadowing').click();
  await page.evaluate(() => { location.hash = '#backup'; });
  await page.waitForFunction(() => !document.querySelector('[data-shadow-state]'));
  await settle(400);
  s = await summary();
  check('I disposal during preparation closes every product context', s.openProductContexts === 0, s.openProductContexts);
  check('I no external requests or page errors', report.errors.length === 0, report.errors);
  report.final = { calls: s.calls.length, speaks: s.speaks, workers: s.workers, messages: s.messages, maxConnectedLive: s.maxConnectedLive };
  report.cleanup = await page.evaluate(() => __cleanupCapture());
  check('every synthetic track and audio context closed', Object.values(report.cleanup).every(Boolean));
  report.passed = true;
} catch (error) {
  report.failure = String(error.message).slice(0, 400);
  report.at = error.stack?.split('\n').filter(l => l.includes('shadowing-lifecycle.mjs:')).map(l => l.split('shadowing-lifecycle.mjs:').pop());
  try { report.lastSummary = await summary(); } catch {}
  process.exitCode = 1;
} finally {
  await context?.close();
  if (server) await new Promise(done => { server.close(done); server.closeAllConnections(); });
  assert.equal(realpathSync.native(profile), profile);
  assert.equal(dirname(profile), base);
  assert.match(basename(profile), /^[cf]-[A-Za-z0-9]{6}$/);
  rmSync(profile, { recursive: true, maxRetries: 5, retryDelay: 200 });
  report.profileRemoved = !existsSync(profile);
  writeFileSync(join(out, 'result.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(engine, report.passed, report.checks.filter(c => c.ok).length, report.failure ?? '');
}
