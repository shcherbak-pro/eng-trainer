import { LIMITS, type Activity } from './format';
import { canListen, eligible, type DraftStep, type Item } from './material';

export type Preference = Activity | 'mixed';
export const identity = (item: Item) => item.collection
  ? JSON.stringify([item.kind, item.english, item.translation]) : JSON.stringify([item.kind, item.id]);

export function candidates(source: Item[], preference: Preference = 'mixed') {
  const distinct = new Map<string, Item>();
  for (const item of source) {
    if (!eligible(item) || preference === 'listen' && !canListen(item)) continue;
    if (!distinct.has(identity(item))) distinct.set(identity(item), item);
  }
  return [...distinct.values()];
}

export function propose(source: Item[], size: number, preference: Preference, surprise: boolean, random = Math.random): DraftStep[] {
  if (!Number.isInteger(size) || size < 1 || size > LIMITS.steps) throw new Error('Invalid challenge size.');
  const pool = candidates(source, preference);
  const result: DraftStep[] = [];
  while (result.length < size && pool.length) {
    const [item] = pool.splice(surprise ? Math.floor(random() * pool.length) : 0, 1);
    const listen = preference === 'listen' || preference === 'mixed' && canListen(item) &&
      (surprise ? random() < 0.5 : result.length % 2 === 1);
    result.push({ item, action: listen ? 'listen' : 'recall' });
  }
  return result;
}
