// Browser acceptance test of pronunciation practice (ENG-V3-03A): the reference card, the forms of an
// irregular verb, the reference voice, the one-word policy and the ways on after a result.
//
// It runs the built experimental product in a real browser, on the local prototype server. Every browser
// profile is new and disposable. All speech is synthetic: clips made with Windows voices. Nothing is
// recorded from a real microphone, no recording is written to a file, and no reference is played aloud:
// what the page asks the speech synthesis to say is written down and not spoken.
//
//   npm run prototype:build
//   npm run prototype:model
//   powershell -File scripts/acceptance/make-speech-set.ps1 -OutDir .local/acceptance/speech-set
//   node scripts/acceptance/practice.mjs <chromium|firefox> --speech-set .local/acceptance/speech-set [--out <result.json>] [--only C,V,L,R]
//
// Playwright is not a dependency of this repository. Name an installed copy:
//   PROBE_PLAYWRIGHT=<folder of a "playwright" package>   and, if needed, PLAYWRIGHT_BROWSERS_PATH
//
// Parts:
// Reference-only parts need no model; only recording installs it, with explicit consent.
//
//   C  the reference card of every item of every group, next to the learning material that is served:
//      the text, the transcription (the material's own, or none), the translation
//   V  an irregular verb: its three forms together and each form by itself
//   L  Listen: only a voice that the browser reports as running on this device, named on what is spoken
//   R  recording: a phrase is prepared as before, one word is cut closer and may be shorter; the ways on
//      after a result; the microphone and the input level are where they were
//
// It exits with 1 when a check fails. It changes no tracked file and no build.
import { createServer } from 'node:http';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEST_SITE_DIR } from '../generated-dirs.mjs';
import { HOST, createPrototypeHandler, missingInputs, verifyLocalModel } from '../prototype/server.mjs';
import { repoRoot } from '../site-config.mjs';

const [engine, ...rest] = process.argv.slice(2);
const option = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : undefined);
const setDir = option('--speech-set');
const outFile = option('--out');
if (outFile && existsSync(outFile)) throw new Error(`Refusing to overwrite evidence: ${outFile}`);
const only = option('--only')?.split(',') ?? ['C', 'V', 'L', 'R'];
if (!['chromium', 'firefox'].includes(engine) || !setDir || !process.env.PROBE_PLAYWRIGHT) {
  console.error('Usage: PROBE_PLAYWRIGHT=<playwright package> node scripts/acceptance/practice.mjs <chromium|firefox> --speech-set <folder of clips> [--out <result.json>] [--only C,V,L,R]');
  process.exit(2);
}
const problems = [...missingInputs(), ...verifyLocalModel()];
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(2);
}
const playwright = createRequire(import.meta.url)(process.env.PROBE_PLAYWRIGHT);

// ---- The clips and the learning material ---------------------------------------------------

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
function spoken(samples) {
  let first = 0;
  let last = samples.length - 1;
  while (first < samples.length && Math.abs(samples[first]) < 0.003) first += 1;
  while (last > first && Math.abs(samples[last]) < 0.003) last -= 1;
  return samples.slice(first, last + 1);
}
const clip = (id) => {
  const item = set.clips.find((entry) => entry.id === id);
  const file = join(resolve(setDir), `${id}.wav`);
  if (!item || !existsSync(file)) throw new Error(`The speech set has no clip "${id}" in ${setDir}. Make it with scripts/acceptance/make-speech-set.ps1.`);
  return { ...item, speech: spoken(readWav(file)) };
};
const thanks = clip('thanks');
const quiet = (seconds) => new Float32Array(Math.round(seconds * RATE));
const concat = (...parts) => { const out = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0)); let at = 0; for (const part of parts) { out.set(part, at); at += part.length; } return out; };
const around = (speech, lead, trail) => concat(quiet(lead), speech, quiet(trail));
const words = (text) => text.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/'/g, '').trim().split(/\s+/).filter(Boolean);

/** The learning material as the built product serves it. */
const dataDir = join(repoRoot, ...TEST_SITE_DIR.split('/'), 'v3', 'data');
const manifest = JSON.parse(readFileSync(join(dataDir, 'manifest.json'), 'utf8'));
const material = { phrases: new Map(), verbs: new Map(), words: new Map() };
for (const entry of manifest.packs) {
  const pack = JSON.parse(readFileSync(join(dataDir, entry.url), 'utf8'));
  for (const phrase of pack.content.phrases ?? []) material.phrases.set(phrase.id, phrase);
  for (const verb of pack.content.irregularVerbs ?? []) material.verbs.set(verb.id, verb);
  for (const word of pack.content.wordIndex ?? []) material.words.set(word.id, word);
}

// ---- Results --------------------------------------------------------------------------------

const checks = [];
function check(id, title, pass, detail = '') {
  checks.push({ id, title, pass: Boolean(pass), detail: String(detail).slice(0, 900) });
  console.log(`${pass ? 'pass' : 'FAIL'}  ${id}  ${title}${pass ? '' : `\n        ${String(detail).slice(0, 900)}`}`);
}
const notes = [];
const facts = {};

