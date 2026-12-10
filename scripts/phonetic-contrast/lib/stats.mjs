// Rates with two kinds of 95 % interval:
//   speakers   percentile bootstrap that resamples speakers (attempts of one speaker stay together)
//   exact      Clopper-Pearson, which ignores speakers but never collapses to a point at 0 or 1
// Gates use the wider of the two on the side that matters.
import { rng } from '../paths.mjs';

const logGamma = x => {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x, t = x + 5.5, s = 1.000000000190015;
  t -= (x + 0.5) * Math.log(t);
  for (const v of c) s += v / ++y;
  return -t + Math.log((2.5066282746310005 * s) / x);
};
/** P(X <= k) for X ~ Binomial(n, p). */
export function binomialCdf(k, n, p) {
  if (k < 0) return 0;
  if (k >= n) return 1;
  if (p <= 0) return 1;
  if (p >= 1) return 0;
  let sum = 0;
  const lp = Math.log(p), lq = Math.log1p(-p), ln = logGamma(n + 1);
  for (let i = 0; i <= k; i++) sum += Math.exp(ln - logGamma(i + 1) - logGamma(n - i + 1) + i * lp + (n - i) * lq);
  return Math.min(1, sum);
}
/** The smallest p in [0, 1] for which a predicate that turns true as p grows is true. */
const threshold = predicate => { let lo = 0, hi = 1; for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (predicate(mid)) hi = mid; else lo = mid; } return (lo + hi) / 2; };
/** Clopper-Pearson interval for k hits in n attempts. */
export function exactInterval(k, n) {
  if (!n) return [0, 1];
  const lower = k === 0 ? 0 : threshold(p => 1 - binomialCdf(k - 1, n, p) >= 0.025);
  const upper = k === n ? 1 : threshold(p => binomialCdf(k, n, p) <= 0.025);
  return [lower, upper];
}

/**
 * @param {{ speaker: string, hit: boolean }[]} items
 * @returns {{ hits: number, attempts: number, speakers: number, rate: number|null, speakersInterval: [number, number]|null, exactInterval: [number, number], low: number|null, high: number|null }}
 */
export function rate(items, seed = 'rate', resamples = 2000) {
  const bySpeaker = new Map();
  for (const item of items) { const s = bySpeaker.get(item.speaker) ?? [0, 0]; s[0] += item.hit ? 1 : 0; s[1] += 1; bySpeaker.set(item.speaker, s); }
  const groups = [...bySpeaker.values()], attempts = items.length, hits = groups.reduce((sum, g) => sum + g[0], 0);
  if (!attempts) return { hits: 0, attempts: 0, speakers: 0, rate: null, speakersInterval: null, exactInterval: [0, 1], low: null, high: null };
  const random = rng(`${seed}/${attempts}/${hits}/${groups.length}`), values = [];
  for (let b = 0; b < resamples; b++) {
    let h = 0, n = 0;
    for (let i = 0; i < groups.length; i++) { const g = groups[Math.floor(random() * groups.length)]; h += g[0]; n += g[1]; }
    values.push(h / n);
  }
  values.sort((a, b) => a - b);
  const speakersInterval = [values[Math.floor(0.025 * resamples)], values[Math.ceil(0.975 * resamples) - 1]], exact = exactInterval(hits, attempts);
  return { hits, attempts, speakers: groups.length, rate: hits / attempts, speakersInterval, exactInterval: exact, low: Math.min(speakersInterval[0], exact[0]), high: Math.max(speakersInterval[1], exact[1]) };
}

export function quantile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))];
}
