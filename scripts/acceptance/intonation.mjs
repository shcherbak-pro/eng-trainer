// Run from the worktree with PROBE_PLAYWRIGHT set to the local Playwright module.
// Only generated tones go through the real worklet. No native microphone fallback.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { HOST, createPrototypeHandler, startPrototypeServer } from '../prototype/server.mjs';
import { installSyntheticCapture } from './synthetic-capture.mjs';
import { checkPreparedPcm, startWriteObservation } from './speech-timing.mjs';

const [engine, label, previous] = process.argv.slice(2);
assert(['chromium', 'firefox'].includes(engine) && /^[a-z0-9-]+$/.test(label));
const out = resolve('.local', 'intonation-' + label + '-' + engine);
mkdirSync(out);
const api = createRequire(import.meta.url)(process.env.PROBE_PLAYWRIGHT)[engine];
const report = { engine, passed: false, checks: [], screens: [], errors: [] };
const check = (name, pass) => { assert(pass, name); report.checks.push(name); };
const samples = Float32Array.from({ length: 51200 }, (_, i) => {
  const t = i / 16000;
  if (t < .35 || t > 2.9 || (t > 1.38 && t < 1.8)) return 0;
  const f = t < 1.8 ? 225 - 35 * t : 50 + 38 * t;
  return .26 * Math.sin(2 * Math.PI * t * f);
});

function observe() {
  if (!window.__fixtures || !navigator.mediaDevices.getUserMedia) throw Error('Missing synthetic capture');
  navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'audioinput', deviceId: 'fixture', label: 'Fixture' }];
  const state = window.__audit = { plays: [], messages: 0, voices: 0, transfers: [] };
  const speak = speechSynthesis.speak.bind(speechSynthesis);
  speechSynthesis.speak = u => {
    if (!u.voice?.localService) throw Error('Unexpected voice');
    state.voices++;
    speak(u);
  };
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function(message, ...rest) {
    state.messages++;
    if (message.type !== 'transcribe') return post.call(this, message, ...rest);
    const raw = message.samples.buffer;
    window.__preparedDigest = crypto.subtle.digest('SHA-256', message.samples);
    const sent = post.call(this, message, ...rest);
    state.transfers.push(raw.byteLength);
    return sent;
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function(...args) {
    if (!__players.includes(this.context)) {
      if (__streams.some(s => s.active) || speechSynthesis.speaking) throw Error('Playback overlap');
      state.plays.push(crypto.subtle.digest('SHA-256', this.buffer.getChannelData(0)));
    }
    return start.apply(this, args);
  };
}

let browser, page, server, old, requests = 0;
const loc = s => page.locator(s);
const action = name => loc('[data-action="' + name + '"]');
const panel = name => loc('[data-layout-panel="' + name + '"]');
const summary = name => panel(name).locator(':scope > summary');
const open = name => panel(name).evaluate(el => el.open);
const phase = name => loc('[data-phase="' + name + '"]').waitFor({ timeout: 90000 });
const estimate = () => action('estimate-pitch');
const pitch = 'intonation', replay = 'self-listening';
const chart = () => loc('[data-pitch-chart]');
const counters = () => page.evaluate(() => ({
  input: __requests.length, active: __streams.some(s => s.active), voices: __audit.voices,
  output: __audit.plays.length, workerMessages: __audit.messages, writes: __attemptWrites.length
}));

async function shot(name, width) {
  await page.setViewportSize({ width, height: width === 320 ? 800 : 900 });
  await page.evaluate(() => document.fonts.ready);
  const file = name + '-' + width + '.png';
  const panelWidth = await panel(replay).evaluate(el => el.scrollWidth);
  check(file + ' fits', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && panelWidth <= width);
  // A capture taller than the viewport can paint a fixed navigation bar
  // across the panel. Keep the real short viewport as a separate check.
  const focus = name === 'measured' ? chart() : loc('[data-intonation-guide]');
  await focus.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: join(out, 'viewport-' + file) });
  const height = Math.ceil((await panel(replay).boundingBox()).height + 300);
  await page.setViewportSize({ width, height });
  await panel(replay).screenshot({ path: join(out, file) });
  await page.setViewportSize({ width, height: width === 320 ? 800 : 900 });
  report.screens.push({ file, width, panelWidth });
}

async function recording(repeat = false) {
  await action(repeat ? 'record-again' : 'record').press('Enter');
  await phase('recording');
  check('recording excludes old playback and chart', !await chart().count() && !await action('play-recording').count());
  await page.waitForFunction(() => __raw.reduce((n, a) => n + a.length, 0) >= 51200);
  await action('stop').press('Enter');
  await phase('ready');
  check('track released', !(await counters()).active);
  await action('play-recording').waitFor();
}

