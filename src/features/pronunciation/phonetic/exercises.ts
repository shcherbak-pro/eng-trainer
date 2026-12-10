/** V3-only teaching content. Independent of catalog entries and spoken-target revisions.
 * IPA/meanings checked against the linked Wiktionary English entries (2026-12-10).
 * Lesson text: CC BY-SA 4.0, Wiktionary contributors and Eng Trainer lesson authors.
 * Adapted lexical facts; guidance/examples original. See PHONETIC-TRAINING.md.
 */
export type PhoneticWord = { text: string; ipa: string; translation: string; example: string; source: string; history: string; translationSource?: string; translationHistory?: string };
export type PhoneticExercise = {
  id: string; accent: string; contrast: string; guidance: string; note: string;
  words: readonly [PhoneticWord, PhoneticWord];
};
const entryPaths = ['ship', 'sheep', 'thin', 'sin', 'bad', 'bed', 'right', 'light', 'three', 'tree', 'vest', 'west'];
const translationPaths = ['sin', 'bed', 'right', 'light', 'three'].map(text => `${text}/translations`);
/** Exact reviewed paths only; no caller-controlled navigation to another source or action. */
export function phoneticSourceUrl(path: string, history = false): string {
  if (![...entryPaths, ...translationPaths].includes(path)) throw new Error('Unreviewed phonetic source');
  return 'https://en.wiktionary.org/wiki/' + path + (history ? '?action=history' : '');
}
const word = (text: string, ipa: string, translation: string, example: string): PhoneticWord => {
  const split = translationPaths.includes(`${text}/translations`);
  return { text, ipa, translation, example, source: phoneticSourceUrl(text) + '#English', history: phoneticSourceUrl(text, true),
    ...(split ? { translationSource: phoneticSourceUrl(`${text}/translations`), translationHistory: phoneticSourceUrl(`${text}/translations`, true) } : {}) };
};
const accent = 'General American, broad IPA; /r/ denotes the English approximant, /ɛ/ the DRESS vowel, /i/ the FLEECE vowel.';
export const PHONETIC_EXERCISES: readonly PhoneticExercise[] = [
  {
    id: 'phonetic-ship-sheep', accent, contrast: '/ɪ/ and /i/: vowel quality, not just length.',
    guidance: 'For ship, keep the tongue slightly lower and farther back than for sheep. For sheep, raise the front of the tongue toward the roof of the mouth without touching it. Keep the lips unrounded for both. Simply stretching ship does not make sheep.',
    note: 'Some dictionaries write the sheep vowel /iː/. Duration varies with context.',
    words: [word('ship', '/ʃɪp/', 'корабель', 'The ship is in port.'), word('sheep', '/ʃip/', 'вівця', 'A sheep is in the field.')]
  },
  {
    id: 'phonetic-thin-sin', accent, contrast: '/θ/ and /s/: tongue at the teeth or behind them.',
    guidance: 'For thin, place the tongue tip lightly against the upper front teeth or just between the teeth; let air flow continuously. For sin, keep the tongue behind the teeth and direct air through a narrow groove toward the teeth. Neither sound uses vocal-fold vibration.',
    note: 'Keep the same /ɪn/ ending; change the first sound.',
    words: [word('thin', '/θɪn/', 'тонкий', 'This is thin paper.'), word('sin', '/sɪn/', 'гріх', 'The story is about sin.')]
  },
  {
    id: 'phonetic-bad-bed', accent, contrast: '/æ/ and /ɛ/: a more open or less open front vowel.',
    guidance: 'For bad, lower the jaw and tongue more than for bed. For bed, keep the front of the tongue a little higher. Keep the lips unrounded for both; retain the same b and d sounds.',
    note: 'Many British learner dictionaries use /e/ for the bed vowel. American /æ/ varies by speaker and context.',
    words: [word('bad', '/bæd/', 'поганий', 'That is a bad idea.'), word('bed', '/bɛd/', 'ліжко', 'The bed is near the window.')]
  },
  {
    id: 'phonetic-right-light', accent, contrast: '/r/ and /l/: no tongue-tip contact or contact at the gum ridge.',
    guidance: 'For right, bunch the tongue or curl its tip slightly back without touching the roof of the mouth; do not tap or trill it. For light, touch the tongue tip to the ridge behind the upper teeth and let air pass around the sides. Both sounds use the voice.',
    note: 'Right means correct in this example; light means illumination. English /r/ is not the Ukrainian rolled р.',
    words: [word('right', '/raɪt/', 'правильний', 'That is the right answer.'), word('light', '/laɪt/', 'світло', 'Turn on the light.')]
  },
  {
    id: 'phonetic-three-tree', accent, contrast: '/θr/ and /tr/: continuous air or a brief closure before r.',
    guidance: 'For three, begin with air flowing past the tongue at the front teeth, then move into English r. For tree, briefly stop the air with the tongue at the ridge behind the upper teeth, release it, then move into r. Do not add a vowel between the consonants.',
    note: 'The /tr/ in tree often has a ch-like release in natural English. This is normal variation, not an error.',
    words: [word('three', '/θri/', 'три', 'I have three books.'), word('tree', '/tri/', 'дерево', 'The tree is tall.')]
  },
  {
    id: 'phonetic-vest-west', accent, contrast: '/v/ and /w/: teeth on the lip or rounded lips without tooth contact.',
    guidance: 'For vest, touch the upper front teeth lightly to the lower lip and let air pass with voicing. For west, round the lips and raise the back of the tongue, then glide into the vowel without the teeth touching the lip. Both sounds use the voice.',
    note: 'Vest here has its American meaning: a sleeveless outer garment. In British English it can mean an undershirt.',
    words: [word('vest', '/vɛst/', 'жилет', 'He wears a blue vest.'), word('west', '/wɛst/', 'захід', 'The sun sets in the west.')]
  }
];
