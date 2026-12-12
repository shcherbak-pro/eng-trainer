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
    expect(Object.keys(layoutNames)).toEqual(['practice', 'phonetic', 'rhythm', 'word-stress', 'sentence-stress']);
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
    expect(Object.values(get(fresh)['sentence-stress']!)).toEqual(Array(8).fill(false));
    layouts.change('word-stress', 'reset');
    expect(localStorage.getItem(layoutPrefix + 'word-stress')).toBeNull();
    expect(localStorage.getItem(layoutPrefix + 'sentence-stress')).toBeTruthy();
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
