// Apply the decision rule to scored attempts and report every acceptance criterion.
//
//   node evaluate.mjs <A|B> fit                 the part the limits were fitted on (for reference only)
//   node evaluate.mjs <A|B> check               development check part, with the candidate limits
//   node evaluate.mjs <A|B> check --stop-rule   development check part, with the 5 % limits: answers the stop rule
//   node evaluate.mjs <A|B> heldout             the held-out set, with the frozen limits. Once.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { evidence, readJson, jsonPut, jsonNew, freezeFile, requireFrozen, sha256 } from './paths.mjs';
import { readAttempts } from './lib/attempts.mjs';
import { limitsFor } from './lib/fitting.mjs';
import { decide } from './lib/decide.mjs';
import { summarize, gates, verdict, stopRule, CRITERIA } from './lib/gates.mjs';
import { rate } from './lib/stats.mjs';
import { CONTRASTS } from './references.mjs';

const [arm, part, flag] = process.argv.slice(2);
if (!['A', 'B'].includes(arm) || !['fit', 'check', 'heldout'].includes(part) || (flag && (flag !== '--stop-rule' || part !== 'check'))) throw new Error('Usage: node evaluate.mjs <A|B> <fit|check|heldout> [--stop-rule]');
const heldout = part === 'heldout', forStopRule = flag === '--stop-rule';
let limits, limitsSource;
if (heldout) {
  requireFrozen('held-out evaluation');
  limits = readJson(freezeFile).limits[arm]; limitsSource = 'freeze/FROZEN.json';
  if (!limits) throw new Error(`Arm ${arm} is not part of the frozen protocol.`);
} else {
  limitsSource = `dev/limits-${arm}${forStopRule ? '-stop-rule' : ''}.json`;
  limits = readJson(resolve(evidence, limitsSource));
}
const outFile = resolve(evidence, heldout ? `heldout/results-${arm}.json` : `dev/results-${arm}-${part}${forStopRule ? '-stop-rule' : ''}.json`);
if (heldout && existsSync(outFile)) throw new Error('The held-out evaluation of this arm has already been run. It is run once.');

const { rows: all, files } = readAttempts(arm, heldout ? 'heldout' : 'dev');
const rows = all.filter(row => row.part === part);
for (const row of rows) Object.assign(row, decide(row.m, row.signal, limitsFor(limits, row)));
const seed = `eng-v3-03c-02/${arm}/${part}`;

const contrasts = {};
for (const contrast of CONTRASTS) {
  const own = rows.filter(row => row.contrast === contrast.id);
  const summary = summarize(own, `${seed}/${contrast.id}`), g = gates(summary);
  const directions = {};
  for (const direction of [...new Set(own.map(row => row.direction))].sort()) {
    const s = summarize(own.filter(row => row.direction === direction), `${seed}/${direction}`);
    directions[direction] = { limits: limits.margins[direction] ?? null, summary: s, gates: gates(s), ...(contrast.evidence === 'S' ? { stopRule: stopRule(s) } : {}) };
  }
  contrasts[contrast.id] = { example: contrast.example, evidence: contrast.evidence, verdict: verdict(g), gates: g, ...(contrast.evidence === 'S' ? { stopRule: stopRule(summary) } : {}), summary, directions };
}

// A7: recordings in which more than one position is judged and all of it is accepted speech, with any flag at all.
const byClip = new Map();
for (const row of rows) {
  const whole = row.material === 'word' ? row.role === 'correct' : row.role !== 'wrong-sentence' && row.sentenceAccepted === true;
  if (!whole) continue;
  const entry = byClip.get(row.clip) ?? { speaker: row.speaker, material: row.material, judged: 0, flagged: 0 };
  entry.judged++; if (row.outcome === 'alternative') entry.flagged++;
  byClip.set(row.clip, entry);
}
const several = [...byClip.values()].filter(entry => entry.judged > 1);
const wholeRate = (list, name) => rate(list.map(entry => ({ speaker: entry.speaker, hit: entry.flagged > 0 })), `${seed}/a7/${name}`);
const a7all = wholeRate(several, 'all');
const A7 = {
  result: a7all.attempts >= CRITERIA.A7.attempts && a7all.speakers >= CRITERIA.A7.speakers ? (a7all.rate <= CRITERIA.A7.max ? 'pass' : 'fail') : 'not established',
  all: a7all, labelledWords: wholeRate(several.filter(entry => entry.material === 'word'), 'word'), fullyAcceptedSentences: wholeRate(several.filter(entry => entry.material === 'sentence'), 'sentence')
};
const passing = Object.entries(contrasts).filter(([, c]) => c.verdict === 'GO').map(([id]) => id);
const A8 = { result: passing.length >= CRITERIA.A8.contrasts ? 'pass' : 'fail', contrastsPassingA1toA6: passing, needed: CRITERIA.A8.contrasts };

