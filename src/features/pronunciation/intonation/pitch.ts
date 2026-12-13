import { MAX_SECONDS, SAMPLE_RATE } from '../capture/levels';

const FRAME = 800;
const HOP = 320;
const LAST_LAG = Math.ceil(SAMPLE_RATE / 70) + 1;
export const CENTRE_SECONDS = FRAME / (2 * SAMPLE_RATE);
export const STEP_SECONDS = HOP / SAMPLE_RATE;
export type PitchContour = readonly (number | null)[];

// A triangular low-pass window reduces sensitivity to changing upper
// harmonics. Its 17 taps stay inside the current 50 ms frame.
const RADIUS = 8;
function smooth(pcm: Float32Array, start: number, frame: Float64Array) {
  for (let i = 0; i < frame.length; i++) {
    let sum = 0;
    for (let j = -RADIUS; j <= RADIUS; j++) {
      sum += pcm[start + i + RADIUS + j] * (RADIUS + 1 - Math.abs(j));
    }
    frame[i] = sum / (RADIUS + 1) ** 2;
  }
}

/** Normalized autocorrelation. A shorter overlap must not win simply because
 * it has less energy. The denominator uses both overlapping segments. */
function frequency(pcm: Float64Array, correlation: Float64Array): number | null {
  const start = 0, end = pcm.length;
  let mean = 0;
  for (let i = start; i < end; i++) mean += pcm[i];
  mean /= end;
  let first = 0, second = 0;
  for (let i = start; i < end; i++) {
    const square = (pcm[i] - mean) ** 2;
    if (i < end / 2) first += square;
    else second += square;
  }
  // Reject near silence and edges with most of the energy in one half.
  if (Math.min(first, second) < Math.max(0.003 ** 2 * end / 2, Math.max(first, second) / 10)) return null;

  correlation[0] = 1;
  let energy = 2 * (first + second);
  for (let lag = 1; lag <= LAST_LAG; lag++) {
    energy -= (pcm[start + lag - 1] - mean) ** 2 + (pcm[end - lag] - mean) ** 2;
    let product = 0;
    for (let i = start; i < end - lag; i++) product += (pcm[i] - mean) * (pcm[i + lag] - mean);
    correlation[lag] = 2 * product / energy;
  }

  // Refine both lag and height. Integer-lag comparisons favour periods
  // that happen to be near a whole sample, including octave errors.
  function peakAt(lag: number) {
    const left = correlation[lag - 1], peak = correlation[lag], right = correlation[lag + 1];
    if (peak <= left || peak < right) return null;
    const offset = (right - left) / (2 * (2 * peak - left - right));
    return { height: peak + (right - left) * offset / 4, period: lag + offset };
  }
  let best = 0;
  for (let lag = 1; lag < LAST_LAG; lag++) {
    best = Math.max(best, peakAt(lag)?.height ?? 0);
  }

  // Prefer the first nearly equivalent peak over multiples of the period.
  // Search even short lags so an out-of-band high tone cannot win at half frequency.
  if (best < 0.70) return null;
  for (let lag = 1; lag < LAST_LAG; lag++) {
    const peak = peakAt(lag);
    if (!peak || peak.height < best - 0.001 - (1 - best) * 0.15) continue;
    const hz = SAMPLE_RATE / peak.period;
    if (hz < 70 || hz > 450) return null;
    // Partially periodic mixtures can suggest a shared subharmonic.
    // Unless the repetition is nearly exact, require energy at F0 too.
    if (peak.height < 0.995) {
      let real = 0, imaginary = 0;
      const phase = 2 * Math.PI / peak.period;
      for (let i = 0; i < end; i++) {
        const sample = pcm[i] - mean;
        real += sample * Math.cos(i * phase);
        imaginary += sample * Math.sin(i * phase);
      }
      if (2 * (real ** 2 + imaginary ** 2) < .05 * end * (first + second)) return null;
    }
    return hz;
  }
  return null;
}

/** The owner supplies its existing, fixed-rate PCM and drops this closure on
 * cancellation. Only a complete contour can leave the calculation. */
export function createPitchEstimator(pcm: Float32Array): (() => PitchContour | null) | null {
  if (!(pcm instanceof Float32Array) || pcm.length < FRAME || pcm.length > SAMPLE_RATE * MAX_SECONDS) return null;
  for (const sample of pcm) if (!Number.isFinite(sample) || Math.abs(sample) > 1) return null;
  const correlation = new Float64Array(LAST_LAG + 1);
  const frame = new Float64Array(FRAME - 2 * RADIUS);
  const estimates: (number | null)[] = [];
  let start = 0;
  return () => {
    for (let i = 0; i < 10 && start + FRAME <= pcm.length; i++, start += HOP) {
      smooth(pcm, start, frame);
      estimates.push(frequency(frame, correlation));
    }
    frame.fill(0);
    return start + FRAME > pcm.length ? estimates : null;
  };
}
