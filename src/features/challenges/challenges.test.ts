import { beforeEach, expect, it, vi, afterEach } from 'vitest';
import { get } from 'svelte/store';
import { describeExperimental } from '../../test/product';
import { realMaterials } from '../../test/content';
import { readDatabase, resetDatabase, seedDatabase } from '../../test/database';
import { createCatalog } from '../../content/catalog';
import { combineCatalog } from '../../content/userCatalog';
import { userVocabulary } from '../../collections/service';
import { initState, progress, resetAllState, stateHeld } from '../../state';
import { CHALLENGE_KEY, persistenceSettled } from '../../state/persistence';
import { collectSections, composeBackup } from '../backup/exportBackup';
import { sectionDigest } from '../backup/format';
import { restoreOwnSection } from '../backup/restore';
import { readBackup, checkSection } from '../backup/validate';
import { learningDataIn, summarizeDatabaseSection } from '../backup/summary';
import { seedExperimental, syntheticStores, asPairs } from '../backup/testing';
import { LIMITS, readLibrary, readPlan, type Plan, type Saved } from './format';
import { receiveFile, receiveHash, route, shareAddress } from './transport';
import { candidates, propose } from './assembly';
import { canListen, finalize, material, resolvePlan } from './material';
import { currentLibrary, saveChange, transition } from './library';

const catalog = createCatalog(realMaterials);
const profile = () => material(combineCatalog(catalog, get(userVocabulary)), get(progress), catalog.blocks);
const custom: Plan = { version: 1, title: 'Two steps 🌿', steps: [
  ['recall', 'my-word', 'orchids', 'орхідеї'], ['listen', 'my-phrase', 'We made it.', 'У нас вийшло.']
] };
const planRecord = (plan: Plan = custom): Saved => ({ plan, sources: plan.steps.map(() => null), position: null, completions: 0 });
const library = () => ({ version: 1 as const, items: [planRecord()] });
const base = 'https://example.test/eng-trainer/';
const V3 = 'experimental-v3';
const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
// jsdom's File lacks arrayBuffer. Browser acceptance also uses real File objects.
function fileOf(plan: Plan) {
  const data = bytes(plan);
  return { size: data.length, arrayBuffer: async () => data.buffer } as File;
}

beforeEach(() => { resetDatabase(); });
afterEach(() => { vi.restoreAllMocks(); });

