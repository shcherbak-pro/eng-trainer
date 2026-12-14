import type { StoredRecords, STATE_STORE_NAMES, WriteCondition, WriteOp } from './database';

type StateStore = (typeof STATE_STORE_NAMES)[number];
export type SavedState = Pick<StoredRecords, StateStore>;

/** In-memory queue entry. No reset marker or callback is ever stored. */
export type StateOperation = WriteOp | { type: 'visibleCard'; id: string; wordIds: string[] } | {
  type: 'reset';
  progress: Record<string, unknown>;
  settings: Record<string, unknown>;
  committed: () => void;
};

const selected = 'selectedLearnPassId';
const owns = (record: object, key: string) => Object.prototype.hasOwnProperty.call(record, key);
const related: Record<string, string[]> = {
  hiddenPhrases: ['learnedPhrases', 'favoritePhrases'],
  hiddenWords: ['favoriteWords'],
  hiddenIrregular: ['favoriteIrregular'],
  learnedPhrases: ['hiddenPhrases'],
  favoritePhrases: ['hiddenPhrases'],
  favoriteWords: ['hiddenWords'],
  favoriteIrregular: ['hiddenIrregular']
};

/**
 * Each written record must still equal the last successful read or commit.
 * Additional conditions concern just the referenced row or membership. Their
 * predicates run in the write transaction, against the value at that point in
 * the queue (a previous write, if present, already has its own initial check).
 * Planning a retry starts from scratch. Nothing here advances the saved view.
 */
export function planStateWrite(view: SavedState, batch: StateOperation[]) {
  const checks: WriteCondition[] = [];
  const updates = new Map<string, WriteOp & { store: StateStore }>();
  const ops: WriteOp[] = [];

  function projected(earlier: WriteOp | undefined, initial: unknown): unknown {
    return !earlier ? initial : earlier.type === 'put' ? earlier.value : undefined;
  }

  function requireValue(store: StateStore, key: string, accepts: (value: unknown) => boolean) {
    // Capture the prefix now. A later write must never legitimise an earlier stale action.
    const earlier = updates.get(store + '/' + key);
    checks.push({ store, key, check: actual => accepts(projected(earlier, actual)) });
  }

  function exclude(key: string, ids: string[]) {
    if (ids.length) requireValue('progress', key, list => list === undefined || (Array.isArray(list) && ids.every(id => !list.includes(id))));
  }

  function write(op: WriteOp) {
    ops.push(op);
    const { store, key } = op;
    if (store === 'userCollections' || store === 'userEntries' || (store === 'settings' && key === 'activePage')) return;
    const id = store + '/' + key;
    if (!updates.has(id)) checks.push({ store, key, expected: view[store].get(key) });
    updates.set(id, { ...op, store });
  }

  function reset(intent: Extract<StateOperation, { type: 'reset' }>) {
    // Check key sets as well as values. Enumeration detects insertions and
    // distinguishes a missing key from a stored default, even on an empty tab.
    for (const store of ['progress', 'learnPasses', 'flashcardSessions', 'settings'] as const) {
      const relevant = (key: string) => store !== 'settings' || (key !== 'activePage' && owns(intent.settings, key));
      const initial = new Set([...view[store].keys()].filter(relevant));
      checks.push({ store, check: keys => {
        if (!Array.isArray(keys)) return false;
        const actual = keys.filter(relevant);
        return actual.length === initial.size && actual.every(key => initial.has(key));
      } });
      if (store === 'settings') continue;
      const keys = new Set(initial);
      for (const op of updates.values()) if (op.store === store) keys.add(op.key);
      for (const key of keys) {
        if (store !== 'progress' || !owns(intent.progress, key)) write({ type: 'delete', store, key });
      }
    }
    for (const store of ['progress', 'settings'] as const) {
      for (const [key, value] of Object.entries(intent[store])) write({ type: 'put', store, key, value });
    }
  }

  for (const op of batch) {
    if (op.type === 'reset') {
      reset(op);
      continue;
    }
    if (op.type === 'visibleCard') {
      // A linked word can hide its card even when the phrase itself is visible.
      exclude('hiddenPhrases', [op.id]);
      exclude('hiddenWords', op.wordIds);
      continue;
    }
    const { store, key } = op;
    if (store === 'progress' && key === selected && op.type === 'put' && op.value !== 'default') {
      const target = String(op.value);
      if (!updates.has('learnPasses/' + target)) checks.push({ store: 'learnPasses', key: target, expected: view.learnPasses.get(target) });
      requireValue('learnPasses', target, pass => !!pass && (pass as { id?: unknown }).id === target);
    }
    if (store === 'learnPasses' && op.type === 'delete') {
      if (!updates.has('progress/' + selected)) checks.push({ store: 'progress', key: selected, expected: view.progress.get(selected) });
      requireValue('progress', selected, value => value !== key);
    }
    if (store === 'progress' && op.type === 'put' && Array.isArray(op.value) && owns(related, key)) {
      const before = projected(updates.get(store + '/' + key), view.progress.get(key));
      const old = new Set(Array.isArray(before) ? before : []);
      const added = op.value.filter(id => !old.has(id));
      for (const other of related[key]) exclude(other, added);
    }
    write(op);
  }
  return { ops, checks, updates };
}
