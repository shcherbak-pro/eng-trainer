// Browser acceptance test of speech input in the pronunciation prototype (ENG-V3-02A-R2).
//
// It runs the built experimental product in a real browser, on the local prototype server.
// Every browser profile is new and disposable. All speech is synthetic: the clips of
// scripts/acceptance/speech-set.json, made with Windows voices by make-speech-set.ps1.
// Nothing is recorded from a real microphone, and no recording is written to a file.
//
//   npm run prototype:build
//   npm run prototype:model
//   powershell -File scripts/acceptance/make-speech-set.ps1 -OutDir .local/acceptance/speech-set
//   node scripts/acceptance/speech-input.mjs <chromium|firefox> --speech-set .local/acceptance/speech-set [--out <result.json>] [--only S,W,N,E,L,M,R]
//
// One more part, Q, measures very quiet speech. It runs only when it is named: --only Q
// Part O measures how a recording on an offset begins: --only O [--rounds 8] [--keep <folder for the recordings>]
// Part H runs only corrected S10: continuous hum through Stop, captured-input qualification, at most
// three attempts per clip, all retained. --keep saves synthetic PCM under unique run/attempt names.
//
// Playwright is not a dependency of this repository. Name an installed copy:
//   PROBE_PLAYWRIGHT=<folder of a "playwright" package>   and, if needed, PLAYWRIGHT_BROWSERS_PATH
//
// Parts:
//   S  speech through the screen: silence before and after it, short and long phrases, quiet speech,
//      pauses, a constant offset, a hum, noise. Each recording is also given to the page's own
//      recognizer as it was recorded, without the preparation: "before" next to "after".
//   W  quiet words next to louder speech (ENG-V3-02A-R2-RC1): a quiet first word before a pause, a quiet
//      last word after one, among them the recordings of the review. For each, where the word lies in
//      the recording is compared with what the recognizer was handed, sample position by sample position.
//   N  recordings without speech: silence, noise, a hum, a click
//   E  an answer without words, and a technical failure, each shown as what it is
//   L  the input level while recording
//   M  the microphone: its name, a choice, and no other microphone in place of a chosen one.
//      This part uses the browser's own test devices.
//   R  after a reload: recognition works, and the choice of a microphone was not stored
//
// In parts S, W, N, E, L and R the microphone is a stream that this script plays into the page: the
// samples of a case, at 16 kHz. From there on everything is the application: its audio context, its
// recorder, its level check, its preparation, its Worker.
//
// It exits with 1 when a check fails. It changes no tracked file and no build.
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEST_SITE_DIR } from '../generated-dirs.mjs';
import { HOST, createPrototypeHandler, missingInputs, verifyLocalModel } from '../prototype/server.mjs';
import { repoRoot } from '../site-config.mjs';
import { capturedSamples, qualifySteadyHum } from './steady-hum-fixture.mjs';

// ---- Arguments -----------------------------------------------------------------------

const [engine, ...rest] = process.argv.slice(2);
const option = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : undefined);
const setDir = option('--speech-set');
const outFile = option('--out');
if (outFile && existsSync(outFile)) throw new Error(`Refusing to overwrite evidence: ${outFile}`);
const runId = new Date().toISOString().replace(/[:.]/g, '-') + '-' + process.pid;
const only = option('--only')?.split(',') ?? ['S', 'W', 'N', 'E', 'L', 'M', 'R'];
if (!['chromium', 'firefox'].includes(engine) || !setDir || !process.env.PROBE_PLAYWRIGHT) {
  console.error('Usage: PROBE_PLAYWRIGHT=<playwright package> node scripts/acceptance/speech-input.mjs <chromium|firefox> --speech-set <folder of clips> [--out <result.json>] [--only S,W,N,E,L,M,R]');
  process.exit(2);
}
const problems = [...missingInputs(), ...verifyLocalModel()];
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(2);
}
const playwright = createRequire(import.meta.url)(process.env.PROBE_PLAYWRIGHT);

// ---- The clips -------------------------------------------------------------------------

const RATE = 16000;
const here = dirname(fileURLToPath(import.meta.url));
const set = JSON.parse(readFileSync(join(here, 'speech-set.json'), 'utf8'));
function readWav(file) {
  const bytes = readFileSync(file);
  let pcm = null;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const id = bytes.toString('ascii', at, at + 4);
    const size = bytes.readUInt32LE(at + 4);
    if (id === 'fmt ' && (bytes.readUInt16LE(at + 10) !== 1 || bytes.readUInt32LE(at + 12) !== RATE || bytes.readUInt16LE(at + 22) !== 16)) throw new Error(`${file}: not 16 kHz, mono, 16-bit`);
    if (id === 'data') pcm = bytes.subarray(at + 8, at + 8 + size);
    at += 8 + size + (size % 2);
  }
  if (!pcm) throw new Error(`${file}: no audio data`);
  const samples = new Float32Array(pcm.length / 2);
  for (let index = 0; index < samples.length; index += 1) samples[index] = pcm.readInt16LE(index * 2) / 32768;
  return samples;
}
/** The spoken part of a clip: from its first to its last sample that is not silence. */
function spoken(samples) {
  let first = 0;
  let last = samples.length - 1;
  while (first < samples.length && Math.abs(samples[first]) < 0.003) first += 1;
  while (last > first && Math.abs(samples[last]) < 0.003) last -= 1;
  return samples.slice(first, last + 1);
}
const missing = [...set.clips, ...set.words].filter((clip) => !existsSync(join(resolve(setDir), `${clip.id}.wav`))).map((clip) => `${clip.id}.wav`);
if (missing.length) {
  console.error(`The speech set is not complete in ${setDir}: ${missing.join(', ')}. Make it with scripts/acceptance/make-speech-set.ps1.`);
  process.exit(2);
}
const clips = set.clips.map((clip) => ({ ...clip, speech: spoken(readWav(join(resolve(setDir), `${clip.id}.wav`))) }));
const clip = (id) => clips.find((item) => item.id === id);
/** The short words of part W. They are not among the clips: no check asks the recognizer for a word that stands alone. */
const shortWords = set.words.map((item) => ({ ...item, speech: spoken(readWav(join(resolve(setDir), `${item.id}.wav`))) }));
const shortWord = (id) => shortWords.find((item) => item.id === id);

// ---- Signals ---------------------------------------------------------------------------

let seed = 20261204;
const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(random() + 1e-12)) * Math.cos(2 * Math.PI * random());
const quiet = (seconds) => new Float32Array(Math.round(seconds * RATE));
const noise = (seconds, rms) => Float32Array.from({ length: Math.round(seconds * RATE) }, () => gauss() * rms);
const concat = (...parts) => { const out = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0)); let at = 0; for (const part of parts) { out.set(part, at); at += part.length; } return out; };
const gain = (samples, factor) => samples.map((value) => value * factor);
const plus = (samples, offset) => samples.map((value) => value + offset);
const withNoise = (samples, rms) => samples.map((value) => value + gauss() * rms);
const withHum = (samples, level) => samples.map((value, index) => value + level * Math.sin(2 * Math.PI * 50 * index / RATE));
const around = (speech, lead, trail) => concat(quiet(lead), speech, quiet(trail));
const rmsOf = (samples) => Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);

const words = (text) => text.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/'/g, '').trim().split(/\s+/).filter(Boolean);
/** How many words have to be changed, added or removed to get from one text to the other. */
function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const current = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length];
}

// ---- Results --------------------------------------------------------------------------

const checks = [];
function check(id, title, pass, detail = '') {
  checks.push({ id, title, pass: Boolean(pass), detail: String(detail).slice(0, 900) });
  console.log(`${pass ? 'pass' : 'FAIL'}  ${id}  ${title}${pass ? '' : `\n        ${String(detail).slice(0, 900)}`}`);
}
/** Every recording that went through the screen, with what the recognizer answered before and after the preparation. */
const recordings = [];
const notes = [];

/** Which build is served: the experimental product in the test site, and its Worker file, by their SHA-256. */
function servedBuild() {
  const dir = join(repoRoot, ...TEST_SITE_DIR.split('/'), 'v3');
  const list = (folder, prefix = '') => readdirSync(folder, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? list(join(folder, entry.name), `${prefix}${entry.name}/`) : [`${prefix}${entry.name}`])).sort();
  const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
  const files = list(dir).map((name) => { const bytes = readFileSync(join(dir, name)); return { path: name, bytes: bytes.length, sha256: sha(bytes) }; });
  const one = (pattern) => files.find((file) => pattern.test(file.path)) ?? null;
  return { folder: `${TEST_SITE_DIR}/v3`, files: files.length, bytes: files.reduce((sum, file) => sum + file.bytes, 0), digest: sha(JSON.stringify(files)), worker: one(/^assets\/recognizer\.worker-[\w-]+\.js$/), screen: one(/^assets\/PronunciationPage-[\w-]+\.js$/) };
}

// ---- Server and browser ----------------------------------------------------------------

const server = createServer(createPrototypeHandler());
await new Promise((done) => server.listen(0, HOST, done));
const pageUrl = `http://${HOST}:${server.address().port}/eng-trainer/v3/#pronunciation`;

/**
 * What this script adds to a page before the application starts.
 *
 * - The microphone: when `__speech` holds samples, a request for the microphone is answered with a
 *   stream that plays them. Otherwise the browser's own test device answers.
 * - What was asked for and what was given: every request for the microphone, and the tracks.
 * - A device that is listed and does not exist (`__ghost`), to see what a choice of it does.
 * - What the recorder collected (`__raw`), and what the Worker was handed (`__handed`, and the samples of the
 *   last one). `__where` finds the handed samples in the recording: from which second to which.
 * - `__answer`: the next answer of the Worker is replaced once, by one without words or by a failure.
 */
