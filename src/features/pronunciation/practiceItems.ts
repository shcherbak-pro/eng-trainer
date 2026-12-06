import type { ContentCatalog } from '../../content/catalog';
import type { IrregularVerb, Phrase, WordIndexItem } from '../../content/types';
import { VERB_FORM_KINDS, phraseTargets, spokenForms, spokenText, verbFormTargets, verbTargets, wordTargets, type SpokenTarget, type SpokenTargetKind } from './spokenTarget.js';

/**
 * What the Pronunciation screen can offer to say, taken from the same catalog as the
 * other screens (ENG-V3-02, stage A). Built-in and imported phrases go through the same
 * rules (spokenTarget.js). A word that belongs to a phrase is practised under its phrase.
 *
 * Since ENG-V3-03A every item also carries what the learning content already says about
 * how its text is pronounced and what it means:
 *
 * - **The transcription is the content's own, or there is none.** Nothing here writes a
 *   transcription, completes one or looks one up. Only the known spelling placeholders
 *   of the built-in logical-200 pack are excluded; matching letters can be valid IPA.
 * - **A transcription is shown for the text it belongs to.** For a part of an entry (the
 *   fixed beginning of a sentence, an example) the entry's transcription is the entry's:
 *   it is shown with the entry, under "From", and not as the transcription of the part,
 *   unless the part is the whole entry without its closing ellipsis.
 * - **An entry with several spoken forms offers each of them.** An irregular verb can be
 *   said as its three forms together, as before, or one form at a time: `variants`.
 */
export type PracticeVariant = {
  target: SpokenTarget;
  /** What this way of saying the entry is, for the choice between them. */
  label: string;
  /** The content's transcription of exactly this text. Empty when the content has none. */
  transcription: string;
  /** Why text-only synthesis cannot provide this reference. The learning text stays visible. */
  referenceUnavailable?: string;
};

export type PracticeItem = {
  /** The first way to say the entry: `variants[0].target`. */
  target: SpokenTarget;
  /** Ukrainian meaning of what is said. Empty when the content has none for exactly this text. */
  translation: string;
  /** The content's transcription of `target.text`. Empty when the content has none. */
  transcription: string;
  /** The entry's own text, when the target is a part or an example of it. */
  source: string;
  /** The entry's own meaning and transcription, shown with `source`. */
  sourceTranslation: string;
  sourceTranscription: string;
  /** Every way to say the entry. One for a phrase or a word; a verb also has its single forms. */
  variants: PracticeVariant[];
};

export type PracticeGroup = { id: string; title: string; items: PracticeItem[] };

export const KIND_LABELS: Record<SpokenTargetKind, string> = {
  text: 'Phrase',
  frame: 'Beginning of a sentence',
  example: 'Example sentence',
  'verb-forms': 'Verb forms',
  'verb-base': 'Base form',
  'verb-past-simple': 'Past simple',
  'verb-past-participle': 'Past participle'
};

export const VERBS_GROUP_ID = 'irregular-verbs';

/**
 * Show supplied content, without guessing its validity from its spelling. In particular,
 * /pen/, /test/ and /ten/ are not placeholders merely because their letters match the word.
 */
export function shownTranscription(transcription: string | null | undefined): string {
  return (transcription ?? '').trim();
}

const ELLIPSIS_AT_END = /^(.*?)\s*(?:…|\.\.\.)[\s.!?]*$/;

/** Whether a sentence frame is the whole entry without its closing ellipsis, so that the entry's transcription is the frame's. */
function frameIsWholeEntry(phrase: Phrase, frame: string): boolean {
  const match = ELLIPSIS_AT_END.exec(phrase.phrase);
  return Boolean(match) && match![1].trim() === frame.trim();
}

