// Download ledger: what was retrieved for this milestone, measured as bytes on disk, against the
// owner's cumulative budget of 5 GB. Files copied from the ENG-V3-03C-01 worktree are listed as reuse.
//
//   node ledger.mjs
import { existsSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { local, evidence, jsonPut, readJson } from './paths.mjs';
import { lock } from './lib/labels.mjs';

const BUDGET = 5_000_000_000;
function size(path) {
  if (!existsSync(path)) return { files: 0, bytes: 0 };
  const stat = statSync(path);
  if (stat.isFile()) return { files: 1, bytes: stat.size };
  return readdirSync(path).map(name => size(resolve(path, name))).reduce((sum, item) => ({ files: sum.files + item.files, bytes: sum.bytes + item.bytes }), { files: 0, bytes: 0 });
}
const armB = resolve(local, 'models', lock.B.id), armA = resolve(local, 'models', lock.A.id);
const speechOcean = resolve(local, 'data/speechocean762');
const audio = part => { const file = resolve(evidence, `data/speechocean762-${part}-audio.json`); return existsSync(file) ? readJson(file) : null; };
const parts = ['train', 'dev-test', 'heldout'].map(part => [part, audio(part)]).filter(([, record]) => record);
const speechOceanAudio = parts.reduce((sum, [, record]) => sum + record.bytes, 0);
const downloads = [
  { what: 'Speech Commands v0.02 archive (one file; selective retrieval is not offered by the publisher)', ...size(resolve(local, 'downloads/speech-commands')) },
  { what: `speechocean762 audio, file by file: ${parts.map(([part, record]) => `${part} ${record.files}`).join(', ')}`, files: parts.reduce((sum, [, record]) => sum + record.files, 0), bytes: speechOceanAudio },
  { what: 'speechocean762 metadata, annotations, lexicon, README', files: size(speechOcean).files - parts.reduce((sum, [, record]) => sum + record.files, 0), bytes: size(speechOcean).bytes - speechOceanAudio },
  { what: 'Arm B model, tokens, publisher sample and results, licences, frontend reference sources', ...size(armB) },
  { what: 'Python wheels for the reference filterbank (torch CPU, numpy and their dependencies)', ...size(resolve(local, 'pyref-wheels')) },
  { what: 'Metadata lookups (model card, repository trees, commit records, dataset pages): not kept in the worktree', files: null, bytes: 1_000_000, estimate: true }
];
const reused = [
  { what: 'Arm A model and vocabulary, copied from the ENG-V3-03C-01 worktree', ...size(armA) },
  { what: 'npm packages (onnxruntime-node), installed offline from a copy of the ENG-V3-03C-01 npm cache', ...size(resolve(local, 'npm-cache')) }
];
const total = downloads.reduce((sum, item) => sum + item.bytes, 0);
const result = { budgetBytes: BUDGET, downloadedBytes: total, remainingBytes: BUDGET - total, withinBudget: total <= BUDGET, downloads, reusedWithoutDownload: reused, extractedOnDisk: { speechCommands: size(resolve(local, 'data/speech-commands')), posteriorCache: size(resolve(local, 'cache')) } };
jsonPut(resolve(evidence, 'sources/download-ledger.json'), result);
console.log(JSON.stringify(result, null, 1));
