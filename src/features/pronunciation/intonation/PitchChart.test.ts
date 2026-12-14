// Astra sign-off probe: chart geometry, gaps, timestamps and slider readings from a real estimator run.
import { expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { describeExperimental } from '../../../test/product';
import PitchChart from './PitchChart.svelte';
import { createPitchEstimator, type PitchContour } from './pitch';

const RATE = 16000;
const time = (i: number) => 0.025 + i * 0.020;
function bursts(parts: [number, number, number][], seconds: number) {
  const pcm = new Float32Array(Math.round(seconds * RATE));
  for (const [hz, from, to] of parts) {
    for (let i = Math.round(from * RATE); i < Math.round(to * RATE); i++) {
      pcm[i] = 0.3 * Math.sin(2 * Math.PI * hz * i / RATE) + 0.1 * Math.sin(4 * Math.PI * hz * i / RATE + 0.7);
    }
  }
  return pcm;
}
function contourOf(pcm: Float32Array): PitchContour {
  const estimate = createPitchEstimator(pcm)!;
  let contour: PitchContour | null = null;
  while (!(contour = estimate()));
  return contour;
}
function render(contour: PitchContour, seconds: number) {
  const target = document.createElement('div');
  document.body.append(target);
  const component = mount(PitchChart, { target, props: { contour, seconds } });
  flushSync();
  return { target, close: () => { unmount(component); target.remove(); } };
}

describeExperimental('Pitch chart geometry and readings', () => {
  it('plots every estimate at its frame centre, splits only at the silence and reads exact values', () => {
    const seconds = 2;
    const contour = contourOf(bursts([[147, 0.3, 0.8], [266, 1.2, 1.7]], seconds));
    const { target, close } = render(contour, seconds);
    try {
      const d = target.querySelector('path.curve')!.getAttribute('d')!;
      expect(d.split('M').filter(Boolean)).toHaveLength(2);
      const [top, middle, bottom] = [...target.querySelectorAll('.ticks span')].map(s => Number(s.textContent));
      expect(middle).toBe((top + bottom) / 2);
      const points = [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)]
        .map(m => ({ t: Number(m[1]) * seconds / 1000, hz: top - Number(m[2]) * (top - bottom) / 200 }));
      const voiced = contour.flatMap((hz, i) => hz === null ? [] : [{ i, hz }]);
      expect(points).toHaveLength(voiced.length);
      points.forEach((point, k) => {
        expect(Math.abs(point.t - time(voiced[k].i))).toBeLessThan(1e-4);
        expect(Math.abs(point.hz - voiced[k].hz)).toBeLessThan(0.05);
      });
      // Nothing in the silences; each burst within half a frame of its edges and at its own frequency.
      expect(points.every(p => (p.t > 0.275 && p.t < 0.825) || (p.t > 1.175 && p.t < 1.725))).toBe(true);
      expect(points.filter(p => p.t < 1).every(p => Math.abs(p.hz - 147) / 147 < 0.01)).toBe(true);
      expect(points.filter(p => p.t > 1).every(p => Math.abs(p.hz - 266) / 266 < 0.01)).toBe(true);

      const input = target.querySelector<HTMLInputElement>('input[type="range"]')!;
      expect(input.max).toBe(String(contour.length - 1));
      const gap = Math.round((1 - 0.025) / 0.020);
      expect(contour[gap]).toBeNull();
      for (const index of contour.keys()) {
        input.value = String(index);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        flushSync();
        const hz = contour[index];
        expect(input.getAttribute('aria-valuetext')).toBe(time(index).toFixed(3) + ' s · ' + (hz === null ? 'no estimate' : Math.round(hz) + ' Hz'));
        expect(target.querySelector('label strong')!.textContent).toBe(input.getAttribute('aria-valuetext'));
        const cursor = target.querySelector('svg line')!;
        expect(Number(cursor.getAttribute('x1'))).toBeCloseTo(1000 * time(index) / seconds, 6);
        expect(cursor.getAttribute('x2')).toBe(cursor.getAttribute('x1'));
      }
      expect(target.querySelector('svg')!.getAttribute('aria-label'))
        .toBe(`Estimated fundamental frequency from ${Math.round(Math.min(...voiced.map(v => v.hz)))} to ${Math.round(Math.max(...voiced.map(v => v.hz)))} Hz over 2.00 seconds. Explore each estimate below.`);
    } finally { close(); }
  });

  it('keeps an isolated estimate visible and starts a new subpath after it', () => {
    const contour = [null, 200, null, 210, 220, null];
    const { target, close } = render(contour, 0.15);
    try {
      const d = target.querySelector('path.curve')!.getAttribute('d')!;
      expect(d.match(/M/g)).toHaveLength(2);
      expect(d).toMatch(/^M[\d.]+ [\d.]+l0 0M[\d.]+ [\d.]+l0 0L[\d.]+ [\d.]+$/);
    } finally { close(); }
  });

  it('shows the text fallback and no chart or slider when every window is a gap', () => {
    const { target, close } = render(Array(20).fill(null), 0.43);
    try {
      expect(target.querySelector('[data-pitch-empty]')).not.toBeNull();
      expect(target.querySelector('svg, input')).toBeNull();
    } finally { close(); }
  });
});
