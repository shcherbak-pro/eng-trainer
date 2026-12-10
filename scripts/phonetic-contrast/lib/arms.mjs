// The two acoustic model arms. Each turns samples into a matrix of label log-probabilities.
// Inference sees the audio only: no word, no reference, no contrast reaches this file.
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { here } from '../paths.mjs';
import { lock, modelDir, verified, labels, ARM_FACTS } from './labels.mjs';
import { fbank, FILTERS } from './fbank.mjs';
import { logSoftmaxRows } from './ctc.mjs';

const require = createRequire(resolve(here, 'package.json'));
export { lock, modelDir, labels, ARM_FACTS };

/** Zero mean and unit variance over the whole utterance: the input contract of arm A. */
export function normalize(samples) {
  let sum = 0, squares = 0;
  for (const value of samples) { sum += value; squares += value * value; }
  const mean = sum / samples.length, variance = Math.max(0, squares / samples.length - mean * mean);
  return Float32Array.from(samples, value => (value - mean) / Math.sqrt(variance + 1e-7));
}

export async function createArm(arm, { threads = 4 } = {}) {
  const ort = require('onnxruntime-node');
  const names = labels(arm), width = names.length;
  const model = verified(arm, lock[arm].files[0].name);
  const session = await ort.InferenceSession.create(model, { executionProviders: ['cpu'], intraOpNumThreads: threads, interOpNumThreads: 1, graphOptimizationLevel: 'all' });
  async function posterior(samples) {
    let feeds;
    if (arm === 'A') feeds = { input_values: new ort.Tensor('float32', normalize(samples), [1, samples.length]) };
    else {
      const features = fbank(samples);
      feeds = { x: new ort.Tensor('float32', features.data, [1, features.frames, FILTERS]), x_lens: new ort.Tensor('int64', BigInt64Array.from([BigInt(features.frames)]), [1]) };
    }
    const output = await session.run(feeds);
    const matrix = arm === 'A' ? output.logits : output[session.outputNames[0]];
    const frames = matrix.dims[1];
    if (matrix.dims[2] !== width) throw new Error(`Arm ${arm}: ${matrix.dims[2]} outputs, ${width} labels.`);
    // Arm A gives raw scores. Arm B gives log-probabilities already; normalising them again changes nothing.
    const logp = logSoftmaxRows(matrix.data, frames, width);
    for (const tensor of Object.values(feeds)) tensor.dispose();
    for (const tensor of Object.values(output)) tensor.dispose();
    return { frames, width, logp };
  }
  return { arm, labels: names, width, blank: ARM_FACTS[arm].blank, inputNames: session.inputNames, outputNames: session.outputNames, posterior, release: () => session.release(), runtime: ort.env.versions };
}