const instrumentation = `(() => {
  const RealContext = window.AudioContext;
  const devices = navigator.mediaDevices;
  const realGetUserMedia = devices.getUserMedia.bind(devices);
  const realEnumerate = devices.enumerateDevices.bind(devices);
  window.__speech = null;
  window.__continuousHum = false;
  window.__ghost = null;
  window.__requests = [];
  window.__tracks = [];
  window.__contexts = [];
  window.__players = [];
  window.__setSpeech = (base64) => {
    if (base64 === null) { window.__speech = null; return; }
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    window.__speech = new Float32Array(bytes.buffer);
  };
  devices.enumerateDevices = async () => {
    const list = await realEnumerate();
    return window.__ghost ? [...list, { kind: 'audioinput', deviceId: window.__ghost.deviceId, label: window.__ghost.label, groupId: '' }] : list;
  };
  devices.getUserMedia = async (constraints) => {
    window.__requests.push(JSON.stringify(constraints));
    let stream;
    if (window.__speech) {
      // A microphone gives sound from the moment it is handed over. A player that was just made does not:
      // it gives nothing until its first block is rendered, and a recording that began in that gap would
      // start with a step when the samples lie on an offset. So the player first holds the value of the
      // first sample for a quarter of a second, and the stream is handed over shortly before that ends.
      const LEAD_IN = 0.25;
      const lead = Math.round(LEAD_IN * 16000);
      const player = new RealContext({ sampleRate: 16000 });
      const buffer = player.createBuffer(1, lead + window.__speech.length, 16000);
      buffer.copyToChannel(new Float32Array(lead).fill(window.__speech.length ? window.__speech[0] : 0), 0);
      buffer.copyToChannel(window.__speech, 0, lead);
      const source = player.createBufferSource();
      source.buffer = buffer;
      const destination = player.createMediaStreamDestination();
      source.connect(destination);
      if (window.__continuousHum) {
        // Independent oscillator: it cannot end when the finite speech buffer ends.
        const hum = player.createOscillator();
        const gain = player.createGain();
        hum.frequency.value = 50;
        gain.gain.value = 0.01;
        hum.connect(gain).connect(destination);
        hum.start();
      }
      source.start();
      window.__players.push(player);
      stream = destination.stream;
      for (let waited = 0; waited < 3000 && player.currentTime < LEAD_IN - 0.1; waited += 5) await new Promise((done) => setTimeout(done, 5));
    } else {
      stream = await realGetUserMedia(constraints);
    }
    window.__tracks.push(...stream.getTracks());
    return stream;
  };
  window.AudioContext = class extends RealContext {
    constructor(options) {
      super(options);
      window.__contexts.push(this);
    }
  };
  const RealNode = window.AudioWorkletNode;
  window.__raw = [];
  window.AudioWorkletNode = class extends RealNode {
    constructor(context, name, options) {
      super(context, name, options);
      window.__raw = [];
      const mine = window.__raw;
      // Match the recorder's lifetime: it clears onmessage on release. Late queued blocks are
      // not part of the recording and must not enter a captured-input qualification or comparison.
      this.port.addEventListener('message', (event) => { if (this.port.onmessage && event.data instanceof Float32Array) mine.push(event.data.slice()); });
    }
  };
  window.__handed = [];
  window.__handedSamples = null;
  // Where the samples that the Worker was handed lie in the recording, in seconds, and where the recording
  // first passes the given level. The preparation takes the mean away and cuts. The recorder may have collected a
  // few samples more or fewer than this script saw, which moves the mean a little: so what is compared is how
  // each sample differs from one sample in the middle, which no mean changes. The faded edges are left out.
  window.__where = (level) => {
    const chunks = window.__raw;
    const raw = new Float32Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
    let at = 0;
    for (const chunk of chunks) { raw.set(chunk, at); at += chunk.length; }
    let sum = 0;
    for (let index = 0; index < raw.length; index += 1) sum += raw[index];
    const mean = sum / Math.max(1, raw.length);
    const centred = raw.map((value) => Math.max(-1, Math.min(1, value - mean)));
    let loudAt = null;
    for (let index = 0; index < centred.length && loudAt === null; index += 1) if (Math.abs(centred[index]) > level) loudAt = index / 16000;
    const handed = window.__handedSamples;
    const found = { recorded: raw.length / 16000, loudAt, from: null, to: null };
    if (!handed || handed.length < 1000 || handed.length > raw.length) return found;
    const probe = Math.floor(handed.length / 2);
    for (let from = 0; from + handed.length <= raw.length; from += 1) {
      const shift = raw[from + probe] - handed[probe];
      if (Math.abs(raw[from + probe + 7] - handed[probe + 7] - shift) > 2e-6) continue;
      let same = true;
      for (let index = 200; index < handed.length - 200 && same; index += 89) same = Math.abs(raw[from + index] - handed[index] - shift) <= 2e-6;
      if (same) return { ...found, from: from / 16000, to: (from + handed.length) / 16000 };
    }
    return found;
  };
  window.__answer = null;
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (message, transfer) {
    if (message && (message.type === 'load' || message.type === 'transcribe')) { window.__worker = this; window.__post = post; }
    if (message && message.type === 'transcribe' && message.samples && message.id < 400000) {
      const samples = message.samples;
      let peak = 0, sum = 0, first = -1, last = -1;
      for (let index = 0; index < samples.length; index += 1) {
        const size = Math.abs(samples[index]);
        sum += samples[index];
        if (size > peak) peak = size;
        if (size > 0.02) { if (first < 0) first = index; last = index; }
      }
      window.__handed.push({ seconds: samples.length / 16000, peak, mean: sum / Math.max(1, samples.length), loudFrom: first < 0 ? null : first / 16000, loudTo: last < 0 ? null : last / 16000 });
      window.__handedSamples = samples.slice();
    }
    return post.call(this, message, transfer);
  };
  const add = Worker.prototype.addEventListener;
  const remove = Worker.prototype.removeEventListener;
  const wrappers = new WeakMap();
  Worker.prototype.addEventListener = function (type, listener, options) {
    if (type !== 'message' || typeof listener !== 'function') return add.call(this, type, listener, options);
    const wrapped = (event) => {
      const data = event.data;
      if (window.__answer && data && data.type === 'transcribed' && data.id < 400000) {
        const replaced = window.__answer === 'empty' ? { ...data, text: '' } : { type: 'transcribe-failed', id: data.id, message: 'a failure that the test put in' };
        queueMicrotask(() => { window.__answer = null; });
        return listener.call(this, new MessageEvent('message', { data: replaced }));
      }
      return listener.call(this, event);
    };
    wrappers.set(listener, wrapped);
    return add.call(this, type, wrapped, options);
  };
  Worker.prototype.removeEventListener = function (type, listener, options) {
    return remove.call(this, type, wrappers.get(listener) ?? listener, options);
  };
})();`;

/** Gives samples to the page's own recognizer as they are, and returns its text. In the page. */
const TRANSCRIBE_RAW = () => new Promise((resolveAnswer) => {
  const chunks = window.__raw;
  const samples = new Float32Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let at = 0;
  for (const chunk of chunks) { samples.set(chunk, at); at += chunk.length; }
  let peak = 0;
  let sum = 0;
  for (let index = 0; index < samples.length; index += 1) { sum += samples[index]; if (Math.abs(samples[index]) > peak) peak = Math.abs(samples[index]); }
  // How the recording begins: its first sample, and the mean of each of its first thirty stretches of 10 ms.
  const start = [];
  for (let block = 0; block < 30 && (block + 1) * 160 <= samples.length; block += 1) {
    let total = 0;
    for (let index = block * 160; index < (block + 1) * 160; index += 1) total += samples[index];
    start.push(Math.round((total / 160) * 10000) / 10000);
  }
  // A copy: the samples themselves go to the recognizer and are gone from the page then.
  window.__rawSamples = samples.slice();
  const facts = { seconds: samples.length / 16000, peak, mean: sum / Math.max(1, samples.length), first: samples.length ? samples[0] : null, start };
  // The screen has always refused a recording without sound before the recognizer: that is its "before" too.
  if (peak < 0.02 || !window.__worker) { resolveAnswer({ ...facts, text: null }); return; }
  window.__next = (window.__next ?? 400000) + 1;
  const id = window.__next;
  const listen = (event) => {
    const message = event.data;
    if (!message || message.id !== id) return;
    window.__worker.removeEventListener('message', listen);
    resolveAnswer({ ...facts, text: message.type === 'transcribed' ? message.text.trim() : null, failed: message.type === 'transcribed' ? null : message.message });
  };
  window.__worker.addEventListener('message', listen);
  window.__post.call(window.__worker, { type: 'transcribe', id, samples }, [samples.buffer]);
});

async function launch() {
  // The browser's own test devices answer where this script plays nothing. The question about the
  // microphone is answered with "allow".
  if (engine === 'chromium') return playwright.chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  return playwright.firefox.launch({ firefoxUserPrefs: { 'media.navigator.streams.fake': true, 'media.navigator.permission.disabled': true, 'media.autoplay.default': 0, 'media.autoplay.blocking_policy': 0 } });
}

const SCREEN = '[data-experimental-feature="pronunciation-prototype"]';
const phase = (page) => page.getAttribute(SCREEN, 'data-phase');
async function waitPhase(page, name, timeout = 30000) {
  try {
    await page.waitForSelector(`${SCREEN}[data-phase="${name}"]`, { timeout });
  } catch (error) {
    const seen = await page.evaluate(() => ({ phase: document.querySelector('[data-experimental-feature]')?.getAttribute('data-phase') ?? 'the screen is not shown', outcome: (document.querySelector('[data-outcome]')?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) })).catch(() => ({ phase: 'the page did not answer' }));
    throw new Error(`The screen did not reach "${name}" in ${timeout / 1000} s. It shows: ${JSON.stringify(seen)}. (${String(error).split('\n')[0]})`);
  }
}
const textOf = async (page, selector) => ((await page.textContent(selector, { timeout: 2000 }).catch(() => '')) ?? '').replace(/\s+/g, ' ').trim();
const present = (page, selector) => page.evaluate((query) => document.querySelector(query) !== null, selector);

/** A new, empty browser profile with the screen open and the model installed and loaded. */
async function newProfile(browser) {
  const context = await browser.newContext();
  await context.addInitScript(instrumentation);
  const page = await context.newPage();
  const consoleLines = [];
  page.on('pageerror', (error) => consoleLines.push(`pageerror: ${String(error).slice(0, 300)}`));
  await page.goto(pageUrl);
  await page.waitForSelector(`${SCREEN}:not([data-phase="checking"])`, { timeout: 30000 });
  return { context, page, consoleLines };
}
async function install(page) {
  await page.click('[data-action="install-model"]');
  await page.waitForSelector('dialog[data-install-confirm="open"]', { timeout: 15000 });
  await page.check('[data-control="backup-acknowledged"]');
  await page.click('[data-action="confirm-install"]');
  await waitPhase(page, 'ready', 180000);
}

