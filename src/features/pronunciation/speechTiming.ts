import { MAX_COMPARISON_WORDS, recognizedWordCount } from './wordAlignment';

export type EnergyRun = { start: number; end: number; higher: boolean };
export type EnergyTiming = {
  sampleRate: number;
  seconds: number;
  runs: EnergyRun[];
  leading: number | null;
  trailing: number | null;
  span: number;
  active: number;
  pauseCount: number;
  pauseSeconds: number;
};

/** Read-only mono PCM. All boundaries are sample offsets with an exclusive end. */
export function analyzeTiming(samples: Float32Array, sampleRate: number): EnergyTiming | null {
  if (!(samples instanceof Float32Array) || !samples.length || !Number.isSafeInteger(sampleRate) || sampleRate < 1) return null;
  const width = Math.max(1, Math.round(sampleRate * 0.020));
  const runs: EnergyRun[] = [];
  for (let start = 0; start < samples.length; start += width) {
    const end = Math.min(start + width, samples.length);
    const origin = samples[start];
    let sum = 0;
    for (let i = start; i < end; i++) {
      const sample = samples[i];
      if (!(sample >= -1 && sample <= 1)) return null;
      sum += sample - origin;
    }
    const n = end - start;
    let squares = 0;
    // n * (sample - mean). Keeping the factor until the end avoids rounding the
    // mean of short binary PCM fixtures before comparing their RMS at the cutoff.
    for (let i = start; i < end; i++) {
      const centered = n * (samples[i] - origin) - sum;
      squares += centered * centered;
    }
    const higher = Math.sqrt(squares / n) / n >= 0.010;
    const last = runs[runs.length - 1];
    if (last?.higher === higher) last.end = end;
    else runs.push({ start, end, higher });
  }
  return summarize(runs, sampleRate);
}

function summarize(runs: EnergyRun[], sampleRate: number): EnergyTiming {
  const first = runs[0], last = runs[runs.length - 1];
  const length = last.end;
  const from = first.higher ? 0 : first.end;
  const to = last.higher ? length : last.start;
  let activeSamples = 0, pauseSamples = 0, pauseCount = 0;
  for (const run of runs) {
    const length = run.end - run.start;
    if (run.higher) activeSamples += length;
    else if (run.start >= from && run.end <= to && length * 5 >= sampleRate) {
      pauseCount++;
      pauseSamples += length;
    }
  }
  return {
    sampleRate, runs, seconds: length / sampleRate,
    leading: activeSamples ? from / sampleRate : null,
    trailing: activeSamples ? (length - to) / sampleRate : null,
    span: activeSamples ? (to - from) / sampleRate : 0, active: activeSamples / sampleRate,
    pauseCount, pauseSeconds: pauseSamples / sampleRate
  };
}

/** Reconstruct a plain report from a contiguous sample timeline before publishing optional data. */
export function validatedTiming(report: EnergyTiming | null, sampleCount?: number, clock?: number): EnergyTiming | null {
  if (!report) return null;
  try {
    const { sampleRate, runs } = report;
    if (!Number.isSafeInteger(sampleRate) || sampleRate < 1 || (clock !== undefined && sampleRate !== clock)) return null;
    if (!Array.isArray(runs) || !runs.length) return null;
    const width = Math.max(1, Math.round(sampleRate * 0.020));
    const timeline: EnergyRun[] = [];
    let cursor = 0;
    for (const { start, end, higher } of runs) {
      if (start !== cursor || start % width !== 0 || !Number.isSafeInteger(end) || end <= start ||
          typeof higher !== 'boolean' || timeline[timeline.length - 1]?.higher === higher) return null;
      timeline.push({ start, end, higher });
      cursor = end;
    }
    if (sampleCount !== undefined && cursor !== sampleCount) return null;
    const measured = summarize(timeline, sampleRate);
    const fields = ['seconds', 'leading', 'trailing', 'span', 'active', 'pauseCount', 'pauseSeconds'] as const;
    return fields.every(field => report[field] === measured[field]) ? measured : null;
  } catch {
    return null;
  }
}

export type Pace = { words: number; wpm: number } | { reason: string };

export function recognizedPace(energy: EnergyTiming, text: string, clearActivity: boolean): Pace {
  const valid = validatedTiming(energy);
  if (!valid) return { reason: 'Timing measurements are unavailable.' };
  const words = recognizedWordCount(text);
  if (!words) return { reason: 'A completed transcript with words is needed.' };
  if (words < 3) return { reason: 'The transcript contains fewer than three words.' };
  if (words > MAX_COMPARISON_WORDS || !/\p{L}/u.test(text) || /[\[\]()<>]/.test(text)) {
    return { reason: 'The transcript is unsuitable for a word count.' };
  }
  if (!clearActivity) return { reason: 'The recorder could not isolate a clear activity span.' };
  if (valid.span < 1.5 || valid.active < 0.75) return { reason: 'Too little activity was measured for a phrase rate.' };
  const wpm = 60 * words / valid.span;
  return Number.isFinite(wpm) && wpm > 0 ? { words, wpm } : { reason: 'The rate is unavailable.' };
}

export type TimingSummary = { seconds: number; pauseCount: number; pauseSeconds: number; wpm: number };
export type AttemptTiming = { energy: EnergyTiming; pace: Pace; previous: TimingSummary | null };
