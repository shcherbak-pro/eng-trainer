import { get } from 'svelte/store';
import { userVocabulary } from '../../collections/service';
import { holdState, releaseState } from '../../state';
import { challengeData, commitChallenges, persistenceSettled, requireChallengeSession } from '../../state/persistence';
import type { WriteCondition } from '../../storage/database';
import { LIMITS, readLibrary, samePlan, type Library, type Saved } from './format';
import type { DraftStep } from './material';

export const currentLibrary = (): Library => challengeData === undefined ? { version: 1, items: [] } : readLibrary(challengeData);
export type Action = 'save' | 'resume' | 'start' | 'advance' | 'finish' | 'repeat' | 'remove';

export function transition(library: Library, selected: Saved, action: Action): Library {
  const existing = library.items.find(item => samePlan(item.plan, selected.plan));
  if (existing ? JSON.stringify(existing) !== JSON.stringify(selected) : selected.position !== null || selected.completions !== 0) {
    throw new Error('This run changed. Open its latest saved position.');
  }
  const rest = library.items.filter(item => item !== existing);
  const { position, completions, plan } = selected;
  const length = plan.steps.length;
  const next = { ...selected };
  if (action === 'remove' && existing) return { version: 1, items: rest };
  if (action === 'resume' && existing && position !== null && position < length) {
    // Recheck the run, visibility and collection revision in one transaction.
    return { version: 1, items: [existing, ...rest] };
  }
  if ((action === 'start' && position === null) || (action === 'repeat' && position === length)) next.position = 0;
  else if (action === 'advance' && position !== null && position < length - 1) next.position = position + 1;
  else if (action === 'finish' && position === length - 1) {
    next.position = length;
    next.completions = completions + 1;
  } else if (action !== 'save') throw new Error('This run changed. Check your saved step.');
  if (rest.length >= LIMITS.library) throw new Error('Library full. Export and remove a saved challenge first.');
  return readLibrary({ version: 1, items: [next, ...rest] });
}

export function conditions(steps: DraftStep[]): WriteCondition[] {
  const checks: WriteCondition[] = [];
  const vocabulary = get(userVocabulary);
  const hidden = { hiddenPhrases: new Set<string>(), hiddenWords: new Set<string>(), hiddenIrregular: new Set<string>() };
  for (const { item } of steps) {
    if (item.collection === 'challenge') continue;
    if (item.kind === 'phrase') hidden.hiddenPhrases.add(item.id);
    if (item.kind === 'verb') hidden.hiddenIrregular.add(item.id);
    for (const id of item.wordIds) hidden.hiddenWords.add(id);
    if (!item.collection) continue;
    const collection = vocabulary.collections.find(c => c.id === item.collection);
    if (!collection) throw new Error('Collection missing. Reload before continuing.');
    checks.push({ store: 'userCollections', key: collection.id, expected: collection });
    for (const key of new Set([item.id, ...item.wordIds])) {
      const entry = vocabulary.entries.find(e => e.id === key);
      if (!entry) throw new Error('Item missing. Reload before continuing.');
      // The collection reader reconstructs entries after recovery. Key order
      // can vary without changing this card or its explicit phrase link.
      checks.push({ store: 'userEntries', key, check: raw => {
        const actual = raw as typeof entry | undefined;
        return !!actual && actual.id === key && actual.collectionId === entry.collectionId &&
          actual.kind === entry.kind && actual.english === entry.english && actual.translation === entry.translation &&
          actual.sourcePhraseId === entry.sourcePhraseId && actual.position === entry.position;
      } });
    }
  }
  for (const [key, ids] of Object.entries(hidden)) {
    if (ids.size) checks.push({ store: 'progress', key, check: value =>
      value === undefined || Array.isArray(value) && value.every(id => !ids.has(id)) });
  }
  return checks;
}

export async function saveChange(selected: Saved, steps: DraftStep[], action: Action, stillOpen = () => true) {
  const session = requireChallengeSession();
  const before = challengeData;
  const next = transition(currentLibrary(), selected, action);
  await persistenceSettled();
  requireChallengeSession(session);
  if (!stillOpen()) throw new Error('This challenge was closed.');
  if (holdState() !== 'held') throw new Error('Saving is unavailable. Finish any pending saves and try again.');
  try {
    await commitChallenges(before, next.items.length ? next : undefined, action === 'remove' ? [] : conditions(steps));
    return next;
  } finally {
    releaseState();
  }
}
