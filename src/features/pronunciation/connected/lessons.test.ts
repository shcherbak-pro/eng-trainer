import { expect, it } from 'vitest';
import { createCatalog } from '../../../content/catalog';
import { realMaterials } from '../../../test/content';
import { describeExperimental } from '../../../test/product';
import { practiceGroups } from '../practiceItems';
import { lessonItem, matchesLesson } from '../lessonReference';
import { spokenText } from '../spokenTarget.js';
import { CONNECTED_LESSONS, markedPhrase, sources } from './lessons';

describeExperimental('Connected Speech inventory', () => {
  const groups = practiceGroups(createCatalog(realMaterials));

  it('pins each situation, category, boundary, source and contextual answer', () => {
    expect(CONNECTED_LESSONS.map(l => [l.id, l.category, l.boundaries.join('|'), l.references.join('|'), l.choices[l.answer]])).toEqual([
      ['walk', 'Linking', 'work early', 'linking', 'work early'],
      ['first-step', 'Linking', 'step is', 'linking', 'step is'],
      ['plan', 'Weak forms', 'can start', 'weak', 'Switch from /kæn/ to /kən/'],
      ['agenda', 'Weak forms', 'for today', 'weak', 'A relaxed /ə/ with r'],
      ['practical', 'Reduction', 'want to', 'linking|casual', 'Neither t is heard clearly'],
      ['meeting', 'Assimilation', 'in person', 'place', 'in person'],
      ['lunch', 'Assimilation', 'did you', 'blend|linking', 'did you'],
      ['closing', 'Elision', 'next steps', 'loss', 'The /t/ at the end of “next”'],
      ['teamwork', 'Elision', 'and clear', 'loss|weak', 'The final /d/ in “and” drops out'],
      ['coffee', 'Combined', 'Would you|grab a', 'linking|blend', 'Would you · grab a']
    ]);
    expect(new Set(CONNECTED_LESSONS.map(l => l.source.entryId)).size).toBe(10);
    expect(CONNECTED_LESSONS.find(l => l.id === 'closing')?.question)
      .toContain('the s in “next” and the first s in “steps”');
  });

  it.each(CONNECTED_LESSONS)('resolves $id as one verified whole phrase with Ukrainian text and separate cues', async lesson => {
    const item = lessonItem(groups, lesson.source)!;
    expect(await matchesLesson(lesson.source, item)).toBe(true);
    expect(await matchesLesson(lesson.source, { ...item, target: { ...item.target, text: item.target.text + '?' } })).toBe(false);
    expect(lessonItem([...groups, ...groups], lesson.source)).toBeUndefined();
    expect(item.variants[0].referenceUnavailable).toBeUndefined();
    expect(item.translation).toMatch(/[а-яіїє]/iu);
    const phrase = item.target.text;
    expect(spokenText(phrase)).toBe(phrase);
    expect(phrase).toMatch(/[.?]$/);
    expect(phrase).not.toMatch(/[‿/\[\]]/u);
    const parts = markedPhrase(lesson, phrase);
    expect(parts.map(p => p.text).join('')).toBe(phrase);
    expect(parts.filter(p => p.marked).map(p => p.text)).toEqual(lesson.boundaries);
    expect(new Set(lesson.choices).size).toBe(3);
    for (const field of [lesson.title, lesson.cue, lesson.note, lesson.technique, lesson.question, ...lesson.choices]) {
      expect(field.trim()).toBeTruthy();
    }
    for (const key of lesson.references) expect(sources[key]).toMatch(/University|Phonetics/);
  });

  it('fails closed on missing, partial, duplicated, crossing or unordered pairs', () => {
    const lesson = CONNECTED_LESSONS[0];
    for (const boundaries of [[], ['work ear'], ['work, early'], ['work early', 'early today'], ['early today', 'work early']]) {
      expect(markedPhrase({ ...lesson, boundaries }, 'work early today')).toEqual([]);
    }
    for (const phrase of ['work earlier', 'rework early', 'work, early', 'work early work early']) {
      expect(markedPhrase(lesson, phrase)).toEqual([]);
    }
    expect(markedPhrase(lesson, 'work  early.').map(p => p.text).join('')).toBe('work  early.');
  });
});
