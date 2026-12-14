import { openDB, unwrap, type IDBPDatabase, type IDBPTransaction } from 'idb';
import { planStateWrite, type StateOperation, type SavedState } from './stateConditions';

/**
 * IndexedDB access for the application.
 *
 * This is the only module that touches IndexedDB. It knows the database name,
 * the object stores and how to run transactions. It does not know what the
 * stored values mean: the state services own and validate them.
 *
 * Each product has its own database (ENG-V3-01). The product is fixed when the
 * application is built (see src/product.d.ts), never by the address it runs at:
 *
 * - stable-v2:       `eng-trainer-v2`, version 2, the six stores below;
 * - experimental-v3: `eng-trainer-v3`, a new lineage that starts at version 1 with
 *                    the same six stores plus `meta`.
 *
 * A build opens only its own database. Two names on one origin separate the data
 * logically; they are not a security boundary and give no separate durability.
 */

export const DATABASE_NAME = __ENG_DATABASE__;
export const DATABASE_VERSION = __ENG_PRODUCT__ === 'experimental-v3' ? 1 : 2;

/** Every store uses explicit string keys (`put(value, key)`). */
export const STATE_STORE_NAMES = ['progress', 'learnPasses', 'flashcardSessions', 'settings'] as const;
export const STORE_NAMES = [...STATE_STORE_NAMES, 'userCollections', 'userEntries'] as const;
export type StoreName = (typeof STORE_NAMES)[number];

/**
 * The extra store of the experimental database. It holds facts about the database
 * itself, not learning state, so `readAll()` and the state services never see it.
 */
export const META_STORE_NAME = 'meta';
/** Keys written once, when the experimental database is created. */
export const META_SCHEMA_KEY = 'schema';
export const META_CREATED_AT_KEY = 'createdAt';

/** Optimistic concurrency checks, read inside the same transaction as the writes. */
export type WriteCondition =
  | { store: StoreName; key: string; expected: unknown }
  | { store: StoreName; key?: string; expected?: never; check: (value: unknown) => boolean };

export type WriteOp =
  | { type: 'put'; store: StoreName; key: string; value: unknown }
  | { type: 'delete'; store: StoreName; key: string };

/** Everything saved in the database: one key → value map per store. */
export type StoredRecords = Record<StoreName, Map<string, unknown>>;

export type StorageOperation = 'open' | 'read' | 'write';

/**
 * Why a storage operation failed, so the interface can give the right advice:
 * - `conflict`: another tab or session changed the record first (reload, then retry);
 * - `quota`: the browser refused to store more data for this site;
 * - `failure`: anything else (aborted transaction, unavailable database, ...).
 */
export type StorageFailureKind = 'conflict' | 'quota' | 'failure';

/** A guarded write found that the saved record no longer matches what this tab saw. */
export class StorageConflictError extends Error {
  constructor() {
    super('Saved data changed in another session.');
    this.name = 'StorageConflictError';
  }
}

/** The caller abandoned a request, or a newer request replaced it. Not a storage failure. */
export class StorageAbortError extends Error {
  constructor(message = 'Opening the browser storage was cancelled.') {
    super(message);
    this.name = 'AbortError';
  }
}

export class StorageError extends Error {
  readonly operation: StorageOperation;
  readonly kind: StorageFailureKind;
  readonly cause: unknown;

  constructor(operation: StorageOperation, cause: unknown) {
    const detail = cause instanceof Error ? cause.message : String(cause ?? 'unknown error');
    super(`IndexedDB ${operation} failed: ${detail}`);
    this.name = 'StorageError';
    this.operation = operation;
    this.cause = cause;
    this.kind = cause instanceof StorageConflictError
      ? 'conflict'
      : (cause as { name?: unknown } | null)?.name === 'QuotaExceededError' ? 'quota' : 'failure';
  }
}

