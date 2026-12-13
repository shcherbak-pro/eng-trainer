import { get, writable, type Readable } from 'svelte/store';

export const layoutNames = {
  practice: 'Practice', phonetic: 'Phonetic Training', rhythm: 'Rhythm Training',
  'word-stress': 'Word Stress', 'sentence-stress': 'Sentence Stress',
  'connected-speech': 'Connected Speech'
} as const;
export type LayoutActivity = keyof typeof layoutNames;
export const layoutContext = Symbol('pronunciation layout');
export type ActivityStore = Readable<LayoutActivity>;
export const layoutPrefix = 'eng-trainer.v3.pronunciation.layout.v1.';

const defaults = {
  guide: false, voice: false, model: false, preview: false, sources: false,
  explanation: true, transcript: false, 'self-listening': false, intonation: false, timing: false, intervals: false
};
export type Panel = keyof typeof defaults;
type Layout = Partial<Record<Panel, boolean>>;
const common: Panel[] = ['voice', 'model', 'preview', 'transcript', 'self-listening'];
const phrase: Panel[] = [...common, 'intonation'];
const inventory: Record<LayoutActivity, Panel[]> = {
  practice: [...phrase, 'timing', 'intervals'],
  phonetic: [...common, 'explanation', 'sources'],
  rhythm: [...phrase, 'guide', 'timing', 'intervals'],
  'word-stress': [...phrase, 'explanation', 'sources', 'timing', 'intervals'],
  'sentence-stress': [...phrase, 'explanation', 'sources', 'timing', 'intervals'],
  'connected-speech': [...phrase, 'guide', 'sources', 'timing', 'intervals']
};
export const expanded = (layout: Layout | undefined, panel: Panel) => layout?.[panel] ?? defaults[panel];

function decode(activity: LayoutActivity, raw: string | null): Layout {
  try {
    const parsed = JSON.parse(raw ?? 'null');
    if (parsed?.version !== 1) return {};
    return Object.fromEntries(inventory[activity].filter(key => typeof parsed.panels?.[key] === 'boolean')
      .map(key => [key, parsed.panels[key]]));
  } catch { return {}; }
}

export function createLayouts(storage: () => Storage = () => window.localStorage) {
  const values = writable<Partial<Record<LayoutActivity, Layout>>>({});
  const memoryOnly = new Set<LayoutActivity>();
  // Keep each browser storage operation bound to the v1 layout namespace.
  const record = (activity: LayoutActivity) => ({
    read: () => storage().getItem(layoutPrefix + activity),
    write: (value: string) => storage().setItem(layoutPrefix + activity, value),
    remove: () => storage().removeItem(layoutPrefix + activity)
  });
  function read(activity: LayoutActivity): Layout {
    if (!memoryOnly.has(activity)) {
      try { return decode(activity, record(activity).read()); }
      catch { memoryOnly.add(activity); }
    }
    return get(values)[activity] ?? {};
  }
  function hydrate(activity: LayoutActivity) {
    const layout = read(activity);
    values.update(current => ({ ...current, [activity]: layout }));
  }
  function change(activity: LayoutActivity, operation: Panel | 'all' | 'reset', open = false) {
    const previous = read(activity);
    const next = { ...previous };
    for (const panel of inventory[activity]) {
      if (operation === 'reset') delete next[panel];
      else if (operation === 'all' || operation === panel) next[panel] = open;
    }
    if (!memoryOnly.has(activity)) {
      const target = record(activity);
      try {
        if (operation === 'reset') {
          if (target.read() !== null) target.remove();
        } else if (JSON.stringify(next) !== JSON.stringify(previous)) {
          target.write(JSON.stringify({ version: 1, panels: next }));
        }
      } catch { memoryOnly.add(activity); }
    }
    values.update(current => ({ ...current, [activity]: next }));
  }
  function listen(event: StorageEvent) {
    try { if (event.storageArea !== storage()) return; } catch { return; }
    for (const activity of Object.keys(layoutNames) as LayoutActivity[]) {
      if (event.key === null || event.key === layoutPrefix + activity) hydrate(activity);
    }
  }
  return { subscribe: values.subscribe, hydrate, change, listen };
}
export const layouts = createLayouts();
