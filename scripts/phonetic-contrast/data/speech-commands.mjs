// Speech Commands v0.02 (CC BY 4.0), one official archive.
//
//   node data/speech-commands.mjs lists     licence, README, the published split lists, and a name inventory
//   node data/speech-commands.mjs dev       extract every clip that is NOT on the published testing list
//   node data/speech-commands.mjs heldout   extract the clips of the testing list; refused until the protocol is frozen
//
// The published testing list is the held-out part. Until the freeze its audio stays inside
// the archive: nothing extracts it, decodes it or gives it to a model.
import { createReadStream, existsSync, mkdirSync, writeFileSync, readFileSync, statSync } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { local, evidence, readJson, jsonPut, requireFrozen } from '../paths.mjs';

export const ARCHIVE = {
  url: 'https://storage.googleapis.com/download.tensorflow.org/data/speech_commands_v0.02.tar.gz',
  bytes: 2428923189,
  md5: '6b74f3901214cb2c2934e98196829835',
  sha256: 'af14739ee7dc311471de98f5f9d2c9191b18aedfe957f4a6ff791c709868ff58'
};
export const archivePath = resolve(local, 'downloads/speech-commands/speech_commands_v0.02.tar.gz');
export const dir = resolve(local, 'data/speech-commands');
const listsFile = resolve(evidence, 'data/speech-commands-lists.json');