describeExperimental('Challenges · portable contract', () => {
  it('keeps order, Unicode, roles and origin base. Only the plan travels', async () => {
    const address = shareAddress(custom, base);
    expect(address.length).toBe(address.url.length);
    expect(address.url.startsWith(base + route)).toBe(true);
    expect(receiveHash(new URL(address.url).hash)).toEqual(custom);
    expect(await receiveFile(fileOf(custom))).toEqual(custom);
    expect(JSON.stringify(readPlan(custom))).not.toMatch(/user:|position|completions|sources|transcript|recording|microphone/);
  });

  it('refuses ambiguous, malformed, oversized and future inputs before adoption', async () => {
    for (const value of [null, {}, { ...custom, version: 2 }, { ...custom, position: 1 },
      { ...custom, title: '  ' }, { ...custom, title: '\u200B' }, { ...custom, title: '<img onerror=x>' },
      { ...custom, title: 'X'.repeat(65) }, { ...custom, title: '\ud800' }]) expect(() => readPlan(value)).toThrow();
    for (const steps of [
      [], [...custom.steps, ...custom.steps], Array(13).fill(custom.steps[0]), [['echo', 'my-word', 'Hi', 'Hello']],
      [['listen', 'rhythm', 'hi', 'lesson']], [['recall','my-word','Hi','Переклад', {id: 'user:id'}]],
      [['recall','my-word','<script>alert()</script>','X']], [['recall','my-word','A'.repeat(301),'X']],
      [['recall','my-word','X','A'.repeat(2001)]], [['listen','my-word','Тест','X']],
      [['recall','phrase','https://example.test','a'.repeat(24)]], [['recall','word','user:42','0'.repeat(24)]]
    ]) expect(() => readPlan({ ...custom, steps })).toThrow();
    const hash = new URL(shareAddress(custom, base).url).hash;
    for (const bad of [route, hash.slice(0,-5), route+'A', route+'-w', route+'?url', route+'a'.repeat(LIMITS.encoded + 1)]) {
      expect(() => receiveHash(bad)).toThrow();
    }
    const read = vi.fn();
    await expect(receiveFile({ size: LIMITS.bytes + 1, arrayBuffer: read } as unknown as File)).rejects.toThrow();
    expect(read).not.toHaveBeenCalled();
  });

  it('distinguishes file, QR and link limits without dropping text', async () => {
    const long = readPlan({ ...custom, steps: [['recall','my-word','X','ї'.repeat(2000)]] });
    const medium = readPlan({ ...custom, steps: [['recall','my-word','X','ї'.repeat(280)]] });
    expect(shareAddress(medium, base).length).toBeGreaterThan(LIMITS.qr);
    expect(shareAddress(medium, base).url).toBeTruthy();
    expect(shareAddress(long, base).url).toBe('');
    expect(await receiveFile(fileOf(long))).toEqual(long);
  });

  it('refuses impossible runs, forged bindings, duplicate plans and unspecified personal data', () => {
    for (const patch of [{ position: -1 }, { position: 1.5 }, { position: 2 }, { position: 3, completions: 1 },
      { completions: 1 }, { completions: -1 }, { sources: ['not-an-id', null] }, { sources: [] },
      { result: 'anything' }, { recording: [1,2,3] }]) {
      expect(() => readLibrary({version: 1, items: [{ ...planRecord(), ...patch }]})).toThrow();
    }
    expect(() => readLibrary({version: 1, items: [planRecord(),planRecord()]})).toThrow();
    expect(() => readLibrary({version: 2, items: []})).toThrow();
  });
});

