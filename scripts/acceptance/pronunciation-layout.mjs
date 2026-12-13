// Run against a compiled local assembly with the Playwright package in PROBE_PLAYWRIGHT.
// Arguments: engine, evidence directory, PCM WAV fixture, optional baseline worktree,
// then optional earlier assembled worktrees for same-origin rollback checks.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { HOST, startPrototypeServer, createPrototypeHandler } from '../prototype/server.mjs';
import { installSyntheticCapture, waitForCapture } from './synthetic-capture.mjs';
import { checkPreparedPcm, startWriteObservation } from './speech-timing.mjs';

const [engine, output, wavFile, baseline, ...previous] = process.argv.slice(2);
const launcher = createRequire(import.meta.url)(process.env.PROBE_PLAYWRIGHT)[engine];
mkdirSync(output, { recursive: true });
// Leave room for Chromium's nested CacheStorage entry names on Windows.
mkdirSync('.local/p', { recursive: true });
const profile = mkdtempSync(resolve('.local/p', engine[0] + '-'));
let previousHandler;
const server = await startPrototypeServer({
  port: 0, root: resolve(baseline || '.'),
  intercept: async ({ request, response }) => {
    if (!previousHandler) return false;
    await previousHandler(request, response);
    return true;
  }
});
const url = 'http://' + HOST + ':' + server.address().port + '/eng-trainer/v3/#pronunciation';
const wav = readFileSync(wavFile);
const offset = wav.indexOf(Buffer.from('data'));
assert(offset >= 0);
const count = wav.readUInt32LE(offset + 4) / 2;
const samples = new Float32Array(count + 16000);
for (let i = 0; i < count; i++) samples[i + 8000] = wav.readInt16LE(offset + 8 + i * 2) / 32768;
const report = { engine, profile, profileChars: profile.length, screens: [], checks: [], errors: [], lessons: [] };
let context, page;
async function launch(realWorker = false) {
  context = await launcher.launchPersistentContext(profile, {
    viewport: { width: 1280, height: 900 },
    firefoxUserPrefs: { 'media.autoplay.default': 0, 'media.autoplay.blocking_policy': 0 }
  });
  await context.addInitScript(() => {
    window.__layoutWrites = [];
    window.__layoutReads = [];
    const read = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      if (this === localStorage && key.startsWith('eng-trainer.v3.pronunciation.layout.')) window.__layoutReads.push(key);
      return read.call(this, key);
    };
    for (const method of ['setItem', 'removeItem', 'clear']) {
      const original = Storage.prototype[method];
      Storage.prototype[method] = function (...args) {
        if (this === localStorage) window.__layoutWrites.push({ method, key: args[0], value: args[1] });
        return original.apply(this, args);
      };
    }
  });
  await context.addInitScript(installSyntheticCapture, { encoded: Buffer.from(samples.buffer).toString('base64') });
  await context.addInitScript(realWorker => {
    speechSynthesis.getVoices = () => [{ voiceURI: 'fixture', name: 'Local English', lang: 'en-US', localService: true, default: true }];
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    speechSynthesis.speak = utterance => {
      window.__spoken = { text: utterance.text, local: utterance.voice.localService };
      window.__speaking = true;
    };
    speechSynthesis.cancel = () => { window.__speaking = false; };
    const RealWorker = window.Worker;
    window.Worker = class extends RealWorker {
      postMessage(message, transfer) {
        if (message.type !== 'transcribe') return super.postMessage(message, transfer);
        if (realWorker) {
          window.__preparedDigest = crypto.subtle.digest('SHA-256', message.samples);
          return super.postMessage(message, transfer);
        }
        window.__finish = () => this.dispatchEvent(new MessageEvent('message', { data: {
          type: 'transcribed', id: message.id, text: 'Local fixture words', audioSeconds: message.samples.length / 16000, elapsedMs: 4
        } }));
      }
    };
  }, realWorker);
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
        activityY: top('[data-activity]'), referenceY: top('[data-target-text], [data-rhythm-phrase], [data-stress-sentence], [data-connected-phrase], .word-pair'),
        visibleWords: root.innerText.trim().split(/\s+/).length, phase: root.dataset.phase };
    });
    const file = engine + '-' + name + '-' + width + '.png';
    await page.screenshot({ path: join(output, file) });
    if (['connected-learn', 'connected-written', 'connected-echo'].includes(name)) {
      await page.locator('[data-connected]').screenshot({ path: join(output, file.replace('.png', '-lesson.png')) });
    }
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
  const start = await page.evaluate(() => ({ reads: window.__layoutReads.length, writes: window.__layoutWrites.length }));
  await gesture();
  const { reads, writes } = await page.evaluate(n => ({
    reads: window.__layoutReads.slice(n.reads), writes: window.__layoutWrites.slice(n.writes)
  }), start);
  assert.deepEqual([...new Set(reads)], [layoutKey + scope]);
  (report.explicitReads ??= []).push(reads);
  assert.equal(writes.length, 1, JSON.stringify(writes));
  const write = writes[0];
  assert.equal(write.key, layoutKey + scope);
  assert.equal(write.method, method);
  if (method === 'setItem') {
    const record = JSON.parse(write.value);
    assert.deepEqual(Object.keys(record).sort(), ['panels', 'version']);
    assert.equal(record.version, 1);
    const allowed = ['voice','model','preview','transcript','self-listening','intonation','timing','intervals','explanation','guide','sources'];
    for (const [key, value] of Object.entries(record.panels)) {
      assert(allowed.includes(key));
      assert.equal(typeof value, 'boolean');
    }
  }
  (report.explicitWrites ??= []).push(write);
}
const connected = 'connected-speech';
const layouts = () => page.evaluate(prefix => Object.fromEntries(Object.entries(localStorage)
  .filter(([key]) => key.startsWith(prefix)).sort()), layoutKey);
