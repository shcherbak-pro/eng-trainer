// Usage: node scripts/phonetic-assessment/run.mjs path.wav [reference.json]
// reference.json: { "variants": [["ʃ", "ɪ", "p"]], "provenance": "independent reference" }
// No file is saved by this command. Supply a consented recording; no microphone is opened.
import { readFileSync } from 'node:fs';
import { createEngine } from './native.mjs';
import { parseWav } from './core.mjs';
const [file, referencePath] = process.argv.slice(2);
if (!file) throw new Error('Supply a 16 kHz mono PCM16 WAV and optional independent reference JSON.');
const reference = referencePath ? JSON.parse(readFileSync(referencePath)) : null;
if (reference && (!reference.provenance || !reference.variants)) throw new Error('Reference needs variants and provenance.');
const samples = parseWav(readFileSync(file));
const engine = await createEngine();
try {
  const forward = await engine.infer(samples);
  console.log(JSON.stringify({ model:'facebook-espeak-sonari-int8', initialization:engine.initialization, ...engine.assess(forward, reference?.variants) }, null, 2));
  forward.logits?.fill(0);
} finally { samples.fill(0); await engine.dispose(); }
