import { lessonItem, matchesLesson, type CatalogReference } from '../lessonReference';
import type { PracticeGroup } from '../practiceItems';

type Example = CatalogReference & {
  translation: string;
  name: string;
  cue: string;
  points: string;
};

// Hand-drawn teaching shapes. Neither their horizontal positions nor their
// heights represent measurements, speech synthesis or word boundaries.
export const EXAMPLES: readonly Example[] = [
  {
    entryId: 'small-talk-meet-02', revision: 'a7c6c3bbffbd', translation: 'Чим ви займаєтеся?',
    name: 'Falling', points: '4,15 55,12 90,9 116,33',
    cue: 'At a first meeting, ask about someone’s work. Let your pitch fall on the last “do”.'
  },
  {
    entryId: 'small-talk-coffee-02', revision: '057729466ec0', translation: 'Це місце зайняте?',
    name: 'Rising', points: '4,22 56,24 82,28 116,6',
    cue: 'You’re checking before sitting down. Try a gentle rise at the end of “taken”.'
  },
  {
    entryId: 'small-talk-coffee-01', revision: 'd65967e6c723', translation: 'Хочете випити кави?',
    name: 'Fall-rise', points: '4,13 63,11 90,34 116,16',
    cue: 'Leave room for your friend to decline. Try dipping and lifting your pitch on “coffee”.'
  },
  {
    entryId: 'small-talk-meet-06', revision: '7120709c7444',
    translation: 'Дуже приємно нарешті познайомитися з вами особисто.',
    name: 'Rise-fall', points: '4,26 27,5 47,30 80,26 116,32',
    cue: 'You’ve only met online until now. For an enthusiastic greeting, sweep up and down on “great”, then finish more quietly.'
  },
  {
    entryId: 'conditionals-first-01', revision: '8e2dbd1c8fc2',
    translation: 'Якщо я закінчу роботу раніше, то піду на прогулянку.',
    name: 'Continuation', points: '4,27 34,24 52,9 65,21 90,17 116,34',
    cue: 'Lift slightly on “early” to signal more to come. Let “walk” fall to complete the plan.'
  },
  {
    entryId: 'topic-leadership-015-for-me-leadership-is-about-i', revision: '1a22a7953d5c',
    translation: 'Для мене лідерство — це доброчесність, відповідальність і співпереживання.',
    name: 'List', points: '4,26 28,9 42,27 67,8 78,23 93,14 116,34',
    cue: 'Try a lift on “integrity” and “accountability”. Finish lower on “empathy” to close the list.'
  },
  {
    entryId: 'small-talk-meeting-03', revision: '5f2f33044943', translation: 'У вас був насичений ранок?',
    name: 'Contrastive emphasis', points: '4,25 43,26 65,5 84,29 116,23',
    cue: 'After hearing about a quiet day, try a pitch peak on “busy”. If you mean the morning specifically, move that peak to “morning”.'
  }
];

export async function verifiedExamples(groups: PracticeGroup[]) {
  const options = [];
  for (const example of EXAMPLES) {
    const item = lessonItem(groups, example);
    if (!item || item.translation.normalize('NFC').trim() !== example.translation) continue;
    try {
      if (!await matchesLesson(example, item)) continue;
    } catch { continue; }
    const group = groups.find(g => g.items.includes(item))!;
    options.push({ example, item, groupId: group.id, position: group.items.indexOf(item) });
  }
  return options;
}