export interface AppStorage<Operation = WriteOp> {
  /**
   * Reads every saved record in one read-only transaction.
   * A record that was never saved is simply absent from the result.
   * A failed read rejects with a `StorageError`; it never looks like "empty".
   */
  readAll(): Promise<StoredRecords>;
  /**
   * Applies the operations in one read-write transaction.
   * Resolves only after the transaction has completed. If anything fails, the
   * transaction is aborted, nothing is saved and the promise rejects.
   */
  write(ops: Operation[], conditions?: WriteCondition[]): Promise<void>;
  close(): void;
}

/**
 * Cleans up a transaction after its first failure has been caught.
 *
 * The caught error is the one that is reported to the caller, wrapped in a
 * `StorageError`. What is released here are only the consequences of that same
 * failure: the transaction is aborted if it is still open (a request that could
 * not even be issued does not abort it by itself), and the other requests and
 * the completion promise of this transaction, which now reject too, get a
 * handler so they do not surface as unhandled rejections. Promises of other
 * transactions are never touched.
 */
function releaseAfterFailure(
  tx: Pick<IDBPTransaction, 'abort' | 'done'> | undefined,
  pending: Promise<unknown>[]
): void {
  if (!tx) return;

  try {
    tx.abort();
  } catch {
    // The transaction has already finished or was aborted by the browser.
  }

  for (const promise of [...pending, tx.done]) promise.catch(() => undefined);
}

/**
 * A closed tab can stop issuing requests and never reach catch. IndexedDB can
 * then commit the prefix. As in recovery, queue a guaranteed duplicate first.
 * The only error we suppress is that duplicate, after the last write is queued.
 * Use the existing v3 schema key so even a stop inside the guard changes nothing.
 */
async function writeExperimentalBatch(db: IDBPDatabase, ops: WriteOp[], conditions: WriteCondition[]) {
  const stores = new Set<string>([META_STORE_NAME, ...ops.map(op => op.store), ...conditions.map(c => c.store)]);
  let tx: IDBPTransaction<unknown, string[], 'readwrite'> | undefined;
  const pending: Promise<unknown>[] = [];
  try {
    tx = db.transaction([...stores], 'readwrite');
    pending.push(tx.done);
    const meta = tx.objectStore(META_STORE_NAME);
    const schema = meta.get(META_SCHEMA_KEY);
    pending.push(schema);
    for (const condition of conditions) {
      const store = tx.objectStore(condition.store);
      pending.push(condition.key === undefined ? store.getAllKeys() : store.get(condition.key));
    }
    const [version, ...values] = await Promise.all(pending.slice(1));
    if (version !== DATABASE_VERSION) throw new Error('Invalid storage schema');
    conditions.forEach((condition, i) => {
      const matches = 'check' in condition
        ? condition.check(values[i])
        : JSON.stringify(values[i]) === JSON.stringify(condition.expected);
      if (!matches) throw new StorageConflictError();
    });

    const guard = unwrap(meta).add(DATABASE_VERSION, META_SCHEMA_KEY);
    guard.onsuccess = () => guard.transaction!.abort();
    for (const op of ops) {
      const store = tx.objectStore(op.store);
      pending.push(op.type === 'put' ? store.put(op.value, op.key) : store.delete(op.key));
    }
    guard.onerror = event => {
      if (guard.error?.name !== 'ConstraintError') return;
      event.preventDefault();
      event.stopPropagation();
    };
    await Promise.all(pending);
  } catch (error) {
    releaseAfterFailure(tx, pending);
    throw new StorageError('write', error);
  }
}

/**
 * Stable has no metadata key. Read one primary key per store under the same
 * write lock as the checks, so only a genuinely empty database can bootstrap.
 * Never use put for either add. No existing row can be replaced by the guard.
 */
