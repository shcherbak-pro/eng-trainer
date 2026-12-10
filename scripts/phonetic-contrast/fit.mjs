// Fit the limits of the decision rule on the fit part of the development data.
//
//   node fit.mjs <A|B>               the limits that are frozen (false-positive target 1 %)
//   node fit.mjs <A|B> --stop-rule   the same rule with a 5 % target: used only to answer the
//                                    development stop rule, never frozen and never used on held-out data
import { resolve } from 'node:path';
import { evidence, jsonPut, isFrozen } from './paths.mjs';
import { readAttempts } from './lib/attempts.mjs';
import { fitLimits, DEFAULT_TARGETS } from './lib/fitting.mjs';

const [arm, flag] = process.argv.slice(2);
if (!['A', 'B'].includes(arm) || (flag && flag !== '--stop-rule')) throw new Error('Usage: node fit.mjs <A|B> [--stop-rule]');
if (isFrozen()) throw new Error('The protocol is frozen. Limits are no longer fitted.');
const stopRule = flag === '--stop-rule';
const targets = stopRule ? { ...DEFAULT_TARGETS, falsePositiveTarget: 0.05 } : DEFAULT_TARGETS;
const { rows, files } = readAttempts(arm, 'dev');
const limits = fitLimits(rows, targets);
const file = resolve(evidence, `dev/limits-${arm}${stopRule ? '-stop-rule' : ''}.json`);
jsonPut(file, { arm, purpose: stopRule ? 'development stop rule only' : 'candidate for the frozen protocol', fittedOn: 'fit part of the development data', scoreFiles: files, ...limits });
console.log(JSON.stringify({ fitMin: limits.fitMin, margins: limits.margins }, null, 1));
