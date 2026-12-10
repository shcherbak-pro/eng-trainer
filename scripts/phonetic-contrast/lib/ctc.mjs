// CTC likelihood of a hypothesis, summed over every valid alignment.
//
// A hypothesis is a list of slots. A slot holds the labels that may be emitted there
// (any ONE of them) and may be optional. The likelihood of the hypothesis is the total
// probability of all frame paths whose collapsed label sequence (repeats merged, blanks
// removed) is accepted by the list of slots. No path is chosen, so nothing is "aligned":
// the audio decides nothing about the hypothesis, and the hypothesis decides nothing
// about the acoustic model's output.
//
// `logp` is a row-major matrix of log-probabilities, `frames` x `width`, blank at `blank`.

const NEG = -Infinity;
const lse2 = (a, b) => (a === NEG ? b : b === NEG ? a : a > b ? a + Math.log1p(Math.exp(b - a)) : b + Math.log1p(Math.exp(a - b)));

/** @param {{ tokens: number[], optional?: boolean }[]} slots */
export function logLikelihood(logp, frames, width, slots, blank = 0) {
  const L = slots.length;
  for (const slot of slots) {
    if (!slot.tokens.length) throw new Error('A slot without labels.');
    if (slot.tokens.includes(blank)) throw new Error('The blank cannot be a label of a slot.');
    if (new Set(slot.tokens).size !== slot.tokens.length) throw new Error('A label twice in one slot.');
  }
  assertUnambiguous(slots);
  if (frames < 1) return NEG;
  // before[p]: the slots that may be the last emitted one before slot p (-1 = nothing emitted yet).
  const before = [], mayEnd = [];
  for (let p = 0; p < L; p++) {
    const list = [];
    for (let q = p - 1; q >= -1; q--) { list.push(q); if (q >= 0 && !slots[q].optional) break; }
    before.push(list);
    mayEnd.push(slots.slice(p + 1).every(slot => slot.optional));
  }
  const emptyAccepted = slots.every(slot => slot.optional);
  let token = slots.map(slot => new Float64Array(slot.tokens.length).fill(NEG));
  let next = slots.map(slot => new Float64Array(slot.tokens.length).fill(NEG));
  // gap[q + 1]: in blanks, the last emitted slot being q (gap[0]: nothing emitted yet).
  let gap = new Float64Array(L + 1).fill(NEG), nextGap = new Float64Array(L + 1).fill(NEG);
  const total = new Float64Array(L);

  gap[0] = logp[blank];
  for (let p = 0; p < L; p++) if (before[p].includes(-1)) slots[p].tokens.forEach((label, k) => { token[p][k] = logp[label]; });

  for (let t = 1; t < frames; t++) {
    const row = t * width;
    for (let q = 0; q < L; q++) { let s = NEG; for (const v of token[q]) s = lse2(s, v); total[q] = s; }
    for (let p = 0; p < L; p++) {
      const labels = slots[p].tokens;
      for (let k = 0; k < labels.length; k++) {
        const label = labels[k];
        let s = token[p][k];
        for (const q of before[p]) {
          s = lse2(s, gap[q + 1]);
          if (q < 0) continue;
          // Straight from a label of slot q: allowed only when the two labels differ.
          const same = slots[q].tokens.indexOf(label);
          if (same < 0) s = lse2(s, total[q]);
          else for (let j = 0; j < token[q].length; j++) if (j !== same) s = lse2(s, token[q][j]);
        }
        next[p][k] = s === NEG ? NEG : s + logp[row + label];
      }
    }
    nextGap[0] = gap[0] === NEG ? NEG : gap[0] + logp[row + blank];
    for (let q = 0; q < L; q++) { const s = lse2(gap[q + 1], total[q]); nextGap[q + 1] = s === NEG ? NEG : s + logp[row + blank]; }
    [token, next] = [next, token];
    [gap, nextGap] = [nextGap, gap];
  }
  let end = emptyAccepted ? gap[0] : NEG;
  for (let p = 0; p < L; p++) if (mayEnd[p]) { for (const v of token[p]) end = lse2(end, v); end = lse2(end, gap[p + 1]); }
  return end;
}

