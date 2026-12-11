import { expect, it } from 'vitest';
import { describeExperimental } from '../../test/product';
import { analyzeTiming, recognizedPace } from './speechTiming';

type Part = [seconds: number, amplitude: number];
function fixture(rate: number, ...parts: Part[]): Float32Array {
  const counts = parts.map(([seconds]) => Math.round(seconds * rate));
  const samples = new Float32Array(counts.reduce((a, b) => a + b, 0));
  let start = 0;
  parts.forEach(([, amplitude], p) => {
    for (let i = 0; i < counts[p]; i++) samples[start + i] = amplitude * Math.sin(2 * Math.PI * 200 * i / rate);
    start += counts[p];
  });
  return samples;
}

describeExperimental('speech timing policy 1, untrimmed mono PCM', () => {
  it.each([8000, 16000, 44100, 48000])('tiles the exact sample clock at %i Hz, including the partial tail', rate => {
    const samples = fixture(rate, [0.3, 0], [0.8, 0.2], [0.42, 0], [1.2, 0.15], [0.307, 0]);
    const r = analyzeTiming(samples, rate)!;
    expect(r.seconds).toBe(samples.length / rate);
    expect(r.runs.map(run => run.start)).toEqual([0, 0.3, 1.1, 1.52, 2.72].map(t => Math.round(t * rate)));
    expect(r.runs.map(run => run.end)).toEqual([...r.runs.slice(1).map(run => run.start), samples.length]);
    expect(r.runs.map(run => run.higher)).toEqual([false, true, false, true, false]);
    expect(r.leading).toBe(0.3);
    expect(r.trailing).toBe(Math.round(0.307 * rate) / rate);
    expect(r.active).toBe(2);
    expect(r.span).toBe(2.42);
    expect(r.pauseCount).toBe(1);
    expect(r.pauseSeconds).toBe(0.42);
  });

  it('measures off-grid edges within one window and gap length within two', () => {
    const r = analyzeTiming(fixture(16000, [0.273, 0], [0.681, 0.14], [0.333, 0], [0.903, 0.2], [0.359, 0]), 16000)!;
    expect(Math.abs(r.leading! - 0.273)).toBeLessThanOrEqual(0.020);
    expect(Math.abs(r.trailing! - 0.359)).toBeLessThanOrEqual(0.020);
    expect(r.pauseCount).toBe(1);
    expect(Math.abs(r.pauseSeconds - 0.333)).toBeLessThanOrEqual(0.040);
  });

  it.each([0, 1 / 32, -0.5])('keeps the inclusive RMS boundary in an unpadded final window with offset %f', dc => {
    const permuted = [0, 1, 1, 1, 0, 0, 1, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 2, 2, 0, 0, 0, 0, 0, 0];
    expect(analyzeTiming(Float32Array.from(permuted, x => dc + x / 64), 16000)?.runs[0].higher).toBe(true);
    for (const scale of [1, 63 / 64]) {
      // A different four-level distribution: 25 * sum(x²) - sum(x)² = 256, in units of 1/64.
      const full = Float32Array.from({ length: 25 }, (_, i) => dc + scale * (i === 0 ? -1 : i <= 11 ? 0 : i < 24 ? 1 : 2) / 64);
      expect(analyzeTiming(full, 1250)?.runs).toEqual([{ start: 0, end: 25, higher: scale === 1 }]);
      const tail = Array.from({ length: 25 }, (_, i) => dc + scale * (i < 15 ? 0 : i < 23 ? 1 / 64 : 2 / 64));
      expect(analyzeTiming(Float32Array.from(tail), 16000)?.runs).toEqual([{ start: 0, end: 25, higher: scale === 1 }]);
      const withPrefix = new Float32Array(345).fill(dc);
      withPrefix.set(tail, 320);
      expect(analyzeTiming(withPrefix, 16000)?.runs).toEqual(scale === 1
        ? [{ start: 0, end: 320, higher: false }, { start: 320, end: 345, higher: true }]
        : [{ start: 0, end: 345, higher: false }]);
    }
  });

  it('withholds pace for inconsistent measurements even when the transcript qualifies', () => {
    const valid = analyzeTiming(fixture(16000, [2, 0.2]), 16000)!;
    for (const patch of [
      { seconds: 0 }, { seconds: Infinity }, { span: NaN }, { span: Infinity }, { active: NaN },
      { active: 3 }, { span: 3 }, { leading: -1 }, { trailing: null }, { pauseCount: 0.5 },
      { pauseSeconds: -1 }, { runs: [] }, { runs: [{ start: 1, end: 32000, higher: true }] },
      { runs: [{ start: 0, end: 25, higher: false }, { start: 25, end: 32000, higher: true }] }
    ]) expect(recognizedPace({ ...valid, ...patch }, 'three recognized words', true)).toHaveProperty('reason');
    expect(recognizedPace({ ...valid, get seconds(): number { throw Error(); } }, 'three recognized words', true)).toHaveProperty('reason');
  });

  it('counts two enclosed runs at or above 200 ms and keeps a shorter gap on the timeline', () => {
    const r = analyzeTiming(fixture(16000, [0.22, 0.1], [0.18, 0], [0.4, 0.12], [0.2, 0], [0.5, 0.3], [0.6, 0], [0.1, 0.2]), 16000)!;
    expect([r.pauseCount, r.pauseSeconds, r.leading, r.trailing, r.runs.length]).toEqual([2, 0.8, 0, 0, 7]);
  });

  it('keeps quiet modulated sound, silence and DC below threshold, even for one sample', () => {
    const quiet = Float32Array.from({ length: 32000 }, (_, i) => 0.005 * Math.sin(i / 15) * Math.cos(i / 410));
    for (const samples of [quiet, new Float32Array(32000), new Float32Array(16000).fill(0.4), Float32Array.of(0.1)]) {
      const r = analyzeTiming(samples, 16000)!;
      expect(r.runs).toEqual([{ start: 0, end: samples.length, higher: false }]);
      expect([r.leading, r.trailing, r.span, r.active]).toEqual([null, null, 0, 0]);
      expect(recognizedPace(r, 'one two three', true)).toHaveProperty('reason');
    }
  });

  it('reports energy in hum, seeded noise and a clipped waveform', () => {
    let seed = 42;
    const noise = Float32Array.from({ length: 32000 }, () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return (seed / 2 ** 32 - 0.5) * 0.25;
    });
    const hum = Float32Array.from({ length: 32000 }, (_, i) => 0.12 * Math.sin(i * 2 * Math.PI * 60 / 16000));
    const clipped = Float32Array.from(hum, x => x >= 0 ? 1 : -1);
    for (const samples of [noise, hum, clipped]) {
      const r = analyzeTiming(samples, 16000)!;
      expect(r.runs).toEqual([{ start: 0, end: 32000, higher: true }]);
      expect([r.active, r.pauseCount]).toEqual([2, 0]);
      expect(recognizedPace(r, 'model returned words', false)).toHaveProperty('reason');
    }
  });

  it('declines empty, non-PCM, invalid sample values and invalid clocks', () => {
    for (const sample of [NaN, Infinity, -Infinity, 1.01, -1.01]) expect(analyzeTiming(Float32Array.of(0, sample), 16000)).toBeNull();
    for (const rate of [0, -1, NaN, Infinity, 0.5]) expect(analyzeTiming(Float32Array.of(0), rate)).toBeNull();
    expect(analyzeTiming(new Float32Array(), 16000)).toBeNull();
    expect(analyzeTiming(null as unknown as Float32Array, 16000)).toBeNull();
  });

  it('uses observed lexical tokens and includes internal gaps in the denominator', () => {
    const r = analyzeTiming(fixture(16000, [0.6, 0], [1, 0.2], [0.5, 0], [1, 0.2], [0.6, 0]), 16000)!;
    expect(recognizedPace(r, "We’ll re-enter, re-enter today!", true)).toEqual({ words: 4, wpm: 96 });
    for (const text of ['', '...', 'just two', '1 2 3', '[noise] we walk home', 'word '.repeat(257)]) {
      expect(recognizedPace(r, text, true)).toHaveProperty('reason');
    }
    for (const short of [fixture(16000, [1.48, 0.2]), fixture(16000, [0.34, 0.1], [1.3, 0], [0.4, 0.1])]) {
      expect(recognizedPace(analyzeTiming(short, 16000)!, 'we walk home', true)).toHaveProperty('reason');
    }
    expect(recognizedPace(analyzeTiming(fixture(16000, [1.5, 0.2]), 16000)!, 'we walk home', true)).toEqual({ words: 3, wpm: 120 });
  });
});