const step = mode => page.locator('[data-connected] [data-mode="' + mode + '"]').click();

// Independent written key. The exercise must never mark a distractor as the answer.
const answers = { walk: 1, 'first-step': 0, plan: 2, agenda: 1, practical: 0, meeting: 1, lunch: 2, closing: 0, teamwork: 2, coffee: 1 };
async function writtenRetries(id, width, cue, markings) {
  const card = page.locator('[data-connected]');
  const choices = card.locator('[aria-labelledby="connected-question"] button');
  const status = card.getByRole('status');
  const next = card.getByRole('button', { name: 'Continue to Listen and Echo', exact: true });
  const focused = control => control.evaluate(el => el === document.activeElement);
  const key = answers[id];
  assert.equal(await choices.count(), 3);
  assert.equal(await status.textContent(), '');
  assert.equal(await next.count(), 0);
  const retries = [];
  for (const index of [0, 1, 2].filter(i => i !== key)) {
    const wrong = choices.nth(index);
    await wrong.press('Enter');
    assert(await focused(wrong));
    assert.equal(await wrong.getAttribute('aria-pressed'), 'true');
    assert.equal(await choices.nth(key).getAttribute('aria-pressed'), 'false');
    assert.equal(await next.count(), 0);
    if (!retries.length) {
      await change(connected, () => menu().selectOption('collapse'));
      await change(connected, () => menu().selectOption('expand'));
    }
    const snapshot = await card.ariaSnapshot();
    const feedback = await status.innerText();
    assert.equal(feedback, 'Try again. Read the phrase and the question.');
    assert(!snapshot.includes(cue) && !snapshot.includes('Continue to Listen and Echo'));
    assert.equal(await card.locator('details, [data-connected-guide], [data-connected-phrase] strong').count(), 0);
    assert.equal(await next.count(), 0);
    assert(await page.evaluate(w => document.documentElement.scrollWidth <= w, width));
    retries.push({ index, feedback });
    if (width === 320 && id === 'practical' && retries.length === 1) {
      writeFileSync(join(output, engine + '-retry.yml'), snapshot, { flag: 'wx' });
      await card.screenshot({ path: join(output, engine + '-retry-320.png') });
    }
  }
  await choices.nth(key).press('Space');
  assert(await focused(choices.nth(key)));
  assert.equal(await status.innerText(), 'Yes. ' + cue);
  assert.deepEqual(await card.locator('[data-connected-phrase] strong').allTextContents(), markings);
  assert(await isOpen('guide') && await isOpen('sources'));
  assert(await next.isVisible());
  assert(await page.evaluate(w => document.documentElement.scrollWidth <= w, width));
  if (width === 1280 && id === 'practical') await card.screenshot({ path: join(output, engine + '-solution-1280.png') });
  const answer = await choices.nth(key).innerText();
  await next.press('Enter');
  assert(await focused(card.locator('[data-mode="echo"]')));
  return { retries, key, answer, markings, cue };
}

