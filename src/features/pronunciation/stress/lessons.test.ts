import { expect, it } from 'vitest';
import { createCatalog } from '../../../content/catalog';
import { realMaterials } from '../../../test/content';
import { describeExperimental } from '../../../test/product';
import { practiceGroups } from '../practiceItems';
import { lessonItem, matchesLesson } from '../lessonReference';
import { STRESS_LESSONS, correctChoice, sentenceParts, validLesson, writtenChoices } from './lessons';

describeExperimental('Stress Training content', () => {
  const groups = practiceGroups(createCatalog(realMaterials));
  const lexical = [
    ['record-noun', 'rec|ord', 0, '/ˈrɛkɚd/', 'запис'], ['record-verb', 're|cord', 1, '/rɪˈkɔrd/', 'записувати'],
    ['present-noun', 'pres|ent', 0, '/ˈprɛzənt/', 'подарунок'], ['present-verb', 'pre|sent', 1, '/prɪˈzɛnt/', 'представляти'],
    ['object-noun', 'ob|ject', 0, '/ˈɑbdʒɛkt/', 'предмет'], ['object-verb', 'ob|ject', 1, '/əbˈdʒɛkt/', 'заперечувати'],
    ['agenda', 'a|gen|da', 1, '/əˈdʒɛndə/', 'порядок денний'], ['meeting', 'meet|ing', 0, '/ˈmitɪŋ/', 'зустріч, нарада']
  ];
  it('retains the source-checked lexical senses, stress and broad US readings', () => {
    expect(STRESS_LESSONS.flatMap(l => l.section === 'word' ? [[l.id, writtenChoices(l).join('|'), correctChoice(l, 0), l.ipa, l.uk]] : [])).toEqual(lexical);
    expect(new Set(STRESS_LESSONS.map(l => l.id)).size).toBe(13);
  });

  it.each(STRESS_LESSONS)('resolves and reconstructs $title in its complete context', async lesson => {
    const ref = lesson.source;
    let sentence: string;
    if ('entryId' in ref) {
      const item = lessonItem(groups, ref)!;
      expect(await matchesLesson(ref, item)).toBe(true);
      expect(item.variants[0].referenceUnavailable).toBeUndefined();
      sentence = item.target.text;
    } else sentence = ref.text;
    expect(validLesson(lesson, sentence)).toBe(true);
    expect(sentenceParts(sentence).join('')).toBe(sentence);
    if (lesson.section === 'sentence') {
      lesson.situations.forEach((s,i) => {
        expect(writtenChoices(lesson)[correctChoice(lesson,i)]).toBe(s.word);
        expect(s.uk).toMatch(/[а-яіїє]/iu);
      });
    }
  });

  it('rejects isolated playback targets, malformed spelling guides and ambiguous emphasis keys', () => {
    const word = STRESS_LESSONS.find(l => l.section === 'word')!;
    const sentence = STRESS_LESSONS.find(l => l.section === 'sentence')!;
    if (word.section !== 'word' || sentence.section !== 'sentence') throw Error('Missing fixtures');
    expect(validLesson(word, word.word)).toBe(false);
    expect(validLesson(word, 'We kept a note.')).toBe(false);
    for (const fields of [{primary:-1}, {primary:2}, {syllables:['re','cords']}, {ipa:'/rɛkɚd/'}, {ipa:'/ˈrɛˈkɚd/'}, {uk:''}]) {
      expect(validLesson({...word,...fields}, 'We kept a record.')).toBe(false);
    }
    expect(validLesson(sentence, 'I need the report today today.')).toBe(false);
    expect(validLesson({...sentence, situations:[sentence.situations[0], sentence.situations[0]]}, 'I need the report today.')).toBe(false);
    expect(validLesson({...sentence, situations:new Array(2)}, 'I need the report today.')).toBe(false);
  });
});
