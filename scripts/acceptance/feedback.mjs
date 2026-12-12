// ENG-V3-03B: built-page controls and deterministic feedback, in Chromium/Firefox.
// Voice enumeration/playback is instrumented; no device voice is played. Microphone input is a
// synthetic fixture. The real pinned Worker loads after the ordinary installation confirmation.
// Controlled replies cover text and lifecycle cases. The delayed-handoff and final smoke recordings
// use the real Worker, as does the Firefox finite-source control.
// PROBE_PLAYWRIGHT=<installed playwright package> node scripts/acceptance/feedback.mjs chromium
//   --speech .local/acceptance/speech-set/thanks.wav --out <unique result.json>
import { createServer } from 'node:http';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { HOST, createPrototypeHandler, missingInputs, verifyLocalModel } from '../prototype/server.mjs';
import { installSyntheticCapture, waitForCapture } from './synthetic-capture.mjs';
import { connectedBeforeModel, connectedAfterModel } from './connected-speech.mjs';
import { stressBeforeModel, stressAfterModel } from './stress-training.mjs';
import { rhythmBeforeModel, rhythmAfterModel } from './rhythm-training.mjs';
import { phoneticBeforeModel, phoneticAfterModel } from './phonetic-training.mjs';
import { checkTiming, checkPreparedPcm, startWriteObservation, storageNegativeControls, validWriteTrace } from './speech-timing.mjs';
import { checkCatalogRevisions } from './catalog-revisions.mjs';

