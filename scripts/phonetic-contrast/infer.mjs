// Acoustic inference over a manifest. Target-independent by construction: this script reads
// a clip id and a file path and nothing else. No word, phone, contrast, rating or reference
// is imported here (see `infer.test.mjs`, which checks the import list).
//
//   node infer.mjs <A|B> <dev|heldout> [--shard k/n] [--limit m]
//
// One thread per process: with these INT8 models the thread count changes the numbers
// slightly, and one thread is repeatable. Run several shards side by side instead.
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, renameSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { local, evidence, readJson, requireFrozen } from './paths.mjs';
import { readWav, signalFacts } from './lib/wav.mjs';
import { createArm } from './lib/arms.mjs';
import { greedy, freePathScore, nonBlankFrames } from './lib/ctc.mjs';
import { cacheFile } from './lib/cache.mjs';

const [armName, stage, ...rest] = process.argv.slice(2);
if (!['A', 'B'].includes(armName) || !['dev', 'heldout'].includes(stage)) throw new Error('Usage: node infer.mjs <A|B> <dev|heldout> [--shard k/n] [--limit m]');
if (stage === 'heldout') requireFrozen('held-out inference');
const option = name => { const at = rest.indexOf(name); return at < 0 ? null : rest[at + 1]; };
const [shard, shards] = (option('--shard') ?? '0/1').split('/').map(Number);
const limit = Number(option('--limit') ?? Infinity);

const manifest = readJson(resolve(evidence, `manifests/${stage}-clips.json`)).list.filter((_, index) => index % shards === shard).slice(0, limit);
const indexFile = resolve(local, 'cache', armName, `index-${stage}-${shard}of${shards}.jsonl`);
mkdirSync(dirname(indexFile), { recursive: true });
const done = new Set(existsSync(indexFile) ? readFileSync(indexFile, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line).id) : []);

const arm = await createArm(armName, { threads: 1 });
const started = performance.now();
let processed = 0, audioSeconds = 0, inferenceMs = 0;
for (const clip of manifest) {
  if (done.has(clip.id)) continue;
  const record = { id: clip.id };
  try {
    const samples = readWav(resolve(local, clip.file));
    record.signal = signalFacts(samples);
    if (samples.length < 1600) record.skipped = 'shorter than 0.1 s';
    else {
      const t0 = performance.now();
      const post = await arm.posterior(samples);
      record.ms = Math.round(performance.now() - t0);
      inferenceMs += record.ms; audioSeconds += samples.length / 16000;
      record.frames = post.frames;
      record.greedy = greedy(post.logp, post.frames, post.width, arm.blank);
      record.free = freePathScore(post.logp, post.frames, post.width);
      record.nonBlank = nonBlankFrames(post.logp, post.frames, post.width, arm.blank);
      const file = cacheFile(armName, clip.id), header = Buffer.alloc(8);
      header.writeUInt32LE(post.frames, 0); header.writeUInt32LE(post.width, 4);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file + '.tmp', Buffer.concat([header, Buffer.from(post.logp.buffer, post.logp.byteOffset, post.logp.byteLength)]));
      renameSync(file + '.tmp', file);
    }
  } catch (error) {
    record.error = error.message;
  }
  appendFileSync(indexFile, JSON.stringify(record) + '\n');
  if (++processed % 500 === 0) console.log(`${armName} ${stage} shard ${shard}/${shards}: ${processed} clips, ${(inferenceMs / 1000 / Math.max(audioSeconds, 1e-9)).toFixed(3)} x real time`);
}
await arm.release();
console.log(JSON.stringify({ arm: armName, stage, shard: `${shard}/${shards}`, processed, alreadyDone: done.size, audioSeconds: Math.round(audioSeconds), inferenceSeconds: Math.round(inferenceMs / 1000), wallSeconds: Math.round((performance.now() - started) / 1000), peakRssMb: Math.round(process.resourceUsage().maxRSS / 1024) }));