/** Entries of a .tar.gz, in order. `wanted(name)` says whether the body is collected. */
async function* entries(path, wanted) {
  const stream = createReadStream(path, { highWaterMark: 1 << 20 }).pipe(createGunzip({ chunkSize: 1 << 20 }));
  const reader = stream[Symbol.asyncIterator]();
  let pending = [], available = 0;
  const take = async (count, keep) => {
    while (available < count) {
      const { value, done } = await reader.next();
      if (done) return null;
      pending.push(value); available += value.length;
    }
    let joined = pending.length === 1 ? pending[0] : Buffer.concat(pending);
    const head = keep ? Buffer.from(joined.subarray(0, count)) : null;
    joined = joined.subarray(count);
    pending = joined.length ? [joined] : []; available = joined.length;
    return head ?? true;
  };
  for (;;) {
    const header = await take(512, true);
    if (!header || header.every(byte => byte === 0)) return;
    const text = (from, to) => { const end = header.indexOf(0, from); return header.toString('utf8', from, end < 0 || end > to ? to : end); };
    const name = (text(345, 500) ? text(345, 500) + '/' : '') + text(0, 100);
    const size = parseInt(text(124, 136).trim() || '0', 8);
    const type = String.fromCharCode(header[156] || 48);
    const padded = Math.ceil(size / 512) * 512;
    const clean = name.replace(/^\.\//, '');
    if (type === '0' && wanted(clean)) {
      const body = await take(padded, true);
      if (!body) throw new Error(`Archive ends inside ${clean}.`);
      yield { name: clean, size, body: body.subarray(0, size) };
    } else {
      if (padded && !(await take(padded, false))) throw new Error(`Archive ends inside ${clean}.`);
      if (type === '0') yield { name: clean, size, body: null };
    }
  }
}

function checkArchive() {
  if (!existsSync(archivePath)) throw new Error(`Missing archive: download ${ARCHIVE.url} to ${archivePath}`);
  if (statSync(archivePath).size !== ARCHIVE.bytes) throw new Error('The archive has another size than the pinned one.');
}
const isClip = name => /^[a-z]+\/[0-9a-f]{8}_nohash_\d+\.wav$/.test(name);
/** One clip name -> { word, speaker }. The speaker id is the hash prefix that the dataset itself splits by. */
export const describe = name => ({ word: name.split('/')[0], speaker: name.split('/')[1].slice(0, 8) });

export function lists() {
  return readJson(listsFile);
}

async function extract(part) {
  const { testing, validation } = lists();
  const heldout = new Set(testing);
  const validationSet = new Set(validation);
  const wanted = part === 'heldout' ? name => heldout.has(name) : name => (isClip(name) && !heldout.has(name)) || name.startsWith('_background_noise_/');
  const target = resolve(dir, part);
  const files = [];
  for await (const entry of entries(archivePath, wanted)) {
    if (!entry.body) continue;
    const file = resolve(target, entry.name);
    mkdirSync(dirname(file), { recursive: true });
    if (!existsSync(file)) writeFileSync(file, entry.body, { flag: 'wx' });
    const record = { name: entry.name, bytes: entry.size, sha256: createHash('sha256').update(entry.body).digest('hex') };
    if (isClip(entry.name)) Object.assign(record, describe(entry.name), { list: heldout.has(entry.name) ? 'testing' : validationSet.has(entry.name) ? 'validation' : 'training' });
    files.push(record);
    if (files.length % 10000 === 0) console.log(`${part}: ${files.length}`);
  }
  files.sort((a, b) => a.name.localeCompare(b.name));
  jsonPut(resolve(evidence, `data/speech-commands-${part}-files.json`), { dataset: 'Speech Commands v0.02', archive: ARCHIVE, part, files: files.length, list: files });
  console.log(`${part}: ${files.length} files`);
}

if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  const stage = process.argv[2];
  checkArchive();
  if (stage === 'lists') {
    const hash = createHash('sha256'), md5 = createHash('md5');
    for await (const chunk of createReadStream(archivePath, { highWaterMark: 1 << 22 })) { hash.update(chunk); md5.update(chunk); }
    if (hash.digest('hex') !== ARCHIVE.sha256 || md5.digest('hex') !== ARCHIVE.md5) throw new Error('The archive does not have the pinned digests.');
    const small = new Set(['LICENSE', 'README.md', 'testing_list.txt', 'validation_list.txt', '.DS_Store']);
    const names = [], documents = {};
    for await (const entry of entries(archivePath, name => small.has(name))) {
      if (entry.body) { mkdirSync(dir, { recursive: true }); writeFileSync(resolve(dir, entry.name), entry.body); documents[entry.name] = { bytes: entry.size, sha256: createHash('sha256').update(entry.body).digest('hex') }; }
      else names.push(entry.name);
    }
    const lines = name => readFileSync(resolve(dir, name), 'utf8').trim().split(/\r?\n/);
    const testing = lines('testing_list.txt'), validation = lines('validation_list.txt');
    const clips = names.filter(isClip), testingSet = new Set(testing), validationSet = new Set(validation);
    const words = {};
    for (const name of clips) {
      const { word, speaker } = describe(name);
      const w = words[word] ??= { clips: 0, testing: 0, validation: 0, speakers: new Set(), testingSpeakers: new Set(), developmentSpeakers: new Set() };
      w.clips++; w.speakers.add(speaker);
      if (testingSet.has(name)) { w.testing++; w.testingSpeakers.add(speaker); } else { w.developmentSpeakers.add(speaker); if (validationSet.has(name)) w.validation++; }
    }
    const allSpeakers = part => new Set(clips.filter(name => testingSet.has(name) === (part === 'testing')).map(name => describe(name).speaker));
    const testingSpeakers = allSpeakers('testing'), developmentSpeakers = allSpeakers('development');
    jsonPut(listsFile, {
      dataset: 'Speech Commands v0.02', archive: ARCHIVE, documents,
      entries: names.length, clips: clips.length, otherEntries: names.filter(name => !isClip(name)),
      speakers: { all: new Set(clips.map(name => describe(name).speaker)).size, testing: testingSpeakers.size, development: developmentSpeakers.size, inBoth: [...testingSpeakers].filter(s => developmentSpeakers.has(s)).length },
      listedButMissing: { testing: testing.filter(name => !clips.includes(name)).length, validation: validation.filter(name => !clips.includes(name)).length },
      words: Object.fromEntries(Object.entries(words).sort().map(([word, w]) => [word, { clips: w.clips, testing: w.testing, validation: w.validation, development: w.clips - w.testing, speakers: w.speakers.size, testingSpeakers: w.testingSpeakers.size, developmentSpeakers: w.developmentSpeakers.size }])),
      testing, validation
    });
    const summary = readJson(listsFile);
    console.log(JSON.stringify({ clips: summary.clips, speakers: summary.speakers, listedButMissing: summary.listedButMissing, otherEntries: summary.otherEntries, documents: summary.documents }, null, 1));
    console.table(summary.words);
  } else if (stage === 'dev') {
    await extract('dev');
  } else if (stage === 'heldout') {
    requireFrozen('Speech Commands held-out audio');
    await extract('heldout');
  } else {
    throw new Error('Usage: node data/speech-commands.mjs lists|dev|heldout');
  }
}