// ---- Server and browser ---------------------------------------------------------------------

const server = createServer(createPrototypeHandler());
await new Promise((done) => server.listen(0, HOST, done));
const origin = `http://${HOST}:${server.address().port}`;
const pageUrl = `${origin}/eng-trainer/v3/#pronunciation`;

/**
 * What this script adds to a page before the application starts.
 *
 * - The microphone: when `__speech` holds samples, a request for the microphone is answered with a stream
 *   that plays them. What the recorder collected is kept (`__raw`), and what the Worker was handed (`__handed`).
 * - The speech synthesis: nothing is spoken. What the page asks it to say is written to `__spoken`, with the
 *   voice that the page named. With `voices`, the browser's list of voices is replaced by that list.
 */
const instrumentation = (voices) => `(() => {
  const RealContext = window.AudioContext;
  const devices = navigator.mediaDevices;
  window.__speech = null;
  window.__requests = [];
  window.__setSpeech = (base64) => {
    if (base64 === null) { window.__speech = null; return; }
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    window.__speech = new Float32Array(bytes.buffer);
  };
  devices.getUserMedia = async (constraints) => {
    window.__requests.push(JSON.stringify(constraints));
    if (!window.__speech) throw new Error('This test requires synthetic samples; no real microphone is allowed.');
    const LEAD_IN = 0.25;
    const lead = Math.round(LEAD_IN * 16000);
    const player = new RealContext({ sampleRate: 16000 });
    const buffer = player.createBuffer(1, lead + window.__speech.length, 16000);
    buffer.copyToChannel(window.__speech, 0, lead);
    const source = player.createBufferSource();
    source.buffer = buffer;
    const destination = player.createMediaStreamDestination();
    source.connect(destination);
    source.start();
    for (let waited = 0; waited < 3000 && player.currentTime < LEAD_IN - 0.1; waited += 5) await new Promise((done) => setTimeout(done, 5));
    return destination.stream;
  };
  const RealNode = window.AudioWorkletNode;
  window.__raw = [];
  window.AudioWorkletNode = class extends RealNode {
    constructor(context, name, options) {
      super(context, name, options);
      window.__raw = [];
      const mine = window.__raw;
      this.port.addEventListener('message', (event) => { if (this.port.onmessage && event.data instanceof Float32Array) mine.push(event.data.slice()); });
    }
  };
  window.__recordedSeconds = () => window.__raw.reduce((sum, chunk) => sum + chunk.length, 0) / 16000;
  window.__handed = [];
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (message, transfer) {
    if (message && message.type === 'transcribe' && message.samples) {
      window.__handed.push({ seconds: message.samples.length / 16000, keys: Object.keys(message).sort().join() });
    }
    return post.call(this, message, transfer);
  };

  window.__spoken = [];
  window.__cancels = 0;
  const synthesis = window.speechSynthesis;
  if (synthesis) {
    const given = ${JSON.stringify(voices)};
    if (given) {
      synthesis.getVoices = () => given;
      window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.voice = null; this.lang = ''; this.rate = 1; } };
    }
    synthesis.speak = (utterance) => {
      window.__spoken.push({ text: utterance.text, voice: utterance.voice ? utterance.voice.name : null, local: utterance.voice ? utterance.voice.localService : null, lang: utterance.lang, rate: utterance.rate });
      window.__utterance = utterance;
    };
    synthesis.cancel = () => { window.__cancels += 1; };
  }
})();`;