describeExperimental('Challenges · actual material and assembly', () => {
  it('offers the authored topic membership and blocks hidden linked words, including in Focus', async () => {
    const topic = catalog.topics[0];
    const ids = new Set(topic.sections.flatMap(section => section.items));
    const linked = catalog.wordIndex.find(w => w.sourcePhraseId)!;
    await seedDatabase({progress:{favoriteWords: [linked.id], favoritePhrases: [linked.sourcePhraseId], favoriteBlocks: ['not-a-card']}});
    await initState();
    const pool = profile();
    expect(new Set(pool.byTopic(topic.title).map(item => item.id))).toEqual(ids);
    expect(pool.focus.map(i => i.id)).toEqual([linked.sourcePhraseId]);
    const saved = await finalize('First', propose(pool.focus, 5, 'recall', false));
    const hidden = material(catalog, { ...get(progress), hiddenWords: [linked.id] }, catalog.blocks);
    expect(candidates(hidden.focus)).toHaveLength(0);
    await expect(resolvePlan(saved, hidden)).rejects.toThrow(/hidden/);
    expect(material(catalog, get(progress), []).topics).toEqual([]);
  });

  it('does not fill short selections or repeat imported snapshots and resolves random choices before sharing', async () => {
    await initState();
    const pool = profile();
    const source = pool.byTopic(pool.topics[0]).slice(0,3);
    const picked = propose(source, 5, 'recall', true, () => 0.99);
    expect(picked.map(step => step.item.id)).toEqual(source.map(item => item.id).reverse());
    expect(propose([], 5, 'mixed', true)).toEqual([]);
    expect(propose(source, 2, 'mixed', false).map(s => s.item)).toEqual(source.slice(0,2));
    expect(() => propose(source, 0, 'recall', false)).toThrow();
    const imported = { ...source[0], collection:'custom' };
    expect(candidates([imported,{...imported,id:'another'}])).toHaveLength(1);
    const fixed = await finalize('Five', picked);
    const received = receiveHash(new URL(shareAddress(fixed.plan, base).url).hash);
    expect(await resolvePlan(planRecord(received),pool)).toEqual(picked);
    received.steps[0][3] = '0'.repeat(24);
    await expect(resolvePlan(planRecord(received),pool)).rejects.toThrow(/different material/);
  });

  it('supports every offered built-in identity and rejects a spoofed or stale speech target', async () => {
    await initState();
    const pool = profile();
    const offered = candidates(pool.items);
    expect(offered.length).toBeGreaterThan(900);
    for (const item of offered) expect(item.id).toMatch(/^[a-zA-Z0-9_-]{1,120}$/);
    const built = await finalize('Small Talk', propose(pool.byTopic('Small Talk'), 5, 'mixed', false));
    expect(built.plan.steps.map(s => s[0])).toEqual(['recall','listen','recall','listen','recall']);
    const changed = structuredClone(built.plan);
    changed.steps[1][1] = 'verb';
    await expect(resolvePlan(planRecord(changed),pool)).rejects.toThrow(/different material/);
  });

  it('uses only complete unambiguous targets and respects the verb-forms contract', async () => {
    await initState();
    const pool = profile();
    const verbs = candidates(pool.items.filter(i => i.kind === 'verb'), 'listen');
    expect(verbs.length).toBeGreaterThan(0);
    expect(verbs.every(v => v.voice?.target.kind === 'verb-forms')).toBe(true);
    const excluded = pool.items.find(i => i.voice?.referenceUnavailable)!;
    expect(canListen(excluded)).toBe(false);
    expect(propose([excluded], 5, 'listen', false)).toEqual([]);
    const recall = await finalize('Only recall', [{item:excluded,action:'recall'}]);
    recall.plan.steps[0][0] = 'listen';
    await expect(resolvePlan(recall,pool)).rejects.toThrow(/unambiguous/);
  });

  it('keeps creator bindings local, survives Focus removal and cannot impersonate the receiving collection', async () => {
    await seedExperimental();
    await initState();
    const pool = profile();
    const original = pool.focus.find(i => i.collection)!;
    const saved = await finalize('Imported', [{ item: original, action: 'recall' }]);
    expect(saved.sources).toEqual([original.id]);
    expect(JSON.stringify(saved.plan)).not.toContain('user:');
    const withoutFocus = material(pool.catalog, {...get(progress), favoritePhrases: []}, catalog.blocks);
    expect((await resolvePlan(saved, withoutFocus))[0].item.id).toBe(original.id);
    const recipient = await resolvePlan(planRecord(saved.plan), pool);
    expect(recipient[0].item.id).toBe('challenge:0');
    expect(recipient[0].item.english).toBe(original.english);
    await expect(resolvePlan(saved, material(catalog,get(progress),catalog.blocks))).rejects.toThrow(/reimport the original collection JSON/);
    await saveChange(planRecord(saved.plan), recipient, 'start');
    expect((await readDatabase()).userEntries).toEqual(syntheticStores(3).userEntries);
  });
});

