// The declared contrasts, and the rules that say which positions of a reference are judged.
// The rules look at the reference text and its phones only: never at audio, ratings or model output.
// Part of the frozen protocol.
import { VOWELS } from './lib/phones.mjs';

/**
 * At most six contrasts. `evidence` says what the approved public data can show for it:
 *   S   recordings of both words of a minimal pair exist (Speech Commands), so recall can be measured
 *   F   only correct speech and a handful of annotated learner errors exist: false positives can be
 *       measured, recall cannot, and the contrast can therefore end no better than INCONCLUSIVE
 */
export const CONTRASTS = Object.freeze([
  { id: 'th-t', example: 'three / tree', phones: ['TH', 'T'], evidence: 'S' },
  { id: 'eh-er', example: 'bed / bird', phones: ['EH', 'ER'], evidence: 'S' },
  { id: 'ih-iy', example: 'ship / sheep', phones: ['IH', 'IY'], evidence: 'F' },
  { id: 'th-s', example: 'thin / sin', phones: ['TH', 'S'], evidence: 'F' },
  { id: 'ae-eh', example: 'bad / bed', phones: ['AE', 'EH'], evidence: 'F' },
  { id: 'r-l', example: 'right / light', phones: ['R', 'L'], evidence: 'F' }
]);

/** Words of Speech Commands that carry a declared contrast, as one-word references. */
export const WORDS = Object.freeze({
  three: ['TH', 'R', 'IY1'], tree: ['T', 'R', 'IY1'], bed: ['B', 'EH1', 'D'], bird: ['B', 'ER1', 'D'], cat: ['K', 'AE1', 'T'],
  six: ['S', 'IH1', 'K', 'S'], sheila: ['SH', 'IY1', 'L', 'AH0'], seven: ['S', 'EH1', 'V', 'AH0', 'N'], right: ['R', 'AY1', 'T'], left: ['L', 'EH1', 'F', 'T']
});

/** Words with a weak form: their sounds are reduced in ordinary correct speech, so they are not judged. */
export const WEAK_FORM_WORDS = new Set(('A AM AN AND ARE AS AT BE BEEN BUT CAN COULD DO DOES FOR FROM HAD HAS HAVE HE HER HIM HIS I IN IS IT ITS ME MUST MY OF ON OR ' +
  'OUR SHALL SHE SHOULD SO SOME THAN THAT THE THEIR THEM THEN THERE THEY THIS TO US WAS WE WERE WHAT WHEN WHERE WHICH WHO WILL WITH WOULD YOU YOUR').split(' '));

const base = phone => phone.replace(/[0-2]$/, '');

/**
 * The reference of a recording: one entry per phone.
 * `optional` marks an r after a vowel that is not followed by a vowel in its word (absent in non-rhotic accents).
 * @param {{ text: string, phones: string[] }[]} words
 */
export function flatten(words) {
  const flat = [];
  words.forEach((word, w) => {
    const vowels = word.phones.filter(phone => VOWELS.has(base(phone))).length;
    word.phones.forEach((label, i) => {
      const phone = base(label), nextInWord = i + 1 < word.phones.length ? base(word.phones[i + 1]) : null, previousInWord = i > 0 ? base(word.phones[i - 1]) : null;
      flat.push({
        phone, word: w, index: i, text: word.text.toUpperCase(), nextInWord, previousInWord,
        stressed: VOWELS.has(phone) && (/1$/.test(label) || vowels === 1),
        optional: phone === 'R' && previousInWord !== null && VOWELS.has(previousInWord) && !(nextInWord && VOWELS.has(nextInWord)),
        beforeR: nextInWord === 'R'
      });
    });
  });
  return flat;
}

const not = (value, ...list) => !list.includes(value);
/** For each expected phone: the alternatives it is compared with, and where the position may be judged. */
const RULES = {
  IH: [{ contrast: 'ih-iy', alternative: 'IY', where: p => p.stressed && not(p.nextInWord, 'R', 'NG') }],
  IY: [{ contrast: 'ih-iy', alternative: 'IH', where: p => p.stressed && not(p.nextInWord, 'R') }],
  EH: [
    { contrast: 'ae-eh', alternative: 'AE', where: p => p.stressed && not(p.nextInWord, 'R') },
    { contrast: 'eh-er', alternative: 'ER', where: p => p.stressed && not(p.nextInWord, 'R') }
  ],
  AE: [{ contrast: 'ae-eh', alternative: 'EH', where: p => p.stressed && not(p.nextInWord, 'M', 'N', 'NG', 'R') }],
  ER: [{ contrast: 'eh-er', alternative: 'EH', where: p => p.stressed && not(p.next, 'R', 'ER') }],
  TH: [
    { contrast: 'th-t', alternative: 'T', where: p => not(p.previous, 'S', 'Z', 'T', 'D', 'TH', 'DH') && not(p.next, 'S', 'Z', 'T', 'D', 'TH', 'DH') },
    { contrast: 'th-s', alternative: 'S', where: p => not(p.previous, 'S', 'Z', 'T', 'D', 'TH', 'DH') && not(p.next, 'S', 'Z', 'T', 'D', 'TH', 'DH') }
  ],
  T: [{ contrast: 'th-t', alternative: 'TH', where: p => p.index === 0 && (VOWELS.has(p.nextInWord) || p.nextInWord === 'R' || p.nextInWord === 'W') && not(p.previous, 'S', 'Z', 'T', 'D', 'TH', 'DH') }],
  S: [{ contrast: 'th-s', alternative: 'TH', where: p => p.index === 0 && VOWELS.has(p.nextInWord) && not(p.previous, 'S', 'Z', 'SH', 'ZH', 'TH', 'DH', 'CH', 'JH') }],
  R: [{ contrast: 'r-l', alternative: 'L', where: p => VOWELS.has(p.nextInWord) }],
  L: [{ contrast: 'r-l', alternative: 'R', where: p => VOWELS.has(p.nextInWord) }]
};

/**
 * Every position of a reference that is judged, with its expected and alternative phone.
 * @returns {{ at: number, expected: string, alternative: string, contrast: string }[]}
 */
export function positions(flat) {
  const out = [];
  flat.forEach((entry, at) => {
    if (WEAK_FORM_WORDS.has(entry.text)) return;
    const p = { ...entry, previous: at > 0 ? flat[at - 1].phone : null, next: at + 1 < flat.length ? flat[at + 1].phone : null };
    for (const rule of RULES[entry.phone] ?? []) if (rule.where(p)) out.push({ at, expected: entry.phone, alternative: rule.alternative, contrast: rule.contrast });
  });
  return out;
}

/** The one-word reference of a Speech Commands contrast word. */
export const wordReference = word => flatten([{ text: word, phones: WORDS[word] }]);

/**
 * Which other contrast word is a recording of "the alternative sound truly produced" for a position:
 * the word whose phones are the reference with the alternative at that position.
 */
export function substitutionWord(word, position) {
  const swapped = WORDS[word].map(base);
  swapped[position.at] = position.alternative;
  return Object.keys(WORDS).find(other => other !== word && WORDS[other].map(base).join(' ') === swapped.join(' ')) ?? null;
}

/**
 * What a speechocean762 rating says about a judged phone.
 * The phone rating is the mean of the raters' marks (2 correct, 1 accented, 0 wrong or missing).
 */
export function ratingRole(accuracy, annotated, alternative) {
  if (accuracy >= 2) return 'correct';
  if (accuracy >= 1) return 'accented';
  if (accuracy <= 0.5) return annotated === alternative ? 'error-alternative' : 'error-other';
  return 'unclear';
}
