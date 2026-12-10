// What each English phone may look like in each arm's label space.
//
// Phones are named in ARPAbet without stress digits. For every phone and arm there are two descriptions:
//
//   JUDGED   the labels that count as THIS phone when it is the declared position of a contrast.
//            Strict: a label is listed only when it is a realisation of this phone and of no other
//            phone of a declared contrast. Variants of an accent are included (trilled r, dental t,
//            TRAP as [a]); doubtful labels are left out and fall to "another sound".
//   CONTEXT  the labels tolerated when the phone is only a neighbour. Broad on purpose: the context
//            is the same in the two hypotheses that are compared, so it cannot decide the contrast.
//            It only has to keep an acceptable accent from looking like unrelated speech.
//
// The tables were written from the arms' vocabularies and the labelling conventions of their
// training data (eSpeak en-us for arm A; the IPAPack++ transcription style for arm B), and checked
// on development data only. They are part of the frozen protocol.
//
// Corpus conventions (finding F1 of the ENG-V3-03C-01 review) are handled here and in references.mjs:
// speechocean762's phones are the slots its raters scored, not General American targets. AH also stands
// for the LOT vowel and for weak vowels, post-vocalic R may be absent, stress digit 0 marks nearly every
// monosyllable. So: context sets are broad, post-vocalic R is optional, and a position is judged only
// where its corpus label is unambiguous for the contrast.

export const VOWELS = new Set(['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER', 'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW']);
export const PLOSIVES = new Set(['P', 'B', 'T', 'D', 'K', 'G']);
const slot = (labels, optional = false) => ({ labels, optional });

// ---------------------------------------------------------------- arm A: eSpeak labels, 392 outputs
const A_JUDGED = {
  TH: [[slot(['θ'])]],
  T: [[slot(['t', 'th', 'tʰ', 't̪'])]],
  S: [[slot(['s', 's̪'])]],
  R: [[slot(['ɹ', 'ɻ', 'r', 'ɾ'])]],
  L: [[slot(['l', 'ɫ'])]],
  IH: [[slot(['ɪ', 'ᵻ'])]],
  IY: [[slot(['iː', 'i'])]],
  EH: [[slot(['ɛ', 'e'])]],
  AE: [[slot(['æ', 'a'])]],
  // NURSE: one r-coloured or long central vowel; a following r is the same sound heard twice.
  ER: [[slot(['ɚ', 'ɜː', 'ɜ']), slot(['ɹ'], true)]]
};
/** "tr" is often affricated. Only where T stands before R. */
const A_JUDGED_BEFORE_R = { T: [[slot(['t', 'th', 'tʰ', 't̪', 'tʃ'])]] };
const A_CONTEXT = {
  AA: ['ɑː', 'ɑ', 'ɑːɹ', 'ɒ', 'ɔ', 'ɔː', 'ʌ', 'ɐ', 'a', 'aː'],
  AE: ['æ', 'a', 'ɛ', 'ɐ', 'aː'],
  AH: ['ʌ', 'ə', 'ɐ', 'ɑː', 'ɑ', 'ᵻ', 'ɚ', 'ɔ', 'ɒ', 'a', 'ɪ'],
  AO: ['ɔː', 'ɔ', 'ɑː', 'ɑ', 'ɒ', 'ɔːɹ', 'oːɹ', 'oː', 'o', 'oʊ'],
  AW: ['aʊ', 'au', 'aː', 'a'],
  AY: ['aɪ', 'aɪɚ', 'aɪə', 'ai'],
  EH: ['ɛ', 'e', 'ɛɹ', 'eː', 'æ', 'eə'],
  ER: ['ɚ', 'ɜː', 'ɜ', 'ə', 'ɛɹ', 'ʌ', 'ɐ', 'ɪɹ', 'ʊɹ'],
  EY: ['eɪ', 'eː', 'e', 'ɛɪ'],
  IH: ['ɪ', 'ᵻ', 'i', 'iː', 'ə', 'ɪɹ', 'iə'],
  IY: ['iː', 'i', 'ɪ', 'ɪɹ', 'iə'],
  OW: ['oʊ', 'əʊ', 'oː', 'o', 'ɔː', 'oːɹ', 'ɔ'],
  OY: ['ɔɪ', 'oɪ'],
  UH: ['ʊ', 'ʊɹ', 'uː', 'u', 'ə'],
  UW: ['uː', 'u', 'ʊ', 'ʊɹ', 'ju'],
  B: ['b', 'p'], CH: ['tʃ', 'tɕ'], D: ['d', 'ɾ', 't'], DH: ['ð', 'd', 'z'], F: ['f'], G: ['ɡ', 'k'], HH: ['h', 'x'],
  JH: ['dʒ', 'dʑ'], K: ['k', 'kh', 'kʰ'], L: ['l', 'ɫ', 'əl'], M: ['m'], N: ['n', 'n̩', 'ŋ'], NG: ['ŋ', 'n'], P: ['p', 'ph', 'pʰ'],
  R: ['ɹ', 'ɻ', 'r', 'ɾ'], S: ['s', 's̪', 'z'], SH: ['ʃ', 'ɕ'], T: ['t', 'ɾ', 'ʔ', 'd', 'th', 'tʰ', 't̪'], TH: ['θ', 't', 's', 'f'],
  V: ['v', 'f', 'w', 'ʋ'], W: ['w', 'v', 'ʋ'], Y: ['j'], Z: ['z', 's'], ZH: ['ʒ', 'ʃ']
};
const contextA = phone => (phone === 'ER' ? [slot(A_CONTEXT.ER), slot(['ɹ'], true)] : [slot(A_CONTEXT[phone])]);
/** "tr" and "dr" are often affricated: tolerated in the context as well. */
const A_CONTEXT_BEFORE_R = { T: [slot([...A_CONTEXT.T, 'tʃ'])], D: [slot([...A_CONTEXT.D, 'dʒ'])] };