// Controls, by kind: none may end as "expected".
const controls = {};
for (const row of rows.filter(r => r.role === 'control')) {
  const entry = controls[row.word] ?? (controls[row.word] = { attempts: 0, expected: 0, alternative: 0, refusedBySignalGuard: 0 });
  entry.attempts++; if (row.outcome === 'expected') entry.expected++; if (row.outcome === 'alternative') entry.alternative++; if (row.signal) entry.refusedBySignalGuard++;
}
const signalRefusals = rows.filter(row => row.signal && row.role !== 'control').reduce((m, row) => { const k = `${row.corpus}: ${row.signal}`; m[k] = (m[k] ?? new Set()).add(row.clip); return m; }, {});

// Failure cases, for a listening audit: correct attempts that were flagged, and substitutions that were accepted.
const cases = rows.filter(row => (row.role === 'correct' && row.outcome === 'alternative') || (row.role === 'substitution' && row.outcome === 'expected') || (['control', 'unrelated', 'wrong-sentence'].includes(row.role) && row.outcome !== 'none'))
  .map(row => ({ clip: row.clip, role: row.role, word: row.word, target: row.target, outcome: row.outcome, contrast: Math.round(row.m.contrast * 100) / 100, pair: Math.round(row.m.pair * 100) / 100, fit: Math.round(row.m.fit * 100) / 100 }));

const result = {
  arm, part, limits: { source: limitsSource, sha256: sha256(JSON.stringify(limits)), purpose: forStopRule ? 'development stop rule only' : heldout ? 'frozen' : 'candidate' },
  scoreFiles: files, attempts: rows.length, recordings: new Set(rows.map(row => row.clip)).size, criteria: CRITERIA,
  verdicts: Object.fromEntries(Object.entries(contrasts).map(([id, c]) => [id, c.verdict])),
  ...(part === 'check' ? { stopRule: Object.fromEntries(Object.entries(contrasts).filter(([, c]) => c.stopRule).map(([id, c]) => [id, c.stopRule])) } : {}),
  A7, A8, contrasts, controls,
  signalGuardRefusals: Object.fromEntries(Object.entries(signalRefusals).map(([k, set]) => [k, set.size])),
  failureCases: { count: cases.length, list: cases }
};
(heldout ? jsonNew : jsonPut)(outFile, result);

const pc = value => (value === null || value === undefined ? '   n/a' : (100 * value).toFixed(1).padStart(5) + '%');
console.log(`Arm ${arm}, ${part}${forStopRule ? ' (stop-rule limits)' : ''}: ${rows.length} attempts, ${result.recordings} recordings`);
for (const [id, c] of Object.entries(contrasts)) {
  const g = c.gates;
  console.log(`${id.padEnd(6)} ${c.verdict.padEnd(15)} A1 ${pc(g.A1.rate)} (upper ${pc(g.A1.upper)}, n=${g.A1.attempts}) ${g.A1.result} | A2 ${pc(g.A2.rate)} n=${g.A2.attempts} ${g.A2.result} | A3 ${pc(g.A3.rate)} (lower ${pc(g.A3.lower)}, n=${g.A3.attempts}) ${g.A3.result} | A4 ${pc(g.A4.rate)} n=${g.A4.cases} ${g.A4.result} | A5 words ${pc(g.A5.labelledWords)} learners ${pc(g.A5.learnerSpeech)} ${g.A5.result} | A6 controls ${g.A6.controlsJudgedExpected}/${g.A6.controlAttempts} unrelated ${pc(g.A6.unrelatedJudgedExpected)} ${g.A6.result}`);
  for (const [direction, d] of Object.entries(c.directions)) {
    const s = d.summary;
    console.log(`   ${direction.padEnd(6)} margins alt ${d.limits?.alternativeMargin ?? '-'} exp ${d.limits?.expectedMargin ?? '-'} | flagged: words ${pc(s.correct.labelledWords.rate)} n=${s.correct.labelledWords.attempts}, rated-2 ${pc(s.correct.ratedCorrectByAllRaters.rate)} n=${s.correct.ratedCorrectByAllRaters.attempts}, accented ${pc(s.accented.rate)} n=${s.accented.attempts} | substitutions flagged ${pc(s.substitution.flagged.rate)} accepted ${pc(s.substitution.acceptedAsExpected.rate)} n=${s.substitution.flagged.attempts} | learner errors flagged ${s.learnerErrorAlternative.hits}/${s.learnerErrorAlternative.attempts} | no decision: words ${pc(s.abstention.labelledWords.rate)} learners ${pc(s.abstention.learnerSpeech.rate)}`);
  }
}
console.log(`A7 ${pc(A7.all.rate)} n=${A7.all.attempts} ${A7.result} (words ${pc(A7.labelledWords.rate)}, accepted sentences ${pc(A7.fullyAcceptedSentences.rate)} n=${A7.fullyAcceptedSentences.attempts}) | A8 ${A8.result}: ${passing.length} of ${CRITERIA.A8.contrasts} needed`);
if (result.stopRule) console.log('Stop rule:', JSON.stringify(result.stopRule));
console.log('Controls judged expected:', Object.values(controls).reduce((sum, c) => sum + c.expected, 0), 'alternative:', Object.values(controls).reduce((sum, c) => sum + c.alternative, 0), 'of', Object.values(controls).reduce((sum, c) => sum + c.attempts, 0));