async function launch() {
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

/** A new, empty browser profile with the screen open. Every request of the page is written down. */
async function newProfile(browser, voices = null) {
  const context = await browser.newContext();
  await context.addInitScript(instrumentation(voices));
  const page = await context.newPage();
  const consoleLines = [];
  const requests = [];
  page.on('pageerror', (error) => consoleLines.push(`pageerror: ${String(error).slice(0, 300)}`));
  context.on('request', (request) => requests.push(request.url()));
  await page.goto(pageUrl);
  await page.waitForSelector(`${SCREEN}:not([data-phase="checking"])`, { timeout: 30000 });
  return { context, page, consoleLines, requests };
}
async function install(page) {
  await page.click('[data-action="install-model"]');
  await page.waitForSelector('dialog[data-install-confirm="open"]', { timeout: 15000 });
  await page.check('[data-control="backup-acknowledged"]');
  await page.click('[data-action="confirm-install"]');
  await waitPhase(page, 'ready', 180000);
}

/** What the reference card shows. In the page. */
const CARD = () => {
  const card = document.querySelector('[data-reference]');
  const text = (selector, root = card) => { const found = root?.querySelector(selector); return found ? (found.textContent ?? '').replace(/\s+/g, ' ').trim() : null; };
  if (!card) return null;
  return {
    kind: card.getAttribute('data-target-kind'), entry: card.getAttribute('data-target-entry'),
    count: text('p.muted'), title: text('#reference-title'), text: text('[data-target-text]'),
    transcription: text('[data-target-transcription]'), none: text('[data-no-transcription]'), translation: text('[data-target-translation]'),
    source: text('[data-target-source]'), sourceTranscription: text('[data-source-transcription]'), sourceTranslation: text('[data-source-translation]'),
    variants: [...card.querySelectorAll('[data-variant]')].map((button) => ({ kind: button.getAttribute('data-variant-kind'), label: (button.textContent ?? '').replace(/\s+/g, ' ').trim(), pressed: button.getAttribute('aria-pressed') === 'true', disabled: button.disabled })),
    listen: text('[data-action="listen"]'), voice: card.querySelector('[data-reference-voice]')?.getAttribute('data-reference-voice') ?? null, voiceLine: text('[data-reference-voice]')
  };
};
const card = (page) => page.evaluate(CARD);
const groupsOf = (page) => page.evaluate(() => [...document.querySelector('[data-control="group"]').options].map((item) => ({ id: item.value, title: (item.textContent ?? '').trim() })));
async function toGroup(page, id) {
  await page.selectOption('[data-control="group"]', id);
  await page.waitForFunction(() => document.querySelector('[data-reference]') !== null);
}
/** Goes on with Next until the card shows an entry for which `wanted` holds. In the page: fast. */
async function toEntry(page, entryId) {
  const found = await page.evaluate(async (wanted) => {
    for (let step = 0; step < 2000; step += 1) {
      if (document.querySelector('[data-reference]')?.getAttribute('data-target-entry') === wanted) return true;
      document.querySelector('[data-action="next"]').click();
      await new Promise((done) => setTimeout(done, 0));
    }
    return false;
  }, entryId);
  if (!found) throw new Error(`The entry ${entryId} is not in this group.`);
}

const base64 = (samples) => Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength).toString('base64');
function timesOf(line) {
  const match = line.match(/^([\d.]+) s recorded, ([\d.]+) s of it given to the recognizer, recognized in ([\d.]+) s\.$/);
  return match ? { recorded: Number(match[1]), processed: Number(match[2]), recognizedIn: Number(match[3]) } : null;
}
/** Plays `samples` as the microphone and records them through the screen, with the given button. */
async function recordThroughScreen(page, samples, { stopAfter = null, during = null, action = 'record' } = {}) {
  await page.evaluate((data) => window.__setSpeech(data), base64(samples));
  const handedBefore = await page.evaluate(() => window.__handed.length);
  await page.click(`[data-action="${action}"]`);
  await waitPhase(page, 'recording', 20000);
  const seen = during ? await during(page) : null;
  await page.waitForTimeout(stopAfter === null ? samples.length / 16 + 400 : stopAfter * 1000);
  if ((await phase(page)) === 'recording') await page.click('[data-action="stop"]');
  await waitPhase(page, 'ready', 120000);
  return {
    kind: await page.getAttribute('[data-outcome]', 'data-outcome'),
    heard: await textOf(page, '[data-heard-text]'),
    reason: await textOf(page, '[data-unable-reason]'),
    times: timesOf(await textOf(page, '[data-timing]')),
    recordedSeconds: await page.evaluate(() => window.__recordedSeconds()),
    handed: await page.evaluate((from) => window.__handed.slice(from), handedBefore),
    seen
  };
}

// ---- C: the reference card, next to the learning material -------------------------------------