const [engine, ...args] = process.argv.slice(2);
const option = key => args[args.indexOf(key) + 1];
const out = option('--out'), speechFile = option('--speech');
const timingChecks = args.includes('--timing') || args.includes('--connected');
if (!['chromium', 'firefox'].includes(engine) || !args.includes('--out') || !args.includes('--speech') || !process.env.PROBE_PLAYWRIGHT) throw new Error('Name the engine, --out, --speech and PROBE_PLAYWRIGHT.');
if (existsSync(out)) throw new Error(`Refusing to overwrite evidence: ${out}`);
const problems = [...missingInputs(), ...verifyLocalModel()];
if (problems.length) throw new Error(problems.join('\n'));
const playwright = createRequire(import.meta.url)(process.env.PROBE_PLAYWRIGHT);
const wav = readFileSync(speechFile);
let pcm;
for (let at = 12; at + 8 <= wav.length;) {
  const size = wav.readUInt32LE(at + 4), id = wav.toString('ascii', at, at + 4);
  if (id === 'fmt ' && (wav.readUInt16LE(at + 8) !== 1 || wav.readUInt16LE(at + 10) !== 1 || wav.readUInt32LE(at + 12) !== 16000 || wav.readUInt16LE(at + 22) !== 16)) throw new Error('Fixture must be mono 16-bit PCM at 16 kHz.');
  if (id === 'data') pcm = wav.subarray(at + 8, at + 8 + size);
  at += 8 + size + (size % 2);
}
if (!pcm) throw new Error('Fixture has no PCM data.');
const samples = new Float32Array(pcm.length / 2 + 16000); // 0.5 s of context at either side
for (let i = 0; i < pcm.length / 2; i++) samples[i + 8000] = pcm.readInt16LE(i * 2) / 32768;
const encoded = Buffer.from(samples.buffer).toString('base64');
const voice = (voiceURI, name, lang, localService, isDefault = false) => ({ voiceURI, name, lang, localService, default: isDefault });
const us = voice('local-us', 'Local Voice', 'en-US', true);
const gb = voice('local-gb', 'Local Voice', 'en-GB', true);
const au = voice('local-au', 'Australia', 'en-AU', true);
const remote = voice('remote-us', 'Remote default', 'en-US', false, true);
const other = voice('local-uk', 'Ukrainian', 'uk-UA', true);
const identity = v => JSON.stringify([v.voiceURI, v.name, v.lang]);
const checks = [], facts = { engine, baseline: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), fixtureSha256: createHash('sha256').update(wav).digest('hex'), transcriptMode: 'Per-attempt reply.mode; Firefox finite-source control also uses the real Worker', attempts: [] };
function check(id, pass, detail = '') {
  checks.push({ id, pass: Boolean(pass), detail });
  console.log(`${pass ? 'pass' : 'FAIL'} ${id}${pass ? '' : ` ${JSON.stringify(detail)}`}`);
}
const server = createServer(createPrototypeHandler());
await new Promise(done => server.listen(0, HOST, done));
const origin = `http://${HOST}:${server.address().port}`;
let browser, context;
try {
browser = await playwright[engine].launch(engine === 'chromium' ? { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } : { firefoxUserPrefs: { 'media.navigator.streams.fake': true, 'media.navigator.permission.disabled': true, 'media.autoplay.default': 0, 'media.autoplay.blocking_policy': 0 } });
context = await browser.newContext();
const errors = [], requests = [];
context.on('request', request => requests.push(request.url()));
await context.addInitScript(installSyntheticCapture, { encoded });
await context.addInitScript(({ voices, timingChecks }) => {
  window.__voices = voices;
  window.__spoken = []; window.__cancels = 0; window.__speaking = false;
  window.__changeVoices = list => { window.__voices = list; speechSynthesis.dispatchEvent(new Event('voiceschanged')); };
  speechSynthesis.getVoices = () => window.__voices;
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  speechSynthesis.speak = utterance => {
    window.__utterance = utterance;
    window.__speaking = true;
    window.__spoken.push({ text: utterance.text, id: utterance.voice?.voiceURI, local: utterance.voice?.localService, lang: utterance.lang, rate: utterance.rate });
  };
  speechSynthesis.cancel = () => { window.__cancels++; window.__speaking = false; };
  window.__reply = { mode: 'text', text: '' }; window.__handed = [];
  const RealWorker = window.Worker;
  window.Worker = class extends RealWorker {
    postMessage(message, transfer) {
      if (message.type === 'transcribe') {
        if (timingChecks && window.__reply.mode === 'real') {
          // Web Crypto copies the view before the real Worker transfer detaches it.
          window.__preparedDigest = crypto.subtle.digest('SHA-256', message.samples);
        }
        window.__handed.push({ seconds: message.samples.length / 16000, keys: Object.keys(message).sort(), mode: window.__reply.mode });
        if (window.__reply.mode !== 'real') {
          const reply = window.__reply.mode === 'failed' ? { type: 'transcribe-failed', id: message.id, message: 'Synthetic technical failure' } : { type: 'transcribed', id: message.id, text: window.__reply.text, audioSeconds: message.samples.length / 16000, elapsedMs: 7 };
          const deliver = () => this.dispatchEvent(new MessageEvent('message', { data: reply }));
          if (window.__reply.mode === 'deferred') window.__releaseReply = deliver;
          else setTimeout(deliver, window.__reply.delay ?? 0);
          return;
        }
      }
      super.postMessage(message, transfer);
    }
  };
}, { voices: [remote, us, gb, au, other], timingChecks });
const page = await context.newPage();
page.on('pageerror', error => errors.push(String(error)));
const control = name => page.locator(`[data-control="${name}"]`);
const action = name => page.locator(`[data-action="${name}"]`);
const phase = name => page.waitForSelector(`[data-experimental-feature][data-phase="${name}"]`, { timeout: 180000 });
const say = () => page.locator('[data-target-text]').innerText();
const rows = () => page.locator('[data-relation]').evaluateAll(elements => elements.map(el => [el.dataset.relation, ...[...el.querySelectorAll('td')].slice(0, 2).map(cell => cell.textContent)]));
const persisted = () => page.evaluate(async () => {
  const db = await new Promise((resolve, reject) => { const request = indexedDB.open('eng-trainer-v3'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  const tx = db.transaction('settings'), store = tx.objectStore('settings');
  const read = key => new Promise(resolve => { const r = store.get(key); r.onsuccess = () => resolve(r.result); });
  const result = { voice: await read('referenceVoice'), rate: await read('referenceRate') };
  db.close(); return result;
});
async function record(id, reply, expectedRelations) {
  const attempt = { id, reply };
  facts.attempts.push(attempt);
  const handedBefore = await page.evaluate(() => window.__handed.length);
  await page.evaluate(reply => { window.__reply = reply; }, reply);
  await action('listen').click();
  await action('record').click();
  await phase('recording');
  check(`${id}-controls`, await control('reference-voice').isDisabled() && await control('reference-rate').isDisabled() && await action('listen').isDisabled());
  attempt.fixture = await waitForCapture(page);
  await action('stop').click();
  await phase('ready');
  const result = await page.locator('[data-outcome]').getAttribute('data-outcome');
  const seen = await rows();
  const capture = await page.evaluate(from => {
    let peak = 0;
    for (const part of window.__raw) for (const sample of part) peak = Math.max(peak, Math.abs(sample));
    return { recordedSeconds: window.__raw.reduce((n, p) => n + p.length, 0) / 16000, peak, handed: window.__handed.at(-1), handedCount: window.__handed.length - from, tracksEnded: window.__streams.every(s => s.getTracks().every(t => t.readyState === 'ended')) };
  }, handedBefore);
  Object.assign(attempt, { result, rows: seen, capture });
  const fixtureValid = capture.peak > 0.005 && capture.recordedSeconds >= samples.length / 16000 && capture.handedCount === 1;
  check(`${id}-captured-input`, fixtureValid, capture);
  if (!fixtureValid) throw new Error(`Fixture exhausted for ${id}: captured input did not meet the conditions. No retry.`);
  if (expectedRelations) check(id, JSON.stringify(seen.map(row => row[0])) === JSON.stringify(expectedRelations), seen);
  return result;
}
try {
  if (timingChecks) await storageNegativeControls(browser, origin, check, facts);
  await page.goto(`${origin}/eng-trainer/v3/#pronunciation`);
  await phase('no-model');
  facts.browserVersion = browser.version();
  // Open the detailed views explicitly before observing recording-generated writes.
  for (const activity of ['phonetic', 'rhythm', 'stress', 'practice']) {
    await page.locator('[data-activity="' + activity + '"]').click();
    await page.locator('[data-layout-actions]').selectOption('expand');
    if (activity === 'stress') {
      await page.getByRole('button', { name: 'Sentence Stress', exact: true }).click();
      await page.locator('[data-layout-actions]').selectOption('expand');
    }
  }
  if (args.includes('--rhythm')) await rhythmBeforeModel({ page, check, requests, out });
  if (args.includes('--connected')) await connectedBeforeModel({ page, check, requests, out });
  if (args.includes('--stress')) await stressBeforeModel({ page, check, requests, out });
  if (args.includes('--phonetic')) await phoneticBeforeModel({ page, check, requests, out });
  check('pre-model-recording-gated', await action('record').count() === 0 && await page.locator('[data-record-unavailable]').isVisible());
  check('voice-and-rate-accessible-labels', await page.getByRole('combobox', { name: 'Reference voice', exact: true }).count() === 1 && await page.getByRole('slider', { name: /Reference speed/ }).count() === 1 && await control('reference-rate').getAttribute('aria-valuetext') === '0.88 times normal speed');
  const choices = await control('reference-voice').locator('option').allTextContents();
  check('all-local-English-locales', choices.length === 4 && choices.includes('Local Voice (en-US)') && choices.includes('Local Voice (en-GB)') && choices.includes('Australia (en-AU)'), choices);
  await action('listen').click();
  check('original-default-rate-and-local-voice', await page.evaluate(() => window.__spoken.at(-1).rate === 0.88 && window.__spoken.at(-1).id === 'local-us' && window.__spoken.at(-1).local));
  await control('reference-voice').selectOption(identity(gb));
  check('voice-change-stops', await action('stop-reference').count() === 0);
  await control('reference-rate').fill('0.5');
  await action('listen').click();
  check('selected-locale-and-min-rate', await page.evaluate(() => window.__spoken.at(-1).lang === 'en-GB' && window.__spoken.at(-1).rate === 0.5));
  await control('reference-rate').fill('1.25');
  check('rate-change-stops', await action('stop-reference').count() === 0);
  await action('listen').click();
  check('max-rate', await page.evaluate(() => window.__spoken.at(-1).rate === 1.25));
  await action('stop-reference').click();
  check('explicit-stop', await page.evaluate(() => !window.__speaking));
  await page.reload(); await phase('no-model');
  check('preferences-survive-reload', await control('reference-voice').inputValue() === identity(gb) && await control('reference-rate').inputValue() === '1.25', await persisted());
  await action('listen').click();
  await page.evaluate(list => window.__changeVoices(list), [remote, us]);
  check('removed-saved-voice-stops-without-fallback', await action('listen').count() === 0 && await action('stop-reference').count() === 0 && (await page.locator('[data-reference-voice]').textContent()).includes('unavailable'));
  check('unavailable-option-keeps-identity', await control('reference-voice').inputValue() === identity(gb));
  await page.evaluate(() => window.__changeVoices([]));
  await page.evaluate(list => window.__changeVoices(list), [gb]);
  await action('listen').click();
  check('delayed-saved-voice-arrives', await page.evaluate(() => window.__spoken.at(-1).id === 'local-gb'));
  await control('reference-voice').selectOption('');
  await page.evaluate(list => window.__changeVoices(list), [remote, other]);
  check('remote-only-refused', await action('listen').count() === 0 && await page.locator('[data-reference-voice]').getAttribute('data-reference-voice') === 'no-voice');
  await page.evaluate(list => window.__changeVoices(list), [us, gb, au]);
  await action('listen').click();
  await action('next').click();
  check('navigation-stops', await page.evaluate(() => !window.__speaking));
  await action('previous').click();
  await action('listen').click();
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  check('page-hide-stops', await page.evaluate(() => !window.__speaking));
  await page.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
  await control('group').selectOption('irregular-verbs');
  await page.evaluate(async () => {
    for (let i = 0; i < 101 && document.querySelector('[data-reference]').dataset.targetEntry !== 'iv-016-read'; i++) {
      document.querySelector('[data-action="next"]').click(); await new Promise(done => setTimeout(done, 0));
    }
  });
  check('ambiguous-combined-reference-still-blocked', await page.locator('[data-reference]').getAttribute('data-target-entry') === 'iv-016-read' && await action('listen').isDisabled());
  await page.locator('[data-variant="1"]').click();
  check('ambiguous-individual-reference-still-blocked', await action('listen').isDisabled() && await page.locator('[data-target-transcription]').count() === 1);
  check('reading-and-settings-never-install', !requests.some(url => url.includes('/models/')) && await page.evaluate(() => window.__requests.length === 0));

  // Synthetic learning records, in this disposable browser only; production packs are unchanged.
  await page.evaluate(async () => {
    const db = await new Promise(resolve => { const r = indexedDB.open('eng-trainer-v3'); r.onsuccess = () => resolve(r.result); });
    const tx = db.transaction(['userCollections', 'userEntries'], 'readwrite');
    const id = 'user:33333333-3333-4333-8333-333333333333', date = '2026-12-06T00:00:00.000Z';
    tx.objectStore('userCollections').put({ id, name: 'Feedback fixtures', description: '', version: 1, revision: 1, createdAt: date, updatedAt: date, lastImport: { fileName: 'fixture.json', format: 'json', added: 4, skipped: 0, importedAt: date } }, id);
    for (const [index, english] of ['red red blue', 'well-known', 'yes/no', "Don't re-enter."].entries()) {
      const entryId = `${id}:entry:00000000-0000-4000-8000-00000000000${index}`;
      tx.objectStore('userEntries').put({ id: entryId, collectionId: id, position: index, kind: 'phrase', english, translation: 'Synthetic fixture', topic: 'Feedback fixtures', examples: [] }, entryId);
    }
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = reject; }); db.close();
  });
  await page.reload(); await phase('no-model');
  const fixtureOption = await control('group').locator('option').filter({ hasText: 'Feedback fixtures' }).getAttribute('value');
  await control('group').selectOption(fixtureOption);
  check('synthetic-target-ready', await say() === 'red red blue', await say());
  await action('install-model').click();
  await page.locator('dialog[data-install-confirm="open"]').waitFor();
  check('installation-consent-still-required', !requests.some(url => url.includes('/models/')) && await action('confirm-install').isDisabled());
  await control('backup-acknowledged').check(); await action('confirm-install').click(); await phase('ready');
  check('ready-enables-recording', await action('record').isEnabled());
  if (timingChecks) {
    await startWriteObservation(page);
    check('observation-starts-before-first-microphone', await page.evaluate(() => window.__requests.length === 0));
    facts.preferencesBeforeEdits = await persisted();
    check('preference-edits-change-both-stored-values', facts.preferencesBeforeEdits.voice !== identity(gb) && facts.preferencesBeforeEdits.rate !== 0.88, facts.preferencesBeforeEdits);
  }
  await control('reference-voice').selectOption(identity(gb));
  await control('reference-rate').fill('0.88');
  if (timingChecks) {
    // The controls enqueue legitimate settings writes. Wait for their committed values
    // before marking the first recording, so a pending preference write is attributable.
    const deadline = Date.now() + 30000;
    let saved = await persisted();
    while ((saved.voice !== identity(gb) || saved.rate !== 0.88) && Date.now() < deadline) {
      await page.waitForTimeout(25);
      saved = await persisted();
    }
    if (saved.voice !== identity(gb) || saved.rate !== 0.88) throw new Error('Reference preferences did not settle before recording.');
    facts.committedPreferences = saved;
    facts.preferenceWrites = await page.evaluate(() => window.__attemptWrites.slice());
    check('only-intended-preference-writes', validWriteTrace(facts.preferenceWrites, facts.preferenceWrites.length, identity(gb), 0.88), facts.preferenceWrites);
  }
  // Reproduce the review's finite-source shortfall without changing the recorder.
  if (engine === 'firefox') {
    await page.evaluate(() => { window.__fixtureConfig = { handoffSeconds: 0.46, finiteBeforeCollector: true }; window.__reply = { mode: 'real' }; });
    await action('record').click(); await phase('recording');
    let failure = ''; try { await waitForCapture(page); } catch (error) { failure = String(error); }
    facts.finiteRegression = await page.evaluate(() => window.__captureStatus());
    check('finite-delayed-handoff-shortfall-observed', failure.includes('Finite synthetic source exhausted') && facts.finiteRegression.rawSamples < samples.length, facts.finiteRegression);
    await action('stop').click(); await phase('ready');
    facts.finiteFinalization = await page.evaluate(() => ({ outcome: document.querySelector('[data-outcome]')?.getAttribute('data-outcome'), handed: window.__handed.at(-1), tracksEnded: window.__streams.every(s => s.getTracks().every(t => t.readyState === 'ended')) }));
    check('finite-shortfall-stop-finalizes-real-worker', ['heard','empty'].includes(facts.finiteFinalization.outcome) && facts.finiteFinalization.handed?.mode === 'real' && facts.finiteFinalization.tracksEnded, facts.finiteFinalization);
  }
  await page.evaluate(() => { window.__fixtureConfig = { handoffSeconds: 0.46 }; });
  await record('delayed-handoff-real-worker', { mode: 'real' });
  if (timingChecks) {
    await checkPreparedPcm(page, check, facts);
    facts.realWorkerTiming = {
      transcript: await page.locator('[data-heard-text]').innerText(),
      panel: await page.locator('[data-speech-timing]').innerText()
    };
  }
  check('delayed-handoff-real-worker-returned', ['heard','empty'].includes(facts.attempts.at(-1).result),facts.attempts.at(-1).result);
  check('delayed-handoff-speech-starts-after-collector-connects', facts.attempts.at(-1).fixture.startTime >= facts.attempts.at(-1).fixture.connectedAt && facts.attempts.at(-1).fixture.firstCollector <= facts.attempts.at(-1).fixture.startTime + 0.5 && facts.attempts.at(-1).fixture.completed, facts.attempts.at(-1).fixture);
  await page.evaluate(() => { window.__fixtureConfig = {}; });
  if (args.includes('--rhythm')) await rhythmAfterModel({ page, check, phase, facts, out });
  if (args.includes('--connected')) await connectedAfterModel({ page, check, phase, facts });
  if (args.includes('--stress')) await stressAfterModel({ page, check, phase, facts });
  if (args.includes('--phonetic')) await phoneticAfterModel({ page, check, phase, out, samples });
  await record('exact', { mode: 'text', text: 'RED red blue!' }, ['matching', 'matching', 'matching']);
  check('original-texts-retained-and-separate', await say() === 'red red blue' && await page.locator('[data-heard-text]').innerText() === 'RED red blue!' && await page.locator('[data-reference] [data-comparison], [data-recognized] [data-comparison]').count() === 0);
  check('text-labels-not-color-only', (await page.locator('[data-comparison]').innerText()).includes('Matching word') && (await page.locator('[data-comparison]').innerText()).includes('do not prove correct pronunciation'));
  await record('substitution', { mode: 'text', text: 'red green blue' }, ['matching', 'substituted', 'matching']);
  await record('repeated-omission', { mode: 'text', text: 'red blue' }, ['matching', 'missing', 'matching']);
  if (timingChecks) check('timing-short-transcript-withheld', await page.locator('[data-pace], [data-attempt-comparison]').count() === 0);
  await record('repeated-insertion', { mode: 'text', text: 'red red red blue' }, ['matching', 'matching', 'additional', 'matching']);
  const panel = page.locator('[data-speech-timing]');
  if (timingChecks) {
    await checkTiming({ page, check, facts, words: 4 });
    check('timing-same-phrase-comparison', await panel.locator('[data-attempt-comparison]').isVisible());
    await panel.screenshot({ path: `${out}.timing-desktop.png` });
  }
  for (const [id, reply, kind] of [['empty', { mode: 'text', text: '' }, 'empty'], ['punctuation-only', { mode: 'text', text: '...' }, 'heard'], ['technical-failure', { mode: 'failed' }, 'failed']]) {
    const result = await record(id, reply);
    check(`${id}-no-word-mistakes`, result === kind && await page.locator('[data-relation]').count() === 0, { result });
    if (timingChecks) check(`timing-${id}-pace-withheld`, await panel.isVisible() && await panel.locator('[data-pace], [data-attempt-comparison]').count() === 0);
  }
  await page.setViewportSize({ width: 360, height: 800 });
  await record('narrow-layout', { mode: 'text', text: 'red green blue' }, ['matching', 'substituted', 'matching']);
  check('narrow-no-horizontal-overflow', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: `${out}.png`, fullPage: true });
  await page.locator('[data-comparison]').screenshot({ path: `${out}.comparison.png` });
  if (timingChecks) {
    await page.setViewportSize({ width: 320, height: 850 });
    check('timing-mobile-no-overflow', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await panel.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 56));
    await page.screenshot({ path: `${out}.timing-mobile-viewport.png` });
    // Also capture the complete narrow card with room for the application's fixed navigation.
    await page.setViewportSize({ width: 320, height: 1250 });
    await panel.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await panel.screenshot({ path: `${out}.timing-mobile.png` });
    check('timing-expanded-interval-details', await panel.locator('ol li').first().isVisible());
    writeFileSync(`${out}.timing.aria.yml`, await panel.ariaSnapshot());
    await page.setViewportSize({ width: 360, height: 800 });
  }
  await action('next').click();
  check('next-clears-outcome-and-comparison', await say() === 'well-known' && await page.locator('[data-comparison]').count() === 0 && await page.locator('[data-outcome]').getAttribute('data-outcome') === 'none');
  check('genuine-word-label', (await page.locator('#reference-title').innerText()).includes('word to say'));
  if (timingChecks) {
    check('timing-navigation-clears', await panel.count() === 0);
    await record('timing-isolated-word', { mode: 'text', text: 'well-known' }, ['matching']);
    check('timing-excludes-isolated-word', await panel.count() === 0);
  }
  await action('next').click();
  check('combined-target-still-phrase', await say() === 'yes/no' && (await page.locator('#reference-title').innerText()).includes('phrase to say'));
  await action('next').click();
  await record('contractions-hyphens', { mode: 'text', text: 'don’t re‑enter' }, ['matching', 'matching']);
  if (timingChecks) {
    await record('timing-new-target', { mode: 'text', text: 'three different words' });
    check('timing-new-target-starts-without-comparison', await panel.locator('[data-pace]').isVisible() && await panel.locator('[data-attempt-comparison]').count() === 0);
  }
  await page.evaluate(() => { window.__rejectMic = true; });
  await action('record').click(); await phase('ready');
  check('unavailable-microphone-no-comparison', await page.locator('[data-outcome]').getAttribute('data-outcome') === 'unable' && await page.locator('[data-comparison]').count() === 0);
  await page.evaluate(() => { window.__rejectMic = false; window.__holdMic = true; });
  await action('listen').click(); await action('record').click(); await phase('starting');
  await action('cancel').click(); await page.evaluate(() => { window.__releaseMic(); window.__holdMic = false; }); await phase('ready');
  await page.waitForFunction(() => window.__streams.every(s => s.getTracks().every(t => t.readyState === 'ended')));
  check('late-permission-stream-stopped', await page.locator('[data-comparison]').count() === 0);
  await page.evaluate(() => { window.__reply = { mode: 'text', text: 'late result', delay: 1000 }; });
  await action('record').click(); await phase('recording'); await action('cancel').click(); await phase('ready');
  check('recording-cancel-clears', await page.locator('[data-outcome]').getAttribute('data-outcome') === 'none');
  await record('real-worker-smoke', { mode: 'real' });
  check('real-worker-returned', ['heard', 'empty'].includes(facts.attempts.at(-1).result), facts.attempts.at(-1));
  // A broken producer must fail the capture precondition promptly and still allow Stop.
  await action('record').click(); await phase('recording');
  await page.evaluate(() => window.__fixtures.at(-1).source.stop());
  let exhaustion = ''; try { await waitForCapture(page); } catch (error) { exhaustion = String(error); }
  check('unexpected-exhaustion-is-explicit', exhaustion.includes('source ended before the planned capture window'), exhaustion);
  await action('stop').click(); await phase('ready');
  check('exhaustion-stop-releases-tracks', await page.evaluate(() => window.__streams.every(s => s.getTracks().every(t => t.readyState === 'ended'))));
  await action('listen').click();
  if (timingChecks) {
    facts.storageTrace = await page.evaluate(() => window.__attemptWrites.slice());
    const marker = facts.preferenceWrites.length;
    facts.attemptWrites = facts.storageTrace.slice(marker);
    check('timing-no-attempt-storage-writes', validWriteTrace(facts.storageTrace, marker, identity(gb), 0.88), facts.storageTrace);
  }
  const cancelBefore = await page.evaluate(() => window.__cancels);
  await page.evaluate(() => { location.hash = '#index'; });
  await page.locator('[data-reference]').waitFor({ state: 'detached' });
  check('disposal-stops-playback', await page.evaluate(n => !window.__speaking && window.__cancels > n, cancelBefore));
  check('reference-stops-before-every-mic-request', await page.evaluate(() => window.__requests.length > 0 && window.__requests.every(r => !r.referencePlaying)));
  check('all-tracks-ended', await page.evaluate(() => window.__streams.every(s => s.getTracks().every(t => t.readyState === 'ended'))));
  check('only-samples-and-request-identity-reach-worker', await page.evaluate(() => window.__handed.every(h => h.keys.join() === 'id,samples,type')));
  check('no-external-requests', requests.every(url => url.startsWith(origin) || url.startsWith('blob:')), requests.filter(url => !url.startsWith(origin) && !url.startsWith('blob:')));
  check('no-page-errors', errors.length === 0, errors);
  if (timingChecks) await checkCatalogRevisions({ context, origin, check, facts, rhythmChecks: args.includes('--rhythm'), connectedChecks: args.includes('--connected') });
} catch (error) {
  facts.failureState = await page.evaluate(() => ({
    phase: document.querySelector('[data-experimental-feature]')?.getAttribute('data-phase'),
    outcome: document.querySelector('[data-outcome]')?.textContent,
    rawSamples: window.__raw?.reduce((n, p) => n + p.length, 0), handed: window.__handed,
    requests: window.__requests,
    players: window.__players?.map(p => ({ state: p.state, time: p.currentTime, sampleRate: p.sampleRate })),
    collectors: window.__collectors?.map(c => ({ messages: c.messages, activeMessages: c.activeMessages, dataType: c.dataType, state: c.context.state, time: c.context.currentTime }))
  })).catch(() => ({ unavailable: true }));
  check('harness-completion', false, String(error));
} finally {
  facts.requests = requests; facts.pageErrors = errors;
  try {
    if (await action('stop').isVisible()) { await action('stop').click(); await phase('ready'); }
  } catch (error) { facts.stopCleanupError = String(error); }
  facts.cleanup = await page.evaluate(() => window.__cleanupCapture()).catch(error => ({error:String(error)}));
  check('fixture-graphs-cleaned', facts.cleanup.tracksEnded && facts.cleanup.playersClosed && facts.cleanup.collectorsClosed, facts.cleanup);
  writeFileSync(out, JSON.stringify({ facts, checks, passed: checks.every(c => c.pass) }, null, 2), { flag: 'wx' });
}
} catch (error) {
  check('harness-setup-or-evidence', false, String(error));
  if (!existsSync(out)) writeFileSync(out, JSON.stringify({facts, checks, passed:false},null,2),{flag:'wx'});
} finally {
  await context?.close().catch(() => {});
  await browser?.close().catch(() => {});
  await new Promise(done => server.close(done));
}
if (checks.some(c => !c.pass)) process.exitCode = 1;
