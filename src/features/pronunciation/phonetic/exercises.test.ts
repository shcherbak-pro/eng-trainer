import { beforeAll, expect, it } from 'vitest';
import { describeExperimental } from '../../../test/product';
let PHONETIC_EXERCISES: typeof import('./exercises').PHONETIC_EXERCISES;
let phoneticSourceUrl: typeof import('./exercises').phoneticSourceUrl;
let createListeningDeck: typeof import('./listening').createListeningDeck;

describeExperimental('phonetic lesson content and transient listening deck', () => {
  beforeAll(async () => {
    ({ PHONETIC_EXERCISES, phoneticSourceUrl } = await import('./exercises'));
    ({ createListeningDeck } = await import('./listening'));
  });
  it('locks the six independent identities, exact words, IPA and Ukrainian senses', () => {
    expect(PHONETIC_EXERCISES.map(e => [e.id, ...e.words.map(w => [w.text, w.ipa, w.translation])])).toEqual([
      ['phonetic-ship-sheep', ['ship', '/ʃɪp/', 'корабель'], ['sheep', '/ʃip/', 'вівця']],
      ['phonetic-thin-sin', ['thin', '/θɪn/', 'тонкий'], ['sin', '/sɪn/', 'гріх']],
      ['phonetic-bad-bed', ['bad', '/bæd/', 'поганий'], ['bed', '/bɛd/', 'ліжко']],
      ['phonetic-right-light', ['right', '/raɪt/', 'правильний'], ['light', '/laɪt/', 'світло']],
      ['phonetic-three-tree', ['three', '/θri/', 'три'], ['tree', '/tri/', 'дерево']],
      ['phonetic-vest-west', ['vest', '/vɛst/', 'жилет'], ['west', '/wɛst/', 'захід']]
    ]);
    for (const lesson of PHONETIC_EXERCISES) {
      expect(lesson.accent).toContain('General American');
      expect(lesson.contrast.length).toBeGreaterThan(20);
      expect(lesson.guidance.length).toBeGreaterThan(80);
      expect(lesson.note).toBeTruthy();
      for (const word of lesson.words) {
        expect(word.example.toLowerCase()).toContain(word.text);
        expect(word.source).toBe(`https://en.wiktionary.org/wiki/${word.text}#English`);
      }
    }
  });
  it('balances each four draws per lesson, isolates lesson bags and varies order with randomness', () => {
    const high = createListeningDeck(() => 0.99), low = createListeningDeck(() => 0);
    expect(high.draw('a')).toBe(1); expect(low.draw('a')).toBe(0);
    const deck = createListeningDeck();
    for (let block = 0; block < 50; block++) {
      for (const lesson of PHONETIC_EXERCISES) {
        const draws = Array.from({length:4}, () => deck.draw(lesson.id));
        expect(draws.filter(n => n === 0)).toHaveLength(2);
        expect(draws.filter(n => n === 1)).toHaveLength(2);
      }
    }
  });
  it('attributes every split translation source and contributor history using exact destinations', () => {
    const words = PHONETIC_EXERCISES.flatMap(lesson => [...lesson.words]);
    expect(words.filter(word => word.translationSource).map(word => word.text)).toEqual(['sin', 'bed', 'right', 'light', 'three']);
    for (const word of words) {
      expect(word.history).toBe(`https://en.wiktionary.org/wiki/${word.text}?action=history`);
      if (word.translationSource) {
        expect(word.translationSource).toBe(`https://en.wiktionary.org/wiki/${word.text}/translations`);
        expect(word.translationHistory).toBe(`${word.translationSource}?action=history`);
      }
    }
    for (const path of ['other', 'sin/other', 'sin/translations/mirror', 'sin/translations?download=1', 'sin#English', '../sin', '//example.net', 'sin?redirect=elsewhere']) {
      expect(() => phoneticSourceUrl(path)).toThrow('Unreviewed phonetic source');
      expect(() => phoneticSourceUrl(path, true)).toThrow('Unreviewed phonetic source');
    }
  });
});
