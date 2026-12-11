import type { PracticeGroup, PracticeItem } from './practiceItems';
import { targetRevision } from './spokenTarget.js';

export type CatalogReference = { entryId: string; revision: string };

export function lessonItem(groups: PracticeGroup[], lesson: Pick<CatalogReference, 'entryId'>): PracticeItem | undefined {
  // A linked word or an imported duplicate cannot substitute for the selected phrase entry.
  const matches = groups.filter(group => group.id.startsWith('phrases:'))
    .flatMap(group => group.items.filter(item => item.target.entryId === lesson.entryId && item.target.kind === 'text'));
  return matches.length === 1 && matches[0].translation.trim() ? matches[0] : undefined;
}

export async function matchesLesson(lesson: CatalogReference, item: PracticeItem): Promise<boolean> {
  return item.target.kind === 'text' && item.target.entryId === lesson.entryId && await targetRevision(item.target) === lesson.revision;
}