function phraseItems(phrase: Phrase): PracticeItem[] {
  const entryTranscription = shownTranscription(phrase.transcription);
  return phraseTargets(phrase).map((target) => {
    let transcription = '';
    let translation = '';
    const own = target.kind === 'text';
    if (own) {
      transcription = entryTranscription;
      translation = phrase.translation;
    } else if (target.kind === 'frame' && frameIsWholeEntry(phrase, target.text)) {
      transcription = entryTranscription;
    } else if (target.kind === 'example') {
      // The example's own translation, where the content gives one.
      translation = (phrase.examples ?? []).find((example) => example.en === target.text)?.ua ?? '';
    }
    return {
      target,
      translation,
      transcription,
      source: own ? '' : phrase.phrase,
      sourceTranslation: own ? '' : phrase.translation,
      // Shown with the entry only where it is not already shown as the transcription of the part.
      sourceTranscription: own || transcription ? '' : entryTranscription,
      variants: [{ target, label: KIND_LABELS[target.kind], transcription }]
    };
  });
}

/** A word that is not practised under a phrase: an imported word, or a word without a link. */
function wordItems(word: WordIndexItem, findPhrase: (id: string) => Phrase | undefined): PracticeItem[] {
  if (word.sourcePhraseId) return [];
  return wordTargets(word, findPhrase).map((target) => {
    const transcription = shownTranscription(word.transcription ?? word.pronunciation);
    return { target, translation: word.meaning, transcription, source: '', sourceTranslation: '', sourceTranscription: '', variants: [{ target, label: 'Word', transcription }] };
  });
}

const FORM_NAMES = ['Base form', 'Past simple', 'Past participle'] as const;

/**
 * The content writes a verb's transcription as one line: "be /biː/ — was/were /wəz, wɜːr/ — been /bɪn/".
 * This reads it back, form by form, and only when the line is exactly that: three parts, each
 * one of the verb's principal forms followed by its transcription between slashes. Anything else
 * gives null, and then no form has a transcription of its own.
 */
export function verbTranscriptions(verb: IrregularVerb): [string, string, string] | null {
  const parts = (verb.transcription ?? '').split(' — ');
  const forms = [verb.base, verb.pastSimple, verb.pastParticiple];
  if (parts.length !== 3) return null;
  const read: string[] = [];
  for (let index = 0; index < 3; index += 1) {
    const part = parts[index].trim();
    const prefix = `${forms[index]} /`;
    if (!part.startsWith(prefix) || !part.endsWith('/') || part.length <= prefix.length) return null;
    const between = part.slice(prefix.length, -1).trim();
    if (!between) return null;
    read.push(between);
  }
  return read as [string, string, string];
}

/**
 * Known generated placeholders in content/packs/logical-200.json. Require the pack's
 * provenance, built-in ID namespace and exact placeholder template. A corrected field,
 * another set, or an imported word with matching letters must keep its supplied IPA.
 * The content-quality ledger can verify a formerly generated value (e.g. bet /bet/).
 * That authored provenance is additive; unverified legacy templates stay excluded.
 */
export function hasKnownPlaceholder(verb: IrregularVerb): boolean {
  return verb.verbSet === 'logical-200' && /^iv200-\d{3}-/.test(verb.id)
    && verb.transcriptionSource !== 'eng-content-quality-01'
    && verb.transcription === [verb.base, verb.pastSimple, verb.pastParticiple].map((form) => `${form} /${form}/`).join(' — ');
}

