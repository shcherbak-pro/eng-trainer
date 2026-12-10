// Log-Mel filterbank features for arm B, written to match the publisher's inference code:
//   lhotse  Fbank(FbankConfig(num_filters=80, dither=0.0, snip_edges=False))
// that is lhotse.features.kaldi.layers.Wav2LogFilterBank with its defaults:
//   16 kHz, 25 ms frames (400 samples), 10 ms shift (160), FFT 512, per-frame mean removal,
//   pre-emphasis 0.97 in the time domain, "povey" window, power spectrum, 80 triangular filters
//   between 20 Hz and 7600 Hz on the torchaudio-compatible mel scale, natural log with a floor.
// Samples are in [-1, 1], not scaled to 16-bit integers. No per-utterance normalisation.
// `fbank.reference.py` runs the publisher's layer itself; `fbank.test.mjs` compares the two.

export const FRAME = 400, SHIFT = 160, FFT = 512, FILTERS = 80;
const LOW = 20, HIGH = 8000 - 400, PREEMPHASIS = 0.97;
const FLOOR = 1.1920928955078125e-07; // torch.finfo(torch.float).eps

const window = Float64Array.from({ length: FRAME }, (_, n) => Math.pow(0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (FRAME - 1)), 0.85));

const mel = hz => 1127.0 * Math.log(1 + hz / 700);
/** filters[m] = { first, weights }: the non-zero part of one triangle over FFT bins 0..255. */
const filters = (() => {
  const low = mel(LOW), high = mel(HIGH), delta = (high - low) / (FILTERS + 1), width = 16000 / FFT;
  const out = [];
  for (let m = 0; m < FILTERS; m++) {
    const left = low + m * delta, center = low + (m + 1) * delta, right = low + (m + 2) * delta;
    const weights = [];
    let first = -1;
    for (let bin = 0; bin < FFT / 2; bin++) {
      const x = mel(width * bin);
      const value = Math.max(0, Math.min((x - left) / (center - left), (right - x) / (right - center)));
      if (value > 0) { if (first < 0) first = bin; weights[bin - first] = value; }
    }
    out.push({ first: Math.max(first, 0), weights: Float64Array.from(weights, value => value ?? 0) });
  }
  return out;
})();

// In-place radix-2 FFT of 512 complex points.
const cosTable = Float64Array.from({ length: FFT / 2 }, (_, k) => Math.cos((2 * Math.PI * k) / FFT));
const sinTable = Float64Array.from({ length: FFT / 2 }, (_, k) => Math.sin((2 * Math.PI * k) / FFT));
const reversed = Uint16Array.from({ length: FFT }, (_, i) => { let r = 0; for (let b = 0; b < 9; b++) r |= ((i >> b) & 1) << (8 - b); return r; });
function fft(re, im) {
  for (let i = 0; i < FFT; i++) { const j = reversed[i]; if (j > i) { const a = re[i]; re[i] = re[j]; re[j] = a; const b = im[i]; im[i] = im[j]; im[j] = b; } }
  for (let size = 2; size <= FFT; size <<= 1) {
    const half = size >> 1, step = FFT / size;
    for (let start = 0; start < FFT; start += size) {
      for (let k = 0; k < half; k++) {
        const c = cosTable[k * step], s = -sinTable[k * step];
        const a = start + k, b = a + half;
        const xr = re[b] * c - im[b] * s, xi = re[b] * s + im[b] * c;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
      }
    }
  }
}

export const frameCount = samples => Math.floor((samples + SHIFT / 2) / SHIFT);

/** @returns {{ frames: number, data: Float32Array }} `frames` x 80, row-major */
export function fbank(samples) {
  const n = samples.length;
  if (n < FRAME) throw new Error('Fewer samples than one frame.');
  const frames = frameCount(n);
  const total = (frames - 1) * SHIFT + FRAME, left = (FRAME - SHIFT) / 2, right = total - n - left;
  // Both ends are extended with the mirrored signal, as the reference does.
  const padded = new Float64Array(total);
  for (let i = 0; i < left; i++) padded[i] = samples[left - 1 - i];
  padded.set(samples, left);
  for (let i = 0; i < right; i++) padded[left + n + i] = samples[n - 1 - i];
  const data = new Float32Array(frames * FILTERS);
  const re = new Float64Array(FFT), im = new Float64Array(FFT), frame = new Float64Array(FRAME);
  for (let t = 0; t < frames; t++) {
    const start = t * SHIFT;
    let mean = 0;
    for (let i = 0; i < FRAME; i++) mean += padded[start + i];
    mean /= FRAME;
    for (let i = 0; i < FRAME; i++) frame[i] = padded[start + i] - mean;
    re.fill(0); im.fill(0);
    re[0] = (frame[0] - PREEMPHASIS * frame[0]) * window[0];
    for (let i = 1; i < FRAME; i++) re[i] = (frame[i] - PREEMPHASIS * frame[i - 1]) * window[i];
    fft(re, im);
    for (let m = 0; m < FILTERS; m++) {
      const { first, weights } = filters[m];
      let energy = 0;
      for (let k = 0; k < weights.length; k++) { const bin = first + k; energy += weights[k] * (re[bin] * re[bin] + im[bin] * im[bin]); }
      data[t * FILTERS + m] = Math.log(Math.max(energy, FLOOR));
    }
  }
  return { frames, data };
}