// ---------------------------------------------------------------- arm B: single IPA characters, 127 outputs
const B_JUDGED = {
  TH: [[slot(['θ'])]],
  T: [[slot(['t', 'ʈ']), slot(['ʰ'], true)]],
  S: [[slot(['s'])]],
  R: [[slot(['ɹ', 'ɻ', 'r', 'ɾ'])]],
  L: [[slot(['l', 'ɭ'])]],
  IH: [[slot(['ɪ'])]],
  IY: [[slot(['i']), slot(['ː'], true)]],
  EH: [[slot(['ɛ', 'e'])]],
  AE: [[slot(['æ', 'a'])]],
  // NURSE is written as a vowel plus the r-colouring mark. Two forms that cannot be the same label sequence:
  // any mid vowel WITH r-colouring (rhotic accents), or a central vowel WITHOUT it (non-rhotic accents).
  ER: [
    [slot(['ə', 'ɜ', 'ɛ', 'ʌ', 'ɐ', 'ɘ', 'ɵ']), slot(['˞', 'ɹ', 'ɻ'])],
    [slot(['ə', 'ɜ', 'ɘ', 'ɵ']), slot(['ː'], true)]
  ]
};
const B_JUDGED_BEFORE_R = { T: [[slot(['t', 'ʈ']), slot(['ʰ', 'ʃ'], true)]] };
const B_CONTEXT = {
  AA: [slot(['ɑ', 'a', 'ɒ', 'ɔ', 'ʌ'])],
  AE: [slot(['æ', 'a', 'ɛ'])],
  AH: [slot(['ʌ', 'ə', 'ɐ', 'a', 'ɑ', 'ɪ', 'ɔ'])],
  AO: [slot(['ɔ', 'ɑ', 'o', 'ɒ'])],
  AW: [slot(['a', 'ɑ', 'æ']), slot(['ʊ', 'w', 'u', 'o'], true)],
  AY: [slot(['a', 'ɑ']), slot(['ɪ', 'i', 'j', 'e'], true)],
  EH: [slot(['ɛ', 'e', 'æ'])],
  ER: [slot(['ə', 'ɜ', 'ɛ', 'ʌ', 'ɐ', 'ɔ', 'o', 'ɑ']), slot(['˞', 'ɹ', 'ɻ'], true)],
  EY: [slot(['e', 'ɛ']), slot(['ɪ', 'i', 'j'], true)],
  IH: [slot(['ɪ', 'i', 'ə', 'e'])],
  IY: [slot(['i', 'ɪ']), slot(['ː'], true)],
  OW: [slot(['o', 'ɔ', 'ə']), slot(['ʊ', 'w', 'u'], true)],
  OY: [slot(['ɔ', 'o']), slot(['ɪ', 'i', 'j'], true)],
  UH: [slot(['ʊ', 'u', 'ə'])],
  UW: [slot(['u', 'ʊ']), slot(['ː'], true)],
  B: [slot(['b', 'p'])], CH: [slot(['t', 'c']), slot(['ʃ', 'ɕ'])], D: [slot(['d', 'ɾ', 't'])], DH: [slot(['ð', 'd', 'z'])], F: [slot(['f'])],
  G: [slot(['g', 'k'])], HH: [slot(['h', 'x'])], JH: [slot(['d', 'ɟ']), slot(['ʒ', 'ʑ'])], K: [slot(['k']), slot(['ʰ'], true)], L: [slot(['l', 'ɭ'])],
  M: [slot(['m'])], N: [slot(['n', 'ŋ'])], NG: [slot(['ŋ', 'n'])], P: [slot(['p']), slot(['ʰ'], true)], R: [slot(['ɹ', 'ɻ', 'r', 'ɾ', '˞'])],
  S: [slot(['s', 'z'])], SH: [slot(['ʃ', 'ɕ'])], T: [slot(['t', 'ɾ', 'ʔ', 'd']), slot(['ʰ'], true)], TH: [slot(['θ', 't', 's', 'f'])],
  V: [slot(['v', 'f', 'w', 'ʋ'])], W: [slot(['w', 'v', 'ʋ'])], Y: [slot(['j'])], Z: [slot(['z', 's'])], ZH: [slot(['ʒ', 'ʃ'])]
};

