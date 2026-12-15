import type { ContentCatalog } from '../../content/catalog';
import type { TrainingBlock } from '../../content/types';
import type { ProgressState } from '../../state/progress';
import { buildFlashcards } from '../flashcards/flashcards';
import { practiceGroups, type PracticeVariant } from '../pronunciation/practiceItems';
import { targetRevisionInput, verbTargets } from '../pronunciation/spokenTarget.js';
import { custom, LIMITS, readPlan, validText, type Activity, type Kind, type Saved, type Step } from './format';

export type Item = {
  id: string; kind: Kind; english: string; translation: string; topics: string[];
  collection?: string; wordIds: string[]; voice?: PracticeVariant;
  focused: boolean; hidden: boolean; supported: boolean; learned: boolean;
};
export type DraftStep = { item: Item; action: Activity };

function variants(catalog: ContentCatalog) {
  const result = new Map<string, PracticeVariant>();
  for (const group of practiceGroups(catalog)) {
    for (const { variants } of group.items) {
      const variant = variants[0];
      if (variant.target.kind === 'text' || variant.target.kind === 'verb-forms') {
        result.set(variant.target.entryId, variant);
      }
    }
  }
  return result;
}

export function material(catalog: ContentCatalog, state: ProgressState, blocks: TrainingBlock[]) {
  const voices = variants(catalog);
  const items: Item[] = buildFlashcards(catalog).map(card => ({
    id: card.id, kind: card.phraseId ? 'phrase' : 'word', english: card.text, translation: card.translation,
    topics: card.topics, collection: card.collectionId, wordIds: card.wordIds, voice: voices.get(card.id),
    focused: !!card.phraseId && state.favoritePhrases.includes(card.id) || card.wordIds.some(id => state.favoriteWords.includes(id)),
    hidden: !!card.phraseId && state.hiddenPhrases.includes(card.id) || card.wordIds.some(id => state.hiddenWords.includes(id)),
    learned: state.learnedPhrases.includes(card.id),
    supported: !!card.translation.trim() && (!card.collectionId ||
      validText(card.text, LIMITS.english) && validText(card.translation, LIMITS.translation))
  }));
  for (const verb of catalog.irregularVerbs) {
    const set = catalog.verbSets.find(set => set.id === verb.verbSet);
    items.push({ id: verb.id, kind: 'verb', english: verbTargets(verb)[0].text, translation: verb.translation,
      topics: set ? [set.title] : [], wordIds: [], voice: voices.get(verb.id),
      focused: state.favoriteIrregular.includes(verb.id), hidden: state.hiddenIrregular.includes(verb.id),
      learned: false, supported: !!verb.translation.trim() });
  }
  const allowed = new Set(blocks.map(block => block.id));
  const categories = new Set(blocks.filter(b => b.type === 'phraseCategory').map(b => b.category));
  const topics = [...new Set(items.filter(item => !item.collection).flatMap(item => item.topics))].filter(title => {
    const topic = catalog.topics.find(t => t.title === title);
    if (topic) return allowed.has(topic.blockId);
    const verbs = catalog.verbSets.find(set => set.title === title);
    if (verbs) return allowed.has(verbs.blockId);
    return categories.has(title) || blocks.some(b => b.type === 'wordIndex');
  });
  function byTopic(title: string) {
    const topic = catalog.topics.find(t => t.title === title);
    const ids = topic && new Set(topic.sections.flatMap(section => section.items));
    return items.filter(item => !item.collection && (ids ? ids.has(item.id) : item.topics.includes(title)));
  }
  return { items, topics, byTopic, focus: items.filter(item => item.focused), catalog };
}
export type Material = ReturnType<typeof material>;
export const eligible = (item: Item) => !item.hidden && item.supported;
export const canListen = (item: Item) => !!item.voice && !item.voice.referenceUnavailable;

// The revision binds both sides of the card and the canonical spoken form.
// A changed linked meaning must invalidate a reference even if the English is unchanged.
async function revision(item: Item, action: Activity) {
  const fields = [item.kind, item.id, item.english, item.translation,
    item.voice ? targetRevisionInput(item.voice.target) : null];
  // Run displays the pronunciation variant's guidance only during Listen.
  // Append a slot even when absent so a provisional Listen link cannot drift.
  if (action === 'listen') fields.push(item.voice?.transcription || null);
  const text = JSON.stringify(fields);
  if (!globalThis.crypto?.subtle) throw new Error('Open the trainer over HTTPS to verify catalogue material.');
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(hash).slice(0, 12)].map(n => n.toString(16).padStart(2, '0')).join('');
}

export async function finalize(title: string, draft: DraftStep[]): Promise<Saved> {
  const steps = await Promise.all(draft.map(async ({ item, action }): Promise<Step> => {
    if (!eligible(item) || action === 'listen' && !canListen(item)) throw new Error('Replace unavailable material before saving.');
    if (item.collection) return [action, item.kind === 'word' ? 'my-word' : 'my-phrase', item.english, item.translation];
    return [action, item.kind, item.id, await revision(item, action)];
  }));
  return {
    plan: readPlan({ version: 1, title: title.trim(), steps }),
    sources: draft.map(({ item }) => item.collection && item.collection !== 'challenge' ? item.id : null),
    position: null, completions: 0
  };
}

/** No lookup by sender ID. Run unbound snapshots through the same imported
 * target rules and ambiguous-reading checks as local pronunciation material. */
function portableItems(saved: Saved, catalog: ContentCatalog) {
  const items = new Map<number, Item>();
  const phrases = [...catalog.phrases], wordIndex = [...catalog.wordIndex];
  saved.plan.steps.forEach((step, i) => {
    if (!custom(step) || saved.sources[i]) return;
    const [, type, english, translation] = step;
    const id = 'challenge:' + i;
    const common = { id, category: 'Challenge', collectionId: 'challenge' };
    const kind = type === 'my-word' ? 'word' : 'phrase';
    if (kind === 'word') wordIndex.push({ ...common, term: english, meaning: translation, pronunciation: '', examples: [] });
    else phrases.push({ ...common, phrase: english, translation });
    items.set(i, { id, kind, english, translation, collection: 'challenge', wordIds: [], topics: [],
      focused: false, hidden: false, learned: false, supported: true });
  });
  if (items.size) {
    const voices = variants({ ...catalog, phrases, wordIndex });
    for (const item of items.values()) item.voice = voices.get(item.id);
  }
  return items;
}

export async function resolvePlan(saved: Saved, pool: Material): Promise<DraftStep[]> {
  const incoming = portableItems(saved, pool.catalog);
  return Promise.all(saved.plan.steps.map(async (step, i) => {
    const [action, kind, first, second] = step;
    const id = custom(step) ? saved.sources[i] : first;
    const item = incoming.get(i) ?? pool.items.find(candidate => candidate.id === id);
    const error = 'Step ' + (i + 1) + ' is unavailable. ';
    if (!item || !eligible(item)) throw new Error(error + 'Check hidden items or reimport the original collection JSON, then reload. You can also build another plan.');
    if (action === 'listen' && !canListen(item)) throw new Error(error + 'This text has no unambiguous local voice reference. Choose a recall challenge.');
    if (custom(step) ? !item.collection || 'my-' + item.kind !== kind || item.english !== first || item.translation !== second
      : !!item.collection || item.kind !== kind || await revision(item, action) !== second) {
      throw new Error(error + 'This version has different material or guidance. Create and preview a new plan or ask for an updated copy.');
    }
    return { item, action };
  }));
}
