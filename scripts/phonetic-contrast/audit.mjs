// What human evidence the approved public data holds for each candidate contrast.
// Development material and published lists only: no held-out audio, rating or outcome is read,
// and no model output either. The contrasts were chosen from this table (see the architecture document).
//
//   node audit.mjs
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { evidence, jsonPut, readJson } from './paths.mjs';
import { annotations, dir as speechOceanDir } from './data/speechocean.mjs';
import { lists, describe } from './data/speech-commands.mjs';
import { CONTRASTS, WORDS, flatten, positions } from './references.mjs';

const base = phone => phone.replace(/[0-2]$/, '');

// ---- speechocean762, development parts (training split and the 64 speakers inspected in 03C-01)
const rows = [...annotations('train'), ...annotations('dev-test')];
const candidates = [
  ['IH', 'IY'], ['TH', 'S'], ['AE', 'EH'], ['R', 'L'], ['TH', 'T'], ['V', 'W'], ['EH', 'ER'], ['DH', 'D'], ['DH', 'Z'],
  ['D', 'T', 'final'], ['Z', 'S', 'final'], ['G', 'K', 'final'], ['B', 'P', 'final'], ['V', 'F', 'final']
];
const lexicon = new Map();
for (const line of readFileSync(resolve(speechOceanDir, 'resource/lexicon.txt'), 'utf8').trim().split(/\r?\n/)) {
  const [word, ...phones] = line.trim().split(/\s+/);
  const key = phones.map(base).join(' ');
  if (!lexicon.has(key)) lexicon.set(key, new Set());
  lexicon.get(key).add(word);
}
const speechOcean = [];
for (const [x, y, where] of candidates) for (const [expected, alternative] of [[x, y], [y, x]]) {
  const c = { rated2: 0, speakers2: new Set(), rated1: 0, ratedLow: 0, annotatedAsAlternative: 0, speakersAnnotated: new Set(), annotatedAsOther: 0, minimalPairWordsRated2: 0, pairs: new Map() };
  for (const row of rows) for (const word of row.words) word.phones.forEach((phone, index) => {
    if (base(phone) !== expected || (where === 'final' && index !== word.phones.length - 1)) return;
    const accuracy = word['phones-accuracy'][index];
    if (accuracy >= 2) { c.rated2++; c.speakers2.add(row.speaker); } else if (accuracy >= 1) c.rated1++; else if (accuracy <= 0.5) c.ratedLow++;
    const annotated = (word.mispronunciations ?? []).find(item => item.index === index);
    if (annotated) { if (annotated['pronounced-phone'] === alternative) { c.annotatedAsAlternative++; c.speakersAnnotated.add(row.speaker); } else c.annotatedAsOther++; }
    // A real word that is this word with the alternative phone: a minimal pair inside the corpus.
    const swapped = word.phones.map(base); swapped[index] = alternative;
    const partner = lexicon.get(swapped.join(' '));
    if (partner && word['phones-accuracy'].every(value => value >= 2)) { c.minimalPairWordsRated2++; const key = `${word.text}~${[...partner][0]}`; c.pairs.set(key, (c.pairs.get(key) ?? 0) + 1); }
  });
  speechOcean.push({
    expected, alternative, position: where ?? 'any', phonesRated2: c.rated2, speakersRated2: c.speakers2.size, phonesRated1to1_9: c.rated1, phonesRatedUpTo0_5: c.ratedLow,
    annotatedAsTheAlternative: c.annotatedAsAlternative, speakersWithSuchAnnotation: c.speakersAnnotated.size, annotatedAsAnotherSound: c.annotatedAsOther,
    fullyAcceptedWordsThatHaveAMinimalPartner: c.minimalPairWordsRated2, mostFrequentPairs: [...c.pairs].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([pair, count]) => `${pair}: ${count}`)
  });
}
// Positions that the frozen rules would judge, by contrast and rating (development parts).
const judged = {};
for (const row of rows) {
  const reference = flatten(row.words.map(word => ({ text: word.text, phones: word.phones })));
  for (const position of positions(reference)) {
    const entry = reference[position.at], word = row.words[entry.word], accuracy = word['phones-accuracy'][entry.index];
    const annotated = (word.mispronunciations ?? []).find(item => item.index === entry.index)?.['pronounced-phone'];
    const key = `${position.expected}>${position.alternative}`, c = judged[key] ?? (judged[key] = { contrast: position.contrast, rated2: 0, rated1to1_9: 0, ratedUpTo0_5AnnotatedAsTheAlternative: 0, ratedUpTo0_5Other: 0, speakers: new Set() });
    c.speakers.add(row.speaker);
    if (accuracy >= 2) c.rated2++; else if (accuracy >= 1) c.rated1to1_9++; else if (accuracy <= 0.5) { if (annotated === position.alternative) c.ratedUpTo0_5AnnotatedAsTheAlternative++; else c.ratedUpTo0_5Other++; }
  }
}
for (const c of Object.values(judged)) c.speakers = c.speakers.size;