async function writeStableBatch(db: IDBPDatabase, ops: WriteOp[], conditions: WriteCondition[]) {
  let tx: IDBPTransaction<unknown, StoreName[], 'readwrite'> | undefined;
  const pending: Promise<unknown>[] = [];
  try {
    // Keep a non-optional reference for request callbacks and a handle for cleanup.
    const transaction = tx = db.transaction([...STORE_NAMES], 'readwrite');
    pending.push(transaction.done);
    const keys = STORE_NAMES.map(name => {
      const request = transaction.objectStore(name).getAllKeys(undefined, 1);
      pending.push(request);
      return request;
    });
    const checks = conditions.map(condition => {
      const store = transaction.objectStore(condition.store);
      const request = condition.key === undefined ? store.getAllKeys() : store.get(condition.key);
      pending.push(request);
      return request;
    });
    const [firstKeys, values] = await Promise.all([Promise.all(keys), Promise.all(checks)]);
    conditions.forEach((condition, i) => {
      const matches = 'check' in condition
        ? condition.check(values[i])
        : JSON.stringify(values[i]) === JSON.stringify(condition.expected);
      if (!matches) throw new StorageConflictError();
    });

    const index = firstKeys.findIndex(list => list.length !== 0);
    const empty = index === -1;
    const anchor = transaction.objectStore(empty ? 'progress' : STORE_NAMES[index]);
    const key = empty ? 'learnedPhrases' : firstKeys[index][0];
    // The only possible residue before the duplicate is a standard empty
    // list. On completion, cleanup precedes even a real learned-list write.
    if (empty) pending.push(anchor.add([], key));
    const guard = unwrap(anchor).add(null, key);
    guard.onsuccess = () => transaction.abort();
    if (empty) pending.push(anchor.delete(key));
    for (const op of ops) {
      const store = transaction.objectStore(op.store);
      pending.push(op.type === 'put' ? store.put(op.value, op.key) : store.delete(op.key));
    }
    // A tab can disappear without reaching catch. Until every operation has
    // been submitted the duplicate must still abort the entire transaction.
    guard.onerror = event => {
      if (guard.error?.name !== 'ConstraintError') return;
      event.preventDefault();
      event.stopPropagation();
    };
    await Promise.all(pending);
  } catch (error) {
    releaseAfterFailure(tx, pending);
    throw new StorageError('write', error);
  }
}

/**
 * Both products replace whole records (including lists). Compare each one
 * with this tab's last committed view in the write transaction. Collections
 * already supply their own revision checks. Last-page navigation is per tab.
 */
export function guardState(storage: AppStorage): AppStorage<StateOperation> {
  const adapter = { ...storage };
  let saved: SavedState | undefined;

  const guarded: AppStorage<StateOperation> = {
    ...adapter,
    async readAll() {
      const records = await adapter.readAll();
      saved = {
        progress: new Map(records.progress),
        learnPasses: new Map(records.learnPasses),
        flashcardSessions: new Map(records.flashcardSessions),
        settings: new Map(records.settings)
      };
      return records;
    },
    async write(batch, conditions = []) {
      const view = saved;
      if (!view) throw new StorageError('write', new Error('State has not been loaded.'));
      const { ops, checks, updates } = planStateWrite(view, batch);
      try {
        await adapter.write(ops, [...conditions, ...checks]);
      } catch (error) {
        if (updates.size && error instanceof StorageError && error.kind === 'conflict') {
          error.message = 'Another tab or saved operation changed these records. Preserve your unsaved work. Finish other saves, close duplicate tabs, reload and deliberately reapply your changes.';
          if (batch.some(op => op.type === 'reset')) error.message += ' Reset was refused. Review the fresh state and confirm reset again if still intended.';
        }
        throw error;
      }
      for (const op of updates.values()) {
        if (op.type === 'put') view[op.store].set(op.key, op.value);
        else view[op.store].delete(op.key);
      }
    }
  };
  return Object.assign(storage, guarded);
}