try {
  server = await startPrototypeServer({ port: 0, intercept: async ({ request, response }) => {
    if (!old) return false;
    await old(request, response);
    return true;
  } });
  const origin = 'http://' + HOST + ':' + server.address().port;
  const url = origin + '/eng-trainer/v3/#pronunciation';
  browser = await api.launch({
    args: engine === 'chromium' ? ['--use-fake-device-for-media-stream'] : [],
    firefoxUserPrefs: { 'media.navigator.streams.fake': true, 'media.navigator.permission.fake': false,
      'media.autoplay.default': 0, 'media.autoplay.blocking_policy': 0 }
  });
  report.version = browser.version();
  const context = await browser.newContext({ permissions: [], acceptDownloads: false });
  await context.addInitScript(installSyntheticCapture, { encoded: Buffer.from(samples.buffer).toString('base64') });
  context.on('request', req => {
    requests++;
    if (!req.url().startsWith(origin + '/') && !req.url().startsWith('blob:')) report.errors.push('external request');
  });
  page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', e => report.errors.push(e.message));
  page.on('download', () => report.errors.push('download'));
  await page.goto(url);
  await phase('no-model');
  await page.evaluate(observe);
  await startWriteObservation(page);
  requests = 0;
  await page.evaluate(async () => { sessionStorage.setItem('control', '1'); await fetch(location.pathname); });
  check('positive request and write controls', requests === 1 && (await counters()).writes === 1);
  await page.evaluate(() => sessionStorage.removeItem('control'));
  check('compact default', !await open(replay) && !await panel(pitch).count());
  await summary(replay).press('Space');
  check('intonation defaults closed', !await open(pitch));
  await summary(pitch).press('Enter');
  const selector = loc('[data-control="intonation-example"]');
  await selector.waitFor();
  check('seven options plus placeholder', await selector.locator('option').count() === 8);
  await selector.focus();
  await selector.selectOption('small-talk-coffee-01');
  await loc('[data-intonation-guide]').waitFor();
  check('guide selection retains focus', await selector.evaluate(el => el === document.activeElement));
  check('guide and no audio', !(await counters()).input && !(await counters()).voices &&
    (await loc('[data-intonation-guide]').innerText()).includes('Fall-rise') && !await chart().count());
  await shot('guide', 320);
  await page.reload();
  await phase('no-model');
  await page.evaluate(observe);
  await startWriteObservation(page);
  check('reload restores only layout', await open(replay) && await open(pitch) && !await estimate().count());
  await selector.selectOption('small-talk-coffee-01');
  await loc('[data-intonation-guide]').waitFor();
  await summary(pitch).press('Space');
  await action('install-model').click();
  await loc('[data-control="backup-acknowledged"]').check();
  await action('confirm-install').click();
  await phase('ready');
  await recording();
  check('completion respects closed panel', !await open(pitch) && !await chart().count());
  assert.deepEqual(await page.evaluate(() => __audit.transfers), [0]);
  await checkPreparedPcm(page, check, report);
  await summary(pitch).press('Enter');
  await estimate().waitFor();
  check('explicit analysis only', !await chart().count());
  await page.evaluate(() => { __attemptWrites.length = 0; });
  requests = 0;
  const before = await counters();
  const start = Date.now();
  await estimate().press('Enter');
  await chart().waitFor();
  report.elapsedMs = Date.now() - start;
  const range = chart().getByRole('slider', { name: 'Recording time' });
  // Save the generated fixture's full trace before any geometry assertion can fail.
  // Read labels through the same slider as a keyboard user. Never retain audio.
  const mapping = await range.evaluate(async el => {
    const figure = el.closest('figure');
    const path = figure.querySelector('.curve').getAttribute('d');
    const duration = __raw.reduce((n, chunk) => n + chunk.length, 0) / 16000;
    const original = el.value;
    const frames = [];
    const select = async index => {
      el.value = String(index);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      await Promise.resolve();
      await Promise.resolve();
    };
    try {
      for (let i = 0; i <= Number(el.max); i++) {
        await select(i);
        frames.push({ i, centre: .025 + i * .02, reading: el.getAttribute('aria-valuetext'),
          cursor: figure.querySelector('svg line').getAttribute('x1') });
      }
    } finally {
      await select(original);
    }
    return { path, frames, duration, ticks: [...figure.querySelectorAll('.ticks span')].map(s => s.textContent) };
  });
  writeFileSync(join(out, 'frames.json'), JSON.stringify(mapping, null, 2) + '\n');
  await range.press('Home');
  const first = await range.getAttribute('aria-valuetext');
  await range.press('ArrowRight');
  check('keyboard inspection', first.includes('no estimate') && first !== await range.getAttribute('aria-valuetext'));
  check('measured gaps', (await chart().locator('.curve').getAttribute('d')).split('M').length >= 3);
  const points = [...mapping.path.matchAll(/([ML])([\d.]+) ([\d.]+)/g)].map(m => [m[1], Number(m[2])]);
  const expected = [];
  let voiced = false;
  for (const { centre, reading, cursor } of mapping.frames) {
    assert(reading.startsWith(centre.toFixed(3) + ' s'));
    assert(Math.abs(Number(cursor) - 1000 * centre / mapping.duration) < 1e-6);
    const gap = reading.includes('no estimate');
    if (!gap) expected.push([voiced ? 'L' : 'M', Number((1000 * centre / mapping.duration).toFixed(2))]);
    voiced = !gap;
  }
  assert.deepEqual(points, expected);
  check('gap between generated tones', mapping.frames.some(f => f.centre > 1.5 && f.centre < 1.7 && f.reading.includes('no estimate')));
  await range.press('End');
  check('uncut time axis', Number(await range.getAttribute('max')) === Math.floor((report.preparedPcm.originalSamples - 800) / 320));
  await range.press('Home');
  await range.press('PageUp');
  await range.press('PageUp');
  report.analysis = { before, after: await counters(), requests };
  assert.deepEqual(report.analysis.after, before);
  check('analysis has no audio, worker, network or persistent side effects', !requests && !before.writes);
  for (const width of [1280, 320]) await shot('measured', width);
  await action('play-reference').press('Enter');
  await page.waitForFunction(() => __audit.voices === 1);
  await action('stop-playback').press('Space');
  await page.waitForFunction(() => !speechSynthesis.speaking && !speechSynthesis.pending);
  await action('play-recording').press('Space');
  await page.waitForFunction(() => __audit.plays.length === 1);
  check('original capture replayed after analysis', await page.evaluate(async () => {
    const raw = Float32Array.from(__raw.flatMap(chunk => Array.from(chunk)));
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', raw));
    const replayed = new Uint8Array(await __audit.plays[0]);
    return hash.every((v, i) => v === replayed[i]);
  }));
  await action('stop-playback').click();
  await recording(true);
  check('fresh recording requires a fresh analysis', !await chart().count() && await estimate().isVisible());
  await page.evaluate(() => {
    document.querySelector('[data-action=estimate-pitch]').click();
    document.querySelector('[data-action=discard-recording]').click();
  });
  await page.waitForFunction(() => !document.querySelector('[data-action=play-recording]'));
  check('discard takes focus to playback disclosure', await summary(replay).evaluate(el => document.activeElement === el));
  await loc('[data-method=shadowing]').press('Enter');
  await loc('[data-shadow-state=ready]').waitFor();
  check('no intonation in Shadowing', !await panel(pitch).count());
  await loc('[data-method=echo]').click();
  await loc('[data-activity=rhythm]').click();
  await action('rhythm-groups').click();
  await action('rhythm-next').click();
  await action('rhythm-whole').click();
  await loc('[data-rhythm] input[type=checkbox]').check();
  await loc('[data-layout-actions]').selectOption('expand');
  check('hidden lesson remains concealed', await open(pitch) && !await selector.count() &&
    !await loc('[data-intonation-guide],[data-rhythm-phrase],[data-rhythm-translation]').count());
  await loc('[data-activity=practice]').click();
  check('no stale chart on return', !await chart().count() && !await estimate().count());
  if (previous) {
    const peer = await context.newPage();
    old = createPrototypeHandler({ root: resolve(previous) });
    try {
      await peer.goto(url.replace('#', '?old=#'));
      await peer.locator('[data-method=echo]').waitFor();
      const script = await peer.locator('script[type=module][src]').getAttribute('src');
      assert(readFileSync(join(previous, '.site-test/v3/index.html'), 'utf8').includes('src="' + script + '"'));
    } finally { old = null; }
    const key = 'eng-trainer.v3.pronunciation.layout.v1.practice';
    const saved = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)).panels, key);
    const earlier = await saved();
    assert(earlier.intonation && earlier[replay]);
    await peer.locator('[data-layout-panel=voice] > summary').click();
    await page.waitForFunction(() => document.querySelector('[data-layout-panel=intonation]')?.open === false);
    const expected = { ...earlier, voice: !earlier.voice };
    delete expected.intonation;
    assert.deepEqual(await saved(), expected);
    check('old writer drops unknown key and preserves replay', await open(replay) && !await open(pitch));
    await peer.close();
  }
  report.cleanup = await page.evaluate(() => __cleanupCapture());
  assert(Object.values(report.cleanup).every(Boolean));
  assert.deepEqual(report.errors, []);
  report.passed = true;
} catch (error) {
  report.failure = String(error);
  report.state = await page?.evaluate(() => ({
    phase: document.querySelector('[data-phase]')?.dataset.phase,
    status: document.querySelector('[data-pitch-status]')?.textContent,
    issue: document.querySelector('[role=alert]')?.textContent,
    fixture: window.__captureStatus?.()
  })).catch(() => null);
  throw error;
} finally {
  await browser?.close();
  server?.close();
  writeFileSync(join(out, 'results.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(engine, report.passed, report.checks.length, report.state);
}