async function partCard(browser) {
  const { context, page, consoleLines } = await newProfile(browser);
  try {
    const groups = await groupsOf(page);
    // Every item of every group, read in the page: the card after each Next.
    const cards = [];
    for (const group of groups) {
      await toGroup(page, group.id);
      const inGroup = await page.evaluate(async (read) => {
        const cardOf = new Function(`return (${read})()`);
        const all = [];
        const total = Number((document.querySelector('[data-reference] p.muted').textContent ?? '').match(/of (\d+)/)[1]);
        for (let index = 0; index < total; index += 1) {
          all.push(cardOf());
          document.querySelector('[data-action="next"]').click();
          await new Promise((done) => setTimeout(done, 0));
        }
        return all;
      }, CARD.toString());
      for (const item of inGroup) cards.push({ group: group.id, ...item });
    }
    facts.cards = { groups: groups.length, items: cards.length };
    const entryOf = (item) => material.phrases.get(item.entry) ?? material.verbs.get(item.entry) ?? material.words.get(item.entry) ?? null;
    const unknown = cards.filter((item) => !entryOf(item));
    check('C1', `The screen offers ${cards.length} items in ${groups.length} groups, and every one belongs to an entry of the learning material that is served`, cards.length > 600 && unknown.length === 0, JSON.stringify(unknown.slice(0, 3)));
    check('C2', 'Every card shows its text under "Reference: the word to say" or "Reference: the phrase to say", by the number of words', cards.every((item) => item.text && item.title === `Reference: the ${(item.text.match(/[\p{L}\p{N}]+(?:['’\-‐‑][\p{L}\p{N}]+)*/gu) ?? []).length === 1 ? 'word' : 'phrase'} to say`), JSON.stringify(cards.filter((item) => !item.text || !/^Reference: the (word|phrase) to say$/.test(item.title ?? '')).slice(0, 3)));
    check('C3', 'Every card has a transcription or says that the learning material has none, never both and never neither', cards.every((item) => Boolean(item.transcription) !== Boolean(item.none) && (!item.none || /^The learning material has no transcription for this (word|phrase)\.$/.test(item.none))), JSON.stringify(cards.filter((item) => Boolean(item.transcription) === Boolean(item.none)).slice(0, 3)));

    // A transcription on the screen is the material's: the whole field of the entry.
    const shown = cards.filter((item) => item.transcription);
    const invented = shown.filter((item) => (entryOf(item).transcription ?? '').trim() !== item.transcription);
    check('C4', `Every transcription on a card (${shown.length}) is the transcription field of its entry, character for character`, shown.length > 300 && invented.length === 0, JSON.stringify(invented.slice(0, 3)));
    const fromSource = cards.filter((item) => item.sourceTranscription);
    check('C5', `Where a card shows a part of an entry, the entry's transcription stands with the entry under "From" (${fromSource.length}), and is the entry's own`, fromSource.every((item) => (entryOf(item).transcription ?? '').trim() === item.sourceTranscription && item.source?.startsWith('From: ')), JSON.stringify(fromSource.filter((item) => (entryOf(item).transcription ?? '').trim() !== item.sourceTranscription).slice(0, 3)));

    // Whole phrases: what the material has is shown, all of it.
    const whole = cards.filter((item) => item.kind === 'text' && material.phrases.has(item.entry));
    const real = (phrase) => (phrase.transcription ?? '').trim();
    const missed = whole.filter((item) => real(entryOf(item)) !== (item.transcription ?? ''));
    const withOne = whole.filter((item) => item.transcription).length;
    check('C6', `Of ${whole.length} whole phrases ${withOne} have a transcription in the material, and each of those is shown; the others say that there is none`, whole.length > 500 && missed.length === 0, JSON.stringify(missed.slice(0, 3)));
    const untranslated = whole.filter((item) => (entryOf(item).translation ?? '') !== (item.translation ?? ''));
    check('C7', 'Every whole phrase shows the translation of its entry', untranslated.length === 0, JSON.stringify(untranslated.slice(0, 3)));
    const verbs = cards.filter((item) => material.verbs.has(item.entry));
    check('C8', `Every irregular verb (${verbs.length}) shows its translation, and offers its forms`, verbs.length === material.verbs.size && verbs.every((item) => item.translation === entryOf(item).translation && item.variants.length >= 2 && item.variants[0].pressed), JSON.stringify(verbs.filter((item) => item.translation !== entryOf(item).translation || item.variants.length < 2).slice(0, 3)));
    facts.cards.wholePhrases = whole.length;
    facts.cards.wholePhrasesWithTranscription = withOne;
    facts.cards.verbs = verbs.length;
    facts.cards.verbsWithTranscription = verbs.filter((item) => item.transcription).length;
    check('C9', 'The page reported no script error', consoleLines.length === 0, consoleLines.join(' | '));
  } finally {
    await context.close();
  }
}

// ---- V: the forms of an irregular verb ---------------------------------------------------------

