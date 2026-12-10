// Every judged attempt of a stage, with the likelihood of its three hypotheses.
// No threshold is applied here: this file writes measures, evaluate.mjs decides.
//
//   node score.mjs <A|B> <dev|heldout> [--shard k/n]
//
// An attempt is one recording judged at one declared position against one named alternative.
// Roles (what the recording is known to be, from its name, its list or its human rating):
//   correct             the labelled word itself; or a learner phone that every rater marked correct
//   substitution        a recording of the other word of a minimal pair, judged against this word
//   unrelated           a recording of an unrelated word, judged against this word
//   control             silence, noise, hum, clipped speech and the like
//   accented            a learner phone rated between 1.0 and 1.9
//   error-alternative   a learner phone rated 0.5 or lower whose annotated realisation is the alternative
//   error-other         a learner phone rated 0.5 or lower, realised as something else or missing
//   unclear             a learner phone rated between 0.5 and 1.0
//   wrong-sentence      a learner recording judged against the reference of another sentence
import { createWriteStream, mkdirSync, existsSync, renameSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { once } from 'node:events';
import { local, evidence, readJson, jsonPut, requireFrozen, sha256File } from './paths.mjs';
import { labels, ARM_FACTS } from './lib/labels.mjs';
import { readPosterior, readIndex } from './lib/cache.mjs';
import { signalProblem } from './lib/wav.mjs';
import { build } from './lib/hypotheses.mjs';
import { likelihoods } from './lib/decide.mjs';
import { WORDS, wordReference, flatten, positions, substitutionWord, ratingRole } from './references.mjs';
import { annotations } from './data/speechocean.mjs';

const [arm, stage, ...rest] = process.argv.slice(2);
if (!['A', 'B'].includes(arm) || !['dev', 'heldout'].includes(stage)) throw new Error('Usage: node score.mjs <A|B> <dev|heldout> [--shard k/n]');
if (stage === 'heldout') requireFrozen('held-out scoring');
const shardOption = rest.indexOf('--shard') >= 0 ? rest[rest.indexOf('--shard') + 1] : '0/1';
const [shard, shards] = shardOption.split('/').map(Number);

const names = labels(arm), special = ARM_FACTS[arm].special, blank = ARM_FACTS[arm].blank;
const manifest = readJson(resolve(evidence, `manifests/${stage}-clips.json`)).list;
const index = readIndex(arm, stage);
const outFile = resolve(local, 'scores', `${arm}-${stage}-${shard}of${shards}.jsonl`);
mkdirSync(dirname(outFile), { recursive: true });
const out = createWriteStream(outFile + '.tmp');
const write = async row => { if (!out.write(JSON.stringify(row) + '\n')) await once(out, 'drain'); };

// One-word targets: every judged position of every contrast word.
const targets = [];
const notJudgeable = [];
for (const word of Object.keys(WORDS)) {
  const reference = wordReference(word);
  for (const position of positions(reference)) {
    const hypotheses = build(arm, names, special, reference, position.at, position.alternative);
    const key = `${word}[${position.at}] ${position.expected}>${position.alternative}`;
    if (!hypotheses.judgeable) { notJudgeable.push({ target: key, why: hypotheses.why }); continue; }
    targets.push({ word, key, position, hypotheses, substitution: substitutionWord(word, position) });
  }
}

const counts = {}, problems = { missing: 0, skipped: 0, notJudgeable: 0, otherContextReduced: 0 };
const bump = role => { counts[role] = (counts[role] ?? 0) + 1; };
async function attempt(clip, record, posterior, hypotheses, fields) {
  const likelihood = likelihoods(posterior, hypotheses, blank);
  bump(`${clip.corpus}/${clip.part}/${fields.role}`);
  if (hypotheses.otherContextReduced) problems.otherContextReduced++;
  await write({
    clip: clip.id, corpus: clip.corpus, part: clip.part, speaker: `${clip.corpus === 'speechocean762' ? 'so' : clip.corpus === 'speech-commands' ? 'sc' : 'ctl'}:${clip.speaker ?? clip.id}`,
    ...fields, le: likelihood.expected, la: likelihood.alternative, lo: likelihood.other, free: record.free, phones: hypotheses.phones,
    frames: record.frames, signal: signalProblem(record.signal)
  });
}

const ratings = new Map();
const parts = stage === 'dev' ? ['train', 'dev-test'] : ['heldout'];
for (const part of parts) for (const row of annotations(part)) ratings.set(`so/${row.utterance}`, row);
const speechOcean = manifest.filter(clip => clip.corpus === 'speechocean762');

let done = 0;
for (let n = 0; n < manifest.length; n++) {
  if (n % shards !== shard) continue;
  const clip = manifest[n], record = index.get(clip.id);
  if (!record || record.error) { problems.missing++; continue; }
  if (record.skipped) {
    // Too short for the model: still an attempt, and it can only end without a decision.
    if (clip.corpus !== 'speechocean762') for (const target of targets) {
      const role = clip.corpus === 'controls' ? 'control' : clip.word === target.word ? 'correct' : clip.word === target.substitution ? 'substitution' : WORDS[clip.word] ? null : 'unrelated';
      if (!role) continue;
      bump(`${clip.corpus}/${clip.part}/${role}`); problems.skipped++;
      await write({ clip: clip.id, corpus: clip.corpus, part: clip.part, speaker: `${clip.corpus === 'controls' ? 'ctl' : 'sc'}:${clip.speaker ?? clip.id}`, role, target: target.key, word: clip.word ?? clip.kind, contrast: target.position.contrast, expected: target.position.expected, alternative: target.position.alternative, le: null, la: null, lo: null, free: null, phones: target.hypotheses.phones, frames: 0, signal: signalProblem(record.signal) ?? 'too-short' });
    }
    continue;
  }
  const posterior = readPosterior(arm, clip.id);
  if (!posterior) { problems.missing++; continue; }
  if (clip.corpus === 'speechocean762') {
    const row = ratings.get(clip.id), reference = flatten(row.words.map(word => ({ text: word.text, phones: word.phones })));
    for (const position of positions(reference)) {
      const hypotheses = build(arm, names, special, reference, position.at, position.alternative);
      if (!hypotheses.judgeable) { problems.notJudgeable++; bump(`not judgeable: ${hypotheses.why}`); continue; }
      const entry = reference[position.at], word = row.words[entry.word];
      const accuracy = word['phones-accuracy'][entry.index];
      const annotated = (word.mispronunciations ?? []).find(item => item.index === entry.index)?.['pronounced-phone'] ?? null;
      await attempt(clip, record, posterior, hypotheses, {
        role: ratingRole(accuracy, annotated, position.alternative), target: `${row.utterance}[${position.at}] ${position.expected}>${position.alternative}`, word: entry.text,
        contrast: position.contrast, expected: position.expected, alternative: position.alternative, accuracy, annotated,
        wordAccepted: word['phones-accuracy'].every(value => value >= 2), sentenceAccepted: row.words.every(w => w['phones-accuracy'].every(value => value >= 2))
      });
    }
    // The same recording against the reference of another sentence: must end without a decision.
    const at = speechOcean.indexOf(clip);
    for (let step = 1; step <= 40; step++) {
      const otherClip = speechOcean[(at + 7 * step) % speechOcean.length], other = ratings.get(otherClip.id);
      if (other.text === row.text || Math.abs(other.words.length - row.words.length) > 2) continue;
      const otherReference = flatten(other.words.map(word => ({ text: word.text, phones: word.phones })));
      const position = positions(otherReference)[0];
      if (!position) continue;
      const hypotheses = build(arm, names, special, otherReference, position.at, position.alternative);
      if (!hypotheses.judgeable) continue;
      await attempt(clip, record, posterior, hypotheses, { role: 'wrong-sentence', target: `${other.utterance}[${position.at}] ${position.expected}>${position.alternative}`, word: otherReference[position.at].text, contrast: position.contrast, expected: position.expected, alternative: position.alternative });
      break;
    }
  } else {
    for (const target of targets) {
      const role = clip.corpus === 'controls' ? 'control' : clip.word === target.word ? 'correct' : clip.word === target.substitution ? 'substitution' : WORDS[clip.word] ? null : 'unrelated';
      if (!role) continue;
      await attempt(clip, record, posterior, target.hypotheses, { role, target: target.key, word: clip.word ?? clip.kind, contrast: target.position.contrast, expected: target.position.expected, alternative: target.position.alternative });
    }
  }
  if (++done % 2000 === 0) console.log(`${arm} ${stage} ${shard}/${shards}: ${done} clips`);
}
out.end();
await once(out, 'finish');
if (existsSync(outFile)) { mkdirSync(resolve(dirname(outFile), 'earlier-attempts'), { recursive: true }); renameSync(outFile, resolve(dirname(outFile), 'earlier-attempts', `${Date.now()}-${arm}-${stage}-${shard}of${shards}.jsonl`)); }
renameSync(outFile + '.tmp', outFile);
const summary = { arm, stage, shard: `${shard}/${shards}`, clips: done, targets: targets.map(target => ({ target: target.key, contrast: target.position.contrast, substitutionWord: target.substitution, otherContextReduced: target.hypotheses.otherContextReduced })), wordTargetsNotJudgeable: notJudgeable, attempts: Object.fromEntries(Object.entries(counts).sort()), problems, scores: { file: `scores/${arm}-${stage}-${shard}of${shards}.jsonl`, sha256: sha256File(outFile) } };
jsonPut(resolve(evidence, `scores/${arm}-${stage}-${shard}of${shards}.json`), summary);
console.log(JSON.stringify(summary, null, 1));
