// Run against a compiled local assembly with the Playwright package in PROBE_PLAYWRIGHT.
// Arguments: engine, evidence directory, PCM WAV fixture, optional baseline worktree.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { HOST, startPrototypeServer } from '../prototype/server.mjs';
import { installSyntheticCapture, waitForCapture } from './synthetic-capture.mjs';
import { startWriteObservation } from './speech-timing.mjs';

const [engine, output, wavFile, baseline] = process.argv.slice(2);
const launcher = createRequire(import.meta.url)(process.env.PROBE_PLAYWRIGHT)[engine];
mkdirSync(output, { recursive: true });
mkdirSync('.local/layout-profiles', { recursive: true });
const profile = mkdtempSync(resolve('.local/layout-profiles', engine + '-'));
const server = await startPrototypeServer({ port: 0, root: resolve(baseline || '.') });
const url = 'http://' + HOST + ':' + server.address().port + '/eng-trainer/v3/#pronunciation';
const wav = readFileSync(wavFile);
const offset = wav.indexOf(Buffer.from('data'));
assert(offset >= 0);
const count = wav.readUInt32LE(offset + 4) / 2;
const samples = new Float32Array(count + 16000);
for (let i = 0; i < count; i++) samples[i + 8000] = wav.readInt16LE(offset + 8 + i * 2) / 32768;
const report = { engine, profile, screens: [], checks: [], errors: [] };
let context, page;
async function launch() {
  context = await launcher.launchPersistentContext(profile, {
    viewport: { width: 1280, height: 900 },
    firefoxUserPrefs: { 'media.autoplay.default': 0, 'media.autoplay.blocking_policy': 0 }
  });
  await context.addInitScript(() => {
    window.__layoutWrites = [];
    for (const method of ['setItem', 'removeItem', 'clear']) {
      const original = Storage.prototype[method];
      Storage.prototype[method] = function (...args) {
        if (this === localStorage) window.__layoutWrites.push({ method, key: args[0], value: args[1] });
        return original.apply(this, args);
      };
    }
  });
  await context.addInitScript(installSyntheticCapture, { encoded: Buffer.from(samples.buffer).toString('base64') });
  await context.addInitScript(() => {
    speechSynthesis.getVoices = () => [{ voiceURI: 'fixture', name: 'Local English', lang: 'en-US', localService: true, default: true }];
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    speechSynthesis.speak = () => { window.__speaking = true; };
    speechSynthesis.cancel = () => { window.__speaking = false; };
    const RealWorker = window.Worker;
    window.Worker = class extends RealWorker {
      postMessage(message, transfer) {
        if (message.type !== 'transcribe') return super.postMessage(message, transfer);
        window.__finish = () => this.dispatchEvent(new MessageEvent('message', { data: {
          type: 'transcribed', id: message.id, text: 'Local fixture words', audioSeconds: message.samples.length / 16000, elapsedMs: 4
        } }));
      }
    };
  });
  page = context.pages()[0] || await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => report.errors.push(String(e)));
  await page.goto(url);
  await phase('no-model');
  report.version = context.browser().version();
}
const phase = name => page.locator('[data-experimental-feature][data-phase="' + name + '"]').waitFor({ timeout: 90000 });
const action = name => page.locator('[data-action="' + name + '"]');
const activity = name => page.locator('[data-activity="' + name + '"]').click();
async function screen(name, target, both = true) {
  for (const width of both ? [1280, 320] : [320]) {
    await page.setViewportSize({ width, height: width === 320 ? 800 : 900 });
    await page.evaluate(() => document.fonts.ready);
    if (target) await page.locator(target).first().evaluate(el => el.scrollIntoView({ block: 'center' }));
    else await page.evaluate(() => window.scrollTo(0, 0));
    const facts = await page.evaluate(() => {
      const root = document.querySelector('[data-experimental-feature]');
      const top = selector => {
        const el = root.querySelector(selector);
        return el ? Math.round(el.getBoundingClientRect().top + scrollY) : null;
      };
      return { viewport: innerWidth, content: document.documentElement.scrollWidth, height: root.offsetHeight,
        activityY: top('[data-activity]'), referenceY: top('[data-target-text], [data-rhythm-phrase], [data-stress-sentence], .word-pair'),
        visibleWords: root.innerText.trim().split(/\s+/).length, phase: root.dataset.phase };
    });
    const file = engine + '-' + name + '-' + width + '.png';
    await page.screenshot({ path: join(output, file) });
    report.screens.push({ name, file, ...facts });
    if (!baseline) assert(facts.content <= width, file + ' overflow: ' + facts.content);
  }
}
const layoutKey = 'eng-trainer.v3.pronunciation.layout.v1.';
const panel = name => page.locator('[data-layout-panel="' + name + '"]');
const summary = name => panel(name).locator(':scope > summary');
const menu = () => page.locator('[data-layout-actions]');
const isOpen = name => panel(name).evaluate(el => el.open);
function checked(name, pass) {
  assert(pass, name);
  report.checks.push(name);
}
async function change(scope, gesture, method = 'setItem') {
  const start = await page.evaluate(() => window.__layoutWrites.length);
  await gesture();
  const writes = await page.evaluate(n => window.__layoutWrites.slice(n), start);
  assert.equal(writes.length, 1, JSON.stringify(writes));
  const write = writes[0];
  assert.equal(write.key, layoutKey + scope);
  assert.equal(write.method, method);
  if (method === 'setItem') {
    const record = JSON.parse(write.value);
    assert.deepEqual(Object.keys(record).sort(), ['panels', 'version']);
    assert.equal(record.version, 1);
    const allowed = ['voice','model','preview','transcript','timing','intervals','explanation','guide','sources'];
    for (const [key, value] of Object.entries(record.panels)) {
      assert(allowed.includes(key));
      assert.equal(typeof value, 'boolean');
    }
  }
  (report.explicitWrites ??= []).push(write);
}
async function compactChecks() {
  checked('default voice and model disclosures closed', !await isOpen('voice') && !await isOpen('model'));
  checked('initial render has zero local storage writes', await page.evaluate(() => !window.__layoutWrites.length));
  await summary('voice').focus();
  await change('practice', () => page.keyboard.press('Enter'));
  checked('Enter opens native voice disclosure', await isOpen('voice') && await page.getByRole('slider').isVisible());
  await change('practice', () => page.keyboard.press('Space'));
  checked('Space closes and removes slider from accessible tree', !await isOpen('voice') && !await page.getByRole('slider').count());
  await change('practice', () => menu().selectOption('collapse'));
  await action('next').click();
  checked('next reference retains compact layout', !await isOpen('voice'));
  await activity('stress');
  checked('word notes default to open', await isOpen('explanation'));
  await change('word-stress', () => menu().selectOption('collapse'));
  await page.getByRole('button', { name: 'Sentence Stress', exact: true }).click();
  checked('sentence has independent defaults', await isOpen('explanation'));
  await change('sentence-stress', () => menu().selectOption('expand'));
  await page.locator('[data-mode="practise"]').click();
  checked('expanded layout conceals sentence answer', !await page.locator('[data-stress-guide], [data-stress-sentence] strong').count());
  await page.getByRole('button', { name: 'Word Stress', exact: true }).click();
  checked('word scope survives navigation', !await isOpen('explanation'));
  await change('word-stress', () => menu().selectOption('reset'), 'removeItem');
  checked('reset restores default for current activity', await isOpen('explanation') && !await isOpen('sources'));
  await change('word-stress', () => menu().selectOption('collapse'));
  const lessons = page.locator('[data-stress]').getByRole('combobox', { name: 'Lesson' });
  await lessons.selectOption({ index: 1 });
  checked('new lesson retains explicitly closed teaching notes', !await isOpen('explanation'));
  await activity('practice');
  await page.reload();
  await phase('no-model');
  checked('reload has zero writes and restores compact layout', await page.evaluate(() => !window.__layoutWrites.length) && !await isOpen('voice'));
  // The other tab collapses the panel while the first tab has focus inside it.
  const peer = await context.newPage();
  await peer.goto(url);
  await peer.locator('[data-layout-panel="voice"] summary').click();
  await page.waitForFunction(() => document.querySelector('[data-layout-panel="voice"]').open);
  await page.locator('[data-control="reference-rate"]').focus();
  await peer.locator('[data-layout-panel="voice"] summary').click();
  await page.waitForFunction(() => !document.querySelector('[data-layout-panel="voice"]').open);
  checked('cross-tab collapse returns focus to persistent summary', await summary('voice').evaluate(el => el === document.activeElement));
  await peer.close();
  checked('layout changes never opened a microphone', await page.evaluate(() => !window.__requests.length));
}
try {
  await launch();
  await screen('practice', null);
  await activity('phonetic');
  await screen('phonetic', '[data-phonetic-mode="learn"]');
  await page.locator('[data-phonetic-mode="listen"]').click();
  await screen('phonetic-listen', '[data-answer]', false);
  await activity('rhythm');
  await page.locator('[data-rhythm-phrase]').waitFor();
  await screen('rhythm', '[data-rhythm-phrase]');
  await activity('stress');
  await page.locator('[data-stress-guide]').waitFor();
  await screen('word', '[data-stress-sentence]');
  await page.locator('[data-mode="practise"]').click();
  await screen('word-practise', '[aria-label="Written exercise"]', false);
  await page.getByRole('button', { name: 'Sentence Stress', exact: true }).click();
  await page.locator('[data-stress-guide]').waitFor();
  await screen('sentence', '[data-stress-sentence]');
  await activity('practice');
  if (!baseline) await compactChecks();
  await action('install-model').click();
  await page.locator('[data-control="backup-acknowledged"]').check();
  await action('confirm-install').click();
  await phase('ready');
  await startWriteObservation(page);
  await action('record').click();
  await phase('recording');
  if (!baseline) {
    await change('practice', () => menu().selectOption('expand'));
    checked('expanded layout keeps live Stop and Cancel', await action('stop').isVisible() && await action('cancel').isVisible());
    await change('practice', () => menu().selectOption('collapse'));
    checked('collapsed layout keeps original recording', await action('stop').isVisible() && await page.evaluate(() => window.__requests.length === 1));
  }
  await screen('recording', '[data-action="stop"]', false);
  await waitForCapture(page);
  await action('stop').click();
  await phase('recognizing');
  await screen('recognizing', '[data-action="cancel"]', false);
  if (!baseline) await menu().focus();
  await page.evaluate(() => window.__finish());
  await phase('ready');
  if (!baseline) {
    checked('completion keeps focus and respects compact transcript and timing', await menu().evaluate(el => el === document.activeElement)
      && !await isOpen('transcript') && !await isOpen('timing') && !await page.locator('[data-heard-text]').isVisible());
    checked('summary omits recognized words', !(await summary('transcript').innerText()).includes('Local fixture words'));
  }
  await screen('heard', '[data-outcome="heard"]');
  await page.evaluate(() => { window.__rejectMic = true; });
  await action('record-again').click();
  await page.locator('[data-unable-reason]').waitFor();
  await screen('error', '[data-unable-reason]', false);
  report.attemptWrites = await page.evaluate(() => window.__attemptWrites);
  if (baseline) assert.deepEqual(report.attemptWrites, []);
  else {
    const expected = report.explicitWrites.slice(-2).map(write => ({ db: null, store: 'Storage', method: write.method, key: write.key }));
    assert.deepEqual(report.attemptWrites, expected);
    checked('only two explicit bulk gestures wrote during recording, recognition and failure', true);
    await context.close();
    await launch();
    checked('reopened browser at same origin and profile restores explicit compact layout',
      !await isOpen('voice') && !await isOpen('preview') && await page.evaluate(key => {
        const saved = JSON.parse(localStorage.getItem(key + 'practice'));
        return Object.values(saved.panels).every(value => value === false) && !window.__layoutWrites.length;
      }, layoutKey));
    await activity('stress');
    checked('reopened browser keeps normally open Word Stress notes closed', !await isOpen('explanation'));
    await page.getByRole('button', { name: 'Sentence Stress', exact: true }).click();
    checked('other activity retained expanded panels after browser restart', await isOpen('sources'));
    checked('browser restart restored no attempt or microphone', !await page.locator('[data-heard-text]').count() && await page.evaluate(() => !window.__requests.length));
  }
  assert.deepEqual(report.errors, []);
  report.passed = true;
} finally {
  await context?.close();
  await new Promise(done => server.close(done));
  writeFileSync(join(output, engine + '.json'), JSON.stringify(report, null, 2));
}
