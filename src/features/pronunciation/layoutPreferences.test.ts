import { get } from 'svelte/store';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { describeExperimental } from '../../test/product';
import { createLayouts, expanded, layoutPrefix, layoutNames } from './layoutPreferences';

describeExperimental('Pronunciation layout preferences', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('reads defaults and validated overrides without writes or repairs', () => {
    const key = layoutPrefix + 'phonetic';
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const remove = vi.spyOn(Storage.prototype, 'removeItem');
    for (const raw of ['{', 'null', '[]', '{"version":2,"panels":{"voice":true}}',
      '{"version":1,"panels":{"voice":"open","unexpected":true}}']) {
      localStorage.setItem(key, raw);
      const layouts = createLayouts();
      layouts.hydrate('phonetic');
      expect(get(layouts).phonetic).toEqual({});
      expect(expanded(get(layouts).phonetic, 'voice')).toBe(false);
      expect(expanded(get(layouts).phonetic, 'explanation')).toBe(true);
      expect(localStorage.getItem(key)).toBe(raw);
    }
    expect(remove).not.toHaveBeenCalled();
    expect(set).toHaveBeenCalledTimes(5);
    createLayouts().change('phonetic', 'reset');
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('stores only supported panel booleans under stable activity namespaces', () => {
    const layouts = createLayouts();
    expect(Object.keys(layoutNames)).toEqual(['practice', 'phonetic', 'rhythm', 'word-stress', 'sentence-stress', 'connected-speech']);
    localStorage.setItem('eng-trainer.v3.pronunciation.layout.v1.word-stress',
      '{"version":1,"panels":{"explanation":false,"lesson-id":true,"transcript":"private text"}}');
    layouts.hydrate('word-stress');
    expect(get(layouts)['word-stress']).toEqual({ explanation: false });
    layouts.change('word-stress', 'voice', true);
    const set = vi.spyOn(Storage.prototype, 'setItem');
    layouts.change('word-stress', 'voice', true);
    expect(set).not.toHaveBeenCalled();
    layouts.change('sentence-stress', 'all', false);
    expect(get(layouts)['word-stress']?.voice).toBe(true);
    const fresh = createLayouts();
    fresh.hydrate('sentence-stress');
    expect(Object.values(get(fresh)['sentence-stress']!)).toEqual(Array(10).fill(false));
    layouts.change('word-stress', 'reset');
    expect(localStorage.getItem(layoutPrefix + 'word-stress')).toBeNull();
    expect(localStorage.getItem(layoutPrefix + 'sentence-stress')).toBeTruthy();
  });

  it('adds closed replay controls to each scope and retains earlier choices through a toggle', () => {
    const layouts = createLayouts();
    for (const scope of Object.keys(layoutNames) as (keyof typeof layoutNames)[]) {
      localStorage.setItem(layoutPrefix + scope, '{"version":1,"panels":{"voice":true,"model":false}}');
      layouts.hydrate(scope);
      expect(expanded(get(layouts)[scope], 'self-listening')).toBe(false);
      layouts.change(scope, 'self-listening', true);
      expect(JSON.parse(localStorage.getItem(layoutPrefix + scope)!)).toEqual({
        version: 1, panels: { voice: true, model: false, 'self-listening': true }
      });
      for (const value of [false, true]) {
        layouts.change(scope, 'all', value);
        expect(get(layouts)[scope]?.['self-listening']).toBe(value);
      }
      layouts.change(scope, 'reset');
      expect(expanded(get(layouts)[scope], 'self-listening')).toBe(false);
      expect(localStorage.getItem(layoutPrefix + scope)).toBeNull();
    }
  });

  it('adds closed intonation only to whole-phrase scopes and tolerates older writers', () => {
    const layouts = createLayouts();
    for (const scope of Object.keys(layoutNames) as (keyof typeof layoutNames)[]) {
      const key = layoutPrefix + scope;
      const old = '{"version":1,"panels":{"voice":true,"self-listening":true}}';
      localStorage.setItem(key, old);
      layouts.hydrate(scope);
      expect(expanded(get(layouts)[scope], 'intonation')).toBe(false);
      layouts.change(scope, 'intonation', true);
      expect(JSON.parse(localStorage.getItem(key)!).panels).toEqual({
        voice: true, 'self-listening': true, ...(scope !== 'phonetic' && { intonation: true })
      });
      for (const open of [false, true]) {
        layouts.change(scope, 'all', open);
        expect(get(layouts)[scope]?.intonation).toBe(scope === 'phonetic' ? undefined : open);
      }
      localStorage.setItem(key, old);
      layouts.listen(new StorageEvent('storage', { key, storageArea: localStorage }));
      expect(expanded(get(layouts)[scope], 'intonation')).toBe(false);
      expect(localStorage.getItem(key)).toBe(old);
      layouts.change(scope, 'reset');
      expect(localStorage.getItem(key)).toBeNull();
    }
  });

  it('isolates every Connected Speech bulk action from the five older records', () => {
    const layouts = createLayouts();
    const scope = 'connected-speech';
    const prior = (['practice', 'phonetic', 'rhythm', 'word-stress', 'sentence-stress'] as const).map((name, i) => {
      layouts.change(name, 'all', i % 2 === 0);
      return [name, localStorage.getItem(layoutPrefix + name)] as const;
    });
    for (const open of [true, false]) {
      layouts.change(scope, 'all', open);
      const fresh = createLayouts();
      fresh.hydrate(scope);
      const expected = Object.fromEntries(['voice', 'guide', 'model', 'preview', 'transcript', 'self-listening', 'intonation', 'sources', 'timing', 'intervals'].map(k => [k, open]));
      expect(get(fresh)[scope]).toEqual(expected);
      expect(JSON.parse(localStorage.getItem(layoutPrefix + scope)!)).toEqual({ version: 1, panels: expected });
    }
    layouts.change(scope, 'reset');
    expect(localStorage.getItem(layoutPrefix + scope)).toBeNull();
    for (const [name, raw] of prior) expect(localStorage.getItem(layoutPrefix + name)).toBe(raw);
  });

  it.each(['read', 'write'])('keeps session choices through %s failure and rehydration', failure => {
    const layouts = createLayouts(() => {
      if (failure === 'read') throw Error('Denied');
      return localStorage;
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw Error('Quota'); });
    layouts.hydrate('phonetic');
    layouts.change('phonetic', 'all', false);
    layouts.hydrate('rhythm');
    layouts.hydrate('phonetic');
    expect(expanded(get(layouts).phonetic, 'explanation')).toBe(false);
    layouts.change('phonetic', 'all', true);
    expect(expanded(get(layouts).phonetic, 'transcript')).toBe(true);
    layouts.change('phonetic', 'reset');
    expect(get(layouts).phonetic).toEqual({});
  });
});
