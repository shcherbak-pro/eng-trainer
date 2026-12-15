import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';
import { describeExperimental } from '../../test/product';
import { realMaterials } from '../../test/content';
import { createCatalog } from '../../content/catalog';
import { abortReadTransactions, resetDatabase, seedDatabase } from '../../test/database';
import { holdState, initState, progress, releaseState, resetAllState } from '../../state';
import { challengeData, CHALLENGE_KEY, commitChallenges, connectStorage, persistenceSettled, saveStatus } from '../../state/persistence';
import { guardState, openStorage } from '../../storage/database';
import { collectSections, composeBackup } from '../backup/exportBackup';
import { sectionDigest } from '../backup/format';
import { inspectDestination, restoreOwnSection } from '../backup/restore';
import { snapshot, V3_NAME } from '../backup/testing';
import { readBackup } from '../backup/validate';
import { readPlan, type Plan, type Saved, type Step } from './format';
import { currentLibrary, saveChange, type Action } from './library';
import { finalize, material, resolvePlan } from './material';
import { receiveFile, receiveHash, route, shareAddress } from './transport';

const catalog = createCatalog(realMaterials);
const pool = () => material(catalog, get(progress), catalog.blocks);
const raw = () => snapshot(V3_NAME);
const v3 = 'experimental-v3';
const bytes = (text: string) => new TextEncoder().encode(text);
const link = (text: string) => route + btoa(String.fromCharCode(...bytes(text)))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function file(text: string) {
  const data = bytes(text);
  return { size: data.length, arrayBuffer: async () => data.buffer } as File;
}
const steps: Step[] = [['recall', 'my-word', 'Amber', 'Бурштин'], ['recall', 'my-word', 'Sea', 'Море']];
const record = (title: string, position: number | null = null, completions = 0): Saved => ({
  plan: { version: 1, title, steps }, sources: [null, null], position, completions
});
const library = (...items: Saved[]) => ({ version: 1 as const, items });
const backup = async () => (await composeBackup((await collectSections()).sections)).backup;

// The two module graphs have separate queues, holds and guarded reads on one database.
async function peer() {
  vi.resetModules();
  const state = await import('../../state');
  const other = await import('./library');
  await state.initState();
  return other;
}

beforeEach(() => { resetDatabase(); });
afterEach(() => { vi.restoreAllMocks(); });

