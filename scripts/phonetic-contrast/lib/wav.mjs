// WAV input and signal checks. The checks know nothing about a target or a model.
import { readFileSync } from 'node:fs';

export const SAMPLE_RATE = 16000;

/** Read 16 kHz mono PCM16. Anything else is refused, never converted. */
export function readWav(pathOrBytes) {
  const bytes = typeof pathOrBytes === 'string' ? readFileSync(pathOrBytes) : pathOrBytes;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = at => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
  if (bytes.length < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Not a RIFF/WAVE file.');
  let format = null, data = null;
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = view.getUint32(at + 4, true), start = at + 8;
    if (tag(at) === 'fmt ') format = { code: view.getUint16(start, true), channels: view.getUint16(start + 2, true), rate: view.getUint32(start + 4, true), bits: view.getUint16(start + 14, true) };
    if (tag(at) === 'data') data = { start, size: Math.min(size, bytes.length - start) };
    at = start + size + (size % 2);
  }
  if (!format || !data) throw new Error('WAV without a format or a data block.');
  if (format.code !== 1 || format.channels !== 1 || format.rate !== SAMPLE_RATE || format.bits !== 16) throw new Error('Only 16 kHz mono PCM16 is accepted.');
  const samples = new Float32Array(data.size >> 1);
  for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(data.start + 2 * i, true) / 32768;
  return samples;
}

/** Write 16 kHz mono PCM16 (used for generated control signals only). */
export function wavBytes(samples) {
  const out = Buffer.alloc(44 + samples.length * 2);
  out.write('RIFF', 0, 'latin1'); out.writeUInt32LE(36 + samples.length * 2, 4); out.write('WAVEfmt ', 8, 'latin1');
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(SAMPLE_RATE, 24);
  out.writeUInt32LE(SAMPLE_RATE * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36, 'latin1');
  out.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32768))), 44 + 2 * i);
  return out;
}

/**
 * Signal facts used by the speech-presence guard. Fixed engineering limits, not fitted:
 * they reject input that cannot be judged, whatever the target is.
 */
export function signalFacts(samples) {
  const n = samples.length;
  let sum = 0, peak = 0, clipped = 0;
  for (let i = 0; i < n; i++) { const v = samples[i]; sum += v; const a = Math.abs(v); if (a > peak) peak = a; if (a >= 0.999) clipped++; }
  const mean = n ? sum / n : 0;
  let energy = 0;
  for (let i = 0; i < n; i++) { const v = samples[i] - mean; energy += v * v; }
  const rms = n ? Math.sqrt(energy / n) : 0;
  // 20 ms blocks around their own mean: how much louder the loudest tenth is than the quietest tenth.
  const block = 320, levels = [];
  for (let start = 0; start + block <= n; start += block) {
    let s = 0, q = 0;
    for (let i = start; i < start + block; i++) { s += samples[i]; q += samples[i] * samples[i]; }
    levels.push(Math.sqrt(Math.max(0, q / block - (s / block) ** 2)));
  }
  levels.sort((a, b) => a - b);
  const pick = share => levels.length ? levels[Math.min(levels.length - 1, Math.floor(share * levels.length))] : 0;
  const quiet = pick(0.1), loud = pick(0.9);
  return {
    seconds: n / SAMPLE_RATE, rms, peak, mean, clippedShare: n ? clipped / n : 0,
    dynamicRangeDb: loud > 0 ? 20 * Math.log10(loud / Math.max(quiet, 1e-6)) : 0
  };
}

export const SIGNAL_LIMITS = Object.freeze({ minSeconds: 0.3, maxSeconds: 20, minRms: 0.002, maxClippedShare: 0.02, minDynamicRangeDb: 6 });

/** Null when the signal can be judged, otherwise the reason it cannot. */
export function signalProblem(facts, limits = SIGNAL_LIMITS) {
  if (!(facts.seconds >= limits.minSeconds)) return 'too-short';
  if (facts.seconds > limits.maxSeconds) return 'too-long';
  if (!(facts.rms >= limits.minRms)) return 'too-quiet';
  if (facts.clippedShare > limits.maxClippedShare) return 'clipped';
  if (facts.dynamicRangeDb < limits.minDynamicRangeDb) return 'steady-sound';
  return null;
}
