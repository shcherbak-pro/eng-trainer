// Freeze the protocol. After this file has run, limits are no longer fitted, the frozen code is
// the only code that may open held-out material, and the held-out evaluation is run once per arm.
//
//   node freeze.mjs --arms A,B
//
// An arm is frozen for the held-out evaluation only if, on the development check part, at least one
// adequately supported contrast reached the level of the stop rule with it. If no arm did, nothing
// is frozen and the held-out set stays closed.
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { here, evidence, freezeFile, readJson, jsonNew, sha256File } from './paths.mjs';
import { lock } from './lib/labels.mjs';
import { SIGNAL_LIMITS } from './lib/wav.mjs';
import { CRITERIA, STOP_RULE } from './lib/gates.mjs';
import { DEFAULT_TARGETS } from './lib/fitting.mjs';
import { CONTRASTS, WORDS, WEAK_FORM_WORDS } from './references.mjs';
import { lists } from './data/speech-commands.mjs';
import { partition, REVISION } from './data/speechocean.mjs';

const option = process.argv.indexOf('--arms');
const arms = option > 0 ? process.argv[option + 1].split(',') : [];
if (!arms.length || arms.some(arm => !['A', 'B'].includes(arm))) throw new Error('Usage: node freeze.mjs --arms A,B');
if (existsSync(freezeFile)) throw new Error('The protocol is already frozen.');

const DECISION = ['lib/ctc.mjs', 'lib/hypotheses.mjs', 'lib/phones.mjs', 'lib/decide.mjs', 'lib/fitting.mjs', 'lib/gates.mjs', 'lib/stats.mjs', 'lib/attempts.mjs', 'lib/wav.mjs', 'lib/fbank.mjs',
  'lib/arms.mjs', 'lib/labels.mjs', 'lib/cache.mjs', 'references.mjs', 'manifests.mjs', 'infer.mjs', 'score.mjs', 'evaluate.mjs', 'model-lock.json', 'package-lock.json', 'data/speechocean-inspected-speakers.json'];
const PLUMBING = ['paths.mjs', 'data/speech-commands.mjs', 'data/speechocean.mjs', 'run-shards.ps1'];
const tests = readdirSync(here).concat(readdirSync(resolve(here, 'lib')).map(name => `lib/${name}`)).filter(name => name.endsWith('.test.mjs')).sort();

const development = {}, limits = {}, evidenceFiles = ['manifests/dev-clips.json', 'audit/contrast-evidence.json'];
for (const arm of arms) {
  const files = [`dev/limits-${arm}.json`, `dev/results-${arm}-check.json`, `dev/limits-${arm}-stop-rule.json`, `dev/results-${arm}-check-stop-rule.json`];
  for (const file of files) if (!existsSync(resolve(evidence, file))) throw new Error(`Missing development evidence: ${file}`);
  const candidate = readJson(resolve(evidence, files[1])), atStopRuleLimits = readJson(resolve(evidence, files[3]));
  const achieved = Object.entries(atStopRuleLimits.stopRule).filter(([, rule]) => rule.achieved).map(([contrast]) => contrast);
  if (!achieved.length) throw new Error(`Arm ${arm}: no adequately supported contrast reached ${STOP_RULE.minRecall * 100} % recall at ${STOP_RULE.maxFalsePositives * 100} % false positives on the check part. The stop rule applies: this arm is not frozen and not evaluated on held-out data.`);
  const fitted = readJson(resolve(evidence, files[0]));
  limits[arm] = { pairMin: fitted.pairMin, fitMin: fitted.fitMin, margins: fitted.margins, targets: fitted.targets };
  development[arm] = { stopRule: { withStopRuleLimits: atStopRuleLimits.stopRule, withFrozenLimits: candidate.stopRule, achievedBy: achieved }, checkPartVerdictsWithFrozenLimits: candidate.verdicts };
  evidenceFiles.push(...files);
}

const { testing, words } = lists(), parts = partition();
const frozen = {
  protocol: 'ENG-V3-03C-02', frozenAt: new Date().toISOString(),
  statement: 'Everything below was fixed on development data only. No held-out audio, rating or outcome had been read when this file was written. The held-out evaluation is run once per arm with exactly these limits and this code.',
  arms: Object.fromEntries(arms.map(arm => [arm, lock[arm]])),
  contrasts: CONTRASTS, words: WORDS, weakFormWords: [...WEAK_FORM_WORDS].sort(), signalLimits: SIGNAL_LIMITS,
  limits, fittingTargets: DEFAULT_TARGETS, criteria: CRITERIA, stopRule: STOP_RULE, development,
  heldout: {
    speechCommands: { list: 'testing_list.txt of Speech Commands v0.02', recordingsOnTheList: testing.length, contrastWords: Object.fromEntries(Object.keys(WORDS).map(word => [word, words[word].testing])), unrelatedWordRecordingsPerOtherWord: 40 },
    speechocean762: { revision: REVISION, part: 'official test split, the speakers not inspected in ENG-V3-03C-01', utterances: parts.heldout.length, speakers: [...new Set(parts.heldout.map(row => row.speaker))].sort() },
    controls: 'the same generators as in development with the held-out seed; recorded background sounds from the second half of each file'
  },
  rules: [
    'Outcomes: "expected" (evidence consistent with the expected sound), "alternative" (evidence favours the named alternative), "none" (insufficient evidence). No numerical score is shown to a learner.',
    'An attempt without a decision counts as a miss in recall (A3, A4) and as an abstention (A5).',
    'Intervals: 95 %, the wider of a speaker-resampled percentile bootstrap (2000 resamples, fixed seeds) and the exact binomial interval.',
    'Verdict per contrast and arm: NO-GO if a gate fails on adequate evidence; GO if A1, A3, A4, A5, A6 pass; CONDITIONAL GO if A1, A3, A5, A6 pass and A4 is not established; otherwise INCONCLUSIVE.',
    'Speech Commands labels are not expert-verified and its speakers are not known to be native: its "correct" attempts are labelled words, and are reported separately from learner phones rated correct by all raters.',
    'Synthetic speech is not part of any gate.'
  ],
  commands: ['node data/speech-commands.mjs heldout', 'node data/speechocean.mjs heldout', 'node manifests.mjs heldout', 'node infer.mjs <arm> heldout', 'node score.mjs <arm> heldout', 'node evaluate.mjs <arm> heldout'],
  code: [...DECISION.map(path => ({ path, kind: 'decision' })), ...PLUMBING.map(path => ({ path, kind: 'plumbing' })), ...tests.map(path => ({ path, kind: 'decision' }))].map(entry => ({ ...entry, sha256: sha256File(resolve(here, entry.path)) })),
  developmentEvidence: evidenceFiles.map(path => ({ path, sha256: sha256File(resolve(evidence, path)) }))
};
jsonNew(freezeFile, frozen);
console.log(`Frozen: arms ${arms.join(', ')}; ${frozen.code.length} code files; held-out: ${testing.length} Speech Commands names on the testing list, ${parts.heldout.length} speechocean762 utterances.`);