describeExperimental('Challenges · observed conflicts', () => {
  it.each(['restart', 'add and remove'])('requires a fresh read after peer %s, including a failed refresh', async scenario => {
    const a = record('Amber', 0);
    const b = record('Peer');
    await seedDatabase({ progress: { [CHALLENGE_KEY]: library(a) } });
    await initState();
    const original = await raw();
    const other = await peer();
    if (scenario === 'restart') await other.saveChange(a, [], 'remove');
    else await other.saveChange(b, await resolvePlan(b, pool()), 'save');
    await expect(saveChange(a, [], 'remove')).rejects.toMatchObject({ kind: 'conflict' });
    if (scenario === 'restart') {
      const replacement = record('Amber');
      await other.saveChange(replacement, await resolvePlan(replacement, pool()), 'start');
    } else await other.saveChange(b, [], 'remove');
    expect(await raw()).toEqual(original);
    await expect(saveChange(a, [], 'remove')).rejects.toThrow(/reload/i);
    const allowReads = abortReadTransactions();
    try { await expect(initState()).rejects.toMatchObject({ operation: 'read' }); }
    finally { allowReads(); }
    await expect(saveChange(a, [], 'remove')).rejects.toThrow(/reload/i);
    expect(holdState()).toBe('held');
    try { await expect(commitChallenges(challengeData, undefined, [])).rejects.toThrow(/reload/i); }
    finally { releaseState(); }
    resetAllState();
    await persistenceSettled();
    expect(await raw()).toEqual(original);
    progress.toggleLearnedPhrase('phrase-001');
    await persistenceSettled();
    expect(get(saveStatus).state).toBe('saved');
    original.stores.progress.learnedPhrases = ['phrase-001'];
    expect(await raw()).toEqual(original);
    await initState();
    await saveChange(currentLibrary().items[0], [], 'remove');
    delete original.stores.progress[CHALLENGE_KEY];
    expect(await raw()).toEqual(original);
  });

  it.each<Action>(['save', 'start', 'resume', 'advance', 'finish', 'repeat', 'remove'])(
    'refuses %s through the service even when every other precondition passes', async action => {
      const position = action === 'finish' ? 1 : action === 'repeat' ? 2 : action === 'start' ? null : 0;
      const a = record('Stored', position, position === null ? 0 : 3);
      await seedDatabase({ progress: { [CHALLENGE_KEY]: library(a) } });
      await initState();
      const other = await peer();
      const b = record('Peer');
      await other.saveChange(b, await resolvePlan(b, pool()), 'save');
      await expect(saveChange(a, [], 'remove')).rejects.toMatchObject({ kind: 'conflict' });
      await other.saveChange(b, [], 'remove');
      const before = await raw();
      const choice = action === 'save' ? record('New') : a;
      const resolved = await resolvePlan(choice, pool());
      await expect(saveChange(choice, resolved, action)).rejects.toThrow(/reload/i);
      expect(await raw()).toEqual(before);
      await initState();
      await saveChange(choice, resolved, action);
      if (action === 'resume') expect(await raw()).toEqual(before);
      else expect(await raw()).not.toEqual(before);
    });

  it('drops an abandoned action before it can take the hold', async () => {
    await initState();
    const a = record('Closing page');
    const before = await raw();
    let open = true;
    const pending = saveChange(a, await resolvePlan(a, pool()), 'start', () => open);
    open = false;
    await expect(pending).rejects.toThrow(/closed/);
    expect(await raw()).toEqual(before);
  });

  it('does not replay a pending adoption after hydration even if both reads found no library', async () => {
    await initState();
    const store = guardState(await openStorage());
    await store.readAll();
    let unblock!: () => void;
    const blocked = new Promise<void>(resolve => { unblock = resolve; });
    connectStorage({ ...store, async write(batch, checks) {
      await store.write(batch, checks);
      await blocked;
    } });
    const a = record('Pending');
    const resolved = await resolvePlan(a, pool());
    progress.toggleLearnedPhrase('phrase-001');
    const pending = saveChange(a, resolved, 'save');
    try { await initState(); }
    finally { unblock(); }
    await expect(pending).rejects.toThrow(/reload/i);
    await persistenceSettled();
    expect((await raw()).stores.progress).toEqual({ learnedPhrases: ['phrase-001'] });
  });

  it('allows one deliberate Finish after an abort following the final successful request', async () => {
    const a = record('Final', 1, 4);
    await seedDatabase({ progress: { [CHALLENGE_KEY]: library(a) } });
    await initState();
    const before = await raw();
    const resolved = await resolvePlan(a, pool());
    const put = IDBObjectStore.prototype.put;
    const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, key) {
      const request = put.call(this, value, key);
      if (key === CHALLENGE_KEY) request.addEventListener('success', () => this.transaction.abort());
      return request;
    });
    await expect(saveChange(a, resolved, 'finish')).rejects.toThrow();
    spy.mockRestore();
    expect(await raw()).toEqual(before);
    expect(currentLibrary()).toEqual(library(a));
    await saveChange(a, resolved, 'finish');
    await expect(saveChange(a, resolved, 'finish')).rejects.toThrow(/changed/);
    before.stores.progress[CHALLENGE_KEY] = library(record('Final', 2, 5));
    expect(await raw()).toEqual(before);
  });
});

