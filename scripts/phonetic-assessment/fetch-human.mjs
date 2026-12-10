// Run only after reviewing OpenSLR101 CC BY 4.0 and the pinned dataset README.
import { readFileSync, writeFileSync, mkdirSync, existsSync, statfsSync } from 'node:fs';
import { resolve } from 'node:path';
import { evidence, jsonNew, sha256 } from './paths.mjs';
const plan = JSON.parse(readFileSync(new URL('./corpus-plan.json', import.meta.url)));
const { human: h } = plan;
const dir = resolve(evidence, 'corpus/human');
mkdirSync(dir, { recursive: true });
const disk = statfsSync(dir);
if (disk.bavail * disk.bsize < 1_000_000_000) throw new Error('Need 1 GB free for public evaluation subset.');
const base = `https://raw.githubusercontent.com/jimbozhang/speechocean762/${h.revision}/`;
const sources = [];
async function get(path) {
  const local = resolve(dir, path.replaceAll('/', '__'));
  if (!existsSync(local)) {
    const r = await fetch(base + path, { signal: AbortSignal.timeout(120_000) });
    if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
    writeFileSync(local, new Uint8Array(await r.arrayBuffer()), { flag: 'wx' });
  }
  const data = readFileSync(local);
  sources.push({ path, url: base + path, bytes: data.length, sha256: sha256(data) });
  return data;
}
const readme = (await get('README.md')).toString();
if (!readme.includes('commercial')) throw new Error('Dataset permitted-use statement changed. Review before continuing.');
const wavs = Object.fromEntries((await get('test/wav.scp')).toString().trim().split(/\r?\n/).map(l => l.split(/\s+/)));
const speakers = Object.fromEntries((await get('test/utt2spk')).toString().trim().split(/\r?\n/).map(l => l.split(/\s+/)));
const trainSpeakers = new Set((await get('train/utt2spk')).toString().trim().split(/\r?\n/).map(l => l.split(/\s+/)[1]));
const bySpeaker = new Map();
for (const [id, speaker] of Object.entries(speakers)) {
  if (trainSpeakers.has(speaker)) throw new Error('Train/test speaker overlap.');
  const selected = bySpeaker.get(speaker);
  if (!selected || sha256(h.seed + id) < sha256(h.seed + selected)) bySpeaker.set(speaker, id);
}
const ids = [...bySpeaker].sort((a, b) => sha256(h.seed + a[0]).localeCompare(sha256(h.seed + b[0]))).slice(0, h.count).map(([, id]) => id);
// Selection above is independent of ratings, and all sample IDs are fixed before downloading audio.
const scores = JSON.parse(await get('resource/scores.json'));
const ages = Object.fromEntries((await get('test/spk2age')).toString().trim().split(/\r?\n/).map(l => l.split(/\s+/)));
const genders = Object.fromEntries((await get('test/spk2gender')).toString().trim().split(/\r?\n/).map(l => l.split(/\s+/)));
const clips = [];
for (const id of ids) {
  const bytes = await get(wavs[id]);
  clips.push({ id, file: wavs[id].replaceAll('/', '__'), speaker: speakers[id], speakerInfo: { age:Number(ages[speakers[id]]), gender:genders[speakers[id]] }, source: base + wavs[id], sha256: sha256(bytes), bytes: bytes.length, split: 'test', ...scores[id] });
  if (clips.length % 16 === 0) console.log(`Public human clips: ${clips.length}/${ids.length}`);
}
jsonNew(resolve(dir, 'manifest.json'), { dataset: h.dataset, revision: h.revision, licence: h.licence, attribution: 'Junbo Zhang et al., speechocean762: An Open-Source Non-native English Speech Corpus For Pronunciation Assessment, Interspeech 2021.', modifications: 'Subset selected; audio bytes unmodified. ARPAbet-to-IPA mapping happens separately during evaluation.', policy: h, trainTestSpeakerOverlap: 0, sources, clips });
