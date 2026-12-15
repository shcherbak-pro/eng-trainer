import { get, readonly, writable } from 'svelte/store';
import { readLibrary } from './challengeRecords';
import type { AppStorage } from '../storage/database';
import type { StateOperation } from '../storage/stateConditions';

/**
 * The write side of persistence.
 *
 * The state services change their in-memory state first and then hand the
 * matching storage operations to `persist`. Operations are committed in order.
 * Everything handed over during the same tick goes into one transaction, so a
 * user action that touches several records is saved completely or not at all.
 *
 * `saveStatus` tells the shell what actually happened:
 * - `saved` is set only after the transaction has completed;
 * - `error` keeps failed work visible. A conflict needs a fresh read. Only
 *   transient failures can retry, and reset needs an explicit retry;
 * - `disabled` means the app runs without storage and nothing is saved.
 */
export type SaveStatus =
  | { state: 'idle' }
  | { state: 'saving'; resetCanceled?: boolean }
  | { state: 'saved' }
  | { state: 'error'; message: string; conflict?: boolean }
  | { state: 'disabled' };

export const saveStatus = writable<SaveStatus>({ state: 'idle' });

// Keep the raw record for optimistic comparison. An observed conflict also
// invalidates the in-memory session, even if another tab restores the bytes.
export const CHALLENGE_KEY = 'challengeLibrary';
export const CHALLENGE_RELOAD = 'Saved challenges changed. Finish other saves, close duplicate tabs and reload before continuing.';
const session = /* @__PURE__ */ writable({ conflict: false });
export const challengeSession = /* @__PURE__ */ readonly(session);

/** Only initState calls this, after the entire storage read and connection succeeded. */
export function challengesLoaded(): void {
  session.set({ conflict: false });
}

export function requireChallengeSession(expected = get(session)) {
  if (expected.conflict || expected !== get(session)) {
    throw Object.assign(new Error(CHALLENGE_RELOAD), { kind: 'conflict' });
  }
  return expected;
}

export let challengeData: unknown;
export function hydrateChallenges(value: unknown): void {
  challengeData = value;
}

/** Called under the exclusive state hold. No optimistic UI and no queued
 * replay after failure. The feature can explicitly retry the same step. */
export async function commitChallenges(
  before: unknown, candidate: unknown, conditions: import('../storage/database').WriteCondition[]
): Promise<void> {
  const current = requireChallengeSession();
  if (!storage || !held || conflicted || resetting || before !== challengeData) {
    throw new Error('The saved library changed. Reload and check your challenges.');
  }
  const next = candidate === undefined ? undefined : readLibrary(candidate);
  const op: StateOperation = next === undefined
    ? { type: 'delete', store: 'progress', key: CHALLENGE_KEY }
    : { type: 'put', store: 'progress', key: CHALLENGE_KEY, value: next };
  try {
    await storage.write([op], [
      { store: 'progress', key: CHALLENGE_KEY, expected: before }, ...conditions
    ]);
  } catch (error) {
    if ((error as { kind?: unknown } | null)?.kind === 'conflict') session.set({ conflict: true });
    throw error;
  }
  requireChallengeSession(current);
  challengeData = next;
}

let storage: AppStorage<StateOperation> | null = null;
let queue: StateOperation[] = [];
let scheduled = false;
let running: Promise<void> | null = null;
let conflicted = false;
let resetting = false;

/** Called once at startup, after the saved state has been loaded. */
export function connectStorage(next: AppStorage): void {
  storage = next;
  queue = [];
  conflicted = resetting = false;
  saveStatus.set({ state: 'idle' });
}

/** The app keeps working in memory, and the shell says so. */
export function disablePersistence(): void {
  if (__ENG_BACKUP__) hydrateChallenges(undefined);
  storage = null;
  queue = [];
  conflicted = resetting = false;
  saveStatus.set({ state: 'disabled' });
}

