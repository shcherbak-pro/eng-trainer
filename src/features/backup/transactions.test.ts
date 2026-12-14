import { get } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDatabase, seedDatabase, type SavedRecords } from '../../test/database';
import { isExperimental } from '../../test/product';
import { bytesOf, snapshot, syntheticStores, V2_NAME, V3_NAME } from './testing';

const selected = 'selectedLearnPassId';
const pass = { id: 'X', name: 'Test', blockIds: ['a'], description: '', createdAt: '2026-01-02', updatedAt: '2026-01-02' };
const voice = JSON.stringify(['test', 'Voice', 'en-US']);
const session = { order: ['other'], index: 0 };
const raw = () => snapshot(isExperimental ? V3_NAME : V2_NAME);

async function tab() {
  vi.resetModules();
  const state = await import('../../state/index');
  const persistence = await import('../../state/persistence');
  await state.initState();
  return { ...state, ...persistence };
}
type Tab = Awaited<ReturnType<typeof tab>>;

async function saved(app: Tab) {
  await app.persistenceSettled();
  expect(get(app.saveStatus).state).toBe('saved');
  return (await raw()).stores;
}

async function refused(app: Tab, before: Awaited<ReturnType<typeof raw>>) {
  await app.persistenceSettled();
  expect(await raw(), 'a refused write must preserve every saved record').toEqual(before);
  expect(get(app.saveStatus)).toMatchObject({ state: 'error', message: expect.stringMatching(/reload/i) });
  await app.retrySave();
  expect(get(app.saveStatus).state).toBe('error');
  expect(await raw()).toEqual(before);
}

function failNextWrite() {
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => {
    throw new DOMException('Full', 'QuotaExceededError');
  });
}