const base64 = (samples) => Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength).toString('base64');
const round = (value) => (value === null || value === undefined ? null : Math.round(value * 1000) / 1000);
/** The three times of the screen's line, in seconds. */
function timesOf(line) {
  const match = line.match(/^([\d.]+) s recorded, ([\d.]+) s of it given to the recognizer, recognized in ([\d.]+) s\.$/);
  return match ? { recorded: Number(match[1]), processed: Number(match[2]), recognizedIn: Number(match[3]) } : null;
}

/**
 * Plays `samples` as the microphone, records them through the screen and returns what the screen
 * shows. With `compare`, the recording as the recorder collected it also goes to the recognizer
 * without the preparation. With `stopAfter`, the recording is stopped after that many seconds, while
 * the samples still play: a sound that lasts from the beginning to the end of the recording.
 */
async function recordThroughScreen(page, samples, { compare = true, during = null, stopAfter = null } = {}) {
  await page.evaluate((data) => window.__setSpeech(data), base64(samples));
  const handedBefore = await page.evaluate(() => window.__handed.length);
  await page.click('[data-action="record"]');
  await waitPhase(page, 'recording', 20000);
  const until = Date.now() + (stopAfter === null ? samples.length / 16 + 400 : stopAfter * 1000);
  const seen = [];
  while (Date.now() < until) {
    if (during) seen.push(await during(page));
    await page.waitForTimeout(100);
  }
  if ((await phase(page)) === 'recording') await page.click('[data-action="stop"]');
  await waitPhase(page, 'ready', 120000).catch(async (error) => { if ((await phase(page)) !== 'no-model') throw error; });
  const handed = await page.evaluate((from) => window.__handed.slice(from), handedBefore);
  const shown = {
    kind: await page.getAttribute('[data-outcome]', 'data-outcome'),
    heard: await textOf(page, '[data-heard-text]'),
    reason: await textOf(page, '[data-unable-reason]'),
    timing: await textOf(page, '[data-timing]'),
    whole: await textOf(page, '[data-outcome]')
  };
  const raw = compare ? await page.evaluate(TRANSCRIBE_RAW) : null;
  return { shown, handed, raw, seen };
}

/** Records a case with speech and keeps it for the comparison of before and after. */
async function speechCase(page, part, id, condition, samples, text, options = {}) {
  const expected = words(text);
  const result = await recordThroughScreen(page, samples, options);
  const afterWords = result.shown.kind === 'heard' ? words(result.shown.heard) : null;
  const beforeWords = result.raw.text ? words(result.raw.text) : null;
  const entry = {
    part, clip: id, condition, expected: text,
    playedSeconds: round(samples.length / RATE),
    recorded: { seconds: round(result.raw.seconds), peak: round(result.raw.peak), mean: round(result.raw.mean), first: round(result.raw.first), ...(options.keepStart ? { start: result.raw.start } : {}) },
    before: { heard: result.raw.text === null ? (result.raw.failed ? `failed: ${result.raw.failed}` : '(not given to the recognizer: no sound)') : result.raw.text || '(no words)', distance: beforeWords ? distance(beforeWords, expected) : expected.length },
    after: { kind: result.shown.kind, heard: result.shown.kind === 'heard' ? result.shown.heard : `(${result.shown.kind}) ${result.shown.reason}`.trim(), distance: afterWords ? distance(afterWords, expected) : expected.length },
    times: timesOf(result.shown.timing),
    handed: result.handed.map((item) => Object.fromEntries(Object.entries(item).map(([key, value]) => [key, round(value)])))
  };
  recordings.push(entry);
  console.log(`      ${id} | ${condition} | before "${entry.before.heard}" | after "${entry.after.heard}"${entry.times ? ` | ${entry.times.recorded} s -> ${entry.times.processed} s` : ''}`);
  return entry;
}

// ---- S: speech through the screen --------------------------------------------------------

async function partSpeech(browser) {
  const { context, page, consoleLines } = await newProfile(browser);
  try {
    await install(page);
    const exact = (entries) => entries.every((entry) => entry.after.kind === 'heard' && entry.after.distance === 0);
    const tell = (entries) => entries.filter((entry) => !(entry.after.kind === 'heard' && entry.after.distance === 0)).map((entry) => `${entry.clip} (${entry.condition}): "${entry.after.heard}"`).join('; ');

    // Speech that begins soon after the recording starts: what worked before this milestone.
    const close = [];
    for (const item of clips) close.push(await speechCase(page, 'S', item.id, 'close: 0.3 s before, 0.3 s after', around(item.speech, 0.3, 0.3), item.text));
    check('S1', `Speech that begins at once is heard as it was: all ${close.length} clips, short and long, fast and slow, give their own words`, exact(close), tell(close));

    // Silence before the speech, of different lengths, for a long and for a short phrase.
    const leads = [];
    for (const id of ['clarify', 'yes']) for (const lead of [0.5, 1, 2, 3, 5]) leads.push(await speechCase(page, 'S', id, `${lead} s before, 1 s after`, around(clip(id).speech, lead, 1), clip(id).text));
    check('S2', 'Silence of 0.5, 1, 2, 3 and 5 s before the speech: the words are heard each time', exact(leads), tell(leads));
    const late = [];
    for (const item of clips.filter((entry) => !['clarify', 'yes'].includes(entry.id))) late.push(await speechCase(page, 'S', item.id, '3 s before, 1 s after', around(item.speech, 3, 1), item.text));
    check('S3', 'Three seconds of silence before every other clip: the words are heard each time', exact(late), tell(late));
    const reproduced = [...leads, ...late].filter((entry) => /^(?:2|3|5) s before/.test(entry.condition));
    const emptyBefore = reproduced.filter((entry) => entry.before.heard === '(no words)');
    check('S4', 'The failure is there without the preparation: most of these recordings with 2 s or more of silence give no words when they reach the recognizer as recorded', emptyBefore.length * 2 > reproduced.length, `${emptyBefore.length} of ${reproduced.length} gave no words before`);
    check('S5', 'And it is corrected: every one of them gives its words through the screen', exact(reproduced), tell(reproduced));

    const trailing = [];
    for (const id of ['clarify', 'fish']) trailing.push(await speechCase(page, 'S', id, '0.5 s before, 6 s after', around(clip(id).speech, 0.5, 6), clip(id).text));
    check('S6', 'Six seconds of silence after the speech: the words are heard, and the silence does not reach the recognizer', exact(trailing) && trailing.every((entry) => entry.times && entry.times.processed < entry.times.recorded - 4.5), `${tell(trailing)} ${JSON.stringify(trailing.map((entry) => entry.times))}`);

    // Quiet speech, with the quiet consonants of "fish", "fifth" and "yes": a twentieth of the level, over a low noise floor.
    const faint = [];
    for (const id of ['clarify', 'fish', 'fifth', 'yes']) faint.push(await speechCase(page, 'S', id, 'quiet: level x 0.05, 3 s before, 2 s after, noise floor rms 0.0005', withNoise(around(gain(clip(id).speech, 0.05), 3, 2), 0.0005), clip(id).text));
    // The preparation answers for finding this speech. What the recognizer then makes of speech this quiet
    // is its own matter, and it differs from run to run in Firefox: every word, some wrong words, or none.
    // That is recorded for each recording, and told in a note.
    // This check compares lengths only: what is handed over is no more than 0.25 s shorter than for the same
    // clip at full level. It does not show where the handed part begins and ends, so it does not show that
    // all of the speech is inside it. Part W shows that, for quiet first and last words: it finds the handed
    // samples in the recording.
    const atFullLevel = (id) => [...leads, ...late].find((entry) => entry.clip === id && /^3 s before/.test(entry.condition));
    const asLongAsAtFullLevel = (entry) => entry.handed.length === 1 && atFullLevel(entry.clip)?.handed.length === 1 && entry.handed[0].seconds >= atFullLevel(entry.clip).handed[0].seconds - 0.25;
    check('S7', 'Quiet speech and quiet consonants, at a twentieth of the level: each recording is found, none is refused as "no speech", the recognizer gets as much of it as of the same speech at full level, and none is heard worse than as recorded', faint.every((entry) => (entry.after.kind === 'heard' || entry.after.kind === 'empty') && asLongAsAtFullLevel(entry) && entry.after.distance <= entry.before.distance), JSON.stringify(faint.map((entry) => [entry.clip, entry.after.kind, entry.after.distance, entry.handed[0]?.seconds, atFullLevel(entry.clip)?.handed[0]?.seconds])));
    if (!exact(faint)) notes.push(`S7: the recognizer did not give every word of ${faint.filter((entry) => !(entry.after.kind === 'heard' && entry.after.distance === 0)).length} of ${faint.length} recordings at a twentieth of the level: ${tell(faint)}. As recorded, ${faint.filter((entry) => entry.before.heard === '(no words)').length} of them gave no words.`);

    // Pauses inside what is said.
    const pauses = [];
    for (const [a, b, pause, lead] of [['started', 'thanks', 1.5, 2], ['yes', 'deploy', 3, 2], ['thanks', 'fifth', 0.7, 3]]) {
      const entry = await speechCase(page, 'S', `${a}+${b}`, `pause of ${pause} s inside, ${lead} s before, 1 s after`, concat(quiet(lead), clip(a).speech, quiet(pause), clip(b).speech, quiet(1)), `${clip(a).text} ${clip(b).text}`);
      entry.spokenWithPause = round((clip(a).speech.length + clip(b).speech.length) / RATE + pause);
      pauses.push(entry);
    }
    check('S8', 'A pause inside the speech stays: both parts are heard, and the recognizer gets the pause too', exact(pauses) && pauses.every((entry) => entry.times && entry.times.processed >= entry.spokenWithPause - 0.25), `${tell(pauses)} ${JSON.stringify(pauses.map((entry) => [entry.spokenWithPause, entry.times]))}`);

    const shifted = [];
    // The offset lasts for the whole recording, as a microphone's does: the sound plays on for two seconds
    // more than the recording runs. The clips have a mean of their own while they speak, up to 0.015, so
    // "no offset" is a mean under 0.02: a fifth of what was put under the recording.
    //
    // The microphone of this test is a player in the page, and in Chromium it is not a steady one. Every
    // recording begins with 20 to 40 ms of zeros, sometimes with a second short fall right after them. In
    // 8 of 20 recordings that part O kept, the stream fell to zero once more, for 10 ms, between 50 ms and
    // 0.3 s. On an offset of 0.1 each fall is a click as loud as speech, and two of them apart from each other
    // are a sound that lasts, which the preparation keeps, as it should: in 6 of those 8 the silence before
    // the speech stayed, and the recognizer mostly gave no words. The preparation before this correction
    // does the same with the same recordings. That is a fault of this test's microphone and not what this
    // check asks about. So the check looks at the recording itself first: when the offset is interrupted
    // between 50 ms and 0.3 s, the recording is made again, at most six times. Whether the words came back
    // plays no part in that. Every attempt stays in the result file and is told in a note, and what is asked
    // of the product is the same as before.
    const STREAM_STARTS = 5; // stretches of 10 ms
    const offsetInterruptedAt = (start) => {
      const off = (value) => Math.abs(value - 0.1) > 0.02;
      if (start.length <= STREAM_STARTS || start.slice(STREAM_STARTS).every(off)) return ['the offset did not arrive in the first 0.3 s'];
      return start.map((value, index) => (index >= STREAM_STARTS && off(value) ? `${index * 10} to ${index * 10 + 10} ms` : null)).filter(Boolean);
    };
    const OFFSET_ATTEMPTS = 6;
    for (const id of ['clarify', 'thanks']) {
      let entry = null;
      for (let attempt = 1; attempt <= OFFSET_ATTEMPTS; attempt += 1) {
        entry = await speechCase(page, 'S', id, `offset 0.1, 2 s before, 1 s after${attempt > 1 ? `, attempt ${attempt}` : ''}`, plus(around(clip(id).speech, 2, 3), 0.1), clip(id).text, { stopAfter: 2 + clip(id).speech.length / RATE + 1, keepStart: true });
        entry.offsetInterruptedAt = offsetInterruptedAt(entry.recorded.start);
        if (entry.offsetInterruptedAt.length === 0) break;
        notes.push(`S9: attempt ${attempt} for ${entry.clip}: the microphone of this test interrupted the offset at ${entry.offsetInterruptedAt.join(', ')} of the recording. ${attempt < OFFSET_ATTEMPTS ? 'Recorded again' : 'No attempt is left, so the check takes this recording as it is'}. Through the screen this attempt gave: ${entry.after.heard} What the recognizer got began ${entry.handed[0]?.loudFrom ?? '?'} s before its first sound. See part O.`);
      }
      shifted.push(entry);
    }
    check('S9', 'A constant offset of 0.1 under the recording reaches the recorder: the words are heard, and what the recognizer gets is free of it', shifted.every((entry) => Math.abs(entry.recorded.mean - 0.1) < 0.03) && exact(shifted) && shifted.every((entry) => entry.handed.length === 1 && Math.abs(entry.handed[0].mean) < 0.02), `${tell(shifted)} ${JSON.stringify(shifted.map((entry) => [entry.recorded.mean, entry.handed[0]?.mean]))}`);
    const zerosFirst = shifted.filter((item) => item.recorded.first === null || Math.abs(item.recorded.first - 0.1) > 0.02);
    if (zerosFirst.length > 0) notes.push(`S9: ${zerosFirst.length} of the ${shifted.length} recordings that the check took do not begin on the offset: the microphone of this test gave ${zerosFirst.map((entry) => entry.recorded.first).join(' and ')} first, and the offset some tens of milliseconds later. The beginning of each is in the result file.`);

    const hum = await steadyHumCases(page);

    // Noise at a tenth of the speech's level. The recognizer mishears some of these whatever is done:
    // what is checked is that the speech is found and reaches the recognizer.
    const noisy = [];
    for (const id of ['clarify', 'thanks']) noisy.push(await speechCase(page, 'S', id, 'noise at 10 dB below the speech, 3 s before, 2 s after', withNoise(around(clip(id).speech, 3, 2), rmsOf(clip(id).speech) / Math.pow(10, 10 / 20)), clip(id).text));
    check('S11', 'Noise at 10 dB below the speech: the speech is found and given to the recognizer, and nothing is refused as "no speech"', noisy.every((entry) => (entry.after.kind === 'heard' || entry.after.kind === 'empty') && entry.handed.length === 1), JSON.stringify(noisy.map((entry) => entry.after)));

    const all = recordings.filter((entry) => entry.part === 'S');
    const degraded = all.filter((entry) => entry.before.distance === 0 && entry.after.distance > 0);
    check('S12', `No recording that the recognizer got right as recorded is wrong after the preparation (${all.filter((entry) => entry.before.distance === 0).length} of ${all.length} were right before)`, degraded.length === 0, tell(degraded));
    const worse = all.filter((entry) => entry.after.distance > entry.before.distance);
    check('S13', 'And none is further from its words than it was', worse.length === 0, worse.map((entry) => `${entry.clip} (${entry.condition}): before "${entry.before.heard}", after "${entry.after.heard}"`).join('; '));

    // The three times of the screen.
    const timed = all.filter((entry) => entry.after.kind === 'heard');
    check('S14', 'The screen tells three times apart, and they are true: the length of the recording, the length of what the recognizer got, and how long it took', timed.length > 0 && timed.every((entry) => entry.times && entry.handed.length === 1 && Math.abs(entry.times.recorded - entry.recorded.seconds) <= 0.11 && Math.abs(entry.times.processed - entry.handed[0].seconds) <= 0.06 && entry.times.processed <= entry.times.recorded + 0.05), JSON.stringify(timed.filter((entry) => !entry.times || entry.handed.length !== 1 || Math.abs(entry.times.recorded - entry.recorded.seconds) > 0.11 || Math.abs(entry.times.processed - entry.handed[0].seconds) > 0.06).map((entry) => [entry.clip, entry.condition, entry.times, entry.recorded.seconds, entry.handed])));
    const delayed = [...leads, ...late, ...faint, ...hum].filter((entry) => entry.after.kind === 'heard' && !/^(?:0\.5|1) s before/.test(entry.condition));
    check('S15', 'What the recognizer gets begins about 0.3 s before the speech: the speech starts well inside its first second', delayed.every((entry) => entry.handed[0].loudFrom !== null && entry.handed[0].loudFrom < 0.75), JSON.stringify(delayed.map((entry) => [entry.clip, entry.handed[0].loudFrom])));
    check('S16', 'The page reported no script error', consoleLines.length === 0, consoleLines.join(' | '));
  } finally {
    await context.close();
  }
}