async function connectedLessons() {
  const lesson = page.locator('[data-connected]').getByRole('combobox', { name: 'Lesson', exact: true });
  const phrase = page.locator('[data-connected-phrase]');
  const options = await lesson.locator('option').evaluateAll(items => items.map(item => item.value));
  assert.equal(options.length, 10);
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const id of options) {
      await lesson.selectOption(id);
      await page.locator('[data-connected-guide]').waitFor();
      const text = await phrase.textContent();
      const cue = (await page.locator('[data-connected-guide]').innerText()).split(' · ')[1];
      const markings = await phrase.locator('strong').allTextContents();
      assert(cue && markings.length);
      let written;
      const sizes = {};
      for (const mode of ['learn', 'practise', 'echo', 'speak']) {
        await step(mode);
        sizes[mode] = await page.evaluate(() => document.documentElement.scrollWidth);
        assert(sizes[mode] <= width, [width, id, mode, sizes[mode]].join(' '));
        if (mode === 'practise') {
          assert.equal(await page.locator('[data-connected] details, [data-connected-phrase] strong').count(), 0);
          assert.equal(await phrase.textContent(), text);
          written = await writtenRetries(id, width, cue, markings);
        }
        if (mode === 'echo') {
          await action('connected-play').click();
          assert.deepEqual(await page.evaluate(() => window.__spoken), { text, local: true });
        }
      }
      assert(await page.evaluate(() => !window.__speaking && !window.__requests.length));
      report.lessons.push({ width, id, text, sizes, written });
    }
  }
  checked('all lessons fit both widths, hide the key and send the original phrase to a local voice', report.lessons.length === 20);
  checked('both wrong choices stay concealed under Expand all and the correct answer advances by keyboard',
    report.lessons.every(l => l.written.retries.length === 2));
  await step('learn');
}

async function enterConnected() {
  const start = await page.evaluate(() => window.__layoutReads.length);
  await activity(connected);
  await page.locator('[data-connected-guide]').waitFor();
  const reads = await page.evaluate(n => window.__layoutReads.slice(n), start);
  assert.deepEqual(reads, [layoutKey + connected]);
  (report.connectedReads ??= []).push(reads);
}

async function connectedSetup() {
  for (const name of ['phonetic', 'rhythm']) {
    await activity(name);
    await change(name, () => menu().selectOption('expand'));
  }
  const before = await layouts();
  assert.equal(Object.keys(before).length, 5);
  await enterConnected();
  checked('compact Connected Speech defaults', !await isOpen('guide') && !await isOpen('sources'));
  await screen('connected-learn', '[data-connected-phrase]');
  await page.locator('[data-connected] select').selectOption('practical');
  await step('practise');
  await change(connected, () => menu().selectOption('expand'));
  checked('bulk expand does not reveal the reduction', !await page.locator('[data-connected] details, [data-connected-phrase] strong').count() &&
    !(await page.locator('[data-connected]').ariaSnapshot()).includes('two quick syllables'));
  await screen('connected-written', '#connected-question');
  await step('learn');
  checked('expanded teaching and sources', await isOpen('guide') && await isOpen('sources'));
  await connectedLessons();
  assert.deepEqual(await layouts(), { ...before, [layoutKey + connected]: report.explicitWrites.at(-1).value });
  checked('all six scopes read and write their own preference records',
    new Set(report.explicitWrites.map(w => w.key)).size === 6 && report.explicitReads.length === report.explicitWrites.length);
  await change(connected, () => menu().selectOption('reset'), 'removeItem');
  assert.deepEqual(await layouts(), before);
  checked('scope reset leaves all five other preferences intact', !await isOpen('guide') && !await isOpen('sources'));
  await page.locator('[data-connected] select').selectOption('coffee');
  await step('echo');
  await screen('connected-echo', '[data-connected-phrase]');
  await change(connected, () => menu().selectOption('collapse'));
  await change(connected, () => summary('guide').press('Enter'));
  report.saved = await layouts();
  const saved = JSON.parse(report.saved[layoutKey + connected]);
  assert.deepEqual(saved, { version: 1, panels: {
    guide: true, sources: false, model: false, preview: false, transcript: false, 'self-listening': false, intonation: false, voice: false, timing: false, intervals: false
  } });
  assert.deepEqual(report.saved, { ...before, [layoutKey + connected]: JSON.stringify(saved) });
  await page.reload();
  await phase('no-model');
  await enterConnected();
  checked('reload retains guide without writes', await isOpen('guide') && !await isOpen('sources') &&
    await page.evaluate(() => !window.__layoutWrites.length && !window.__requests.length));
  assert.deepEqual(await layouts(), report.saved);
  await activity('practice');
}