beforeEach(() => {
  resetDatabase();
  window.localStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

describe('Hidden entry eligibility in one tab', () => {
  it.each([
    ['phrase', 'learnedPhrases'], ['phrase', 'favoritePhrases'],
    ['word', 'favoriteWords'], ['irregular', 'favoriteIrregular']
  ] as const)('refuses a hidden %s addition to %s without blocking writes or backup', async (kind, key) => {
    const a = await tab();
    const act = () => key === 'learnedPhrases' ? a.progress.toggleLearnedPhrase('item') : a.progress.toggleFavorite(kind, 'item');
    act();
    a.progress.hideItem(kind, 'item');
    await saved(a);
    const before = await raw();
    const view = get(a.progress);
    const undo = a.progress.issueUndo({ type: 'hide', kind, id: 'other' });
    const sameItem = a.progress.issueUndo({ type: 'hide', kind, id: 'item' });
    const write = vi.spyOn(IDBDatabase.prototype, 'transaction');
    act();
    expect(get(a.progress), 'no optimistic addition').toBe(view);
    await a.persistenceSettled();
    expect(write).not.toHaveBeenCalled();
    expect(get(a.saveStatus)).toEqual({ state: 'saved' });
    expect(await raw()).toEqual(before);
    expect(a.progress.redeemUndo(undo)).toBe(true);
    expect(a.progress.redeemUndo(sameItem)).toBe(false);
    a.settings.setSpeechRepeatCount(20);
    const stores = await saved(a);
    expect(stores.settings.speechRepeatCount).toBe(20);

    if (!isExperimental) {
      a.progress.unhideItem(kind, 'item');
      expect((await saved(a)).progress[key]).toEqual([]);
      act();
      expect((await saved(a)).progress[key]).toEqual(['item']);
      return;
    }

    const { collectSections, composeBackup } = await import('./exportBackup');
    const { readBackup } = await import('./validate');
    const { inspectDestination, restoreOwnSection } = await import('./restore');
    const file = await readBackup(bytesOf((await composeBackup((await collectSections()).sections)).text));
    expect(file.sections['experimental-v3']).toBeDefined();
    expect((await inspectDestination()).state).toBe('occupied');
    await expect(restoreOwnSection(file)).rejects.toMatchObject({ code: 'not-empty' });
    expect(await raw()).toEqual({ ...before, stores });

    a.progress.unhideItem(kind, 'item');
    expect((await saved(a)).progress[key]).toEqual([]);
    act();
    expect((await saved(a)).progress[key]).toEqual(['item']);
    resetDatabase();
    await tab();
    await (await import('./restore')).restoreOwnSection(file);
    expect((await raw()).stores).toEqual(stores);
  });

  it('rejects the entire deck answer for a hidden phrase or standalone word before a save', async () => {
    const a = await tab();
    a.progress.hideItem('phrase', 'p');
    a.progress.hideItem('word', 'w');
    await saved(a);
    const view = get(a.progress);
    const write = vi.spyOn(IDBDatabase.prototype, 'transaction');
    for (const id of ['p', 'w']) a.progress.saveFlashcardSession('all', session, ['visible', id]);
    expect(get(a.progress), 'no optimistic deck change').toBe(view);
    await a.persistenceSettled();
    expect(write).not.toHaveBeenCalled();
    a.progress.saveFlashcardSession('all', session, ['visible']);
    expect(await saved(a)).toMatchObject({ progress: { learnedPhrases: ['visible'] }, flashcardSessions: { all: session } });
  });

  it('allows deliberate removal of historical overlaps without allowing re-addition', async () => {
    const records = { hiddenPhrases: ['p'], learnedPhrases: ['p'], favoritePhrases: ['p'],
      hiddenWords: ['w'], favoriteWords: ['w'], hiddenIrregular: ['v'], favoriteIrregular: ['v'] };
    await seedDatabase({ progress: records });
    const a = await tab();
    expect((await raw()).stores.progress).toEqual(records);
    for (let attempt = 0; attempt < 2; attempt++) {
      a.progress.toggleLearnedPhrase('p');
      a.progress.toggleFavorite('phrase', 'p');
      a.progress.toggleFavorite('word', 'w');
      a.progress.toggleFavorite('irregular', 'v');
      expect((await saved(a)).progress).toEqual({ ...records, learnedPhrases: [], favoritePhrases: [], favoriteWords: [], favoriteIrregular: [] });
    }
    a.progress.toggleFavorite('block', 'p');
    expect((await saved(a)).progress.favoriteBlocks).toEqual(['p']);
  });
});

describe('saved values and queue order', () => {
  it('refuses a stale replacement of the same list and keeps later writes pending', async () => {
    const a = await tab(), b = await tab();
    a.progress.toggleLearnedPhrase('first');
    await saved(a);
    const before = await raw();
    b.progress.toggleLearnedPhrase('second');
    await refused(b, before);
    b.settings.setSpeechRepeatCount(50);
    await refused(b, before);
    expect(get(b.progress).learnedPhrases).toEqual(['second']);
    const fresh = await tab();
    fresh.progress.toggleLearnedPhrase('second');
    expect((await saved(fresh)).progress.learnedPhrases).toEqual(['first', 'second']);
  });

  it('preserves raw absence when a peer adds an empty list before reset', async () => {
    const a = await tab();
    await seedDatabase({ progress: { learnedPhrases: [] } });
    const before = await raw();
    a.resetAllState();
    await refused(a, before);
    const fresh = await tab();
    fresh.resetAllState();
    expect((await saved(fresh)).progress[selected]).toBe('default');
  });

  it('checks earlier unsaved operations even when later changes would undo them', async () => {
    const a = await tab();
    await seedDatabase({ progress: { hiddenPhrases: ['p'] } });
    const before = await raw();
    a.progress.toggleLearnedPhrase('p');
    a.progress.toggleLearnedPhrase('p');
    await refused(a, before);
  });

  it('keeps a failed write ahead of newer work and updates expectations after commit', async () => {
    const a = await tab();
    failNextWrite();
    a.settings.setSpeechRepeatCount(50);
    a.progress.toggleLearnedPhrase('one');
    await a.persistenceSettled();
    expect(get(a.saveStatus).state).toBe('error');
    a.progress.toggleLearnedPhrase('two');
    const result = await saved(a);
    expect(result.settings.speechRepeatCount, 'retained the failed setting').toBe(50);
    expect(result.progress.learnedPhrases).toEqual(['one', 'two']);
    a.progress.toggleLearnedPhrase('one');
    expect((await saved(a)).progress.learnedPhrases).toEqual(['two']);
  });
});

describe('Learn Pass references', () => {
  it.each(['select', 'delete'])('refuses the stale second action after %s', async first => {
    await seedDatabase({ learnPasses: { X: pass }, progress: { [selected]: 'default' } });
    const a = await tab(), b = await tab();
    const select = () => a.progress.setSelectedLearnPass('X');
    const remove = () => b.progress.deleteLearnPass('X');
    (first === 'select' ? select : remove)();
    await saved(first === 'select' ? a : b);
    const before = await raw();
    (first === 'select' ? remove : select)();
    await refused(first === 'select' ? b : a, before);
  });

  it('checks existence even when both the observed and current target are absent', async () => {
    const a = await tab();
    const before = await raw();
    a.progress.setSelectedLearnPass('missing');
    await refused(a, before);
  });

  it('rejects a pass edited after observation even when selection did not change', async () => {
    await seedDatabase({ learnPasses: { X: pass } });
    const a = await tab();
    await seedDatabase({ learnPasses: { X: { ...pass, name: 'Edited' } } });
    const before = await raw();
    a.progress.setSelectedLearnPass('X');
    await refused(a, before);
  });

  it('replays create, select and delete in order including a failed first save', async () => {
    const a = await tab();
    failNextWrite();
    a.progress.saveLearnPass(pass);
    await a.persistenceSettled();
    expect(get(a.saveStatus).state).toBe('error');
    a.progress.deleteLearnPass('X');
    expect(await saved(a)).toMatchObject({ learnPasses: {}, progress: { [selected]: 'default' } });
    a.progress.saveLearnPass(pass);
    expect((await saved(a)).progress[selected]).toBe('X');
    const fresh = await tab();
    fresh.progress.deleteLearnPass('X');
    const result = await saved(fresh);
    expect(result.learnPasses).toEqual({});
    expect(result.progress[selected]).toBe('default');
  });

  it('rechecks a failed selection when the pass disappears before retry', async () => {
    await seedDatabase({ learnPasses: { X: pass } });
    const a = await tab(), b = await tab();
    failNextWrite();
    a.progress.setSelectedLearnPass('X');
    await a.persistenceSettled();
    expect(get(a.saveStatus).state).toBe('error');
    b.progress.deleteLearnPass('X');
    await saved(b);
    const before = await raw();
    await a.retrySave();
    await refused(a, before);
  });

  it.runIf(!isExperimental)('preserves an orphan through startup until explicit reset', async () => {
    await seedDatabase({ progress: { [selected]: 'gone' } });
    const before = await raw();
    const a = await tab();
    expect(get(a.progress).selectedLearnPassId).toBe('default');
    expect(await raw()).toEqual(before);
    a.resetAllState();
    expect((await saved(a)).progress[selected]).toBe('default');
  });

  it.runIf(isExperimental)('preserves an orphan through startup and validated export, clears it only on confirmed reset and accepts recovery', async () => {
    const source = await tab();
    source.progress.toggleLearnedPhrase('new');
    await saved(source);
    const make = async () => {
      const { collectSections, composeBackup } = await import('./exportBackup');
      const { readBackup } = await import('./validate');
      return readBackup(bytesOf((await composeBackup((await collectSections()).sections)).text));
    };
    const normal = await make();
    const expected = await raw();
    resetDatabase();
    await seedDatabase({ progress: { [selected]: 'gone' } });
    const before = await raw();
    await tab();
    const a = await tab();
    expect(get(a.progress).selectedLearnPassId).toBe('default');
    const orphan = await make();
    expect(orphan.sections['experimental-v3']!.stores.progress).toEqual([[selected, 'gone']]);
    const { inspectDestination, restoreOwnSection } = await import('./restore');
    expect((await inspectDestination()).state).toBe('occupied');
    await expect(restoreOwnSection(normal)).rejects.toMatchObject({ code: 'not-empty' });
    expect(await raw()).toEqual(before);
    a.resetAllState();
    expect((await saved(a)).progress[selected]).toBe('default');
    expect(await inspectDestination()).toEqual({ state: 'empty' });
    await restoreOwnSection(normal);
    expect(await raw()).toEqual(expected);
    resetDatabase();
    await tab();
    await (await import('./restore')).restoreOwnSection(orphan);
    expect(await raw()).toEqual(before);
  });
});

describe('confirmed reset', () => {
  const peers: [string, SavedRecords, SavedRecords][] = [
    ['unseen pass', {}, { learnPasses: { X: pass } }],
    ['unseen deck', {}, { flashcardSessions: { all: session } }],
    ['pass edit', { learnPasses: { X: pass } }, { learnPasses: { X: { ...pass, name: 'Peer' } } }],
    ['deck edit', { flashcardSessions: { all: session } }, { flashcardSessions: { all: { order: [], index: 0 } } }],
    ['raw empty list', {}, { progress: { favoriteWords: [] } }],
    ['new orphan', {}, { progress: { [selected]: 'gone' } }],
    ['explicit default', {}, { settings: { speechRepeatCount: 10 } }],
    ['learned list emptied by peer', {}, { progress: { learnedPhrases: [] } }]
  ];
  if (isExperimental) peers.push(
    ['rate', {}, { settings: { referenceRate: 0.62 } }],
    ['voice', {}, { settings: { referenceVoice: voice } }],
    ['back to default', { settings: { referenceRate: 1.2 } }, { settings: { referenceRate: 0.88 } }]
  );
  else peers.push(['back to default', { settings: { speechRepeatCount: 20 } }, { settings: { speechRepeatCount: 10 } }]);
  it.each(peers)('refuses %s before any mutations and requires fresh confirmation', async (_, initial, peer) => {
    await seedDatabase({ progress: { learnedPhrases: ['p'] }, ...initial });
    const b = await tab();
    await seedDatabase(peer);
    const before = await raw();
    const put = vi.spyOn(IDBObjectStore.prototype, 'put');
    const remove = vi.spyOn(IDBObjectStore.prototype, 'delete');
    b.resetAllState();
    await refused(b, before);
    expect(put).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(get(b.progress).learnedPhrases).toEqual(['p']);
    const fresh = await tab();
    expect(await raw()).toEqual(before);
    fresh.resetAllState();
    expect((await saved(fresh)).progress.learnedPhrases).toEqual([]);
  });

  it('checks an empty local diff and cannot replay a refused reset after the peer reverts', async () => {
    const b = await tab();
    b.resetAllState();
    await saved(b);
    await seedDatabase({ settings: isExperimental ? { referenceRate: 0.63 } : { speechRepeatCount: 20 } });
    const before = await raw();
    b.resetAllState();
    await refused(b, before);
    await seedDatabase({ settings: isExperimental ? { referenceRate: 0.88 } : { speechRepeatCount: 10 } });
    const reverted = await raw();
    await b.retrySave();
    b.settings.setSpeechRepeatCount(50);
    await refused(b, reverted);
  });

  it('preserves earlier unsaved edits across a refused reset', async () => {
    const b = await tab();
    await seedDatabase({ learnPasses: { X: pass } });
    const before = await raw();
    b.settings.setPhrasePageSize(20);
    b.progress.toggleLearnedPhrase('local');
    b.resetAllState();
    await refused(b, before);
    expect(get(b.settings).phrasePageSize).toBe(20);
    expect(get(b.progress).learnedPhrases).toEqual(['local']);
  });

  it('rechecks a failed reset on retry, including peer records inserted after the failure', async () => {
    await seedDatabase({ progress: { learnedPhrases: ['p'] } });
    const a = await tab();
    failNextWrite();
    a.resetAllState();
    await a.persistenceSettled();
    expect(get(a.saveStatus).state).toBe('error');
    await seedDatabase({ flashcardSessions: { peer: session } });
    const before = await raw();
    await a.retrySave();
    await refused(a, before);
  });

  it('does not implicitly retry a failed destructive action on an unrelated edit', async () => {
    await seedDatabase({ progress: { learnedPhrases: ['p'] } });
    const a = await tab();
    failNextWrite();
    a.resetAllState();
    await a.persistenceSettled();
    expect(get(a.saveStatus).state).toBe('error');
    a.settings.setTheme('dark');
    expect(await saved(a)).toMatchObject({ progress: { learnedPhrases: ['p'] }, settings: { theme: 'dark' } });
  });

  it('resets raw rows including ignored rows, pending operations and reference settings, preserving imports and theme', async () => {
    const records = syntheticStores(isExperimental ? 3 : 2);
    if (isExperimental) Object.assign(records.settings, { referenceRate: 0.62, referenceVoice: voice });
    records.flashcardSessions.ignored = null;
    records.learnPasses.ignored = false;
    await seedDatabase(records);
    const a = await tab();
    const before = await raw();
    await seedDatabase({ settings: { theme: 'light', activePage: 'words' } });
    a.progress.saveLearnPass(pass);
    a.progress.saveFlashcardSession('pending', session, ['q']);
    a.resetAllState();
    const after = await saved(a);
    expect(after).toEqual({
      ...before.stores, learnPasses: {}, flashcardSessions: {},
      progress: { learnedPhrases: [], hiddenPhrases: [], hiddenWords: [], hiddenIrregular: [],
        favoriteBlocks: [], favoritePhrases: [], favoriteWords: [], favoriteIrregular: [], [selected]: 'default' },
      settings: { ...get(a.settings), theme: 'light', activePage: 'index', ...(isExperimental ? { referenceVoice: '', referenceRate: 0.88 } : {}) }
    });
    const fresh = await tab();
    expect(get(fresh.settings)).toEqual(after.settings);
    expect(get(fresh.progress).learnPasses).toEqual([]);
    expect((await raw()).stores).toEqual(after);
  });

  it.each(['conflict', 'quota', 'abort', 'healthy'])('announces reset only after commit, including retry for %s', async mode => {
    await seedDatabase({ progress: { learnedPhrases: ['p'] } });
    const a = await tab();
    const svelte = await import('svelte');
    const { default: Settings } = await import('../settings/SettingsPage.svelte');
    const { toast, dismissToast } = await import('../../shared/ui/toast');
    const target = document.createElement('div');
    document.body.appendChild(target);
    const component = svelte.mount(Settings, { target });
    const press = (label: string) => {
      [...target.querySelectorAll('button')].find(b => b.textContent?.trim() === label)!.click();
      svelte.flushSync();
    };
    try {
      svelte.flushSync();
      if (mode === 'conflict') await seedDatabase({ progress: { learnedPhrases: ['peer'] } });
      if (mode === 'quota') failNextWrite();
      if (mode === 'abort') {
        const original = IDBObjectStore.prototype.put;
        vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(function (this: IDBObjectStore, ...args) {
          const request = original.apply(this, args);
          request.addEventListener('success', () => this.transaction.abort());
          return request;
        });
      }
      const before = await raw();
      const events: string[] = [];
      const transaction = IDBDatabase.prototype.transaction;
      vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(function (this: IDBDatabase, ...args) {
        const tx = transaction.apply(this, args);
        if (tx.mode === 'readwrite') tx.addEventListener('complete', () => events.push('commit'));
        return tx;
      });
      const stop = toast.subscribe(value => { if (value?.message === 'Learning progress was reset.') events.push('toast'); });
      press('Reset learning progress…');
      press('Reset progress');
      await a.persistenceSettled();
      if (mode !== 'healthy') {
        expect(events).toEqual([]);
        expect(await raw()).toEqual(before);
        expect(get(a.progress).learnedPhrases).toEqual(['p']);
        expect(get(a.saveStatus).state).toBe('error');
        await a.retrySave();
      }
      expect(events).toEqual(mode === 'conflict' ? [] : ['commit', 'toast']);
      if (mode !== 'conflict') expect((await raw()).stores.progress.learnedPhrases).toEqual([]);
      stop();
    } finally {
      await a.persistenceSettled();
      dismissToast();
      await svelte.unmount(component);
      target.remove();
    }
  });
});

describe('hidden membership dependencies', () => {
  for (const [kind, action] of [['phrase', 'learn'], ['phrase', 'deck'], ['phrase', 'focus'], ['word', 'focus'], ['irregular', 'focus']] as const) {
    it.each(['hide', 'add'])(kind + ' ' + action + ' refuses the stale action after %s', async first => {
      const a = await tab(), b = await tab();
      const add = () => {
        if (action === 'deck') a.progress.saveFlashcardSession('all', session, ['p']);
        else if (action === 'learn') a.progress.toggleLearnedPhrase('p');
        else a.progress.toggleFavorite(kind, 'p');
      };
      const hide = () => b.progress.hideItem(kind, 'p');
      (first === 'hide' ? hide : add)();
      await saved(first === 'hide' ? b : a);
      const before = await raw();
      (first === 'hide' ? add : hide)();
      await refused(first === 'hide' ? a : b, before);
    });
  }

  it('keeps membership checks after a failed deck save and a later independent edit', async () => {
    const a = await tab(), b = await tab();
    failNextWrite();
    a.progress.saveFlashcardSession('all', session, ['p']);
    await a.persistenceSettled();
    b.progress.hideItem('phrase', 'p');
    await saved(b);
    const before = await raw();
    a.settings.setSpeechRepeatCount(50);
    await refused(a, before);
  });

  it('checks the linked words of a deck answer before saving either record', async () => {
    const a = await tab(), b = await tab();
    b.progress.hideItem('word', 'linked');
    await saved(b);
    const before = await raw();
    a.requireVisibleCard('p', ['linked']);
    a.progress.saveFlashcardSession('all', session, ['p']);
    await refused(a, before);
  });

  it('refuses learned undo after a peer hide, even if the hidden list was absent', async () => {
    await seedDatabase({ progress: { learnedPhrases: ['p'] } });
    const a = await tab();
    a.progress.relearnFlashcards(['p']);
    await saved(a);
    const token = a.progress.issueUndo({ type: 'learned', id: 'p' });
    const b = await tab();
    b.progress.hideItem('phrase', 'p');
    await saved(b);
    const before = await raw();
    expect(a.progress.redeemUndo(token)).toBe(true);
    a.progress.toggleLearnedPhrase('p');
    await refused(a, before);
  });

  it('allows ordered hide and undo, but a stale undo cannot restore any part', async () => {
    await seedDatabase({ progress: { learnedPhrases: ['p'], favoritePhrases: ['p'] } });
    const a = await tab();
    const undo = () => {
      a.progress.unhideItem('phrase', 'p');
      a.progress.toggleFavorite('phrase', 'p');
      a.progress.toggleLearnedPhrase('p');
    };
    a.progress.hideItem('phrase', 'p');
    undo();
    expect((await saved(a)).progress).toEqual({ hiddenPhrases: [], learnedPhrases: ['p'], favoritePhrases: ['p'] });
    a.progress.hideItem('phrase', 'p');
    await saved(a);
    const b = await tab();
    b.progress.unhideItem('phrase', 'p');
    b.progress.toggleFavorite('phrase', 'p');
    await saved(b);
    const before = await raw();
    undo();
    await refused(a, before);
  });

  it('checks only the affected item on related lists and keeps independent records independent', async () => {
    const a = await tab(), b = await tab();
    a.progress.toggleLearnedPhrase('p');
    a.progress.toggleFavorite('word', 'w');
    await saved(a);
    b.progress.hideItem('phrase', 'other');
    b.progress.hideItem('word', 'other');
    b.settings.setSpeechRepeatCount(50);
    await saved(b);
    a.progress.toggleFavorite('phrase', 'p');
    expect((await saved(a)).progress).toEqual({
      learnedPhrases: ['p'], favoriteWords: ['w'], hiddenPhrases: ['other'], hiddenWords: ['other'], favoritePhrases: ['p']
    });
  });

  it('leaves historical overlaps untouched on startup and unrelated writes', async () => {
    await seedDatabase({ progress: { learnedPhrases: ['p'], hiddenPhrases: ['p'], favoritePhrases: ['p'] } });
    const before = await raw();
    const a = await tab();
    a.settings.setSpeechRepeatCount(20);
    expect((await saved(a)).progress).toEqual(before.stores.progress);
  });
});