function createStorage(db: IDBPDatabase): AppStorage {
  return {
    async readAll() {
      let tx: IDBPTransaction<unknown, StoreName[], 'readonly'> | undefined;
      const pending: Promise<unknown>[] = [];

      try {
        tx = db.transaction([...STORE_NAMES], 'readonly');
        // The completion promise is tracked from the moment the transaction
        // exists. It rejects when the transaction aborts, also when every
        // request before the abort has succeeded.
        pending.push(tx.done);

        // Every request is tracked as soon as it is issued, and all of them are
        // issued before the first await.
        const track = <T>(request: Promise<T>): Promise<T> => {
          pending.push(request);
          return request;
        };
        const requests = STORE_NAMES.map((name) => {
          const store = tx!.objectStore(name);
          return { name, keys: track(store.getAllKeys()), values: track(store.getAll()) };
        });

        // One await for every request and for the completion of the
        // transaction: whichever fails first is reported, and none of the
        // promises is left without a handler.
        await Promise.all(pending);

        const records = {} as StoredRecords;
        for (const { name, keys, values } of requests) {
          // Both lists are ordered by key, so keys and values line up.
          const [storeKeys, storeValues] = [await keys, await values];
          records[name] = new Map(storeKeys.map((key, index) => [String(key), storeValues[index] as unknown]));
        }
        return records;
      } catch (error) {
        releaseAfterFailure(tx, pending);
        throw new StorageError('read', error);
      }
    },

    async write(ops, conditions = []) {
      if (!ops.length && !conditions.length) return;
      if (__ENG_PRODUCT__ === 'stable-v2' && (ops.length > 1 || conditions.length)) return writeStableBatch(db, ops, conditions);
      if (__ENG_PRODUCT__ === 'experimental-v3' && (ops.length > 1 || conditions.length)) return writeExperimentalBatch(db, ops, conditions);

      let tx: IDBPTransaction<unknown, StoreName[], 'readwrite'> | undefined;
      const pending: Promise<unknown>[] = [];

      try {
        tx = db.transaction([...new Set([...ops, ...conditions].map((op) => op.store))], 'readwrite');
        pending.push(tx.done);
        if (conditions.length) {
          const checks = conditions.map((condition) => {
            const request = tx!.objectStore(condition.store).get(condition.key!);
            pending.push(request);
            return request;
          });
          const values = await Promise.all(checks);
          conditions.forEach((condition, index) => {
            if (JSON.stringify(values[index]) !== JSON.stringify(condition.expected)) {
              throw new StorageConflictError();
            }
          });
        }
        // Issue all writes together after any condition reads, while this
        // transaction is active. They commit or roll back together.
        for (const op of ops) {
          const store = tx.objectStore(op.store);
          pending.push(op.type === 'put' ? store.put(op.value, op.key) : store.delete(op.key));
        }
        await Promise.all(pending);
      } catch (error) {
        releaseAfterFailure(tx, pending);
        throw new StorageError('write', error);
      }
    },

    close() {
      db.close();
    }
  };
}

export const BLOCKED_UPGRADE_MESSAGE = 'Close other eng-trainer tabs so browser storage can be upgraded, then try again.';

export type OpenStorageOptions = {
  /**
   * Called when another tab blocks the database upgrade. With this callback the
   * request keeps waiting and completes by itself once the other tab closes or
   * reloads. Without it, a blocked upgrade fails (the released behaviour).
   */
  onBlocked?: () => void;
  /** Abandons the request. A connection that opens later is closed, never used. */
  signal?: AbortSignal;
};

type ConnectionWaiter = {
  resolve: (db: IDBPDatabase) => void;
  reject: (error: unknown) => void;
  onBlocked?: () => void;
  settled: boolean;
};

type PendingOpen = { blocked: boolean; waiters: ConnectionWaiter[] };

/**
 * At most one IndexedDB open request exists at a time. An open request cannot be
 * cancelled, and a second request would queue behind a blocked one without ever
 * receiving its own "blocked" event. Retries therefore join the pending request,
 * and only the latest caller receives the connection.
 */
let pendingOpen: PendingOpen | null = null;

function settle(waiter: ConnectionWaiter, run: () => void): void {
  if (waiter.settled) return;
  waiter.settled = true;
  run();
}

/**
 * Version 1 of the experimental database: the six shared stores and `meta`, created in
 * one step. The two meta records are written in the same upgrade transaction, so the
 * database either exists completely or not at all. A failed write aborts that
 * transaction and is reported by the open request; the handlers only keep the same
 * failure from also surfacing as an unhandled rejection.
 */