async function connectedReopened() {
  assert.deepEqual(await layouts(), report.saved);
  await enterConnected();
  checked('actual relaunch restores the saved guide and all other activity keys', await isOpen('guide') && !await isOpen('sources'));
  await step('speak');
  await action('load-model').click();
  await phase('ready');
  await startWriteObservation(page);
  await action('connected-play').click();
  await action('record').click();
  await phase('recording');
  checked('recording interrupted playback', await page.evaluate(() => window.__requests.length === 1 &&
    !window.__requests[0].referencePlaying) && await action('connected-play').isDisabled());
  await waitForCapture(page);
  await action('stop').press('Enter');
  await phase('ready');
  await page.locator('[data-outcome="heard"]').waitFor();
  report.reopened = { url, transcript: await page.locator('[data-heard-text]').textContent() };
  await checkPreparedPcm(page, (id, pass) => checked('reopened ' + id, pass), report.reopened);
  checked('new Worker result stays collapsed after relaunch', /clarify the requirements/i.test(report.reopened.transcript) &&
    !await isOpen('transcript') && !await isOpen('timing') && !await page.locator('[data-heard-text]').isVisible() &&
    !await page.locator('[data-speech-timing]').isVisible() && await page.evaluate(() => document.activeElement.id === 'say-this'));
  report.reopened.writes = await page.evaluate(() => window.__attemptWrites.slice());
  assert.deepEqual(report.reopened.writes, []);
  assert.deepEqual(await layouts(), report.saved);
  await screen('connected-reopened', '[data-outcome="heard"]');

  await action('record-again').click();
  await phase('recording');
  await change(connected, () => menu().selectOption('expand'));
  checked('panels preserve active recording and controls', await action('stop').isVisible() && await action('cancel').isVisible());
  await change(connected, () => menu().selectOption('collapse'));
  await waitForCapture(page);
  await action('stop').click();
  await phase('ready');
  checked('new comparison stays mounted and closed', !await isOpen('timing') && !await isOpen('transcript') &&
    await page.locator('[data-attempt-comparison]').count() === 1 && await page.evaluate(() => window.__requests.length === 2));
  report.reopened.bulkTrace = await page.evaluate(() => window.__attemptWrites.slice());
  assert.deepEqual(report.reopened.bulkTrace, [true, false].map(() => ({
    db: null, store: 'Storage', method: 'setItem', key: layoutKey + connected
  })));
  for (const [index, write] of report.explicitWrites.slice(-2).entries()) {
    const saved = JSON.parse(write.value);
    assert.deepEqual(Object.keys(saved.panels).sort(), ['guide', 'intervals', 'intonation', 'model', 'preview', 'self-listening', 'sources', 'timing', 'transcript', 'voice']);
    assert(Object.values(saved.panels).every(open => open === (index === 0)));
  }
  await change(connected, () => summary('timing').press('Space'));
  await screen('connected-comparison', '[data-attempt-comparison]');
  report.reopened.cleanup = await page.evaluate(() => window.__cleanupCapture());
  assert.deepEqual(report.reopened.cleanup, { tracksEnded: true, playersClosed: true, collectorsClosed: true });
  report.reopened.allWrites = await page.evaluate(() => window.__attemptWrites.slice());
  assert.deepEqual(report.reopened.allWrites, [...report.reopened.bulkTrace, { db: null, store: 'Storage', method: 'setItem', key: layoutKey + connected }]);
  const after = await layouts();
  assert.deepEqual(after, { ...report.saved, [layoutKey + connected]: after[layoutKey + connected] });
  report.previous = [];
  for (const root of previous) {
    previousHandler = createPrototypeHandler({ root: resolve(root) });
    // Keep this origin and storage, force the entry page to be fetched from the older assembly.
    await page.goto(url.replace('#', '?previous=' + report.previous.length + '#'));
    await phase('no-model');
    await action('listen').waitFor();
    const facts = await page.evaluate(() => ({
      entry: document.querySelector('script[type="module"][src]').src,
      reads: window.__layoutReads, writes: window.__layoutWrites
    }));
    const entry = new URL(facts.entry).pathname;
    assert(readFileSync(join(root, '.site-test/v3/index.html'), 'utf8').includes('src="' + entry + '"'));
    report.previous.push({ root, ...facts });
    assert.deepEqual(await layouts(), after);
    checked('older assembly ignores new layout ' + root, !facts.reads.includes(layoutKey + connected) &&
      !facts.writes.length && !await page.locator('[data-activity="connected-speech"]').count());
  }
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
  if (!baseline) {
    await compactChecks();
    await connectedSetup();
  }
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
    await launch(true);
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
    await connectedReopened();
  }
  assert.deepEqual(report.errors, []);
  report.passed = true;
} finally {
  await context?.close();
  await new Promise(done => server.close(done));
  writeFileSync(join(output, engine + '.json'), JSON.stringify(report, null, 2));
}
