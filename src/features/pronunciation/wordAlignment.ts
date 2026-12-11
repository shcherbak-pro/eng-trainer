/** Text comparison only. This module receives no audio and makes no pronunciation judgment. */
export type WordRelation = 'matching' | 'substituted' | 'missing' | 'additional';
export type WordPair = { relation: WordRelation; reference: string | null; recognized: string | null };
export type WordComparison = { kind: 'compared'; words: WordPair[] } | { kind: 'unavailable'; reason: 'no-reference-words' | 'no-transcript-words' | 'too-long' };
export const MAX_COMPARISON_WORDS = 256;

/** Punctuation separates words. Internal apostrophes/hyphens stay in a word; no contraction expansion. */
function tokens(text: string): { text: string; key: string }[] {
  return (text.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’‘\-‐‑][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu) ?? []).map(text => ({
    text, key: text.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'").replace(/[‐‑]/g, '-')
  }));
}

export function recognizedWordCount(text: string): number {
  return tokens(text).length;
}

/**
 * Minimum unit edit cost; among ties retain the most matching words. Remaining ties use
 * diagonal, missing, additional, in that order, walking from the start of both sequences.
 * This makes repeated-word choices deterministic (the earliest equal pair is retained).
 * Costs are internal to alignment, never a measure of the speaker or an exported result.
 */
export function compareWords(reference: string, recognized: string): WordComparison {
  const a = tokens(reference), b = tokens(recognized);
  if (!a.length) return { kind: 'unavailable', reason: 'no-reference-words' };
  if (!b.length) return { kind: 'unavailable', reason: 'no-transcript-words' };
  if (a.length > MAX_COMPARISON_WORDS || b.length > MAX_COMPARISON_WORDS) return { kind: 'unavailable', reason: 'too-long' };
  type Cell = { cost: number; matches: number; relation: WordRelation };
  const rows: Cell[][] = Array.from({ length: a.length + 1 }, () => []);
  rows[a.length][b.length] = { cost: 0, matches: 0, relation: 'matching' };
  for (let i = a.length; i >= 0; i--) {
    for (let j = b.length; j >= 0; j--) {
      if (i === a.length && j === b.length) continue;
      const options: Cell[] = [];
      if (i < a.length && j < b.length) {
        const equal = a[i].key === b[j].key, next = rows[i + 1][j + 1];
        options.push({ cost: next.cost + (equal ? 0 : 1), matches: next.matches + (equal ? 1 : 0), relation: equal ? 'matching' : 'substituted' });
      }
      if (i < a.length) options.push({ ...rows[i + 1][j], cost: rows[i + 1][j].cost + 1, relation: 'missing' });
      if (j < b.length) options.push({ ...rows[i][j + 1], cost: rows[i][j + 1].cost + 1, relation: 'additional' });
      rows[i][j] = options.reduce((best, next) => next.cost < best.cost || (next.cost === best.cost && next.matches > best.matches) ? next : best);
    }
  }
  const words: WordPair[] = [];
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    const relation = rows[i][j].relation;
    words.push({ relation, reference: relation === 'additional' ? null : a[i++].text, recognized: relation === 'missing' ? null : b[j++].text });
  }
  return { kind: 'compared', words };
}