async function partVerbs(browser) {
  const { context, page, consoleLines } = await newProfile(browser);
  try {
    await toGroup(page, 'irregular-verbs');
    await toEntry(page, 'iv-001-be');
    let now = await card(page);
    check('V1', '"be" starts with its three forms together, as before: "be, was, were, been" with the whole line of the material', now.kind === 'verb-forms' && now.variants[0].pressed && now.variants[0].label === 'All three forms' && now.transcription === material.verbs.get('iv-001-be').transcription && now.title === 'Reference: the phrase to say', JSON.stringify(now));
    check('V2', 'It offers each spoken form by itself: be, was, were, been', JSON.stringify(now.variants.slice(1).map((item) => item.label)) === JSON.stringify(['Base form: be', 'Past simple: was', 'Past simple: were', 'Past participle: been']), JSON.stringify(now.variants));
    const forms = [];
    for (let index = 1; index < now.variants.length; index += 1) {
      await page.click(`[data-variant="${index}"]`);
      forms.push(await card(page));
    }
    check('V3', 'Each form is one word to say, with the transcription that the material gives for that form: /biː/, /wəz/, /wɜːr/, /bɪn/', JSON.stringify(forms.map((item) => [item.text, item.transcription, item.title, item.kind])) === JSON.stringify([['be', '/biː/', 'Reference: the word to say', 'verb-base'], ['was', '/wəz/', 'Reference: the word to say', 'verb-past-simple'], ['were', '/wɜːr/', 'Reference: the word to say', 'verb-past-simple'], ['been', '/bɪn/', 'Reference: the word to say', 'verb-past-participle']]), JSON.stringify(forms.map((item) => [item.text, item.transcription, item.title, item.kind])));
    check('V4', 'The chosen form is marked as chosen, and the translation of the verb stays', forms.every((item, index) => item.variants.filter((button) => button.pressed).length === 1 && item.variants[index + 1].pressed && item.translation === material.verbs.get('iv-001-be').translation), JSON.stringify(forms.map((item) => item.variants.map((button) => button.pressed))));

    // The next verb starts with its three forms again.
    await page.click('[data-action="next"]');
    now = await card(page);
    check('V5', 'The next verb starts with its three forms together', now.entry !== 'iv-001-be' && now.kind === 'verb-forms' && now.variants[0].pressed, JSON.stringify([now.entry, now.kind]));

    // A verb whose three forms are written and said alike is offered once.
    const alike = [...material.verbs.values()].find((verb) => verb.verbSet === undefined && verb.base === verb.pastSimple && verb.base === verb.pastParticiple);
    if (alike) {
      await toEntry(page, alike.id);
      now = await card(page);
      check('V6', `"${alike.base}", with three equal forms, is offered once as a single word`, now.variants.length === 2 && now.variants[1].label === `Base form, past simple and past participle: ${alike.base}`, JSON.stringify(now.variants));
    }

    // A set whose "transcriptions" only repeat the spelling: none is shown, for any form.
    const placeholder = [...material.verbs.values()].find((verb) => verb.verbSet === 'logical-200' && verb.base !== verb.pastSimple);
    await toEntry(page, placeholder.id);
    now = await card(page);
    const seen = [now];
    for (let index = 1; index < now.variants.length; index += 1) {
      await page.click(`[data-variant="${index}"]`);
      seen.push(await card(page));
    }
    check('V7', `"${placeholder.base}" of the set "logical-200", whose transcription field only repeats the spelling ("${placeholder.transcription}"): no form shows a transcription, and the screen says that there is none`, seen.every((item) => item.transcription === null && item.none), JSON.stringify(seen.map((item) => [item.text, item.transcription])));
    const without = [...material.verbs.values()].find((verb) => (verb.transcription ?? '') === '');
    await toEntry(page, without.id);
    now = await card(page);
    check('V8', `"${without.base}", which has no transcription in the material: none is shown`, now.transcription === null && Boolean(now.none), JSON.stringify(now));
    check('V9', 'The page reported no script error', consoleLines.length === 0, consoleLines.join(' | '));
  } finally {
    await context.close();
  }
}

// ---- L: Listen ---------------------------------------------------------------------------------

const REMOTE = { name: 'Network English', lang: 'en-US', localService: false, default: true };
const DEVICE_FRENCH = { name: 'Device French', lang: 'fr-FR', localService: true, default: false };
const DEVICE_ENGLISH = { name: 'Device English', lang: 'en-GB', localService: true, default: false };