describeExperimental('Challenges · ingress and recovery', () => {
  it.each(['version', 'title', 'steps', String.raw`tit\u006ce`])('refuses duplicate decoded %s in links and files', async key => {
    const clean = JSON.stringify({ steps, title: 'Quoted "title": \\', version: 1 }, null, 2);
    const ambiguous = '{"' + key + '":null,' + clean.slice(1);
    expect(() => receiveHash(link(ambiguous))).toThrow(/Repeated/);
    await expect(receiveFile(file(ambiguous))).rejects.toThrow(/Repeated/);
    expect(receiveHash(link(clean))).toEqual(JSON.parse(clean));
    expect(await receiveFile(file(clean))).toEqual(JSON.parse(clean));
  });

  it.each(['same', 'other', 'listen', 'zero'])('rejects one built-in twice (%s) before adoption or recovery', async variant => {
    await initState();
    const phrase = pool().items.find(i => i.id === 'phrase-001')!;
    const single = await finalize('One', [{ item: phrase, action: 'recall' }]);
    const first = single.plan.steps[0];
    const revision = variant === 'zero' ? '0'.repeat(24) : variant === 'same' ? first[3] : 'a'.repeat(24);
    const second: Step = [variant === 'listen' ? 'listen' : 'recall', 'phrase', first[2], revision];
    const plan: Plan = { ...single.plan, steps: [first, second] };
    if (variant === 'same') {
      expect(() => readPlan({ ...plan, steps: [first, ['listen', ...first.slice(1)]] })).toThrow(/once/);
    }
    const bad = { ...record('Two'), plan };
    await saveChange(single, await resolvePlan(single, pool()), 'save');
    const good = await backup();
    const forged = structuredClone(good);
    const section = forged.sections[v3]!;
    section.stores.progress.find(([key]) => key === CHALLENGE_KEY)![1] = library(bad);
    forged.integrity.sections[v3] = await sectionDigest(section);
    resetDatabase();
    await initState();
    const empty = await raw();
    const text = JSON.stringify(plan);
    expect(() => receiveHash(link(text))).toThrow(/once/);
    await expect(receiveFile(file(text))).rejects.toThrow(/once/);
    await expect(saveChange(bad, [], 'save')).rejects.toThrow(/once/);
    expect(holdState()).toBe('held');
    try { await expect(commitChallenges(challengeData, library(bad), [])).rejects.toThrow(/once/); }
    finally { releaseState(); }
    await expect(readBackup(bytes(JSON.stringify(forged)))).rejects.toMatchObject({ code: 'invalid-record' });
    await expect(restoreOwnSection(forged)).rejects.toMatchObject({ code: 'invalid-record' });
    expect(await raw()).toEqual(empty);
    expect((await inspectDestination()).state).toBe('empty');
    await restoreOwnSection(good);
    expect(currentLibrary()).toEqual(library(single));
  });

  it('scopes built-ins by namespace and plan and snapshots by exact type and both texts', async () => {
    const rev = '0'.repeat(24);
    const plan = readPlan({ version: 1, title: 'Historical', steps: [
      ['recall', 'word', 'retired', rev], ['listen', 'phrase', 'retired', rev], ['recall', 'word', 'other', rev],
      steps[0], ['recall', 'my-phrase', 'Amber', 'Бурштин'], ['recall', 'my-word', 'Amber', 'Янтар']
    ] });
    expect(() => readPlan({ ...plan, steps: [...plan.steps, ['listen', ...steps[0].slice(1)]] })).toThrow(/once/);
    const past = { ...record('Past'), plan, sources: plan.steps.map(() => null) };
    const later: Saved = { ...past, sources: [null], plan: { ...plan, steps: [['recall', 'word', 'retired', 'a'.repeat(24)]] } };
    await seedDatabase({ progress: { [CHALLENGE_KEY]: library(past, later) } });
    await initState();
    const file = await backup();
    resetDatabase();
    await initState();
    await restoreOwnSection(await readBackup(bytes(JSON.stringify(file))));
    expect(currentLibrary()).toEqual(library(past, later));
    await expect(resolvePlan(later, pool())).rejects.toThrow(/unavailable/);
    expect((await backup()).sections[v3]).toEqual(file.sections[v3]);
  });

  it('fails without truncation and explains how to preserve a profile over the complete backup cap', async () => {
    await seedDatabase({ progress: { [CHALLENGE_KEY]: library(record('Preserve')) } });
    await initState();
    const profile = await raw();
    const sections = (await collectSections()).sections;
    // Exercise the byte cap with a synthetic oversized input. Large valid
    // imports plus a full library are covered in the independent size probe.
    sections[v3]!.stores.settings.push(['padding', 'x'.repeat(32 * 1024 * 1024)]);
    await expect(composeBackup(sections)).rejects.toMatchObject({
      code: 'too-large', message: expect.stringMatching(/32 MiB.*No complete backup.*compatible reader.*original browser storage/)
    });
    expect(await raw()).toEqual(profile);
  });
});