/** S10 qualification depends only on captured PCM, never on the recognizer's answer. */
async function steadyHumCases(page) {
  const selected = [];
  for (const id of ['clarify', 'started']) {
    let accepted = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      await page.evaluate(() => { window.__continuousHum = true; });
      const entry = await speechCase(page, 'S10', id, 'continuous 50 Hz hum at 0.01 through Stop; attempt ' + attempt, around(clip(id).speech, 3, 2), clip(id).text);
      const samples = await capturedSamples(page);
      const handed = await capturedSamples(page, true);
      entry.fixture = { attempt, limit: 3, ...qualifySteadyHum(samples, clip(id).speech.length / RATE), capturedSha256: createHash('sha256').update(Buffer.from(samples.buffer)).digest('hex'), handedSha256: createHash('sha256').update(Buffer.from(handed.buffer)).digest('hex') };
      const keep = option('--keep');
      if (keep) {
        mkdirSync(resolve(keep), { recursive: true });
        const name = engine + '-' + runId + '-' + id + '-attempt-' + attempt + '.f32';
        writeFileSync(resolve(keep, name), Buffer.from(samples.buffer), { flag: 'wx' });
        entry.fixture.syntheticPcm = name;
      }
      await page.evaluate(async () => { window.__continuousHum = false; await Promise.all(window.__players.map(player => player.close().catch(() => {}))); window.__players = []; });
      if (entry.fixture.qualified) { accepted = entry; break; }
      // Retained in recordings before the next attempt. An exact answer cannot qualify bad input.
    }
    check('S10-fixture-' + id, 'Captured steady-hum fixture qualifies (' + id + ')', Boolean(accepted), accepted ? JSON.stringify(accepted.fixture) : 'FIXTURE EXHAUSTED: all 3 captured inputs failed qualification; every attempt is retained.');
    if (!accepted) notes.push('S10 ' + id + ': FIXTURE EXHAUSTED after 3 captures. No recognition-success retry.');
    else selected.push(accepted);
  }
  check('S10', 'A mains hum active through Stop: both qualified recordings give their words', selected.length === 2 && selected.every(entry => entry.after.kind === 'heard' && entry.after.distance === 0), JSON.stringify(selected.map(entry => ({ clip: entry.clip, after: entry.after }))));
  return selected;
}

async function partSteadyHum(browser) {
  const { context, page } = await newProfile(browser);
  try { await install(page); await steadyHumCases(page); }
  finally { await context.close(); }
}

// ---- W: quiet words next to louder speech (ENG-V3-02A-R2-RC1) -----------------------------------
//
// The review of ENG-V3-02A-R2 found that a quiet first word before a pause was cut away, and so was quiet
// speech at the end. The preparation cannot tell a word from a breath, so it now keeps every sound that
// lasts. Here each recording knows where its words are. After it went through the screen, the place of the
// samples that the Worker was handed is found in the recording, and the two are compared.
//
// What the recognizer makes of a word at a tenth of the level is its own matter and is recorded, not asked
// for. One thing is asked: where it gave the quiet word as recorded, the screen must give it too.