/**
 * A hold on changes, for the recovery from a backup (ENG-V3-R1A-RC3). Only the preview
 * supports recovery. Both products protect pending resets.
 *
 * A recovery replaces the saved state under the running application. From the moment its
 * transaction is started until the application has loaded the recovered state, the state in
 * memory is not the state to save, and a change made to it could only be lost.
 *
 * `holdChanges` closes that time at its start, in one synchronous step. It answers:
 * - `held`: nothing was queued, scheduled or being written, and from now on the state
 *   services accept no change: each asks `changesHeld` before it touches its state.
 *   Nothing is written either, whoever asks;
 * - `unsaved`: something is still queued, scheduled or being written. Nothing is held;
 * - `unavailable`: there is no storage to save to, or changes are held already.
 *
 * So a change is either accepted and handed to storage before the hold, or not accepted at
 * all. None is accepted and then dropped. `releaseChanges` ends the hold.
 */
export type ChangeHold = 'held' | 'unsaved' | 'unavailable';

let held = false;

export function changesHeld(): boolean {
  return held || resetting;
}

export function holdChanges(): ChangeHold {
  if (held || !storage) return 'unavailable';
  if (queue.length || scheduled || running) return 'unsaved';
  // Recovery is preview-only. The stable tab pauses only for its own pending reset.
  if (__ENG_BACKUP__) held = true;
  return 'held';
}

export function releaseChanges(): void {
  held = false;
  // Nothing is queued under a hold unless a caller did not ask first. Its change is written now.
  if (storage && queue.length) void flush();
}

/** A reset is last in this tab until its transaction settles. Keep the
 * pre-reset screen (including any unsaved work) until the commit callback. */
export function persistReset(intent: Extract<StateOperation, { type: 'reset' }>): void {
  if (__ENG_BACKUP__ && get(session).conflict) return;
  if (!storage || held || resetting || conflicted) return;
  persist([intent]);
}

/** Queue only a condition, in the same turn as the deck answer or its Undo. */
export function queueCardVisibility(id: string, wordIds: string[]): boolean {
  if (held || resetting) return false;
  persist([{ type: 'visibleCard', id, wordIds }]);
  return true;
}

export function persist(ops: StateOperation[]): void {
  if (!storage || !ops.length) return;

  let resetCanceled = false;
  {
    // After a transient failure only an explicit retry or confirmation may
    // reset. Any new write, even a page hint, keeps the earlier edits.
    const confirming = ops.some(op => op.type === 'reset');
    if (!resetting) {
      resetCanceled = !confirming && queue.some(op => op.type === 'reset');
      queue = queue.filter(op => op.type !== 'reset');
    }
    if (confirming) resetting = true;
  }
  queue.push(...ops);
  if (conflicted) return;
  if (resetCanceled) saveStatus.set({ state: 'saving', resetCanceled: true });
  else saveStatus.set({ state: 'saving' });

  if (__ENG_BACKUP__ && held) return;
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    void flush();
  });
}

function flush(): Promise<void> {
  running ??= commitQueue().finally(() => {
    running = null;
  });
  return running;
}

async function commitQueue(): Promise<void> {
  if (conflicted) return;
  while (storage && queue.length) {
    const batch = queue;
    queue = [];

    try {
      await storage.write(batch);
    } catch (error) {
      // Keep the failed operations first, so a retry replays them in order.
      queue = [...batch, ...queue];
      resetting = false;
      if ((error as { kind?: unknown } | null)?.kind === 'conflict') {
        conflicted = true;
        saveStatus.set({ state: 'error', conflict: true, message: (error as Error).message });
        return;
      }
      saveStatus.set({ state: 'error', message: error instanceof Error ? error.message : String(error) });
      return;
    }
    for (const op of batch) {
      if (op.type !== 'reset') continue;
      resetting = false;
      op.committed();
    }
  }

  if (storage) saveStatus.set({ state: 'saved' });
}

/** Tries to save the changes that could not be saved before. */
export function retrySave(): Promise<void> {
  if (!storage || !queue.length) return Promise.resolve();
  if (__ENG_BACKUP__ && held) return Promise.resolve();
  if (conflicted) return Promise.resolve();
  resetting = queue.some(op => op.type === 'reset');
  saveStatus.set({ state: 'saving' });
  return flush();
}

/** Resolves when no write is scheduled or running. Used by tests. */
export async function persistenceSettled(): Promise<void> {
  await Promise.resolve();
  while (running) await running;
}
