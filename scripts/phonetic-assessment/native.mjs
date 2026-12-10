import * as ort from 'onnxruntime-node';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { modelDir, lock, sha256 } from './paths.mjs';
import { prepare, analyze } from './core.mjs';
export async function createEngine(threads = 4) {
  const started = performance.now();
  for (const f of lock.files) {
    const bytes = readFileSync(resolve(modelDir, f.name));
    if (bytes.length !== f.bytes || sha256(bytes) !== f.sha256) throw new Error(`Model integrity failure: ${f.name}`);
  }
  const verifiedMs = performance.now() - started;
  const vocab = JSON.parse(readFileSync(resolve(modelDir, 'vocab.json')));
  const session = await ort.InferenceSession.create(resolve(modelDir, 'model.onnx'), { executionProviders: ['cpu'], intraOpNumThreads: threads, interOpNumThreads: 1, graphOptimizationLevel: 'all' });
  const initialization = { verifiedMs, sessionMs: performance.now() - started - verifiedMs, threads, inputs: session.inputNames, outputs: session.outputNames, runtime: ort.env.versions };
  return {
    initialization, vocab,
    async infer(samples) {
      const preparation = prepare(samples);
      if (preparation.status !== 'prepared') return { preparation };
      const input = new ort.Tensor('float32', preparation.normalized, [1, samples.length]);
      const start = performance.now();
      let output;
      try {
        // ONLY PCM enters the acoustic model. Expected phones/text never enter it.
        output = await session.run({ input_values: input });
        const tensor = output.logits;
        return { preparation: { status:'prepared',quality:preparation.quality }, logits: new Float32Array(tensor.data), dims: tensor.dims, inferenceMs: performance.now() - start };
      } finally {
        input.dispose();
        if (output) for (const tensor of Object.values(output)) tensor.dispose();
        preparation.normalized.fill(0);
      }
    },
    assess(forward, variants) {
      if (!forward.logits) return { quality:forward.preparation.quality, recognition:{status:forward.preparation.status,reason:forward.preparation.reason}, comparison:{status:'abstained',reason:forward.preparation.reason}, alignment:null };
      return { quality:forward.preparation.quality, inferenceMs:forward.inferenceMs, ...analyze(forward.logits, forward.dims, vocab, variants) };
    },
    async dispose() { await session.release(); }
  };
}