describeExperimental('Challenges · guarded library and recovery', () => {
  it('requires explicit steps, deduplicates adoption, rejects duplicate completion and retains active plans', () => {
    const first = transition(library(), planRecord(), 'start');
    expect(() => transition(first, first.items[0], 'finish')).toThrow();
    const second = transition(first, planRecord({ ...custom, title: 'Revision' }), 'save');
    expect(second.items).toHaveLength(2);
    expect(second.items[1].position).toBe(0);
    const advanced = transition(second, second.items[1], 'advance');
    const completed = transition(advanced, advanced.items[0], 'finish');
    expect(() => transition(completed, advanced.items[0], 'finish')).toThrow();
    const repeat = transition(completed, completed.items[0], 'repeat');
    expect(repeat.items[0]).toMatchObject({ position: 0, completions: 1 });
    expect(transition(repeat, repeat.items[0], 'save').items).toHaveLength(2);
  });

  it('leaves a pre-feature profile intact and refuses stale peer visibility and progress changes', async () => {
    await seedExperimental();
    await initState();
    expect(currentLibrary().items).toEqual([]);
    const draft = propose(profile().items,1,'recall',false);
    const saved = await finalize('Old data', draft);
    await seedDatabase({ progress:{ hiddenPhrases:[draft[0].item.id] } });
    await expect(saveChange(saved,draft,'start')).rejects.toMatchObject({kind:'conflict'});
    expect((await readDatabase()).progress).not.toHaveProperty(CHALLENGE_KEY);
    await seedDatabase({ progress:{ [CHALLENGE_KEY]: library() } });
    await expect(saveChange(planRecord(),await resolvePlan(planRecord(),profile()),'start')).rejects.toMatchObject({kind:'conflict'});
    expect((await readDatabase()).progress[CHALLENGE_KEY]).toEqual(library());
    expect(stateHeld()).toBe(false);
  });

  it('does not publish a failed save, retries explicitly and clears the last plan without leaving an occupied destination', async () => {
    await initState();
    const steps = await resolvePlan(planRecord(), profile());
    const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new DOMException('Full','QuotaExceededError'); });
    await expect(saveChange(planRecord(),steps,'start')).rejects.toThrow();
    spy.mockRestore();
    expect(currentLibrary().items).toEqual([]);
    expect((await readDatabase()).progress).not.toHaveProperty(CHALLENGE_KEY);
    const result = await saveChange(planRecord(), steps, 'start');
    expect(result.items[0].position).toBe(0);
    await saveChange(result.items[0],steps,'remove');
    expect((await readDatabase()).progress).not.toHaveProperty(CHALLENGE_KEY);
    expect(stateHeld()).toBe(false);
  });

  it('detects malformed data with a fresh digest, keeps old backups valid and round-trips only v3 challenge records', async () => {
    await seedExperimental();
    await initState();
    const old = await composeBackup((await collectSections()).sections);
    expect((await readBackup(bytes(old.backup))).sections[V3]).toEqual(old.backup.sections[V3]);
    const steps = await resolvePlan(planRecord(), profile());
    const active = await saveChange(planRecord(), steps, 'start');
    await saveChange(active.items[0], steps, 'advance');
    const backup = await composeBackup((await collectSections()).sections);
    const section = backup.backup.sections[V3]!;
    expect(summarizeDatabaseSection(section).challenges).toBe(1);
    expect(learningDataIn({progress: [[CHALLENGE_KEY, currentLibrary()]]})).toHaveLength(1);
    const v2 = syntheticStores(2);
    v2.progress[CHALLENGE_KEY] = currentLibrary();
    expect(() => checkSection('stable-v2', {database:'eng-trainer-v2',schemaVersion:2,stores:asPairs(v2)})).toThrow();
    resetDatabase();
    await initState();
    const invalid = structuredClone(backup.backup);
    const bad = invalid.sections[V3]!;
    bad.stores.progress.find(([key]) => key === CHALLENGE_KEY)![1] = {version: 1,items: [{...planRecord(),position: 54}]};
    invalid.integrity.sections[V3] = await sectionDigest(bad);
    const before = await readDatabase();
    await expect(readBackup(bytes(invalid))).rejects.toMatchObject({code:'invalid-record'});
    await expect(restoreOwnSection(invalid)).rejects.toMatchObject({code:'invalid-record'});
    expect(await readDatabase()).toEqual(before);
    await restoreOwnSection(await readBackup(bytes(backup.backup)));
    expect(currentLibrary().items[0]).toMatchObject({position:1,plan:custom});
    resetAllState();
    await persistenceSettled();
    expect(currentLibrary().items).toEqual([]);
    expect((await readDatabase()).userEntries).toEqual(syntheticStores(3).userEntries);
  });
});