function verbItem(verb: IrregularVerb): PracticeItem {
  const read = hasKnownPlaceholder(verb) ? null : verbTranscriptions(verb);
  const [together] = verbTargets(verb);
  const variants: PracticeVariant[] = [{ target: together, label: 'All three forms', transcription: read ? verb.transcription.trim() : '' }];

  // Each spoken form, with the transcription that the content gives for exactly that form.
  const principal = [verb.base, verb.pastSimple, verb.pastParticiple];
  const single: { target: SpokenTarget; names: string[]; transcription: string }[] = [];
  for (const target of verbFormTargets(verb)) {
    const index = VERB_FORM_KINDS.indexOf(target.kind as (typeof VERB_FORM_KINDS)[number]);
    let transcription = '';
    if (read) {
      const spoken = spokenForms(principal[index]);
      const pieces = read[index].split(',').map((piece) => piece.trim());
      // "was/were /wəz, wɜːr/": one transcription for each form, in the same order. Where the
      // numbers differ, the content does not say which is which, and its own text is shown whole.
      if (spoken.length === 1) transcription = `/${read[index]}/`;
      else if (pieces.length === spoken.length) transcription = `/${pieces[spoken.indexOf(target.text)]}/`;
      else transcription = `${principal[index]} /${read[index]}/`;
    }
    // A form that is written and pronounced like the one before it is offered once: "cut" for all three.
    const same = single.find((item) => item.target.text === target.text && item.transcription === transcription);
    if (same) {
      if (!same.names.includes(FORM_NAMES[index])) same.names.push(FORM_NAMES[index]);
    } else single.push({ target, names: [FORM_NAMES[index]], transcription });
  }
  const listed = (names: string[]): string => {
    const words = names.map((name, index) => (index === 0 ? name : name.toLowerCase()));
    return words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
  };
  for (const item of single) variants.push({ target: item.target, label: listed(item.names), transcription: item.transcription });

  return { target: together, translation: verb.translation, transcription: variants[0].transcription, source: '', sourceTranslation: '', sourceTranscription: '', variants };
}

export function practiceGroups(catalog: ContentCatalog): PracticeGroup[] {
  const groups = new Map<string, PracticeGroup>();
  const into = (id: string, title: string): PracticeGroup => {
    const group = groups.get(id) ?? { id, title, items: [] };
    groups.set(id, group);
    return group;
  };
  for (const phrase of catalog.phrases) {
    const items = phraseItems(phrase);
    if (items.length) into(`phrases:${phrase.category}`, phrase.category).items.push(...items);
  }
  const phrases = new Map(catalog.phrases.map((phrase) => [phrase.id, phrase]));
  for (const word of catalog.wordIndex) {
    const items = wordItems(word, (id) => phrases.get(id));
    if (items.length) into(`words:${word.category}`, `${word.category}: words`).items.push(...items);
  }

  const result = [...groups.values()];
  if (catalog.irregularVerbs.length) {
    result.push({ id: VERBS_GROUP_ID, title: 'Irregular verbs', items: catalog.irregularVerbs.map(verbItem) });
  }
  // Text-only synthesis cannot choose between supplied pronunciations of the same spelling.
  // Learn only from the material's isolated forms, never infer or substitute a pronunciation.
  const readings = new Map<string, Set<string>>();
  const variants = result.flatMap((group) => group.items.flatMap((item) => item.variants));
  for (const variant of variants) {
    const words = spokenWords(variant.target.text);
    if (words.length !== 1 || !variant.transcription) continue;
    const spelling = words[0].toLowerCase();
    const values = readings.get(spelling) ?? new Set<string>();
    values.add(variant.transcription);
    readings.set(spelling, values);
  }
  const ambiguous = new Set([...readings].filter(([, values]) => values.size > 1).map(([spelling]) => spelling));
  for (const variant of variants) {
    // Includes combined-form references, and occurrences in other entries with missing IPA.
    if (spokenWords(variant.target.text).some((word) => ambiguous.has(word.toLowerCase()))) {
      variant.referenceUnavailable = 'Playback is unavailable: this text contains a written form with different pronunciations in the learning material. This device’s text-to-speech cannot select the intended pronunciation. Use the transcription where supplied.';
    }
  }
  return result;
}

/** Explicit separators split words; apostrophes and internal hyphens stay within a word. */
function spokenWords(text: string): string[] {
  return spokenText(text).match(/[\p{L}\p{N}]+(?:['’\-‐‑][\p{L}\p{N}]+)*/gu) ?? [];
}

/** How many words the learner is asked to say. A target of one word is prepared for the recognizer as a word. */
export function wordCount(text: string): number {
  return spokenWords(text).length;
}