/**
 * The sum is exact only when no label sequence fits the slots in two ways. That is certain
 * when no optional slot shares a label with a slot that may follow it directly (the slots
 * after it, up to and including the next mandatory one). Hypothesis builders keep to this.
 */
export function assertUnambiguous(slots) {
  for (let p = 0; p < slots.length; p++) {
    if (!slots[p].optional) continue;
    for (let q = p + 1; q < slots.length; q++) {
      if (slots[q].tokens.some(label => slots[p].tokens.includes(label))) throw new Error(`Ambiguous hypothesis: optional slot ${p} shares a label with slot ${q}.`);
      if (!slots[q].optional) break;
    }
  }
}

/** Does a collapsed label sequence fit the slots? (Used by the exhaustive check and by tests.) */
export function accepts(slots, sequence) {
  // reach[p]: the sequence so far can end with slot p-1 as the last used slot (p = 0: none used).
  let reach = new Set([0]);
  const skip = from => { let p = from; const out = [p]; while (p < slots.length && slots[p].optional) out.push(++p); return out; };
  for (const label of sequence) {
    const after = new Set();
    for (const from of reach) for (const p of skip(from)) if (p < slots.length && slots[p].tokens.includes(label)) after.add(p + 1);
    reach = after;
    if (!reach.size) return false;
  }
  for (const from of reach) if (skip(from).includes(slots.length)) return true;
  return false;
}

/** The same likelihood by enumerating every frame path. Only for very small cases. */
export function logLikelihoodExhaustive(logp, frames, width, slots, blank = 0) {
  if (width ** frames > 5e6) throw new Error('Too large to enumerate.');
  let sum = 0;
  const path = new Array(frames).fill(0);
  for (let n = 0; n < width ** frames; n++) {
    let x = n, lp = 0;
    for (let t = 0; t < frames; t++) { path[t] = x % width; x = Math.floor(x / width); lp += logp[t * width + path[t]]; }
    const collapsed = path.filter((label, t) => label !== blank && (t === 0 || path[t - 1] !== label));
    if (accepts(slots, collapsed)) sum += Math.exp(lp);
  }
  return Math.log(sum);
}

/** Greedy decoding: the most probable label per frame, repeats merged, blanks removed. */
export function greedy(logp, frames, width, blank = 0, allowed = null) {
  const labels = [];
  let previous = blank;
  for (let t = 0; t < frames; t++) {
    let best = blank;
    for (let c = 0; c < width; c++) { if (allowed && c !== blank && !allowed[c]) continue; if (logp[t * width + c] > logp[t * width + best]) best = c; }
    if (best !== blank && best !== previous) labels.push(best);
    previous = best;
  }
  return labels;
}

/** Log-probability of the single most probable frame path: what the model says with no hypothesis at all. */
export function freePathScore(logp, frames, width) {
  let sum = 0;
  for (let t = 0; t < frames; t++) { let best = NEG; for (let c = 0; c < width; c++) if (logp[t * width + c] > best) best = logp[t * width + c]; sum += best; }
  return sum;
}

/** Frames whose most probable label is not the blank: a model-side sign that something was spoken. */
export function nonBlankFrames(logp, frames, width, blank = 0) {
  let count = 0;
  for (let t = 0; t < frames; t++) { let best = 0; for (let c = 1; c < width; c++) if (logp[t * width + c] > logp[t * width + best]) best = c; if (best !== blank) count++; }
  return count;
}

export function logSoftmaxRows(values, frames, width) {
  const out = new Float32Array(frames * width);
  for (let t = 0; t < frames; t++) {
    const row = t * width;
    let max = NEG;
    for (let c = 0; c < width; c++) if (values[row + c] > max) max = values[row + c];
    let sum = 0;
    for (let c = 0; c < width; c++) sum += Math.exp(values[row + c] - max);
    const z = max + Math.log(sum);
    for (let c = 0; c < width; c++) out[row + c] = values[row + c] - z;
  }
  return out;
}

export const logAdd = (...values) => values.reduce(lse2, NEG);