async function partListen(browser) {
  // 1. The browser's own voices, whatever this machine has.
  {
    const { context, page } = await newProfile(browser);
    try {
      await page.waitForFunction(() => document.querySelector('[data-reference-voice]')?.getAttribute('data-reference-voice') === 'ready', null, { timeout: 4000 }).catch(() => undefined);
      const voices = await page.evaluate(() => (window.speechSynthesis ? window.speechSynthesis.getVoices().map((voice) => ({ name: voice.name, lang: voice.lang, localService: voice.localService })) : null));
      const now = await card(page);
      const local = (voices ?? []).filter((voice) => voice.localService === true && /^en(?:[-_]|$)/i.test(voice.lang));
      facts.ownVoices = { voices: voices === null ? null : voices.length, englishOnThisDevice: local.length, screen: now.voice };
      if (local.length) {
        await page.click('[data-action="listen"]');
        const said = await page.evaluate(() => window.__spoken);
        check('L1', `This browser has ${local.length} English voice(s) of this device: Listen is offered, and what it reads is the text of the card with one of them, named on what is spoken`, now.voice === 'ready' && said.length === 1 && said[0].local === true && local.some((voice) => voice.name === said[0].voice) && said[0].text === now.text && now.voiceLine.includes(said[0].voice), JSON.stringify({ now, said }));
      } else {
        check('L1', 'This browser has no English voice of this device: no Listen is offered, and the screen says why', now.listen === null && now.voice !== 'ready' && /voice/i.test(now.voiceLine ?? ''), JSON.stringify(now));
      }
    } finally {
      await context.close();
    }
  }
  // 2. Only a voice that does not run on this device, and it is the browser's default.
  {
    const { context, page } = await newProfile(browser, [REMOTE]);
    try {
      const now = await card(page);
      check('L2', 'Where the only English voice is one that does not run on this device, there is no Listen, although it is the browser\'s default voice', now.listen === null && now.voice === 'no-voice', JSON.stringify(now));
      check('L3', 'The screen says so, and nothing was spoken', now.voiceLine === 'There is nothing to listen to here: this browser offers no English voice that runs on this device. A voice that would send the text to a server is not used.', now.voiceLine);
      check('L4', 'Nothing was given to the speech synthesis', (await page.evaluate(() => window.__spoken.length)) === 0);
    } finally {
      await context.close();
    }
  }
  // 3. A default voice that is not of this device, a French one that is, and an English one that is.
  {
    const { context, page, requests, consoleLines } = await newProfile(browser, [REMOTE, DEVICE_FRENCH, DEVICE_ENGLISH]);
    try {
      let now = await card(page);
      check('L5', 'With an English voice of this device next to a default voice that is not: Listen is offered, and the screen names the voice of this device', now.listen === 'Listen' && now.voice === 'ready' && now.voiceLine.includes('Device English') && !now.voiceLine.includes('Network English'), JSON.stringify(now));
      // Every request that the page makes from a click on Listen until 300 ms after it.
      const duringListen = [];
      const listen = async () => { const from = requests.length; await page.click('[data-action="listen"]'); await page.waitForTimeout(300); duringListen.push(...requests.slice(from)); };
      await listen();
      let said = await page.evaluate(() => window.__spoken);
      check('L6', 'Listen reads the text of the card with that voice, named on what is spoken, at the pace of the other Listen buttons', said.length === 1 && said[0].voice === 'Device English' && said[0].local === true && said[0].text === now.text && said[0].lang === 'en-GB' && said[0].rate === 0.88, JSON.stringify(said));
      check('L7', 'While it reads, the button says "Listen again"; when the reading ends, "Listen"', (await textOf(page, '[data-action="listen"]')) === 'Listen again' && (await page.evaluate(async () => { window.__utterance.onend(); await new Promise((done) => setTimeout(done, 50)); return (document.querySelector('[data-action="listen"]').textContent ?? '').trim(); })) === 'Listen');

      // A verb form: "was/were" is read as two words, and a single form as that form.
      await toGroup(page, 'irregular-verbs');
      await toEntry(page, 'iv-001-be');
      await page.waitForTimeout(300);
      await listen();
      await page.click('[data-variant="2"]');
      await listen();
      said = await page.evaluate(() => window.__spoken);
      check('L8', 'The three forms of "be" are read as "be, was, were, been", and the form "was" as "was"', said.length === 3 && said[1].text === 'be, was, were, been' && said[2].text === 'was' && said.every((item) => item.voice === 'Device English'), JSON.stringify(said));
      const cancels = await page.evaluate(() => window.__cancels);
      await page.click('[data-action="next"]');
      check('L9', 'Going to another text ends a reading', (await page.evaluate(() => window.__cancels)) > cancels && (await textOf(page, '[data-action="listen"]')) === 'Listen');
      check('L10', 'Listen made no request at all: three readings, none', duringListen.length === 0, JSON.stringify(duringListen));
      now = await card(page);
      check('L11', 'The line about the voice says what it is: a synthetic voice of this device, not a recording of a speaker', /voice of this device/.test(now.voiceLine) && /synthetic voice, not a recording of a speaker/.test(now.voiceLine), now.voiceLine);
      check('L12', 'The page reported no script error', consoleLines.length === 0, consoleLines.join(' | '));
    } finally {
      await context.close();
    }
  }
}

// ---- R: recording --------------------------------------------------------------------------------

const PHRASE_TOO_SHORT = 'The recording is shorter than one second. Record the whole phrase.';
const WORD_TOO_SHORT = 'The recording is shorter than 0.6 seconds. Record the whole word.';

