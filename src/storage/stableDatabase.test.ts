import { get } from 'svelte/store';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readDatabase, resetDatabase, seedDatabase, watchUnhandledRejections } from '../test/database';
import { describeStable } from '../test/product';
import { guardState, openStorage, STORE_NAMES, type WriteOp } from './database';

beforeEach(() => resetDatabase());
afterEach(() => vi.restoreAllMocks());

describeStable('v2 empty learned list compatibility', () => {
  it.each(['absent', 'empty'])('loads and resets the %s form without losing the first real edit', async form => {
    await seedDatabase(form === 'absent' ? {} : { progress: { learnedPhrases: [] } });
    const initial = await readDatabase();
    vi.resetModules();
    const state = await import('../state');
    const { persistenceSettled } = await import('../state/persistence');
    await state.initState();
    expect(get(state.progress).learnedPhrases).toEqual([]);
    expect(await readDatabase()).toEqual(initial);
    state.progress.toggleLearnedPhrase('p');
    await persistenceSettled();
    expect((await readDatabase()).progress.learnedPhrases).toEqual(['p']);
    state.resetAllState();
    await persistenceSettled();
    expect((await readDatabase()).progress.learnedPhrases).toEqual([]);
    expect(get(state.progress).learnedPhrases).toEqual([]);
  });

  it.each(['absent', 'empty'])('refuses to overwrite a peer after observing the %s form', async form => {
    await seedDatabase(form === 'absent' ? {} : { progress: { learnedPhrases: [] } });
    const tab = guardState(await openStorage());
    await tab.readAll();
    await seedDatabase({ progress: { learnedPhrases: ['peer'] } });
    await expect(tab.write([{ store: 'progress', key: 'learnedPhrases', type: 'put', value: ['mine'] }]))
      .rejects.toMatchObject({ kind: 'conflict' });
    expect((await readDatabase()).progress.learnedPhrases).toEqual(['peer']);
    tab.close();
  });
});

describeStable('ordinary v2 transaction guard', () => {
  const batch: WriteOp[] = [
    { type: 'put', store: 'userCollections', key: 'c', value: { revision: 1 } },
    { type: 'put', store: 'userEntries', key: 'e', value: { collectionId: 'c' } },
    { type: 'put', store: 'settings', key: 'theme', value: 'light' }
  ];

  it.each(STORE_NAMES)('verifies and reuses a sole %s key even when deleting it', async store => {
    await seedDatabase({ [store]: { x: ['original'] } });
    const db = await openStorage();
    const add = IDBObjectStore.prototype.add;
    const keys: unknown[] = [];
    vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (this: IDBObjectStore, value, key) {
      keys.push([this.name, key]);
      return add.call(this, value, key);
    });
    await db.write([{ type: 'delete', store, key: 'x' }, ...batch]);
    expect(keys, 'duplicate on the existing primary key only').toEqual([[store, 'x']]);
    expect((await readDatabase())[store]).not.toHaveProperty('x');
    expect((await readDatabase()).progress).toEqual({});
    db.close();
  });

  it('never replaces a populated learned list, including on update of the guard itself', async () => {
    const db = await openStorage();
    await seedDatabase({ progress: { learnedPhrases: ['peer'] } });
    await db.write(batch);
    expect((await readDatabase()).progress).toEqual({ learnedPhrases: ['peer'] });
    await db.write([{ type: 'put', store: 'progress', key: 'learnedPhrases', value: ['peer', 'new'] }, ...batch]);
    expect((await readDatabase()).progress).toEqual({ learnedPhrases: ['peer', 'new'] });
    db.close();
  });

  it('checks stale conditions before bootstrap, guard or learner mutations', async () => {
    const db = await openStorage();
    const add = vi.spyOn(IDBObjectStore.prototype, 'add');
    const put = vi.spyOn(IDBObjectStore.prototype, 'put');
    const remove = vi.spyOn(IDBObjectStore.prototype, 'delete');
    await expect(db.write(batch, [{ store: 'userCollections', key: 'c', expected: 1 }])).rejects.toMatchObject({ kind: 'conflict' });
    for (const method of [add, put, remove]) expect(method).not.toHaveBeenCalled();
    db.close();
  });

  it('submits bootstrap, duplicate, cleanup and all writes in that order on a fresh profile', async () => {
    const db = await openStorage();
    const trace: string[] = [];
    for (const method of ['add', 'put', 'delete'] as const) {
      const proto = IDBObjectStore.prototype;
      const original = proto[method] as IDBObjectStore['put'];
      vi.spyOn(proto, method).mockImplementation(function (this: IDBObjectStore, ...args: unknown[]) {
        trace.push([method, this.name, args[args.length - 1]].join(' '));
        return Reflect.apply(original, this, args);
      });
    }
    await db.write(batch);
    expect(trace).toEqual(['add progress learnedPhrases', 'add progress learnedPhrases', 'delete progress learnedPhrases',
      'put userCollections c', 'put userEntries e', 'put settings theme']);
    expect((await readDatabase()).progress).toEqual({});
    db.close();
  });

  it.each(['absent', 'populated'])('aborts on unexpected guard success with %s data', async form => {
    const db = await openStorage();
    if (form === 'populated') await seedDatabase({ progress: { learnedPhrases: ['original'] } });
    const before = await readDatabase();
    vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(IDBObjectStore.prototype.put);
    await expect(db.write(batch)).rejects.toMatchObject({ kind: 'failure' });
    expect(await readDatabase()).toEqual(before);
    db.close();
  });

  it('leaves a learner ConstraintError fatal even after the duplicate has been suppressed', async () => {
    const db = await openStorage();
    await seedDatabase({ settings: { theme: 'dark' } });
    const before = await readDatabase();
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(IDBObjectStore.prototype.add);
    await expect(db.write(batch)).rejects.toMatchObject({ kind: 'failure' });
    expect(await readDatabase()).toEqual(before);
    db.close();
  });

  it.each(['absent', 'populated'])('cannot commit an unarmed prefix with %s data and no explicit abort', async form => {
    const db = await openStorage();
    if (form === 'populated') await seedDatabase({ progress: { learnedPhrases: ['original'] } });
    const before = await readDatabase();
    const unhandled = watchUnhandledRejections();
    const put = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, key) {
      if (key === 'theme') throw new Error('stopped at last submission');
      return put.call(this, value, key);
    });
    vi.spyOn(IDBTransaction.prototype, 'abort').mockImplementation(() => { throw new Error('abort unavailable'); });
    await expect(db.write(batch)).rejects.toThrow('stopped at last submission');
    expect(await readDatabase(), 'no committed prefix').toEqual(before);
    expect(await unhandled.stop()).toEqual([]);
    db.close();
  });
});