const B_CONTEXT_BEFORE_R = { T: [slot(['t', 'ɾ', 'ʔ', 'd']), slot(['ʰ', 'ʃ'], true)], D: [slot(['d', 'ɾ', 't']), slot(['ʒ'], true)] };

const copy = variants => variants.map(variant => variant.map(s => ({ labels: [...s.labels], optional: s.optional })));

/** Variants (alternative slot lists) of a phone at the declared position. */
export function judged(arm, phone, { beforeR = false } = {}) {
  const table = arm === 'A' ? A_JUDGED : B_JUDGED, special = arm === 'A' ? A_JUDGED_BEFORE_R : B_JUDGED_BEFORE_R;
  const variants = (beforeR && special[phone]) || table[phone];
  if (!variants) throw new Error(`Arm ${arm}: phone ${phone} cannot be a declared position.`);
  return copy(variants);
}

/** Slots of a phone that is only a neighbour. */
export function context(arm, phone, { beforeR = false } = {}) {
  const special = arm === 'A' ? A_CONTEXT_BEFORE_R : B_CONTEXT_BEFORE_R;
  const slots = (beforeR && special[phone]) || (arm === 'A' ? (A_CONTEXT[phone] && contextA(phone)) : B_CONTEXT[phone]);
  if (!slots) throw new Error(`Arm ${arm}: unknown phone ${phone}.`);
  return copy([slots])[0];
}

export const JUDGEABLE = Object.keys(A_JUDGED);
export const PHONES = Object.keys(A_CONTEXT);

/** Every label named by a table of an arm (for the check against the arm's vocabulary). */
export function tableLabels(arm) {
  const all = new Set();
  const add = slots => slots.forEach(s => s.labels.forEach(label => all.add(label)));
  for (const phone of PHONES) for (const beforeR of [false, true]) add(context(arm, phone, { beforeR }));
  for (const phone of JUDGEABLE) for (const beforeR of [false, true]) judged(arm, phone, { beforeR }).forEach(add);
  return [...all];
}