async function partQuietWords(browser) {
  const { context, page, consoleLines } = await newProfile(browser);
  try {
    await install(page);
    /** Parts one after another: a number is silence in seconds, the rest is { speech, name, factor }. */
    const build = (parts) => {
      const spans = [];
      let at = 0;
      const pieces = parts.map((part) => {
        if (typeof part === 'number') { at += Math.round(part * RATE); return quiet(part); }
        const samples = part.factor === undefined ? part.speech : gain(part.speech, part.factor);
        spans.push({ name: part.name, start: at / RATE, end: (at + samples.length) / RATE });
        at += samples.length;
        return samples;
      });
      return { samples: concat(...pieces), spans };
    };
    const sentence = clip('clarify');
    const breath = noise(0.25, 0.01).map((value, index, all) => value * Math.sin(Math.PI * index / all.length));
    const falling = sentence.speech.map((value, index, all) => value * (1 - 0.95 * index / all.length));
    const cases = [
      // The recordings of the review, by its own rules: 0.3 s, the word at a tenth, 0.5 s, the sentence, 1 s.
      ...['word-no-0', 'word-no-1', 'word-please-0', 'word-please-1'].map((id) => ({ kind: 'first', id: `review: "${shortWord(id).text}" at a tenth, 0.5 s, the sentence (${id})`, text: `${shortWord(id).text} ${sentence.text}`, word: shortWord(id).text, parts: [0.3, { speech: shortWord(id).speech, name: 'word', factor: 0.1 }, 0.5, { speech: sentence.speech, name: 'sentence' }, 1] })),
      { kind: 'last', id: 'review: the sentence, 0.5 s, "Thank you for your time." at a twentieth', text: `${sentence.text} ${clip('thanks').text}`, word: 'time', parts: [0.3, { speech: sentence.speech, name: 'sentence' }, 0.5, { speech: clip('thanks').speech, name: 'word', factor: 0.05 }, 1] },
      { kind: 'last', id: 'review: the sentence, 0.5 s, "Go." at a tenth', text: `${sentence.text} Go.`, word: 'go', parts: [0.3, { speech: sentence.speech, name: 'sentence' }, 0.5, { speech: shortWord('word-go-1').speech, name: 'word', factor: 0.1 }, 1] },
      // More of the same kind: other words, other pauses, another sentence.
      { kind: 'first', id: '"Not." at a tenth, 1 s, another sentence', text: `Not. ${clip('deploy').text}`, word: 'Not.', parts: [0.3, { speech: shortWord('word-not-0').speech, name: 'word', factor: 0.1 }, 1, { speech: clip('deploy').speech, name: 'sentence' }, 1] },
      { kind: 'first', id: '"Not yet." at a fifth, 0.6 s, a short question', text: `Not yet. ${clip('started').text}`, word: 'Not yet.', parts: [0.3, { speech: shortWord('word-not-yet-1').speech, name: 'word', factor: 0.2 }, 0.6, { speech: clip('started').speech, name: 'sentence' }, 1] },
      { kind: 'first', id: '"No." at a twentieth, 2 s, the sentence', text: `No. ${sentence.text}`, word: 'No.', parts: [0.3, { speech: shortWord('word-no-0').speech, name: 'word', factor: 0.05 }, 2, { speech: sentence.speech, name: 'sentence' }, 1] },
      { kind: 'last', id: 'another sentence, 1.2 s, "Yes." at a tenth', text: `${clip('deploy').text} Yes.`, word: 'yes', parts: [0.3, { speech: clip('deploy').speech, name: 'sentence' }, 1.2, { speech: shortWord('word-yes-0').speech, name: 'word', factor: 0.1 }, 1.2] },
      { kind: 'last', id: 'the sentence, 2.5 s, "No." at a tenth', text: `${sentence.text} No.`, word: 'no', parts: [0.3, { speech: sentence.speech, name: 'sentence' }, 2.5, { speech: shortWord('word-no-1').speech, name: 'word', factor: 0.1 }, 1.2] },
      // The other way round: a word at full level and quiet speech.
      { kind: 'first', id: '"No." at full level, 0.5 s, the sentence at a tenth', text: `No. ${sentence.text}`, word: 'No.', loud: 'word', parts: [0.3, { speech: shortWord('word-no-0').speech, name: 'word' }, 0.5, { speech: sentence.speech, name: 'sentence', factor: 0.1 }, 1] },
      { kind: 'last', id: 'the sentence at a tenth, 0.5 s, "No." at full level', text: `${sentence.text} No.`, word: 'no', loud: 'word', parts: [0.3, { speech: sentence.speech, name: 'sentence', factor: 0.1 }, 0.5, { speech: shortWord('word-no-0').speech, name: 'word' }, 1] },
      // The level falls to a twentieth inside the sentence, without a pause.
      { kind: 'falling', id: 'the sentence, falling to a twentieth of its level', text: sentence.text, word: 'start', parts: [0.3, { speech: falling, name: 'sentence' }, 1.5] },
      // A sound that is not speech, long before it. It lasts, so it is kept: nothing tells it from a quiet word.
      { kind: 'breath', id: 'a breath of 0.25 s, 2.5 s, the sentence', text: sentence.text, word: null, parts: [0.3, { speech: breath, name: 'word' }, 2.5, { speech: sentence.speech, name: 'sentence' }, 1] }
    ];
    const entries = [];
    for (const item of cases) {
      const { samples, spans } = build(item.parts);
      const entry = await speechCase(page, 'W', item.id, item.kind, samples, item.text);
      // Where the loud part begins, in what was played and in what was recorded: the recording's own delay.
      const loud = spans.find((span) => span.name === (item.loud ?? 'sentence'));
      const level = 0.25 * samples.slice(Math.round(loud.start * RATE), Math.round(loud.end * RATE)).reduce((top, value) => Math.max(top, Math.abs(value)), 0);
      let playedLoudAt = null;
      for (let index = 0; index < samples.length && playedLoudAt === null; index += 1) if (Math.abs(samples[index]) > level) playedLoudAt = index / RATE;
      const where = await page.evaluate((value) => window.__where(value), level);
      const delay = where.loudAt === null ? null : where.loudAt - playedLoudAt;
      const inRecording = (name) => { const span = spans.find((one) => one.name === name); return delay === null || !span ? null : { start: round(span.start + delay), end: round(span.end + delay) }; };
      Object.assign(entry, { kind: item.kind, word: item.word, where: { recorded: round(where.recorded), handedFrom: round(where.from), handedTo: round(where.to), delay: round(delay) }, wordAt: inRecording('word'), sentenceAt: inRecording('sentence') });
      entries.push(entry);
    }
    // The delay is found from one loud sample, and the browser may resample on the way: 30 ms of allowance.
    const SLACK = 0.03;
    const located = (entry) => entry.handed.length === 1 && entry.where.handedFrom !== null && entry.sentenceAt !== null;
    const inside = (entry, span) => located(entry) && span !== null && entry.where.handedFrom <= span.start + SLACK && entry.where.handedTo >= span.end - SLACK;
    const show = (list) => JSON.stringify(list.map((entry) => [entry.clip, entry.after.kind, entry.where, entry.wordAt, entry.sentenceAt]));
    const withWords = entries.filter((entry) => entry.kind !== 'breath');
    const firsts = entries.filter((entry) => entry.kind === 'first');
    const lasts = entries.filter((entry) => entry.kind === 'last');

    check('W1', `Quiet words next to louder speech, ${entries.length} recordings: every one is given to the recognizer once, none is refused as "no speech", and the place of what it got is found in the recording`, entries.every((entry) => (entry.after.kind === 'heard' || entry.after.kind === 'empty') && located(entry)), show(entries.filter((entry) => !((entry.after.kind === 'heard' || entry.after.kind === 'empty') && located(entry)))));
    check('W2', `A quiet first word before a pause is handed to the recognizer whole, with the pause and the sentence after it: all ${firsts.length}, among them the four recordings of the review`, firsts.length === 8 && firsts.every((entry) => inside(entry, entry.wordAt) && inside(entry, entry.sentenceAt)), show(firsts.filter((entry) => !(inside(entry, entry.wordAt) && inside(entry, entry.sentenceAt)))));
    check('W3', `A quiet last word after a pause is handed to the recognizer whole: all ${lasts.length}, among them the two recordings of the review`, lasts.length === 5 && lasts.every((entry) => inside(entry, entry.wordAt) && inside(entry, entry.sentenceAt)), show(lasts.filter((entry) => !(inside(entry, entry.wordAt) && inside(entry, entry.sentenceAt)))));
    // Not only inside: with room around it. 0.3 s is kept before the first and after the last sound, or all there is.
    const roomy = withWords.filter(located).filter((entry) => {
      const first = Math.min((entry.wordAt ?? entry.sentenceAt).start, entry.sentenceAt.start);
      const last = Math.max((entry.wordAt ?? entry.sentenceAt).end, entry.sentenceAt.end);
      return entry.where.handedFrom <= Math.max(0, first - 0.3) + SLACK + 0.07 && entry.where.handedTo >= Math.min(entry.where.recorded, last + 0.3) - SLACK - 0.07;
    });
    check('W4', 'And with room around it: what the recognizer gets begins 0.3 s before the first word and ends 0.3 s after the last one, or where the recording does', roomy.length === withWords.length, show(withWords.filter((entry) => !roomy.includes(entry))));
    const falling_ = entries.filter((entry) => entry.kind === 'falling');
    check('W5', 'A sentence whose level falls to a twentieth is handed over to its end', falling_.length === 1 && falling_.every((entry) => inside(entry, entry.sentenceAt)), show(falling_));

    // What the recognizer says. Asked for: a quiet word that it gave as recorded is not lost on the way through the screen.
    const firstWord = (text) => words(text)[0] ?? '';
    const lastWord = (text) => { const list = words(text); return list[list.length - 1] ?? ''; };
    const hadFirst = firsts.filter((entry) => !entry.before.heard.startsWith('(') && firstWord(entry.before.heard) === firstWord(entry.word));
    const lostFirst = hadFirst.filter((entry) => !(entry.after.kind === 'heard' && firstWord(entry.after.heard) === firstWord(entry.word)));
    check('W6', `Where the recognizer gave the quiet first word as recorded, it gives it through the screen too (${hadFirst.length} of ${firsts.length} had it as recorded)`, lostFirst.length === 0, lostFirst.map((entry) => `${entry.clip}: before "${entry.before.heard}", after "${entry.after.heard}"`).join('; '));
    const hadLast = lasts.filter((entry) => !entry.before.heard.startsWith('(') && lastWord(entry.before.heard) === entry.word);
    const lostLast = hadLast.filter((entry) => !(entry.after.kind === 'heard' && lastWord(entry.after.heard) === entry.word));
    check('W7', `Where the recognizer gave the quiet last word as recorded, it gives it through the screen too (${hadLast.length} of ${lasts.length} had it as recorded)`, lostLast.length === 0, lostLast.map((entry) => `${entry.clip}: before "${entry.before.heard}", after "${entry.after.heard}"`).join('; '));

    const breaths = entries.filter((entry) => entry.kind === 'breath');
    check('W8', 'A breath long before the speech is kept, because nothing tells it from a quiet word: what the recognizer gets begins before it, the speech is in it, and the screen shows the recognizer\'s answer and not "no speech"', breaths.length === 1 && breaths.every((entry) => (entry.after.kind === 'heard' || entry.after.kind === 'empty') && inside(entry, entry.wordAt) && inside(entry, entry.sentenceAt)), show(breaths));
    check('W9', 'The page reported no script error', consoleLines.length === 0, consoleLines.join(' | '));

    const further = withWords.filter((entry) => entry.after.distance > entry.before.distance);
    notes.push(`W: the recognizer's own words as recorded in ${withWords.filter((entry) => entry.before.distance === 0).length} of ${withWords.length} recordings with quiet words, through the screen in ${withWords.filter((entry) => entry.after.distance === 0).length}. Further from its words through the screen than as recorded: ${further.length ? further.map((entry) => `${entry.clip}: before "${entry.before.heard}", after "${entry.after.heard}"`).join('; ') : 'none'}.`);
    for (const entry of breaths) notes.push(`W8: the breath is kept, and the speech then begins ${round(entry.sentenceAt.start - entry.where.handedFrom)} s into what the recognizer got. As recorded: "${entry.before.heard}". Through the screen: "${entry.after.heard}".`);
  } finally {
    await context.close();
  }
}

