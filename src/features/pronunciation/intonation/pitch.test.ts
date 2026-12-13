import { expect, it } from 'vitest';
import { describeExperimental } from '../../../test/product';
import { createPitchEstimator, CENTRE_SECONDS, STEP_SECONDS } from './pitch';

const sine = (hz: number, t: number) => Math.sin(2 * Math.PI * hz * t);
const signal = (value: (t: number) => number, length = 32000) =>
  Float32Array.from({ length }, (_, i) => value(i / 16000));

function contour(pcm: Float32Array) {
  const step = createPitchEstimator(pcm)!;
  for (let i = 0; i < 100; i++) {
    const result = step();
    if (result) return result;
  }
  throw Error('Exceeded the capture budget');
}

describeExperimental('local pitch estimation on known synthetic signals', () => {
  it.each([80, 110, 164.81, 220, 329.63, 420])('estimates a %s Hz tone without changing PCM', hz => {
    const pcm = signal(t => .3 * sine(hz, t));
    const copy = pcm.slice();
    const values = contour(pcm);
    expect(values).toHaveLength(98);
    expect(values.every(v => v !== null && Math.abs(v / hz - 1) < .01)).toBe(true);
    expect(contour(pcm)).toEqual(values);
    expect(pcm.every((v, i) => Object.is(v, copy[i]))).toBe(true);
  });

  it.each([[100, 340], [340, 100]])('tracks %s to %s Hz at the frame centres', (start, end) => {
    const slope = (end - start) / 2;
    const values = contour(signal(t => .4 * sine(start + slope * t / 2, t)));
    expect(CENTRE_SECONDS).toBe(.025);
    expect(STEP_SECONDS).toBe(.02);
    expect(values.every((v, i) => v !== null &&
      Math.abs(v / (start + slope * (.025 + i * .02)) - 1) < .01)).toBe(true);
  });

  it('tracks changing pitch across harmonics, level changes and seeded noise', () => {
    let seed = 55672;
    const pcm = signal(t => {
      const phase = 2 * Math.PI * 155 * t + 28 / 1.5 * (1 - Math.cos(2 * Math.PI * 1.5 * t));
      const noise = (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32 - .5;
      const voice = .32 * Math.sin(phase) + .2 * Math.sin(2 * phase) + .14 * Math.sin(3 * phase)
        + .09 * Math.sin(4 * phase) + .05 * Math.sin(5 * phase);
      return (.7 + .2 * sine(3, t)) * voice + .005 * noise;
    });
    expect(contour(pcm).every((v, i) => v !== null &&
      Math.abs(v / (155 + 28 * sine(1.5, .025 + .02 * i)) - 1) < .01)).toBe(true);
  });

  it('handles changing level, missing fundamental and a much stronger second harmonic', () => {
    for (const pcm of [
      signal(t => (.03 + .285 * t) * sine(120, t)),
      signal(t => .4 * sine(240, t) + .3 * sine(360, t)),
      signal(t => .02 * sine(120, t) + .54 * sine(240, t))
    ]) expect(contour(pcm).every(v => v !== null && Math.abs(v - 120) < 1)).toBe(true);
  });

  it('abstains on silence, low level, DC, noise, out-of-band tones and an unresolved mixture', () => {
    let seed = 654321;
    const noise = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32 - .5);
    let prev = 0;
    for (const pcm of [
      signal(() => 0), signal(() => .2), signal(t => .0001 * sine(200, t)), signal(noise),
      signal(() => { const next = noise(), v = next - prev; prev = next; return v; }),
      signal(t => .25 * sine(55, t)), signal(t => .25 * sine(600, t)),
      signal(t => .25 * (sine(137, t) + sine(218, t))),
      signal(t => .25 * (sine(175, t) + sine(257, t)))
    ]) expect(contour(pcm)).toEqual(Array(98).fill(null));
  });

  it('rejects malformed inputs including an invalid sample in an incomplete tail', () => {
    for (const length of [0, 799, 320001]) expect(createPitchEstimator(new Float32Array(length))).toBeNull();
    expect(createPitchEstimator([] as unknown as Float32Array)).toBeNull();
    for (const bad of [NaN, Infinity, -Infinity, -1.1, 1.1]) {
      const pcm = signal(t => sine(180, t), 1119);
      pcm[1118] = bad;
      expect(createPitchEstimator(pcm)).toBeNull();
    }
    expect(contour(signal(t => sine(180, t), 1119))).toHaveLength(1);
  });

  it('bounds processing to ten windows per turn and 998 estimates at the capture limit', () => {
    const step = createPitchEstimator(signal(t => .5 * sine(180, t), 320000))!;
    for (let i = 0; i < 99; i++) expect(step()).toBeNull();
    const result = step()!;
    expect(result).toHaveLength(998);
    expect(result.every(v => v !== null && Math.abs(v - 180) < 1)).toBe(true);
  });
});
