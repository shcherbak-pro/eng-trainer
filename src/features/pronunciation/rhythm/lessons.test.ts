import { expect, it } from 'vitest';
import { createCatalog } from '../../../content/catalog';
import { realMaterials } from '../../../test/content';
import { describeExperimental } from '../../../test/product';
import { practiceGroups } from '../practiceItems';
import { RHYTHM_LESSONS, lessonItem, matchesLesson, thoughtGroups } from './lessons';

describeExperimental('rhythm lesson references', () => {
  const groups = practiceGroups(createCatalog(realMaterials));
  const examples = [
    ["Good morning everyone,","thank you for joining."],
    ["That looks good.","What did you order?"],
    ["I'm thinking of going for a walk later.","Would you like to join me?"],
    ["Before we go further,","let me clarify one thing."],
    ["When people communicate early,","problems are easier to solve."],
    ["If I finish work early,","I'll go for a walk."],
    ["The goal is measurable improvement,","not perfect automation."],
    ["It was great talking to you.","Enjoy the rest of the event."],
    ["Thanks again,","and I’m looking forward to your feedback."],
    ["For me,","balance is about sustainability,","not avoiding hard work."],
  ];

  it('has ten distinct lessons and reference entries', () => {
    expect(new Set(RHYTHM_LESSONS.map(l => l.id)).size).toBe(10);
    expect(new Set(RHYTHM_LESSONS.map(l => l.entryId)).size).toBe(10);
  });

  it.each(RHYTHM_LESSONS.map((lesson, i) => ({lesson, expected: examples[i]})))('reconstructs and authenticates $lesson.title', async ({lesson, expected}) => {
    const item = lessonItem(groups, lesson)!;
    expect(await matchesLesson(lesson, item)).toBe(true);
    expect(item.translation).toBe(realMaterials.phrases.find(p => p.id === lesson.entryId)!.translation);
    expect(item.variants[0].referenceUnavailable).toBeUndefined();
    const parts = thoughtGroups(item.target.text, lesson.cuts);
    expect(parts.map(part => part.trim())).toEqual(expected);
    expect(parts.join('')).toBe(item.target.text);
    const changed = { ...item, target: { ...item.target, text: item.target.text + ' Again.' } };
    expect(await matchesLesson(lesson, changed)).toBe(false);
  });

  it('rejects sparse cut arrays, including holes beside valid positions', () => {
    const text = 'one two three';
    const missingFirst = new Array<number>(2);
    missingFirst[1] = 2;
    const missingLast = new Array<number>(2);
    missingLast[0] = 1;
    for (const cuts of [new Array<number>(1), missingFirst, missingLast]) {
      expect(thoughtGroups(text, cuts)).toEqual([]);
    }
    const dense = thoughtGroups(text, [1, 2]);
    expect(dense).toEqual(['one ', 'two ', 'three']);
    expect(dense.join('')).toBe(text);
  });

  it('rejects missing or ambiguous entries, invalid boundaries and a substituted target', async () => {
    const lesson = RHYTHM_LESSONS[0], item = lessonItem(groups, lesson)!;
    expect(lessonItem([], lesson)).toBeUndefined();
    expect(lessonItem([{id:'phrases:test', title:'', items:[item,item]}], lesson)).toBeUndefined();
    expect(await matchesLesson(lesson, {...item, target:{...item.target, entryId:'another'}})).toBe(false);
    for (const cuts of [[], [0], [3], [-1], [1,1], [2,1], [1.5]]) expect(thoughtGroups('one two three', cuts)).toEqual([]);
    expect(thoughtGroups('  one\t two  three ', [1,2])).toEqual(['  one\t ', 'two  ', 'three ']);
  });
});