// ---- N: recordings without speech --------------------------------------------------------

async function partNoSpeech(browser) {
  const { context, page } = await newProfile(browser);
  try {
    await install(page);
    const click = Float32Array.from({ length: 80 }, (_, index) => 0.6 * Math.exp(-index / 12) * (index % 2 ? -1 : 1));
    const cases = [
      ['N1', 'Silence', quiet(4), /Nothing was heard\./, null],
      // These two play for longer than the recording runs: the sound is there from its beginning to its end.
      ['N2', 'Noise from beginning to end', noise(9, 0.03), /No speech was found in this recording\. It holds silence or a steady sound/, 5],
      ['N3', 'A hum from beginning to end', withHum(quiet(9), 0.05), /No speech was found in this recording\. It holds silence or a steady sound/, 5],
      ['N4', 'A click in silence', concat(quiet(2), click, quiet(2.5)), /No speech was found in this recording\.|Nothing was heard\./, null]
    ];
    const verdict = /score|grade|percent|%|correct|wrong|mistake|pronunciation/i;
    for (const [id, name, samples, reason, stopAfter] of cases) {
      const result = await recordThroughScreen(page, samples, { stopAfter });
      recordings.push({ part: 'N', clip: '(no speech)', condition: name, recorded: { seconds: round(result.raw.seconds), peak: round(result.raw.peak), mean: round(result.raw.mean) }, before: { heard: result.raw.text === null ? '(not given to the recognizer: no sound)' : result.raw.text || '(no words)' }, after: { kind: result.shown.kind, heard: result.shown.whole }, handed: result.handed });
      check(id, `${name}: the screen says that no speech was found, with the reason and the length, and the recognizer is not asked`,
        result.shown.kind === 'no-activity' && reason.test(result.shown.reason) && /^[\d.]+ s recorded\. The recognizer was not asked\.$/.test(result.shown.timing) && result.handed.length === 0 && !(await present(page, '[data-heard-text]')) && !verdict.test(result.shown.whole),
        `${JSON.stringify(result.shown)} handed: ${result.handed.length}`);
    }
    // Noise that begins or ends inside the recording is sound activity. The recognizer is asked, and its
    // answer without words is shown as that: not as a result about the speaker.
    const burst = await recordThroughScreen(page, concat(quiet(1), noise(3, 0.03), quiet(1.5)));
    recordings.push({ part: 'N', clip: '(no speech)', condition: 'Noise that begins and ends inside the recording', recorded: { seconds: round(burst.raw.seconds), peak: round(burst.raw.peak), mean: round(burst.raw.mean) }, before: { heard: burst.raw.text === null ? '(not given to the recognizer: no sound)' : burst.raw.text || '(no words)' }, after: { kind: burst.shown.kind, heard: burst.shown.whole }, handed: burst.handed });
    check('N6', 'Noise that begins and ends inside the recording is given to the recognizer, and what comes back is shown as the recognizer\'s answer, with no word about the speaker\'s mistakes', (burst.shown.kind === 'empty' || burst.shown.kind === 'heard') && burst.handed.length === 1 && !/score|grade|percent|%|wrong|incorrect/i.test(burst.shown.whole.replace('A difference is not a mistake, and a match is not a proof.', '')), JSON.stringify(burst.shown));

    // After a recording without speech the next recording works as usual.
    const next = await speechCase(page, 'N', 'started', 'after the recordings without speech: 2 s before, 1 s after', around(clip('started').speech, 2, 1), clip('started').text);
    check('N5', 'After recordings without speech, the next recording is recognized as usual', next.after.kind === 'heard' && next.after.distance === 0, next.after.heard);
  } finally {
    await context.close();
  }
}

// ---- E: an answer without words, and a failure ---------------------------------------------

async function partAnswers(browser) {
  const { context, page } = await newProfile(browser);
  try {
    await install(page);
    const samples = around(clip('started').speech, 0.3, 0.5);

    await page.evaluate(() => { window.__answer = 'empty'; });
    const empty = await recordThroughScreen(page, samples, { compare: false });
    check('E1', 'A recognition that ends without words is shown as that: "The recognizer gave no words"',
      empty.shown.kind === 'empty' && /^The recognizer gave no words: \(no words\) /.test(empty.shown.whole) && empty.handed.length === 1, JSON.stringify(empty.shown));
    check('E2', 'It is said to be a limit of the recognizer and not a result about the pronunciation, with the three times, and not as a warning or an error',
      /That is a limit of the recognizer\. It is not a result about your pronunciation, and it says nothing about how you said the phrase\./.test(await textOf(page, '[data-empty-meaning]')) && timesOf(empty.shown.timing) !== null && !(await present(page, '[data-outcome] .notice')), `${empty.shown.whole}`);
    check('E3', 'It carries no score, mark or bar', !/score|grade|percent|%|wrong|mistake|incorrect/i.test(empty.shown.whole) && !(await present(page, '[data-outcome] meter, [data-outcome] progress')), empty.shown.whole);

    await page.evaluate(() => { window.__answer = 'failure'; });
    const failed = await recordThroughScreen(page, samples, { compare: false });
    check('E4', 'A technical failure of the recognizer is shown as one, apart from the other results',
      failed.shown.kind === 'failed' && /^The recognition did not work The recognizer failed: a failure that the test put in This is a technical problem\. It is not a result about your speech\.$/.test(failed.shown.whole) && (await present(page, '[data-outcome] .notice--error')) && !(await present(page, '[data-heard-text]')), JSON.stringify(failed.shown));

    // The screen goes on after a failure: the model is loaded again where that is needed.
    if ((await phase(page)) === 'no-model') {
      await page.click('[data-action="load-model"]');
      await waitPhase(page, 'ready', 120000);
    }
    const again = await speechCase(page, 'E', 'started', 'after a failure: 0.3 s before, 0.5 s after', samples, clip('started').text);
    check('E5', 'After a failure, the next recording gives its words', again.after.kind === 'heard' && again.after.distance === 0, again.after.heard);

    // The four results side by side, as the screen marks them.
    const quietOne = await recordThroughScreen(page, quiet(3), { compare: false });
    check('E6', 'The results are marked apart for programs too: "heard", "empty", "failed", "no-activity"', [again.after.kind, empty.shown.kind, failed.shown.kind, quietOne.shown.kind].join() === 'heard,empty,failed,no-activity', [again.after.kind, empty.shown.kind, failed.shown.kind, quietOne.shown.kind].join());
  } finally {
    await context.close();
  }
}

// ---- L: the input level --------------------------------------------------------------------

async function partLevel(browser) {
  const { context, page } = await newProfile(browser);
  try {
    await install(page);
    check('L1', 'Before a recording there is no input level on the screen', !(await present(page, '[data-input-level]')) && !(await present(page, 'meter')));
    const look = (target) => target.evaluate(() => {
      const shown = document.querySelector('[data-input-level]');
      const meter = document.querySelector('meter#input-level');
      return shown ? { at: performance.now(), state: shown.getAttribute('data-input-state'), level: Number(shown.getAttribute('data-input-level')), meter: meter ? meter.value : null, text: (document.querySelector('[data-input-text]')?.textContent ?? '').replace(/\s+/g, ' ').trim(), label: (document.querySelector('label[for="input-level"]')?.textContent ?? '').trim(), inStatus: document.querySelector('[data-record-status] meter') !== null, whole: (shown.textContent ?? '').replace(/\s+/g, ' ').trim() } : null;
    });
    // Three seconds of silence, then speech, then a second of silence.
    const speech = clip('clarify').speech;
    const result = await recordThroughScreen(page, around(speech, 3, 1), { compare: false, during: look });
    const seen = result.seen.filter(Boolean);
    const start = seen[0]?.at ?? 0;
    const inLead = seen.filter((item) => item.at - start < 2700);
    const inSpeech = seen.filter((item) => item.at - start > 3500 && item.at - start < 3000 + speech.length / 16 - 300);
    check('L2', 'While recording, the level is shown as a bar with the label "Input level"', seen.length > 20 && seen.every((item) => item.label === 'Input level' && item.meter !== null), JSON.stringify(seen.slice(0, 2)));
    check('L3', 'In silence the bar is empty, and after two seconds without any sound the screen says so', inLead.length > 10 && inLead.every((item) => item.meter === 0 && item.state !== 'sound') && inLead[0].state === 'waiting' && inLead.some((item) => item.state === 'quiet' && /^No sound is arriving from the microphone\./.test(item.text)), JSON.stringify(inLead.map((item) => [Math.round(item.at - start), item.state, item.meter])));
    check('L4', 'During speech the bar moves and the screen says "Sound is arriving."', inSpeech.length > 10 && inSpeech.some((item) => item.meter > 0.5) && inSpeech.filter((item) => item.state === 'sound' && item.text === 'Sound is arriving.').length >= inSpeech.length * 0.9 && new Set(inSpeech.map((item) => item.meter)).size > 5, JSON.stringify(inSpeech.map((item) => [Math.round(item.at - start), item.state, round(item.meter)])).slice(0, 800));
    check('L5', 'It says what the level is not: nothing about how the learner speaks', seen.every((item) => item.whole.includes('The level shows that the microphone hears something. It says nothing about how you speak.') && !/score|grade|percent|%|good|bad|correct|wrong|mistake/i.test(item.whole)), seen[0]?.whole);
    check('L6', 'The moving bar is outside the region that a screen reader announces', seen.every((item) => item.inStatus === false));
    check('L7', 'After the recording the level is gone, the result has no bar, and the recording was recognized', !(await present(page, '[data-input-level]')) && !(await present(page, 'meter')) && result.shown.kind === 'heard' && distance(words(result.shown.heard), words(clip('clarify').text)) === 0, JSON.stringify(result.shown));
  } finally {
    await context.close();
  }
}

