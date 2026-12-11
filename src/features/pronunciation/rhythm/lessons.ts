import type { PracticeGroup, PracticeItem } from '../practiceItems';
import { targetRevision } from '../spokenTarget.js';

export type RhythmLesson = {
  id: string;
  entryId: string;
  revision: string;
  title: string;
  /** Split before these zero-based whitespace-delimited words in the catalog text. */
  cuts: readonly number[];
  guidance: string;
};

export const RHYTHM_LESSONS: readonly RhythmLesson[] = [
  { id: 'welcome', entryId: 'presentation-phrase-001', revision: 'fc323b247dac',
    title: 'Welcoming a group', cuts: [3], guidance: 'Greet the listeners, then thank them for coming.' },
  { id: 'lunch', entryId: 'small-talk-coffee-04', revision: '18f07447eec7',
    title: 'Asking about lunch', cuts: [3], guidance: 'Make the observation first. Let the question follow as a second thought.' },
  { id: 'weekend', entryId: 'small-talk-weekend-05', revision: 'c5d10779517e',
    title: 'Inviting someone along', cuts: [8], guidance: 'Describe your plan, then turn it into an invitation.' },
  { id: 'clarify', entryId: 'presentation-phrase-025', revision: '030b5ca22fb5',
    title: 'Clarifying a point', cuts: [4], guidance: 'Set the discussion aside for a moment, then introduce the point to clarify.' },
  { id: 'trust', entryId: 'topic-teamwork-004-when-people-communicate-earl', revision: '74f871d2d40b',
    title: 'Connecting cause and result', cuts: [4], guidance: 'Keep the opening condition together. Follow it with the result.' },
  { id: 'walk', entryId: 'conditionals-first-01', revision: '8e2dbd1c8fc2',
    title: 'Making a plan', cuts: [5], guidance: 'Say the condition as one idea, then say what you plan to do.' },
  { id: 'contrast', entryId: 'presentation-phrase-050', revision: '94ab1ece46be',
    title: 'Contrasting two goals', cuts: [5], guidance: 'Name the goal, then bring out the contrasting idea.' },
  { id: 'farewell', entryId: 'small-talk-event-06', revision: 'b73ad3168990',
    title: 'Saying goodbye', cuts: [6], guidance: 'Close the conversation, then offer a good wish.' },
  { id: 'feedback', entryId: 'presentation-phrase-080', revision: 'fb1ebaaa96ab',
    title: 'Closing a presentation', cuts: [2], guidance: 'Give thanks, then invite a response.' },
  { id: 'balance', entryId: 'topic-work-life-balance-015-for-me-balance-is-about-sust', revision: 'ca69ed105133',
    title: 'Giving a personal view', cuts: [2, 6], guidance: 'Introduce your viewpoint, give your definition, then say what you would leave out.' }
];

export function lessonItem(groups: PracticeGroup[], lesson: RhythmLesson): PracticeItem | undefined {
  // A linked word or an imported duplicate cannot substitute for the selected phrase entry.
  const matches = groups.filter(group => group.id.startsWith('phrases:'))
    .flatMap(group => group.items.filter(item => item.target.entryId === lesson.entryId && item.target.kind === 'text'));
  return matches.length === 1 && matches[0].translation.trim() ? matches[0] : undefined;
}

export async function matchesLesson(lesson: RhythmLesson, item: PracticeItem): Promise<boolean> {
  return item.target.kind === 'text' && item.target.entryId === lesson.entryId && await targetRevision(item.target) === lesson.revision;
}

/** Preserve every source character, including the whitespace before the next group. */
export function thoughtGroups(text: string, cuts: readonly number[]): string[] {
  const words = [...text.matchAll(/\S+/gu)];
  if (!cuts.length) return [];
  for (const [i, cut] of cuts.entries()) {
    if (!Number.isInteger(cut) || cut <= (cuts[i - 1] ?? 0) || cut >= words.length) return [];
  }
  const offsets = [0, ...cuts.map(cut => words[cut].index!), text.length];
  return offsets.slice(1).map((end, i) => text.slice(offsets[i], end));
}