// ---- Speech Commands v0.02: which of its 35 words form minimal pairs, and how many recordings each part holds
const PRONUNCIATIONS = {
  backward: 'B AE K W ER D', bed: 'B EH D', bird: 'B ER D', cat: 'K AE T', dog: 'D AO G', down: 'D AW N', eight: 'EY T', five: 'F AY V', follow: 'F AA L OW',
  forward: 'F AO R W ER D', four: 'F AO R', go: 'G OW', happy: 'HH AE P IY', house: 'HH AW S', learn: 'L ER N', left: 'L EH F T', marvin: 'M AA R V IH N',
  nine: 'N AY N', no: 'N OW', off: 'AO F', on: 'AA N', one: 'W AH N', right: 'R AY T', seven: 'S EH V AH N', sheila: 'SH IY L AH', six: 'S IH K S', stop: 'S T AA P',
  three: 'TH R IY', tree: 'T R IY', two: 'T UW', up: 'AH P', visual: 'V IH ZH UW AH L', wow: 'W AW', yes: 'Y EH S', zero: 'Z IY R OW'
};
const { words } = lists();
const developmentFiles = readJson(resolve(evidence, 'data/speech-commands-dev-files.json')).list.filter(file => file.word);
if (Object.keys(words).sort().join() !== Object.keys(PRONUNCIATIONS).sort().join()) throw new Error('The word list of Speech Commands is not the expected one.');
for (const [word, phones] of Object.entries(WORDS)) if (phones.map(base).join(' ') !== PRONUNCIATIONS[word]) throw new Error(`references.mjs and audit.mjs disagree on "${word}".`);
const minimalPairs = [];
const all = Object.entries(PRONUNCIATIONS).map(([word, text]) => [word, text.split(' ')]);
for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
  const [a, x] = all[i], [b, y] = all[j];
  if (x.length !== y.length) continue;
  const different = x.map((phone, k) => (phone === y[k] ? null : `${phone}/${y[k]}`)).filter(Boolean);
  if (different.length === 1) minimalPairs.push({ words: `${a} / ${b}`, phones: different[0] });
}
const speechCommands = {};
for (const [word, counts] of Object.entries(words)) {
  const c = { fit: { recordings: 0, speakers: new Set() }, check: { recordings: 0, speakers: new Set() } };
  for (const file of developmentFiles) if (file.word === word) { const p = file.list === 'validation' ? 'check' : 'fit'; c[p].recordings++; c[p].speakers.add(describe(file.name).speaker); }
  if (c.fit.recordings + c.check.recordings !== counts.development) throw new Error(`Speech Commands "${word}": the extracted development files do not match the lists.`);
  speechCommands[word] = { fit: { recordings: c.fit.recordings, speakers: c.fit.speakers.size }, check: { recordings: c.check.recordings, speakers: c.check.speakers.size }, heldout: { recordings: counts.testing, speakers: counts.testingSpeakers } };
}

const result = {
  note: 'Development parts and published lists only. The held-out numbers for Speech Commands are counts of names on its published testing list.',
  declared: CONTRASTS,
  speechocean762: { utterances: rows.length, speakers: new Set(rows.map(row => row.speaker)).size, byCandidate: speechOcean, positionsJudgedByTheRules: judged },
  speechCommands: { minimalPairsAmongThe35Words: minimalPairs, contrastWords: Object.fromEntries(Object.keys(WORDS).map(word => [word, speechCommands[word]])), allWords: speechCommands }
};
jsonPut(resolve(evidence, 'audit/contrast-evidence.json'), result);
console.log('speechocean762 development parts:', rows.length, 'utterances');
console.table(speechOcean.map(({ mostFrequentPairs, ...rest }) => rest));
console.log('positions judged by the rules:'); console.table(judged);
console.log('Speech Commands minimal pairs:', JSON.stringify(minimalPairs));
console.table(Object.fromEntries(Object.keys(WORDS).map(word => [word, Object.fromEntries(Object.entries(speechCommands[word]).map(([p, v]) => [p, `${v.recordings} / ${v.speakers} spk`]))])));