describeExperimental('Challenges · fixed Listen guidance', () => {
  it('binds transcription only in Listen, including receipt, saved use and use after recovery', async () => {
    await initState();
    const id = 'presentation-phrase-001';
    const item = pool().items.find(i => i.id === id)!;
    const listen = await finalize('Listen', [{ item, action: 'listen' }]);
    const recall = await finalize('Recall', [{ item, action: 'recall' }]);
    const changed = (transcription: string) => material(createCatalog({
      ...realMaterials, phrases: catalog.phrases.map(p => p.id === id ? { ...p, transcription } : p)
    }), get(progress), catalog.blocks);
    const replacement = changed('/aɪ piː eɪ/');
    const revised = replacement.items.find(i => i.id === id)!;
    const incoming = { ...listen, plan: receiveHash(link(JSON.stringify(listen.plan))) };
    const next = await finalize('Listen', [{ item: revised, action: 'listen' }]);
    const base = 'https://example.test/';
    expect(shareAddress(next.plan, base).url).not.toBe(shareAddress(listen.plan, base).url);
    await expect(resolvePlan(incoming, replacement)).rejects.toThrow(/guidance/);
    expect(await finalize('Recall', [{ item: revised, action: 'recall' }])).toEqual(recall);
    await expect(resolvePlan(recall, replacement)).resolves.toHaveLength(1);
    for (const patch of [{ english: 'Other words' }, { translation: 'Інший переклад' }]) {
      const altered = { ...pool(), items: [{ ...item, ...patch }] };
      await expect(resolvePlan(listen, altered)).rejects.toThrow(/different material/);
      await expect(resolvePlan(recall, altered)).rejects.toThrow(/different material/);
    }
    await expect(resolvePlan(listen, { ...pool(), items: [] })).rejects.toThrow(/unavailable/);
    await expect(resolvePlan(listen, { ...pool(), items: [{ ...item, voice: undefined }] })).rejects.toThrow(/unambiguous/);
    const absent = await finalize('Listen', [{ item: changed('').items.find(i => i.id === id)!, action: 'listen' }]);
    await expect(resolvePlan(absent, changed('  '))).resolves.toHaveLength(1);
    const provisional = structuredClone(listen);
    provisional.plan.steps[0][3] = 'c7a2df98b594e28a2cbe7f2a';
    await expect(resolvePlan(provisional, pool())).rejects.toThrow(/guidance/);
    await seedDatabase({ progress: { [CHALLENGE_KEY]: library(listen, provisional) } });
    await initState();
    await expect(resolvePlan(currentLibrary().items[0], replacement)).rejects.toThrow(/guidance/);
    const file = await backup();
    resetDatabase();
    await initState();
    await restoreOwnSection(await readBackup(bytes(JSON.stringify(file))));
    const before = await raw();
    for (const saved of currentLibrary().items) await expect(resolvePlan(saved, replacement)).rejects.toThrow(/guidance/);
    expect((await backup()).sections[v3]).toEqual(file.sections[v3]);
    expect(await raw()).toEqual(before);
  });
});
