import { get } from 'svelte/store';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import descriptor from '../../../content/catalog.json';
import { assembleMaterials, parseDescriptor, parsePack } from '../../content/packFormat.js';
import { createCatalog } from '../../content/catalog';
import { buildFlashcards } from '../flashcards/flashcards';
import { realMaterials } from '../../test/content';
import { describeExperimental } from '../../test/product';
import { resetDatabase } from '../../test/database';
import { voiceIdentity } from '../../state/referencePreferences';
import { bytesOf, seedExperimental, snapshot, syntheticStores, V3_NAME } from './testing';

const files = import.meta.glob('../../../content/packs/*.json', { eager: true, import: 'default' });
const released = assembleMaterials(parseDescriptor(descriptor), Object.values(files).map(parsePack).sort((a, b) => a.order - b.order));
const oldCatalog = createCatalog(released);
const newCatalog = createCatalog(realMaterials);

beforeEach(() => { resetDatabase(); vi.resetModules(); window.localStorage.clear(); });
afterEach(() => vi.restoreAllMocks());

describeExperimental('content corrections preserve existing learning data', () => {
  it('retains all flashcard IDs, order, topic membership and explicit phrase/word links', () => {
    const identity = (catalog: typeof oldCatalog) => buildFlashcards(catalog).map(card => ({ id: card.id, text: card.text, phraseId: card.phraseId, wordIds: card.wordIds, topics: card.topics, collectionId: card.collectionId }));
    expect(identity(newCatalog)).toEqual(identity(oldCatalog));
    expect(newCatalog.blocks).toEqual(oldCatalog.blocks);
    expect(newCatalog.topics).toEqual(oldCatalog.topics);
    const cards = buildFlashcards(newCatalog);
    expect(cards.find(card => card.id === 'phrase-040')).toMatchObject({ text: 'straightforward', translation: 'доволі простий / зрозумілий', transcription: '/ˌstreɪtˈfɔːrwərd/' });
  });

  it('round-trips real existing entry references, Learn Passes, card history, collections and voice settings through backup/recovery', async () => {
    const stores = syntheticStores(3);
    stores.progress.learnedPhrases = ['phrase-040', realMaterials.phrases.find(p => p.id.startsWith('topic-'))!.id];
    stores.progress.hiddenWords = ['word-phrase-042'];
    stores.progress.favoritePhrases = ['phrase-077'];
    stores.progress.favoriteIrregular = ['iv200-001-bet', 'iv-016-read'];
    stores.progress.favoriteBlocks = [released.blocks[0].id];
    const pass = stores.learnPasses['pass-synthetic-3'] as { blockIds: string[] };
    pass.blockIds = released.blocks.slice(0, 3).map(block => block.id);
    stores.flashcardSessions.all = { order: ['phrase-040', 'phrase-042', 'phrase-077'], index: 1 };
    stores.settings.referenceVoice = voiceIdentity({ voiceURI: 'local:review', name: 'Review voice', lang: 'en-US' });
    stores.settings.referenceRate = 0.71;
    await seedExperimental(stores);
    const original = await snapshot(V3_NAME);
    const { composeBackup, collectSections } = await import('./exportBackup');
    const { text } = await composeBackup((await collectSections()).sections);
    expect(await snapshot(V3_NAME)).toEqual(original);
    // The corrected catalog resolves references without migrating or rewriting learner records.
    for (const id of stores.progress.learnedPhrases as string[]) expect(newCatalog.phrases.some(p => p.id === id)).toBe(true);
    for (const id of stores.progress.favoriteIrregular as string[]) expect(newCatalog.irregularVerbs.some(v => v.id === id)).toBe(true);
    for (const id of pass.blockIds) expect(newCatalog.blocks.some(b => b.id === id)).toBe(true);
    expect(text).not.toContain('transcriptionSource'); // Built-in content is not copied into learner storage.

    resetDatabase(); vi.resetModules(); window.localStorage.clear();
    const state = await import('../../state');
    await state.initState();
    const { readBackup } = await import('./validate');
    const { restoreOwnSection } = await import('./restore');
    await restoreOwnSection(await readBackup(bytesOf(text)));
    expect(await snapshot(V3_NAME)).toEqual(original);
    expect(get(state.progress).learnedPhrases).toEqual(stores.progress.learnedPhrases);
    expect(get(state.progress).flashcardSessions.all).toEqual(stores.flashcardSessions.all);
    expect(get(state.settings)).toMatchObject({ referenceVoice: stores.settings.referenceVoice, referenceRate: 0.71 });
    expect((await snapshot(V3_NAME)).stores.userEntries).toEqual(stores.userEntries);
  });
});