function createExperimentalSchema(database: IDBPDatabase, transaction: IDBPTransaction<unknown, string[], 'versionchange'>): void {
  for (const name of STORE_NAMES) database.createObjectStore(name);
  database.createObjectStore(META_STORE_NAME);
  const meta = transaction.objectStore(META_STORE_NAME);
  meta.put(DATABASE_VERSION, META_SCHEMA_KEY).catch(() => undefined);
  meta.put(new Date().toISOString(), META_CREATED_AT_KEY).catch(() => undefined);
}

function beginOpen(): PendingOpen {
  const pending: PendingOpen = { blocked: false, waiters: [] };
  let upgradeFailure: unknown;
  const opening = openDB(DATABASE_NAME, DATABASE_VERSION, {
    upgrade(database, oldVersion, _newVersion, transaction) {
      // The open request reports a failed migration; also observe idb's
      // wrapped upgrade-transaction promise so its abort is not detached.
      void transaction.done.catch(() => undefined);
      // The experimental database is a separate lineage. It never runs the stable
      // migrations below, and the stable build does not contain this branch. The
      // condition stays outside the `try` block: the bundler keeps everything inside
      // a `try` block, also code that a compile-time constant has switched off.
      if (__ENG_PRODUCT__ === 'experimental-v3') {
        try {
          createExperimentalSchema(database, transaction);
        } catch (error) {
          upgradeFailure = error;
          transaction.abort();
        }
        return;
      }
      try {
        if (oldVersion < 1) {
          for (const name of STATE_STORE_NAMES) database.createObjectStore(name);
        }
        if (oldVersion < 2) {
          database.createObjectStore('userCollections');
          database.createObjectStore('userEntries');
        }
      } catch (error) {
        upgradeFailure = error;
        transaction.abort();
      }
    },
    blocked() {
      pending.blocked = true;
      for (const waiter of pending.waiters) {
        if (waiter.settled) continue;
        if (waiter.onBlocked) waiter.onBlocked();
        else settle(waiter, () => waiter.reject(new Error(BLOCKED_UPGRADE_MESSAGE)));
      }
    },
    blocking() {
      // A newer version of the app in another tab wants to upgrade the
      // database. Let it: later writes from this tab fail visibly.
      void opening.then((database) => database.close());
    }
  });

  opening.then(
    (db) => {
      if (pendingOpen === pending) pendingOpen = null;
      const live = pending.waiters.filter((waiter) => !waiter.settled);
      const latest = live[live.length - 1];
      // Nobody is waiting any more (for example "Continue without saving" was
      // chosen): close the late connection instead of using it.
      if (!latest) {
        db.close();
        return;
      }
      settle(latest, () => latest.resolve(db));
    },
    (error) => {
      if (pendingOpen === pending) pendingOpen = null;
      for (const waiter of pending.waiters) settle(waiter, () => waiter.reject(upgradeFailure ?? error));
    }
  );
  return pending;
}

function requestConnection({ onBlocked, signal }: OpenStorageOptions): Promise<IDBPDatabase> {
  if (signal?.aborted) return Promise.reject(new StorageAbortError());
  const pending = pendingOpen ?? (pendingOpen = beginOpen());

  return new Promise<IDBPDatabase>((resolve, reject) => {
    // A newer request replaces requests that are still waiting.
    for (const waiter of pending.waiters) {
      settle(waiter, () => waiter.reject(new StorageAbortError('A newer request replaced this one.')));
    }
    const waiter: ConnectionWaiter = { resolve, reject, onBlocked, settled: false };
    pending.waiters.push(waiter);
    signal?.addEventListener('abort', () => settle(waiter, () => reject(new StorageAbortError())), { once: true });
    // Joining a request that is already blocked: report it straight away. A caller
    // without onBlocked keeps waiting, as a queued request always did.
    if (pending.blocked && onBlocked) onBlocked();
  });
}

/** Opens this product's database, creating it on the first run. */
export async function openStorage(options: OpenStorageOptions = {}): Promise<AppStorage> {
  try {
    if (typeof indexedDB === 'undefined') {
      throw new Error('IndexedDB is not available in this browser.');
    }
    return createStorage(await requestConnection(options));
  } catch (error) {
    if (error instanceof StorageAbortError) throw error;
    throw new StorageError('open', error);
  }
}