// ---- M: the microphone ---------------------------------------------------------------------

const UNAVAILABLE = 'The microphone that you chose is not available. It may have been unplugged. No other microphone was used in its place. Choose another microphone, then record again.';

async function partMicrophone(browser) {
  const { context, page, consoleLines } = await newProfile(browser);
  try {
    await install(page);
    /** The browser's own list, as the application filters it. */
    const listed = () => page.evaluate(async () => (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === 'audioinput' && device.deviceId !== '' && device.deviceId !== 'default' && device.deviceId !== 'communications').map((device) => ({ deviceId: device.deviceId, label: device.label })));
    const options = () => page.evaluate(() => [...(document.querySelector('[data-control="microphone"]')?.options ?? [])].map((item) => ({ value: item.value, text: (item.textContent ?? '').trim(), selected: item.selected })));
    const state = () => page.evaluate(() => ({ requests: window.__requests.slice(), tracks: window.__tracks.map((track) => ({ state: track.readyState, label: track.label, deviceId: track.getSettings().deviceId ?? null })), contexts: window.__contexts.map((item) => item.state) }));
    const startRecording = async () => { await page.click('[data-action="record"]'); await waitPhase(page, 'recording', 20000); };

    const before = await listed();
    const named = before.filter((device) => device.label !== '');
    if (named.length === 0) check('M1', 'Before the first recording the browser gives its microphones no names: the screen says that the browser chooses, and offers no choice yet', (await textOf(page, '[data-microphone-hint]')) === 'The browser chooses the microphone. After the first recording you can choose one here.' && !(await present(page, '[data-control="microphone"]')) && !(await present(page, '[data-active-microphone]')), JSON.stringify(before));
    else check('M1', 'This browser names its microphones before the first recording: the screen offers them, with the browser\'s choice selected', (await options()).some((item) => item.value === '' && item.selected) && !(await present(page, '[data-active-microphone]')), JSON.stringify(await options()));
    check('M2', 'Listing the microphones asked for no microphone', (await state()).requests.length === 0, JSON.stringify((await state()).requests));

    // The first recording: the browser chooses.
    await startRecording();
    let now = await state();
    const firstTrack = now.tracks[now.tracks.length - 1];
    check('M3', 'Without a choice the request for the microphone names no device', now.requests.length === 1 && now.requests[0] === '{"audio":{"channelCount":1},"video":false}', now.requests.join(' '));
    check('M4', 'While recording, the screen names the microphone by the label of the track that the browser gave', firstTrack.label !== '' && (await textOf(page, '[data-active-microphone]')) === `Recording from: ${firstTrack.label}`, `${await textOf(page, '[data-active-microphone]')} / track: ${JSON.stringify(firstTrack)}`);
    await page.click('[data-action="cancel"]');
    await waitPhase(page, 'ready');
    check('M5', 'After the recording, the name stays as that of the last recording', (await textOf(page, '[data-active-microphone]')) === `The last recording came from: ${firstTrack.label}`, await textOf(page, '[data-active-microphone]'));

    // Now the browser names its devices, and the screen offers them.
    await page.waitForSelector('[data-control="microphone"]', { timeout: 10000 }).catch(() => undefined);
    const devices = await listed();
    const offered = await options();
    check('M6', 'After the first recording the screen offers the microphones that the browser lists, by their names, and the browser\'s own choice', devices.length > 0 && JSON.stringify(offered.map((item) => [item.value, item.text])) === JSON.stringify([['', 'The browser\'s choice'], ...devices.map((device) => [device.deviceId, device.label])]) && offered[0].selected, `${JSON.stringify(offered)} / ${JSON.stringify(devices)}`);

    // An explicit choice: the last listed device, which is another one than the default where there are several.
    const chosen = devices[devices.length - 1];
    await page.selectOption('[data-control="microphone"]', chosen.deviceId);
    await startRecording();
    now = await state();
    const chosenTrack = now.tracks[now.tracks.length - 1];
    check('M7', 'A chosen microphone is asked for exactly, and it is the one that records', now.requests.length === 2 && now.requests[1] === JSON.stringify({ audio: { channelCount: 1, deviceId: { exact: chosen.deviceId } }, video: false }) && chosenTrack.deviceId === chosen.deviceId, `${now.requests[1]} / ${JSON.stringify(chosenTrack)}`);
    check('M8', 'The screen names it, and the choice cannot be changed while the recording runs', (await textOf(page, '[data-active-microphone]')) === `Recording from: ${chosenTrack.label}` && chosenTrack.label === chosen.label && (await page.isDisabled('[data-control="microphone"]')), `${await textOf(page, '[data-active-microphone]')} / ${chosen.label}`);
    await page.click('[data-action="stop"]');
    await waitPhase(page, 'ready', 60000);
    now = await state();
    check('M9', 'Stop releases the chosen microphone: every track has ended, and the recorder\'s audio context is paused', now.tracks.every((track) => track.state === 'ended') && now.contexts.every((item) => item === 'suspended'), JSON.stringify(now));

    // A chosen device that does not exist: a device that the list names and the browser cannot open.
    await page.evaluate(() => { window.__ghost = { deviceId: 'a-device-that-is-not-there', label: 'Unplugged test microphone' }; navigator.mediaDevices.dispatchEvent(new Event('devicechange')); });
    await page.waitForFunction(() => [...(document.querySelector('[data-control="microphone"]')?.options ?? [])].some((item) => item.value === 'a-device-that-is-not-there'), null, { timeout: 10000 });
    check('M10', 'A device that is connected appears in the list by itself, and the choice stays what it was', (await options()).find((item) => item.selected)?.value === chosen.deviceId, JSON.stringify(await options()));
    await page.selectOption('[data-control="microphone"]', 'a-device-that-is-not-there');
    const requestsBefore = now.requests.length;
    const tracksBefore = now.tracks.length;
    await page.click('[data-action="record"]');
    await page.waitForSelector('[data-outcome="unable"]', { timeout: 30000 });
    now = await state();
    check('M11', 'A chosen microphone that the browser cannot give fails the recording, and the screen says that no other one was used', (await textOf(page, '[data-unable-reason]')) === UNAVAILABLE && (await phase(page)) === 'ready', await textOf(page, '[data-outcome]'));
    check('M12', 'Nothing was put in its place: one request, for exactly that device, and no track of any microphone', now.requests.length === requestsBefore + 1 && now.requests[now.requests.length - 1] === JSON.stringify({ audio: { channelCount: 1, deviceId: { exact: 'a-device-that-is-not-there' } }, video: false }) && now.tracks.length === tracksBefore, JSON.stringify({ requests: now.requests.slice(requestsBefore), tracks: now.tracks.length - tracksBefore }));
    check('M13', 'The choice is still the learner\'s: the control shows the chosen device, and the screen did not go back to another one', (await options()).find((item) => item.selected)?.value === 'a-device-that-is-not-there' && (await textOf(page, '[data-active-microphone]')) === `The last recording came from: ${chosenTrack.label}`, JSON.stringify(await options()));

    // It disappears from the list: the choice stays, and the screen says that it is not connected.
    await page.evaluate(() => { window.__ghost = null; navigator.mediaDevices.dispatchEvent(new Event('devicechange')); });
    await page.waitForSelector('[data-microphone-missing]', { timeout: 10000 });
    const gone = await options();
    check('M14', 'A chosen microphone that disappears from the list stays chosen and is shown as not connected', gone.find((item) => item.selected)?.value === 'a-device-that-is-not-there' && gone.find((item) => item.selected)?.text === 'The microphone that you chose (not connected)' && (await textOf(page, '[data-microphone-missing]')) === 'The microphone that you chose is not connected. A recording will not use another one in its place. Connect it, or choose another microphone.', JSON.stringify(gone));
    await page.click('[data-action="record"]');
    await page.waitForFunction(() => document.querySelector('[data-experimental-feature]')?.getAttribute('data-phase') === 'ready' && document.querySelector('[data-outcome]')?.getAttribute('data-outcome') === 'unable', null, { timeout: 30000 });
    now = await state();
    check('M15', 'Recording again is refused again, in the same words, and still no other microphone is opened', (await textOf(page, '[data-unable-reason]')) === UNAVAILABLE && now.requests.length === requestsBefore + 2 && now.tracks.length === tracksBefore && now.requests[now.requests.length - 1].includes('a-device-that-is-not-there'), JSON.stringify({ requests: now.requests.slice(requestsBefore), tracks: now.tracks.length - tracksBefore }));

    // Back to the browser's choice, by the learner.
    await page.selectOption('[data-control="microphone"]', '');
    check('M16', 'Choosing "The browser\'s choice" removes the notice', !(await present(page, '[data-microphone-missing]')));
    await startRecording();
    now = await state();
    check('M17', 'And the next recording asks for no device and records', now.requests[now.requests.length - 1] === '{"audio":{"channelCount":1},"video":false}' && now.tracks.length === tracksBefore + 1 && now.tracks[now.tracks.length - 1].state === 'live', JSON.stringify(now.requests.slice(-1)));
    await page.click('[data-action="cancel"]');
    await waitPhase(page, 'ready');

    // The life of a recording from a chosen microphone: cancel, and leaving the screen.
    await page.selectOption('[data-control="microphone"]', devices[0].deviceId);
    await startRecording();
    await page.click('[data-action="cancel"]');
    await waitPhase(page, 'ready');
    now = await state();
    check('M18', 'Cancel releases a chosen microphone, and leaves no result', now.tracks.every((track) => track.state === 'ended') && now.contexts.every((item) => item === 'suspended') && (await page.getAttribute('[data-outcome]', 'data-outcome')) === 'none', JSON.stringify(now.tracks.map((track) => track.state)));
    await startRecording();
    await page.evaluate(() => { window.location.hash = '#home'; });
    await page.waitForFunction(() => document.querySelector('[data-experimental-feature="pronunciation-prototype"]') === null, null, { timeout: 15000 });
    now = await state();
    check('M19', 'Leaving the screen while a chosen microphone records releases it and ends the audio context', now.tracks.every((track) => track.state === 'ended') && now.contexts.every((item) => item === 'closed'), JSON.stringify({ tracks: now.tracks.map((track) => track.state), contexts: now.contexts }));
    check('M20', 'The page reported no script error', consoleLines.length === 0, consoleLines.join(' | '));
  } finally {
    await context.close();
  }
}

