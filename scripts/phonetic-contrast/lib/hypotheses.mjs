// The three hypotheses compared at one declared position.
//
//   expected      the reference, with the expected phone at the position
//   alternative   the same reference, with the named alternative phone at the position
//   other         the same reference, with any other single label at the position, or nothing
//
// A hypothesis is one or more lists of slots (see ctc.mjs). Everything outside the position is
// the same in all three, so their likelihoods differ only by what is heard at the position.
// A position is judged only when that can be guaranteed; otherwise `build` says why not.
// Nothing here reads audio or model output.
import { judged, context } from './phones.mjs';

/** @typedef {{ labels: string[], optional: boolean, at: 'context' | 'position' }} LabelSlot */

/**
 * Makes a list of slots unambiguous: an optional slot must not share a label with a slot that may
 * directly follow it (those after it, through the next mandatory one). Shared labels are taken
 * from the optional slot; a slot left without labels is dropped. Right to left, so one pass is enough.
 */
export function normalize(slots) {
  const out = slots.map(slot => ({ ...slot, labels: [...slot.labels] }));
  for (let p = out.length - 1; p >= 0; p--) {
    if (!out[p].optional) continue;
    const taken = new Set();
    for (let q = p + 1; q < out.length; q++) { for (const label of out[q].labels) taken.add(label); if (!out[q].optional) break; }
    out[p].labels = out[p].labels.filter(label => !taken.has(label));
    if (!out[p].labels.length) out.splice(p, 1);
  }
  return out;
}

/** Can one label sequence fit both lists of slots? Exact. */
export function intersects(a, b) {
  const sets = b.map(slot => new Set(slot.labels));
  const share = new Map();
  const common = (p, q) => {
    const key = p * 4096 + q;
    if (!share.has(key)) share.set(key, a[p].labels.some(label => sets[q].has(label)));
    return share.get(key);
  };
  const reach = (slots, from) => { const out = []; for (let p = from; p < slots.length; p++) { out.push(p); if (!slots[p].optional) break; } return out; };
  const endsA = a.map((_, i) => a.slice(i).every(slot => slot.optional)).concat(true);
  const endsB = b.map((_, i) => b.slice(i).every(slot => slot.optional)).concat(true);
  const seen = new Set([0]), stack = [[0, 0]];
  while (stack.length) {
    const [i, j] = stack.pop();
    if (endsA[i] && endsB[j]) return true;
    for (const p of reach(a, i)) for (const q of reach(b, j)) {
      if (!common(p, q)) continue;
      const key = (p + 1) * 4096 + q + 1;
      if (!seen.has(key)) { seen.add(key); stack.push([p + 1, q + 1]); }
    }
  }
  return false;
}

const contextSignature = slots => JSON.stringify(slots.map(slot => (slot.at === 'context' ? [slot.labels, slot.optional] : 0)).filter((entry, index, all) => entry !== 0 || all[index - 1] !== 0));

/**
 * @param {'A'|'B'} arm
 * @param {string[]} names            labels of the arm, by id
 * @param {string[]} special          labels that are not sounds (blank, sentence marks, unknown, word mark)
 * @param {{ phone: string, optional?: boolean, beforeR?: boolean }[]} reference   the phones of the whole recording
 * @param {number} position           index of the declared position in `reference`
 * @param {string} alternative        the named alternative phone
 * @returns {{ judgeable: true, expected: object[][], alternative: object[][], other: object[][], phones: number, otherContextReduced: boolean } | { judgeable: false, why: string }}
 */
export function build(arm, names, special, reference, position, alternative) {
  const id = new Map(names.map((label, index) => [label, index]));
  const lead = names.includes('▁') ? [{ labels: ['▁'], optional: true, at: 'context' }] : [];
  const segments = reference.map((entry, index) => (index === position ? null : context(arm, entry.phone, { beforeR: entry.beforeR }).map(slot => ({ labels: slot.labels, optional: slot.optional || Boolean(entry.optional), at: 'context' }))));
  const before = [...lead, ...segments.slice(0, position).flat()], after = segments.slice(position + 1).flat();
  const withPosition = slots => normalize([...before, ...slots.map(slot => ({ ...slot, at: 'position' })), ...after]);
  const beforeR = reference[position].beforeR;
  const expected = judged(arm, reference[position].phone, { beforeR }).map(withPosition);
  const alternatives = judged(arm, alternative, { beforeR }).map(withPosition);

  // The other-sound slot: every sound label that belongs to neither phone and that cannot be
  // taken for a neighbour (the optional slots just before it, and what may directly follow it).
  const excluded = new Set(special);
  for (const variant of [...judged(arm, reference[position].phone, { beforeR }), ...judged(arm, alternative, { beforeR })]) for (const slot of variant) for (const label of slot.labels) excluded.add(label);
  for (let p = before.length - 1; p >= 0 && before[p].optional; p--) for (const label of before[p].labels) excluded.add(label);
  for (const slot of after) { for (const label of slot.labels) excluded.add(label); if (!slot.optional) break; }
  const wild = names.filter(label => !excluded.has(label));
  const other = [normalize([...before, ...(wild.length ? [{ labels: wild, optional: true, at: 'position' }] : []), ...after])];

  // The context must be the same wherever the expected and the alternative phone are compared.
  const signature = contextSignature(expected[0]);
  if ([...expected, ...alternatives].some(slots => contextSignature(slots) !== signature)) return { judgeable: false, why: 'the neighbours cannot be kept the same in both hypotheses' };
  const groups = [expected, alternatives, other];
  for (let g = 0; g < groups.length; g++) for (let h = g; h < groups.length; h++) {
    for (let x = 0; x < groups[g].length; x++) for (let y = g === h ? x + 1 : 0; y < groups[h].length; y++) {
      if (intersects(groups[g][x], groups[h][y])) return { judgeable: false, why: 'one label sequence would fit two hypotheses' };
    }
  }
  const tokens = list => list.map(slots => slots.map(slot => ({ tokens: slot.labels.map(label => id.get(label)), optional: slot.optional })));
  return {
    judgeable: true, expected: tokens(expected), alternative: tokens(alternatives), other: tokens(other),
    phones: reference.length, otherContextReduced: contextSignature(other[0]) !== signature
  };
}
