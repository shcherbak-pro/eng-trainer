// speechocean762 (CC BY 4.0), retrieved file by file from one pinned revision.
//
//   node data/speechocean.mjs meta      metadata and annotations, speaker partition
//   node data/speechocean.mjs dev       audio of the development part only
//   node data/speechocean.mjs heldout   audio of the held-out part; refused until the protocol is frozen
//
// Partition of the 250 speakers:
//   train      the official training split (125 speakers)                      development
//   dev-test   the 64 official-test speakers inspected in ENG-V3-03C-01        development
//   heldout    the other official-test speakers                                opened once, after the freeze
import { existsSync, mkdirSync, readFileSync, writeFileSync, statfsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { local, evidence, sha256, readJson, jsonPut, requireFrozen } from '../paths.mjs';

export const REVISION = '613968e3b0b789fc33936fb5eba1973176ba7d11';
const BASE = `https://raw.githubusercontent.com/jimbozhang/speechocean762/${REVISION}/`;
export const dir = resolve(local, 'data/speechocean762');
const META = ['README.md', 'train/wav.scp', 'train/utt2spk', 'train/spk2age', 'train/spk2gender', 'train/text',
  'test/wav.scp', 'test/utt2spk', 'test/spk2age', 'test/spk2gender', 'test/text', 'resource/scores.json', 'resource/lexicon.txt'];
/** The 64 speakers whose test utterances were inspected in ENG-V3-03C-01 (its human manifest). */
const INSPECTED = resolve(dirname(fileURLToPath(import.meta.url)), 'speechocean-inspected-speakers.json');

async function download(path) {
  const file = resolve(dir, path);
  if (existsSync(file)) return { bytes: readFileSync(file), fetched: 0 };
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(BASE + path, { signal: AbortSignal.timeout(120_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, bytes, { flag: 'wx' });
      return { bytes, fetched: bytes.length };
    } catch (error) {
      if (attempt === 5) throw new Error(`${path}: ${error.message}`);
      await new Promise(done => setTimeout(done, 2000 * attempt));
    }
  }
}
const table = text => text.trim().split(/\r?\n/).map(line => line.trim().split(/\s+/));

/** Utterances by part. Reads only the small Kaldi tables, never the annotations. */
export function partition() {
  const read = path => table(readFileSync(resolve(dir, path), 'utf8'));
  const inspected = new Set(readJson(INSPECTED).speakers);
  const parts = { train: [], 'dev-test': [], heldout: [] };
  const wav = Object.fromEntries([...read('train/wav.scp'), ...read('test/wav.scp')]);
  for (const [utterance, speaker] of read('train/utt2spk')) parts.train.push({ utterance, speaker, wav: wav[utterance] });
  for (const [utterance, speaker] of read('test/utt2spk')) parts[inspected.has(speaker) ? 'dev-test' : 'heldout'].push({ utterance, speaker, wav: wav[utterance] });
  return parts;
}

/**
 * Annotations of one part. The annotation file holds every part, so this is the only reader:
 * it hands out held-out rows only after the freeze.
 */
export function annotations(part) {
  if (part === 'heldout') requireFrozen('speechocean762 held-out annotations');
  const scores = readJson(resolve(dir, 'resource/scores.json'));
  return partition()[part].map(row => ({ ...row, ...scores[row.utterance] }));
}

async function fetchAudio(part) {
  const rows = partition()[part];
  let fetched = 0, done = 0;
  const queue = [...rows];
  const files = [];
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let row; (row = queue.shift());) {
      const result = await download(row.wav);
      fetched += result.fetched;
      files.push({ utterance: row.utterance, speaker: row.speaker, path: row.wav, bytes: result.bytes.length, sha256: sha256(result.bytes) });
      if (++done % 250 === 0) console.log(`${part}: ${done}/${rows.length}`);
    }
  }));
  files.sort((a, b) => a.utterance.localeCompare(b.utterance));
  jsonPut(resolve(evidence, `data/speechocean762-${part}-audio.json`), {
    dataset: 'speechocean762', revision: REVISION, part, base: BASE, files: files.length,
    bytes: files.reduce((sum, file) => sum + file.bytes, 0), fetchedBytesThisRun: fetched, list: files
  });
  console.log(`${part}: ${files.length} files, ${fetched} bytes fetched in this run`);
}

if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()) {
  const stage = process.argv[2];
  mkdirSync(dir, { recursive: true });
  const disk = statfsSync(dir);
  if (disk.bavail * disk.bsize < 2_000_000_000) throw new Error('Less than 2 GB free.');
  if (stage === 'meta') {
    const sources = [];
    let fetched = 0;
    for (const path of META) {
      const result = await download(path);
      fetched += result.fetched;
      sources.push({ path, url: BASE + path, bytes: result.bytes.length, sha256: sha256(result.bytes) });
    }
    const readme = readFileSync(resolve(dir, 'README.md'), 'utf8');
    if (!/commercial/i.test(readme)) throw new Error('The permitted-use statement of the dataset changed. Review before continuing.');
    const parts = partition();
    const speakers = part => [...new Set(parts[part].map(row => row.speaker))].sort();
    const overlap = (a, b) => speakers(a).filter(speaker => speakers(b).includes(speaker)).length;
    const summary = {
      dataset: 'speechocean762', revision: REVISION, licence: 'CC BY 4.0',
      attribution: 'Junbo Zhang et al., speechocean762: An Open-Source Non-native English Speech Corpus For Pronunciation Assessment, Interspeech 2021.',
      sources, fetchedBytesThisRun: fetched,
      parts: Object.fromEntries(Object.keys(parts).map(part => [part, { utterances: parts[part].length, speakers: speakers(part).length }])),
      speakerOverlap: { 'train/dev-test': overlap('train', 'dev-test'), 'train/heldout': overlap('train', 'heldout'), 'dev-test/heldout': overlap('dev-test', 'heldout') },
      heldoutSpeakers: speakers('heldout')
    };
    jsonPut(resolve(evidence, 'data/speechocean762-meta.json'), summary);
    console.log(JSON.stringify({ parts: summary.parts, speakerOverlap: summary.speakerOverlap, fetched }, null, 1));
  } else if (stage === 'dev') {
    await fetchAudio('train');
    await fetchAudio('dev-test');
  } else if (stage === 'heldout') {
    requireFrozen('speechocean762 held-out audio');
    await fetchAudio('heldout');
  } else {
    throw new Error('Usage: node data/speechocean.mjs meta|dev|heldout');
  }
}