async function partRecording(browser) {
  const { context, page, consoleLines, requests } = await newProfile(browser, [REMOTE, DEVICE_ENGLISH]);
  try {
    await install(page);
    const requestsAfterInstall = requests.length;
    const samples = around(thanks.speech, 2, 1.5);

    // A phrase: the first item of the first group.
    let now = await card(page);
    check('R1', 'The first item is a phrase of several words, and the screen calls it a phrase', now.title === 'Reference: the phrase to say' && words(now.text).length > 1, JSON.stringify(now));
    const look = async (target) => {
      await target.waitForSelector('[data-input-level]', { timeout: 5000 }).catch(() => undefined);
      return target.evaluate(() => ({
        line: (document.querySelector('[data-record-status]')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
        level: document.querySelector('[data-input-level]') !== null && document.querySelector('meter#input-level') !== null,
        microphone: (document.querySelector('[data-active-microphone]')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
        listenDisabled: document.querySelector('[data-action="listen"]')?.disabled ?? null,
        variantsDisabled: [...document.querySelectorAll('[data-variant]')].every((button) => button.disabled),
        resultActions: document.querySelector('[data-result-actions]') !== null
      }));
    };
    const phrase = await recordThroughScreen(page, samples, { during: look });
    check('R2', `A phrase: "${thanks.text}" after two seconds of silence is heard`, phrase.kind === 'heard' && JSON.stringify(words(phrase.heard)) === JSON.stringify(words(thanks.text)) && phrase.handed.length === 1, JSON.stringify(phrase));
    check('R3', 'While it records, the screen says "Say the phrase, then choose Stop.", shows the input level and names the microphone, and Listen cannot be chosen', /Say the phrase, then choose Stop\./.test(phrase.seen.line) && phrase.seen.level && /^Recording from: /.test(phrase.seen.microphone) && phrase.seen.listenDisabled === true && phrase.seen.resultActions === false, JSON.stringify(phrase.seen));

    // The reference and the result are two things.
    const layout = await page.evaluate(() => {
      const box = (selector) => { const found = document.querySelector(selector); if (!found) return null; const rect = found.getBoundingClientRect(); return { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right }; };
      const reference = document.querySelector('[data-reference]');
      const recognized = document.querySelector('[data-recognized]');
      return { reference: box('[data-reference]'), recognized: box('[data-recognized]'), nested: Boolean(reference && recognized && (reference.contains(recognized) || recognized.contains(reference))), referenceTitle: (document.querySelector('#reference-title')?.textContent ?? '').trim(), recognizedText: (recognized?.textContent ?? '').replace(/\s+/g, ' ').trim(), outcome: (document.querySelector('[data-outcome]')?.textContent ?? '').replace(/\s+/g, ' ').trim(), bars: document.querySelectorAll('[data-outcome] meter, [data-outcome] progress').length };
    });
    const apart = layout.reference && layout.recognized && !layout.nested && (layout.recognized.top >= layout.reference.bottom || layout.reference.top >= layout.recognized.bottom || layout.recognized.left >= layout.reference.right || layout.reference.left >= layout.recognized.right);
    check('R4', 'The reference and what the recognizer heard are two cards that do not overlap, each under its own heading', apart && /^Reference: /.test(layout.referenceTitle) && /recognizer/i.test(layout.recognizedText), JSON.stringify(layout));
    check('R5', 'The result carries no score, mark, percentage or bar', layout.bars === 0 && !/score|grade|percent|%|\bpoints?\b|\bcorrect\b|wrong|mistake/i.test(layout.outcome.replace('A recognizer can mishear correct speech, and it can also turn a mispronounced word into the expected one. A difference is not a mistake, and a match is not a proof.', '')), layout.outcome);
    check('R6', 'Under the result: "Record this phrase again" and "Next"', (await textOf(page, '[data-action="record-again"]')) === 'Record this phrase again' && (await textOf(page, '[data-action="next-after-result"]')) === 'Next');

    // "Record again" records the same text, and the microphone can be chosen as before.
    const again = await recordThroughScreen(page, samples, { action: 'record-again' });
    check('R7', '"Record this phrase again" records the same text again, and it is heard again', again.kind === 'heard' && JSON.stringify(words(again.heard)) === JSON.stringify(words(thanks.text)) && (await card(page)).entry === now.entry, JSON.stringify(again));
    check('R8', 'After a recording the last microphone is named, and where the browser lists microphones they can be chosen', /^The last recording came from: /.test(await textOf(page, '[data-active-microphone]')) && ((await present(page, '[data-control="microphone"]')) || (await present(page, '[data-microphone-hint]'))), await textOf(page, '[data-microphone]'));
    await page.click('[data-action="next-after-result"]');
    const next = await card(page);
    check('R9', '"Next" under the result goes to the next text and clears the result', next.entry !== now.entry || next.text !== now.text ? (await page.getAttribute('[data-outcome]', 'data-outcome')) === 'none' && !(await present(page, '[data-result-actions]')) : false, JSON.stringify([now.entry, next.entry]));

    // One word: a single form of a verb. The same samples as for the phrase are played.
    await toGroup(page, 'irregular-verbs');
    await toEntry(page, 'iv-001-be');
    await page.click('[data-variant="1"]');
    now = await card(page);
    const word = await recordThroughScreen(page, samples, { during: look });
    check('R10', 'For one word the screen says "Say the word, then choose Stop.", and the forms cannot be changed while it records', now.title === 'Reference: the word to say' && /Say the word, then choose Stop\./.test(word.seen.line) && word.seen.variantsDisabled === true && word.seen.level, JSON.stringify(word.seen));
    const difference = phrase.handed[0].seconds - word.handed[0].seconds;
    check('R11', 'The same sound, recorded for one word, reaches the recognizer with a tenth of a second less before it: 0.2 s in place of 0.3 s', word.handed.length === 1 && difference > 0.055 && difference < 0.145, JSON.stringify({ phrase: phrase.handed, again: again.handed, word: word.handed }));
    check('R12', 'The two recordings of the phrase were prepared alike', Math.abs(phrase.handed[0].seconds - again.handed[0].seconds) <= 0.045, JSON.stringify([phrase.handed, again.handed]));
    check('R13', 'The recognizer is told nothing about the text: it gets the samples, and for a word the same kind of message as for a phrase', word.handed[0].keys === phrase.handed[0].keys && word.handed[0].keys === 'id,samples,type', `${phrase.handed[0].keys} / ${word.handed[0].keys}`);
    check('R14', 'What the recognizer answers is shown as it is: the words that were said, although the card shows another word', word.kind === 'heard' && JSON.stringify(words(word.heard)) === JSON.stringify(words(thanks.text)) && (await textOf(page, '[data-action="record-again"]')) === 'Record this word again', JSON.stringify(word));

    // A recording of 0.6 to 1 s: taken for one word, refused for a phrase. The length of a recording that is
    // stopped by a click is not exact, so each case is tried until the recording has the length that is meant.
    // This script may count a few samples more or fewer than the recorder kept, so the lengths that are meant
    // stay 0.05 s away from the two limits.
    const short = around(thanks.speech.slice(0, Math.round(0.5 * RATE)), 0.1, 3);
    // A browser takes its own time from the click to the end of the recording, so the wait before the click
    // follows what the last attempt recorded.
    let lag = 0.3;
    facts.shortRecordingAttempts = [];
    async function shortRecording(from, to) {
      const aim = (from + to) / 2;
      const trial = { from, to, attempts: [], exhausted: false };
      facts.shortRecordingAttempts.push(trial);
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const wait = Math.max(0.02, aim - lag);
        const result = await recordThroughScreen(page, short, { stopAfter: wait });
        trial.attempts.push({ attempt: attempt + 1, wait, ...result });
        if (result.recordedSeconds >= from && result.recordedSeconds < to) return result;
        lag = Math.max(0, result.recordedSeconds - wait);
      }
      trial.exhausted = true;
      notes.push(`Fixture exhausted after 8 captures for the duration interval [${from}, ${to}). All attempts are retained.`);
      return null;
    }
    const shortWord = await shortRecording(0.65, 0.95);
    check('R15', 'A recording of one word that lasts between 0.6 s and one second is given to the recognizer', shortWord !== null && shortWord.handed.length === 1 && (shortWord.kind === 'heard' || shortWord.kind === 'empty') && shortWord.times !== null && shortWord.recordedSeconds < 1, JSON.stringify(shortWord));
    const tooShortWord = await shortRecording(0.2, 0.55);
    check('R16', 'Below 0.6 s it is refused, with a message about a word, and the recognizer is not asked', tooShortWord !== null && tooShortWord.kind === 'unable' && tooShortWord.reason === WORD_TOO_SHORT && tooShortWord.handed.length === 0, JSON.stringify(tooShortWord));
    await page.click('[data-variant="0"]');
    const shortPhrase = await shortRecording(0.65, 0.95);
    check('R17', 'The same length for the three forms together, a phrase, is refused as before: "shorter than one second"', shortPhrase !== null && shortPhrase.kind === 'unable' && shortPhrase.reason === PHRASE_TOO_SHORT && shortPhrase.handed.length === 0, JSON.stringify(shortPhrase));
    facts.shortRecordings = { word: shortWord && { recordedSeconds: shortWord.recordedSeconds, kind: shortWord.kind, handed: shortWord.handed }, wordTooShort: tooShortWord && { recordedSeconds: tooShortWord.recordedSeconds }, phrase: shortPhrase && { recordedSeconds: shortPhrase.recordedSeconds } };
    facts.margins = { phraseSeconds: phrase.handed[0].seconds, phraseAgainSeconds: again.handed[0].seconds, wordSeconds: word.handed[0].seconds };

    const later = requests.slice(requestsAfterInstall);
    check('R18', 'From the first recording to the last the page made no request to another origin, and none for anything but its own files', later.every((url) => url.startsWith(`${origin}/eng-trainer/v3/`) || url.startsWith('blob:')), JSON.stringify(later.filter((url) => !url.startsWith(`${origin}/eng-trainer/v3/`) && !url.startsWith('blob:')).slice(0, 5)));
    facts.requestsWhileRecording = later.length;
    check('R19', 'Nothing was spoken by the page while it recorded or recognized', (await page.evaluate(() => window.__spoken.length)) === 0);
    check('R20', 'The page reported no script error', consoleLines.length === 0, consoleLines.join(' | '));
  } finally {
    await context.close();
  }
}

// ---- Run -------------------------------------------------------------------------------------------

const browser = await launch();
const version = browser.version();
const parts = { C: partCard, V: partVerbs, L: partListen, R: partRecording };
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
if (outFile) {
  writeFileSync(resolve(outFile), `${JSON.stringify({ milestone: 'ENG-V3-03A', what: 'Pronunciation practice through the screen. Synthetic speech and new, disposable browser profiles only. No reference was played aloud.', ranAtUtc: new Date().toISOString(), browser: `${engine} ${version}`, parts: only, summary: { checks: checks.length, failed: failed.length }, facts, notes, checks, crashed }, null, 1)}\n`);
}
console.log(`\n${engine} ${version}: ${checks.length - failed.length} of ${checks.length} checks passed.`);
if (crashed) console.error(crashed);
process.exit(failed.length || crashed ? 1 : 0);
