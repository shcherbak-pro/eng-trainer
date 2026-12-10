// Markdown tables from the result files, so that documents quote numbers instead of retyping them.
// Reads results only; decides nothing.
//
//   node report.mjs check      development check part, candidate (frozen) limits
//   node report.mjs heldout    the held-out evaluation
import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { evidence, readJson } from './paths.mjs';

const stage = process.argv[2];
if (!['check', 'heldout'].includes(stage)) throw new Error('Usage: node report.mjs check|heldout');
const file = arm => resolve(evidence, stage === 'heldout' ? `heldout/results-${arm}.json` : `dev/results-${arm}-check.json`);
const arms = ['A', 'B'].filter(arm => existsSync(file(arm)));
const results = Object.fromEntries(arms.map(arm => [arm, readJson(file(arm))]));
const pc = value => (value === null || value === undefined ? 'n/a' : `${(100 * value).toFixed(1)} %`);
const frac = r => (r.attempts ? `${pc(r.rate)} (${r.hits}/${r.attempts})` : 'none');
const mark = result => ({ pass: 'pass', fail: '**fail**', 'not established': 'not established' })[result];
const lines = [];
const out = text => lines.push(text);

out(`## Gates per contrast and arm (${stage === 'heldout' ? 'held-out set, one run' : 'development check part'})`);
out('');
out('| Contrast | Arm | A1 flagged among correct | A2 accented | A3 substitutions flagged | A4 learner errors | A5 no decision: words / learners | A6 unrelated word judged expected; controls | Verdict |');
out('|---|---|---|---|---|---|---|---|---|');
for (const arm of arms) for (const [id, c] of Object.entries(results[arm].contrasts)) {
  const g = c.gates, s = c.summary;
  out(`| ${c.example} | ${arm} | ${frac(s.correct.all)}, upper ${pc(s.correct.all.high)}, ${s.correct.all.speakers} speakers: ${mark(g.A1.result)} | ${frac(s.accented)}: ${mark(g.A2.result)} | ${s.substitution.flagged.attempts ? `${frac(s.substitution.flagged)}, lower ${pc(s.substitution.flagged.low)}, ${s.substitution.flagged.speakers} speakers` : 'no recordings'}: ${mark(g.A3.result)} | ${s.learnerErrorAlternative.attempts ? `${s.learnerErrorAlternative.hits}/${s.learnerErrorAlternative.attempts}` : '0 cases'}: ${mark(g.A4.result)} | ${pc(s.abstention.labelledWords.rate)} / ${pc(s.abstention.learnerSpeech.rate)}: ${mark(g.A5.result)} | ${frac(s.guard.unrelatedWord.expected)}; ${s.guard.controls.expected}/${s.guard.controls.attempts}: ${mark(g.A6.result)} | **${c.verdict}** |`);
}
out('');
out('## By direction');
out('');
out('| Expected > alternative | Arm | Margins (alternative / expected) | Labelled words flagged | Rated correct by all raters, flagged | Accented, flagged | Recordings of the alternative: flagged / accepted as expected | Annotated learner errors flagged | No decision: words / learners |');
out('|---|---|---|---|---|---|---|---|---|');
for (const arm of arms) for (const c of Object.values(results[arm].contrasts)) for (const [direction, d] of Object.entries(c.directions)) {
  const s = d.summary, m = d.limits ?? {};
  out(`| ${direction} | ${arm} | ${m.alternativeMargin ?? 'none'} / ${m.expectedMargin ?? 'none'} | ${frac(s.correct.labelledWords)} | ${frac(s.correct.ratedCorrectByAllRaters)} | ${frac(s.accented)} | ${s.substitution.flagged.attempts ? `${frac(s.substitution.flagged)} / ${frac(s.substitution.acceptedAsExpected)}` : 'no recordings'} | ${s.learnerErrorAlternative.hits}/${s.learnerErrorAlternative.attempts} | ${pc(s.abstention.labelledWords.rate)} / ${pc(s.abstention.learnerSpeech.rate)} |`);
}
out('');
out('## Why there was no decision');
out('');
out('Counts of attempts that ended without a decision, by the step of the decision rule that stopped them.');
out('');
out('| Expected > alternative | Arm | Group | Attempts | Without a decision | too close | another sound | not this reference | signal |');
out('|---|---|---|---|---|---|---|---|---|');
for (const arm of arms) for (const c of Object.values(results[arm].contrasts)) for (const [direction, d] of Object.entries(c.directions)) {
  const s = d.summary;
  const row = (group, attempts, reasons) => {
    if (!attempts) return;
    const count = key => Object.entries(reasons ?? {}).filter(([reason]) => (key === 'signal' ? reason.startsWith('signal') : reason === key)).reduce((sum, [, n]) => sum + n, 0);
    const total = Object.values(reasons ?? {}).reduce((sum, n) => sum + n, 0);
    out(`| ${direction} | ${arm} | ${group} | ${attempts} | ${pc(total / attempts)} (${total}) | ${count('too close')} | ${count('another sound')} | ${count('not this reference')} | ${count('signal')} |`);
  };
  row('labelled words', s.abstention.labelledWords.attempts, s.abstention.labelledWordsReasons);
  row('learner speech', s.abstention.learnerSpeech.attempts, s.abstention.learnerSpeechReasons);
  row('recordings of the alternative word', s.substitution.flagged.attempts, s.substitution.noDecisionReasons);
}
out('');
out('## Whole attempts, breadth, guards');
out('');
out('| Arm | A7 any flag in a fully accepted recording with several judged positions | of which labelled words | of which fully accepted sentences | A8 contrasts with verdict GO | Controls judged expected or alternative | Recordings refused by the signal guard | Attempts | Recordings |');
out('|---|---|---|---|---|---|---|---|---|');
for (const arm of arms) {
  const r = results[arm], controls = Object.values(r.controls);
  const sum = key => controls.reduce((total, c) => total + c[key], 0);
  out(`| ${arm} | ${frac(r.A7.all)}, upper ${pc(r.A7.all.high)}: ${mark(r.A7.result)} | ${frac(r.A7.labelledWords)} | ${frac(r.A7.fullyAcceptedSentences)} | ${r.A8.contrastsPassingA1toA6.length} of ${r.A8.needed} needed: ${mark(r.A8.result)} | ${sum('expected')} + ${sum('alternative')} of ${sum('attempts')} | ${Object.entries(r.signalGuardRefusals).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'} | ${r.attempts} | ${r.recordings} |`);
}
if (stage === 'check') {
  out('');
  out('## Development stop rule');
  out('');
  out('| Contrast | Arm | Limits | Recall | False positives | Adequately supported | Level reached |');
  out('|---|---|---|---|---|---|---|');
  for (const arm of arms) {
    const loose = readJson(resolve(evidence, `dev/results-${arm}-check-stop-rule.json`));
    for (const [name, r] of [['fitted for 1 % (frozen)', results[arm]], ['fitted for 5 % (stop rule only)', loose]]) for (const [id, rule] of Object.entries(r.stopRule)) {
      out(`| ${r.contrasts[id].example} | ${arm} | ${name} | ${pc(rule.recall)} | ${pc(rule.falsePositives)} | ${rule.adequatelySupported ? 'yes' : 'no'} | ${rule.achieved ? 'yes' : 'no'} |`);
    }
  }
}
const target = resolve(evidence, stage === 'heldout' ? 'heldout/summary.md' : 'dev/summary-check.md');
writeFileSync(target, lines.join('\n') + '\n');
console.log(lines.join('\n'));