// ---- R: after a reload ---------------------------------------------------------------------

async function partReload(browser) {
  const { context, page } = await newProfile(browser);
  try {
    await install(page);
    // A choice is made, so that it can be seen that it is not stored.
    await page.click('[data-action="record"]');
    await waitPhase(page, 'recording', 20000);
    await page.click('[data-action="cancel"]');
    await waitPhase(page, 'ready');
    await page.waitForSelector('[data-control="microphone"]', { timeout: 10000 }).catch(() => undefined);
    const first = await page.evaluate(() => [...(document.querySelector('[data-control="microphone"]')?.options ?? [])].map((item) => item.value).filter(Boolean)[0] ?? null);
    if (first) await page.selectOption('[data-control="microphone"]', first);
    const storedBefore = await page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));

    await page.reload();
    await page.waitForSelector(`${SCREEN}:not([data-phase="checking"])`, { timeout: 30000 });
    check('R1', 'After a reload the model is still installed, and nothing is downloaded: the screen offers to load it', (await present(page, '[data-action="load-model"]')) && !(await present(page, '[data-action="install-model"]')), await textOf(page, '[data-model-state]'));
    await page.click('[data-action="load-model"]');
    await waitPhase(page, 'ready', 120000);
    const entry = await speechCase(page, 'R', 'clarify', 'after a reload: 3 s before, 1 s after', around(clip('clarify').speech, 3, 1), clip('clarify').text);
    check('R2', 'Recognition after a reload: three seconds of silence, then the phrase, and its words are heard', entry.after.kind === 'heard' && entry.after.distance === 0 && entry.times !== null && entry.times.processed < entry.times.recorded - 2, `${entry.after.heard} ${JSON.stringify(entry.times)}`);
    const selected = await page.evaluate(() => document.querySelector('[data-control="microphone"]')?.value ?? '');
    const storedAfter = await page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
    check('R3', 'The choice of a microphone was not stored: after the reload the browser chooses again, and the page stored nothing new', selected === '' && storedAfter === storedBefore && !/microphone|deviceId/i.test(storedAfter), `selected "${selected}"`);
    const second = await speechCase(page, 'R', 'yes', 'after a reload, the second recording: 2 s before, 1 s after', around(clip('yes').speech, 2, 1), clip('yes').text);
    check('R4', 'A second recording after the reload gives its words too', second.after.kind === 'heard' && second.after.distance === 0, second.after.heard);
  } finally {
    await context.close();
  }
}

// ---- Run ---------------------------------------------------------------------------------

const build = servedBuild();
const browser = await launch();
const version = browser.version();
// ---- Q: very quiet speech, measured. Not part of a run unless it is named ------------------
//
// At a twentieth of its level the recognizer is unsure of speech, and in Firefox its answer to the same
// played clip differs from run to run. This part measures that: three clips, four times each, close to the
// start of the recording and three seconds after it. Its one check is on what the preparation answers for.

async function partQuiet(browser) {
  const { context, page } = await newProfile(browser);
  try {
    await install(page);
    const entries = [];
    for (let round = 1; round <= 4; round += 1) {
      for (const id of ['clarify', 'fish', 'yes']) {
        for (const lead of [0.3, 3]) entries.push({ id, lead, entry: await speechCase(page, 'Q', id, `quiet: level x 0.05, ${lead} s before, 1 s after, noise floor rms 0.0005, round ${round}`, withNoise(around(gain(clip(id).speech, 0.05), lead, 1), 0.0005), clip(id).text) });
      }
    }
    const asked = ({ entry }) => (entry.after.kind === 'heard' || entry.after.kind === 'empty') && entry.handed.length === 1;
    check('Q1', `Very quiet speech, ${entries.length} recordings: every one is found and given to the recognizer, and none is refused as "no speech"`, entries.every(asked), JSON.stringify(entries.filter((item) => !asked(item)).map(({ entry }) => [entry.clip, entry.condition, entry.after])));
    const rows = [];
    for (const id of ['clarify', 'fish', 'yes']) {
      for (const lead of [0.3, 3]) {
        const group = entries.filter((item) => item.id === id && item.lead === lead).map((item) => item.entry);
        rows.push(`${id}, ${lead} s before: its own words ${group.filter((entry) => entry.before.distance === 0).length} of ${group.length} as recorded and ${group.filter((entry) => entry.after.distance === 0).length} of ${group.length} prepared; no words ${group.filter((entry) => entry.before.heard === '(no words)').length} and ${group.filter((entry) => entry.after.kind === 'empty').length}`);
      }
    }
    notes.push(`Q: speech at a twentieth of its level, each case four times. ${rows.join('. ')}.`);
  } finally {
    await context.close();
  }
}

// ---- Part O: how a recording on an offset begins (a measurement; it runs only when it is named) ----
//
// The microphone of this test is a player in the page. Check S9 plays speech on a constant offset of 0.1
// and has failed in some runs: what the recognizer got began at the first sample of the recording, with the
// two seconds of silence before the speech still in it. This part repeats that recording and writes down
// how each one begins, so that a fault of the test's microphone can be told from a fault of the preparation.
// With --keep <folder>, each recording is also written there as 32-bit floats, for a look at signal level.
// Its one check is that every recording was given to the recognizer once.

async function partOffsetStart(browser) {
  const { context, page } = await newProfile(browser);
  const rounds = Number(option('--rounds') ?? 8);
  const keep = option('--keep');
  if (keep) mkdirSync(resolve(keep), { recursive: true });
  try {
    await install(page);
    const entries = [];
    for (let round = 1; round <= rounds; round += 1) {
      for (const id of ['clarify', 'thanks']) {
        const entry = await speechCase(page, 'O', id, `offset 0.1, 2 s before, 1 s after, round ${round}`, plus(around(clip(id).speech, 2, 3), 0.1), clip(id).text, { stopAfter: 2 + clip(id).speech.length / RATE + 1, keepStart: true });
        entries.push(entry);
        if (keep) {
          const encoded = await page.evaluate(() => { const bytes = new Uint8Array(window.__rawSamples.buffer, window.__rawSamples.byteOffset, window.__rawSamples.byteLength); let binary = ''; for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000)); return btoa(binary); });
          writeFileSync(resolve(keep, `${engine}-${id}-${round}.f32`), Buffer.from(encoded, 'base64'));
        }
      }
    }
    check('O1', `A recording on an offset of 0.1, ${entries.length} times: every one is given to the recognizer once`, entries.every((entry) => entry.handed.length === 1), JSON.stringify(entries.filter((entry) => entry.handed.length !== 1).map((entry) => [entry.clip, entry.condition, entry.after])));
    const onTheOffset = (entry) => entry.recorded.start.length > 0 && entry.recorded.start.every((value) => Math.abs(value - 0.1) <= 0.02) && Math.abs(entry.recorded.first - 0.1) <= 0.02;
    const cutBefore = (entry) => entry.handed.length === 1 && entry.handed[0].loudFrom !== null && entry.handed[0].loudFrom > 0.1 && entry.handed[0].loudFrom < 0.75;
    const from = entries.filter(onTheOffset);
    const not = entries.filter((entry) => !onTheOffset(entry));
    notes.push(`O: ${entries.length} recordings on an offset of 0.1. On the offset from the first sample on, through their first 0.3 s: ${from.length}. Of those, the silence before the speech was cut in ${from.filter(cutBefore).length}, and the words came back in ${from.filter((entry) => entry.after.distance === 0).length}. Not on the offset at first: ${not.length}. Of those, the silence was cut in ${not.filter(cutBefore).length}, and the words came back in ${not.filter((entry) => entry.after.distance === 0).length}.`);
    for (const entry of not) notes.push(`O: ${entry.clip}, ${entry.condition}: first sample ${entry.recorded.first}; the means of its first stretches of 10 ms: ${entry.recorded.start.slice(0, 16).join(' ')}. After: ${entry.after.heard}`);
  } finally {
    await context.close();
  }
}

const parts = { S: partSpeech, H: partSteadyHum, W: partQuietWords, N: partNoSpeech, E: partAnswers, L: partLevel, M: partMicrophone, R: partReload, Q: partQuiet, O: partOffsetStart };
let crashed = null;
try {
  for (const name of only) {
    if (!parts[name]) throw new Error(`There is no part "${name}".`);
    console.log(`\n-- part ${name} (${engine} ${version})`);
    try {
      await parts[name](browser);
    } catch (error) {
      check(`${name}0`, `Part ${name} ran to its end`, false, String(error?.message ?? error));
    }
  }
} catch (error) {
  crashed = String(error?.stack ?? error);
} finally {
  await browser.close();
  server.close();
}

const failed = checks.filter((item) => !item.pass);
const spoken_ = recordings.filter((entry) => entry.expected);
const summary = {
  checks: checks.length,
  failed: failed.length,
  recordingsWithSpeech: spoken_.length,
  exactBefore: spoken_.filter((entry) => entry.before.distance === 0).length,
  exactAfter: spoken_.filter((entry) => entry.after.distance === 0).length,
  noWordsBefore: spoken_.filter((entry) => entry.before.heard === '(no words)').length,
  noWordsAfter: spoken_.filter((entry) => entry.after.kind === 'empty').length
};
if (outFile) {
  writeFileSync(resolve(outFile), `${JSON.stringify({ milestone: 'ENG-V3-02A-R2', what: 'Speech input through the screen. Synthetic speech and new, disposable browser profiles only.', ranAtUtc: new Date().toISOString(), browser: `${engine} ${version}`, parts: only, build, summary, notes, checks, recordings, crashed }, null, 1)}\n`);
}
console.log(`\n${engine} ${version}: ${checks.length - failed.length} of ${checks.length} checks passed. Recordings with speech: ${summary.recordingsWithSpeech}; their own words before the preparation ${summary.exactBefore}, after it ${summary.exactAfter}; no words before ${summary.noWordsBefore}, after ${summary.noWordsAfter}.`);
for (const note of notes) console.log(`note  ${note}`);
if (crashed) console.error(crashed);
process.exit(failed.length || crashed ? 1 : 0);
