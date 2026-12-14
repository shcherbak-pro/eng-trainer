// Load the browser component only inside the product-scoped suite's setup.
let flushSync: typeof import('svelte').flushSync;
let mount: typeof import('svelte').mount;
let unmount: typeof import('svelte').unmount;
import { get } from 'svelte/store';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
let createCatalog: typeof import('../../content/catalog').createCatalog;
let realMaterials: typeof import('../../test/content').realMaterials;
import { describeExperimental } from '../../test/product';
let PronunciationPage: typeof import('./PronunciationPage.svelte').default;
import { VERBS_GROUP_ID, practiceGroups } from './practiceItems';
import { last } from './testing';
import { targetRevisionInput } from './spokenTarget.js';
import type { ReferenceSpeech, ReferenceState } from './referenceSpeech';
import type { PracticeSession, PracticeState } from './session';

/**
 * Practice on the Pronunciation screen (ENG-V3-03A): the reference card with what the
 * learning material says about the text, the reference voice, the single forms of a verb,
 * the two ways on after a result, and the line between the reference and what the
 * recognizer heard. The session and the voice are under the test's control.
 */
const BASE: PracticeState = { phase: 'ready', installed: true, installation: null, storage: null, fileProblems: null, working: null, askingPersistence: false, downloadOffered: true, downloadBytes: 46_792_602, progress: null, notice: null, outcome: null, microphones: [], chosenMicrophone: null, activeMicrophone: null };
const TIMING = { recordedSeconds: 3.2, processedSeconds: 1.0, elapsedMs: 150 };

function fakeSession(initial: Partial<PracticeState> = {}) {
  let state: PracticeState = { ...BASE, ...initial };
  const listeners = new Set<(state: PracticeState) => void>();
  const calls: string[] = [];
  const note = (name: string) => async (): Promise<void> => void calls.push(name);
  const session: PracticeSession = {
    subscribe(run) {
      listeners.add(run);
      run(state);
      return () => listeners.delete(run);
    },
    init: note('init'),
    prepare: note('prepare'),
    install: note('install'),
    cancelPrepare: () => void calls.push('cancelPrepare'),
    removeModel: note('removeModel'),
    refreshStorage: note('refreshStorage'),
    askForPersistence: note('askForPersistence'),
    checkFiles: note('checkFiles'),
    record: async (options) => void calls.push(`record ${JSON.stringify(options ?? null)}`),
    stop: note('stop'),
    cancel: () => void calls.push('cancel'),
    clearOutcome: () => void calls.push('clearOutcome'),
    pageHidden: () => void calls.push('pageHidden'),
    recordedSeconds: () => 1.5,
    inputLevel: () => 0,
    chooseMicrophone: () => undefined,
    refreshMicrophones: note('refreshMicrophones'),
    dispose: () => void calls.push('dispose')
  };
  return {
    session,
    calls,
    set(next: Partial<PracticeState>): void {
      state = { ...state, ...next };
      for (const listener of listeners) listener(state);
      flushSync();
    }
  };
}

function fakeReference(initial: Partial<ReferenceState> = {}) {
  let completion: ((result: 'ended' | 'failed' | 'cancelled') => void) | undefined;
  let state: ReferenceState = { availability: 'ready', voice: 'Device voice', voices: [], selectedId: null, preferredId: '', rate: 0.88, speaking: false, ...initial };
  const listeners = new Set<(state: ReferenceState) => void>();
  const calls: string[] = [];
  const set = (next: Partial<ReferenceState>): void => {
    state = { ...state, ...next };
    for (const listener of listeners) listener(state);
  };
  const reference: ReferenceSpeech = {
    configure: () => undefined,
    outputPending: vi.fn(() => false),
    subscribe(run) {
      listeners.add(run);
      run(state);
      return () => listeners.delete(run);
    },
    speak(text, completed) {
      completion = completed;
      if (state.availability !== 'ready') return false;
      calls.push(`speak ${text}`);
      set({ speaking: true });
      return true;
    },
    stop() {
      calls.push('stop');
      const done = completion;
      completion = undefined;
      set({ speaking: false });
      done?.('cancelled');
    },
    dispose: () => void calls.push('dispose')
  };
  function finish(result: 'ended' | 'failed') {
    const done = completion;
    completion = undefined;
    set({ speaking: false });
    done?.(result);
    flushSync();
  }
  return { reference, calls, finish, set: (next: Partial<ReferenceState>): void => { set(next); flushSync(); } };
}

describeExperimental('Pronunciation screen: practice', () => {
  beforeAll(async () => {
    ({ flushSync, mount, unmount } = await import('svelte'));
    ({ createCatalog } = await import('../../content/catalog'));
    ({ realMaterials } = await import('../../test/content'));
    ({ default: PronunciationPage } = await import('./PronunciationPage.svelte'));
    catalog = createCatalog(realMaterials); groups = practiceGroups(catalog);
    vocabulary = groups.find(group => group.id === 'phrases:Agent Framework Vocabulary')!;
  });

  let catalog: ReturnType<typeof createCatalog>;
  let groups: ReturnType<typeof practiceGroups>;
  let vocabulary: ReturnType<typeof practiceGroups>[number];
  let root: HTMLElement;
  let component: ReturnType<typeof mount> | null;
  let fake: ReturnType<typeof fakeSession>;
  let voice: ReturnType<typeof fakeReference>;

  const text = (node: ParentNode | null = root): string => (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const one = (selector: string): HTMLElement | null => root.querySelector<HTMLElement>(selector);
  const action = (name: string): HTMLButtonElement | null => root.querySelector<HTMLButtonElement>(`[data-action="${name}"]`);
  const click = (node: HTMLElement | null): void => {
    node!.click();
    flushSync();
  };
  const variants = (): HTMLButtonElement[] => [...root.querySelectorAll<HTMLButtonElement>('[data-control="variant"] button')];

  function open(initial: Partial<PracticeState> = {}, reference: Partial<ReferenceState> = {}, material = catalog): void {
    fake = fakeSession(initial);
    voice = fakeReference(reference);
    component = mount(PronunciationPage, { target: root, props: { catalog: material, createSession: () => fake.session, createReference: () => voice.reference } });
    flushSync();
  }
  function topic(id: string, position = 0): void {
    const select = one('[data-control="group"]') as HTMLSelectElement;
    select.value = id;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();
    for (let step = 0; step < position; step += 1) click(action('next'));
  }

  beforeEach(() => {
    root = document.createElement('div');
    document.body.appendChild(root);
    component = null;
  });

  afterEach(async () => {
    if (component) await unmount(component);
    root.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // Observe the real controller the page constructs. No test hook bypasses its phase check.
  async function openWithRecording() {
    const module = await import('./selfListening');
    const create = vi.spyOn(module, 'createSelfListening');
    open();
    const player = create.mock.results[0].value as import('./selfListening').SelfListening;
    player.retain(new Float32Array(16_000).fill(0.25));
    flushSync();
    const summary = one('[data-layout-panel="self-listening"] summary')!;
    if (!summary.parentElement!.hasAttribute('open')) click(summary);
    return { player, summary };
  }

  const pitchPanel = '[data-layout-panel="intonation"]';
  const expandAll = () => {
    const menu = one('[data-layout-actions]') as HTMLSelectElement;
    menu.value = 'expand';
    menu.dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();
  };

  it('offers only verified guides with pinned translations and selects the real Practice item', async () => {
    const { verifiedExamples } = await import('./intonation/examples');
    const choices = await verifiedExamples(groups);
    expect(choices).toHaveLength(7);
    const first = choices[0];
    const group = groups.find(g => g.id === first.groupId)!;
    const check = (items: typeof group.items) => verifiedExamples([{ ...group, items }]);
    expect(await check([first.item, first.item])).toEqual([]);
    expect(await check([{ ...first.item, translation: 'Changed' }])).toEqual([]);
    expect(await check([{ ...first.item, target: { ...first.item.target, text: 'Different phrase.' } }])).toEqual([]);
    open();
    expandAll();
    for (const { example, item } of choices) {
      await vi.waitFor(() => expect(one('[data-control="intonation-example"]')).toBeTruthy());
      const select = one('[data-control="intonation-example"]') as HTMLSelectElement;
      select.value = example.entryId;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      flushSync();
      await vi.waitFor(() => expect(text(one('[data-intonation-guide]'))).toContain(example.cue));
      expect(text(one('[data-target-text]'))).toBe(item.target.text);
      expect(text(one('[data-intonation-guide]'))).toContain(example.translation);
    }
    expect(voice.calls.some(call => call.startsWith('speak'))).toBe(false);
    expect(fake.calls.some(call => call.startsWith('record'))).toBe(false);
    topic(VERBS_GROUP_ID);
    expect(one(pitchPanel)).toBeNull();
    localStorage.clear();
  });

  it.each(['rhythm', 'word-stress', 'sentence-stress', 'connected-speech'])(
    'keeps the pitch panel but excludes Practice guides in %s', async activity => {
      localStorage.clear();
      const examples = vi.spyOn(await import('./intonation/examples'), 'verifiedExamples');
      const selector = '[data-control="intonation-example"]';
      open();
      expandAll();
      await vi.waitFor(() => expect(one(selector)).toBeTruthy());
      expect(examples).toHaveBeenCalled();
      examples.mockClear();

      if (activity === 'rhythm') {
        await openRhythm();
        wholePhrase();
      } else if (activity === 'connected-speech') {
        click(one('[data-activity="connected-speech"]'));
        connectedStep('speak');
      } else {
        click(one('[data-activity="stress"]'));
        if (activity === 'sentence-stress') click(stressButton('Sentence Stress'));
        await stressLesson(activity === 'sentence-stress' ? 'agenda-focus' : 'object-verb');
        click(stressButton('Speak'));
      }
      await vi.waitFor(() => expect(one('[data-method="echo"]')).toBeTruthy());
      expandAll();
      expect(one(pitchPanel + '[open]')).toBeTruthy();
      // A missing guard starts asynchronous verification before the selector appears.
      expect(examples).not.toHaveBeenCalled();
      expect(one(selector + ', [data-intonation-guide]')).toBeNull();
      click(one('[data-activity="practice"]'));
      await vi.waitFor(() => expect(one(selector)).toBeTruthy());
      localStorage.clear();
    }
  );

  it('draws separate subpaths across silence and keeps panels closed through completion', async () => {
    localStorage.clear();
    const { player } = await openWithRecording();
    const pcm = Float32Array.from({ length: 32000 }, (_, i) =>
      i >= 12800 && i < 19200 ? 0 : .3 * Math.sin(Math.PI * i / 40));
    player.retain(pcm, Symbol());
    flushSync();
    expect(one(pitchPanel)?.hasAttribute('open')).toBe(false);
    click(one(pitchPanel + ' summary'));
    click(action('estimate-pitch'));
    click(one(pitchPanel + ' summary'));
    await vi.waitFor(() => expect(Array.isArray(get(player).pitch)).toBe(true));
    expect(one(pitchPanel)?.hasAttribute('open')).toBe(false);
    expect(one('[data-pitch-chart]')).toBeNull();
    click(one(pitchPanel + ' summary'));
    const d = one('[data-pitch-chart] .curve')!.getAttribute('d')!;
    expect(d.match(/M/g)).toHaveLength(2);
    const range = one('[data-pitch-chart] input') as HTMLInputElement;
    range.value = '49';
    range.dispatchEvent(new Event('input'));
    flushSync();
    expect(range.getAttribute('aria-valuetext')).toContain('no estimate');
    click(action('discard-recording'));
    expect(one('[data-pitch-chart]')).toBeNull();
    expect(document.activeElement).toBe(one('[data-layout-panel="self-listening"] > summary'));
    localStorage.clear();
  });

  it.each(['next', 'lesson', 'activity', 'method', 'hidden', 'pagehide', 'unmount'])('revokes pending pitch on %s', async reason => {
    const { player } = await openWithRecording();
    // The page fixture normally logs these calls only. Mirror the ordinary
    // session's revocation here. session.test exercises the real operations.
    vi.spyOn(fake.session, 'clearOutcome').mockImplementation(player.discard);
    vi.spyOn(fake.session, 'pageHidden').mockImplementation(player.discard);
    if (reason === 'lesson') {
      await openRhythm();
      wholePhrase();
      expandAll();
      click(one('[data-rhythm] input[type="checkbox"]'));
      expect(one('[data-intonation-guide], [data-control="intonation-example"], [data-rhythm-phrase]')).toBeNull();
    }
    click(action('record'));
    player.retain(new Float32Array(32000), Symbol());
    player.analyzePitch();
    expect(get(player).pitch).toBe('estimating');
    if (reason === 'next') click(action('next'));
    if (reason === 'lesson') {
      const select = one('[data-control="rhythm-lesson"]') as HTMLSelectElement;
      select.selectedIndex = 1;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (reason === 'activity') click(one('[data-activity="phonetic"]'));
    if (reason === 'method') {
      click(one('[data-method="shadowing"]'));
      expect(one(pitchPanel)).toBeNull();
    }
    if (reason === 'hidden') {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    }
    if (reason === 'pagehide') window.dispatchEvent(new Event('pagehide'));
    if (reason === 'unmount') { await unmount(component!); component = null; }
    flushSync();
    expect(get(player).pitch).toBeUndefined();
    expect(get(player).seconds).toBeNull();
    expect(one('[data-pitch-chart]')).toBeNull();
    localStorage.clear();
  });

  it('collapsing Your recording stops active playback and keeps the same recording available', async () => {
    const { summary } = await openWithRecording();
    const start = vi.fn();
    const stop = vi.fn();
    const close = vi.fn(async () => {});
    vi.stubGlobal('AudioContext', class {
      state = 'running';
      async resume() {}
      close = close;
      createBuffer() { return { getChannelData: () => new Float32Array(16_000) }; }
      createBufferSource() { return { start, stop, connect() {}, disconnect() {} }; }
    });
    try {
      click(action('play-recording'));
      await Promise.resolve();
      expect(start).toHaveBeenCalledOnce();
      click(summary);
      expect(stop).toHaveBeenCalledOnce();
      expect(close).toHaveBeenCalledOnce();
      click(summary);
      expect(text(summary)).toContain('1.00 s');
      click(action('play-recording'));
      await Promise.resolve();
      expect(start).toHaveBeenCalledTimes(2);
      click(summary);
    } finally {
      vi.unstubAllGlobals();
      localStorage.removeItem('eng-trainer.v3.pronunciation.layout.v1.practice');
    }
  });

  it('the page controller refuses playback during recognition even behind the disabled controls', async () => {
    const { player, summary } = await openWithRecording();
    fake.set({ phase: 'recognizing' });
    expect(action('listen')!.disabled).toBe(true);
    expect(action('play-recording')).toBeNull();
    const calls = [...voice.calls];
    expect(player.reference.speak('Lesson')).toBe(false);
    for (const mode of ['reference', 'recording', 'compare'] as const) player.play(mode, 'Reference');
    expect(voice.calls).toEqual(calls);
    expect(get(player)).toEqual({ seconds: 1, playing: null, error: '' });
    fake.set({ phase: 'ready' });
    expect(player.reference.speak('Lesson')).toBe(true);
    click(summary);
    localStorage.removeItem('eng-trainer.v3.pronunciation.layout.v1.practice');
  });

  it('keeps the active session, playback and focus when layout changes', () => {
    open();
    const summary = one('[data-layout-panel="voice"] summary')!;
    const details = summary.parentElement as HTMLDetailsElement;
    const calls = [...fake.calls];
    click(action('listen'));
    const playbackCalls = [...voice.calls];
    click(summary);
    expect(details.open).toBe(true);
    one('[data-control="reference-rate"]')!.focus();
    const menu = one('[data-layout-actions]') as HTMLSelectElement;
    menu.value = 'collapse';
    menu.dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();
    expect(details.open).toBe(false);
    expect(document.activeElement).toBe(summary);
    expect(fake.calls).toEqual(calls);
    expect(voice.calls).toEqual(playbackCalls);
    fake.set({ phase: 'recognizing' });
    expect(action('cancel')!.closest('details')).toBeNull();
    fake.set({ phase: 'ready', outcome: { kind: 'heard', text: 'Synthetic words', ...TIMING } });
    expect(one('[data-layout-panel="transcript"]')!.hasAttribute('open')).toBe(false);
    expect(document.activeElement).toBe(summary);
    click(action('next'));
    expect(one('[data-layout-panel="transcript"] summary')?.textContent ?? '').not.toContain('Synthetic words');
    localStorage.removeItem('eng-trainer.v3.pronunciation.layout.v1.practice');
  });

  it('the reference card shows the phrase, its transcription and its translation from the learning material', () => {
    open();
    topic(vocabulary.id);
    const first = vocabulary.items[0];
    expect(first.target.text).toBe('cost optimization');
    const card = one('[data-reference]')!;
    expect(text(card.querySelector('h3'))).toBe('Reference: the phrase to say');
    expect(text(one('[data-target-text]'))).toBe('cost optimization');
    expect(text(one('[data-target-transcription]'))).toBe('/kɔːst ˌɑːptəmaɪˈzeɪʃən/');
    expect(one('[data-target-transcription]')!.getAttribute('translate')).toBe('no');
    expect(text(one('[data-target-translation]'))).toBe('оптимізація витрат');
    expect(one('[data-target-translation]')!.getAttribute('lang')).toBe('uk');
    expect(one('[data-no-transcription]')).toBeNull();
    // One way to say it: nothing to choose between.
    expect(one('[data-control="variant"]')).toBeNull();
  });

  it('a single word is called a word, on the card, in the recording line and for the session', () => {
    open();
    const position = vocabulary.items.findIndex((item) => item.target.text === 'orchestrator');
    expect(position).toBeGreaterThan(0);
    topic(vocabulary.id, position);
    expect(text(one('[data-reference] h3'))).toBe('Reference: the word to say');
    expect(one('[data-practice-method]')).toBeNull();
    expect(text(one('[data-target-transcription]'))).toBe('/ˈɔːrkəstreɪtər/');
    click(action('record'));
    expect(fake.calls.filter((call) => call.startsWith('record'))).toEqual(['record {"oneWord":true}']);

    fake.set({ phase: 'recording' });
    expect(text(one('[data-record-status]'))).toMatch(/^Recording: \d\.\d s\. Say the word, then choose Stop\.$/);
  });

  it('a phrase of several words is recorded as a phrase', () => {
    open();
    topic(vocabulary.id);
    click(action('record'));
    expect(fake.calls.filter((call) => call.startsWith('record'))).toEqual(['record {"oneWord":false}']);
  });

  it('keeps a pending browser preview out of Echo, with no delayed automatic start', async () => {
    open();
    vi.mocked(voice.reference.outputPending!).mockReturnValueOnce(true);
    click(action('listen'));
    click(action('record'));
    expect(one('[data-echo-wait]')).toBeTruthy();
    await Promise.resolve();
    expect(fake.calls.some(call => call.startsWith('record'))).toBe(false);
    click(action('record'));
    expect(last(fake.calls)).toBe('record {"oneWord":false}');
  });

  it('offers model-free listening only for phrases and never requests the microphone by selecting it', async () => {
    const creation = vi.spyOn(await import('./shadowing'), 'createShadowing');
    open({ phase: 'no-model', installed: false });
    const start = vi.spyOn(creation.mock.results[0].value, 'start');
    expect(one('[data-method="echo"]')?.getAttribute('aria-pressed')).toBe('true');
    const context = { sampleRate: 16000, audioWorklet: { addModule: vi.fn() }, suspend: vi.fn(), close: vi.fn(async () => {}) };
    vi.stubGlobal('AudioContext', class { constructor() { return context; } });
    try {
      const previous = localStorage.length;
      click(one('[data-method="shadowing"]'));
      await vi.waitFor(() => expect(one('[data-shadow-state="ready"]')).toBeTruthy());
      expect(one('[data-recording-privacy]')?.closest('details')).toBeNull();
      expect(one('[data-shadow-state]')?.closest('details')).toBeNull();
      expect(text(one('#shadow-guide'))).toContain('recognition is off');
      expect(action('install-model')).toBeNull();
      expect(action('record')).toBeNull();
      expect(action('start-shadowing')?.disabled).toBe(false);
      click(action('start-shadowing')); // programmatic click has no capture authority
      expect(start).not.toHaveBeenCalled();
      expect(one('[data-shadow-state="ready"]')).toBeTruthy();
      expect(fake.calls).toEqual(['init', 'cancel', 'clearOutcome']);
      expect(localStorage.length).toBe(previous);
      click(one('[data-method="echo"]'));
      expect(context.close).toHaveBeenCalledOnce();
      expect(one('[data-record-unavailable]')).toBeTruthy();
      click(one('[data-activity="phonetic"]'));
      expect(one('[data-practice-method]')).toBeNull();
    } finally { vi.unstubAllGlobals(); }
  });

  it('blocks all panel and lesson playback while the Shadowing coordinator owns the microphone', async () => {
    const creation = vi.spyOn(await import('./shadowing'), 'createShadowing');
    const { player } = await openWithRecording();
    const coordinator = creation.mock.results[0].value as ReturnType<typeof import('./shadowing').createShadowing>;
    const occupied = vi.spyOn(coordinator, 'active').mockReturnValue(true);
    const contexts = vi.fn();
    vi.stubGlobal('AudioContext', contexts);
    try {
      expect(player.reference.speak('unrelated')).toBe(false);
      for (const mode of ['reference', 'recording', 'compare'] as const) player.play(mode, 'Other reference');
      expect(contexts).not.toHaveBeenCalled();
      expect(voice.calls.some(call => call.startsWith('speak'))).toBe(false);
      occupied.mockReturnValue(false);
      expect(player.reference.speak('ordinary')).toBe(true);
    } finally { vi.unstubAllGlobals(); }
  });

  it.each(['pagehide', 'model removal', 'different phrase', 'unmount'])('forgets Shadowing audio on %s', async reason => {
    const { player } = await openWithRecording();
    click(one('[data-method="shadowing"]'));
    player.retain(new Float32Array(16000));
    flushSync();
    if (reason === 'pagehide') window.dispatchEvent(new Event('pagehide'));
    if (reason === 'model removal') fake.set({ working: 'removal' });
    // Leave phrase practice for an ineligible entry. Eligible Next is covered below.
    if (reason === 'different phrase') topic(VERBS_GROUP_ID);
    if (reason === 'unmount') { await unmount(component!); component = null; }
    flushSync();
    expect(get(player).seconds).toBeNull();
    expect(one('[data-shadow-state]')).toBeNull();
  });

  async function selectShadowing() {
    vi.stubGlobal('AudioContext', class {
      sampleRate = 16000;
      audioWorklet = { addModule: vi.fn() };
      async suspend() {}
      async close() {}
    });
    click(one('[data-method="shadowing"]'));
    await vi.waitFor(() => expect(one('[data-shadow-state="ready"]')).toBeTruthy());
  }

  it.each(['voice','speed','microphone'])('discards only on a real %s change', async change => {
    const { player } = await openWithRecording();
    await selectShadowing();
    player.retain(new Float32Array(16000));
    voice.set({ speaking: true });
    voice.set({ speaking: false });
    fake.set({ microphones: [{ deviceId: 'b', label: 'B' }] });
    expect(get(player).seconds).toBe(1);
    if (change === 'microphone') fake.set({ chosenMicrophone: 'b' });
    else voice.set(change === 'voice' ? { selectedId: 'other' } : { rate: 1 });
    expect(get(player).seconds).toBeNull();
    expect(one('[data-method="shadowing"]')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('preserves only the method on eligible changes and respects Echo, word and activity boundaries', async () => {
    const create = vi.spyOn(await import('./selfListening'), 'createSelfListening');
    const material = (phrase: string) => createCatalog({ ...realMaterials, irregularVerbs: [], wordIndex: [], phrases:
      [phrase, 'See you soon.', 'Goodbye'].map((phrase, i) => ({ ...realMaterials.phrases[0], id: 'row-' + i, phrase })) });
    const replace = await mountReplaceableCatalog(material('Hello again.'));
    const player = create.mock.results[0].value as import('./selfListening').SelfListening;
    await selectShadowing();
    const selected = () => one('[data-method="shadowing"]')?.getAttribute('aria-pressed');
    player.retain(new Float32Array(16000));
    replace(material('Hello  again.'));
    expect(selected()).toBe('true');
    expect(get(player).seconds).toBe(1);
    replace(material('Hello once again.'));
    expect(get(player).seconds).toBeNull();
    expect(selected()).toBe('true');
    player.retain(new Float32Array(16000));
    flushSync();
    click(action('next-after-result'));
    expect(text(one('[data-target-text]'))).toBe('See you soon.');
    expect(get(player).seconds).toBeNull();
    expect(selected()).toBe('true');
    click(action('next'));
    expect(selected()).toBeUndefined();
    click(action('previous'));
    expect(selected()).toBe('false');
    await selectShadowing();
    click(one('[data-method="echo"]'));
    click(action('previous'));
    expect(selected()).toBe('false');
    await selectShadowing();
    click(one('[data-activity="phonetic"]'));
    click(one('[data-activity="practice"]'));
    expect(selected()).toBe('false');
    expect(fake.calls.some(c => /record|install|prepare/.test(c))).toBe(false);
    expect(voice.calls.some(c => c.startsWith('speak'))).toBe(false);
  });

  it('stops the previous reference before continuing Shadowing on a new target', async () => {
    open();
    await selectShadowing();
    click(action('listen'));
    expect(last(voice.calls)).toMatch(/^speak /);
    click(action('next'));
    expect(last(voice.calls)).toBe('stop');
    expect(one('[data-method="shadowing"]')?.getAttribute('aria-pressed')).toBe('true');
  });

  it.each(['manual', 'pagehide', 'locked'])('returns to Listen for a %s Rhythm transition', async reason => {
    const { player } = await openWithRecording();
    await openRhythm();
    wholePhrase();
    await selectShadowing();
    click(one('[data-rhythm] input[type="checkbox"]'));
    player.retain(new Float32Array(16000));
    flushSync();
    const select = one('[data-control="rhythm-lesson"]') as HTMLSelectElement;
    const old = select.value;
    if (reason === 'manual') {
      select.selectedIndex = 1;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      let release!: () => void;
      const gate = new Promise<void>(done => { release = done; });
      const digest = crypto.subtle.digest.bind(crypto.subtle);
      vi.spyOn(crypto.subtle, 'digest').mockImplementationOnce(async (...args) => { await gate; return digest(...args); });
      click(action('next-after-result'));
      if (reason === 'pagehide') window.dispatchEvent(new Event('pagehide'));
      else fake.set({ phase: 'loading' });
      release();
    }
    await vi.waitFor(() => expect(one('[data-rhythm-guide]')?.dataset.stage).toBe('listen'));
    expect(select.value).not.toBe(old);
    expect(one('[data-method]')).toBeNull();
    fake.set({ phase: 'ready' });
    wholePhrase();
    expect(one('[data-method="echo"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(one('[data-rhythm-phrase]')).toBeTruthy();
  });

  it.each(['stress', 'connected-speech'])('opens Learn after Echo Next lesson in %s', async activity => {
    open();
    click(one('[data-activity="' + activity + '"]'));
    if (activity === 'stress') { await stressLesson('object-verb'); click(stressButton('Speak')); }
    else connectedStep('speak');
    await vi.waitFor(() => expect(action('record')).toBeTruthy());
    click(action('record'));
    fake.set({ outcome: { kind: 'heard', text: 'test words', ...TIMING } });
    click(action('next-after-result'));
    expect(action('record')).toBeNull();
    const learn = activity === 'stress' ? stressButton('Learn') : one('[data-connected] [data-mode="learn"]');
    expect(learn?.getAttribute('aria-pressed')).toBe('true');
  });

  it.each(['discard', 'moved', 'hidden'])('keeps Echo focus with the learner on %s', reason => {
    open();
    action('record')!.focus();
    fake.set({ phase: 'starting' });
    expect(document.activeElement).toBe(action('cancel'));
    fake.set({ phase: 'recording' });
    expect(document.activeElement).toBe(action('cancel'));
    action('stop')!.focus();
    const other = one('[data-layout-actions]')!;
    if (reason === 'moved') other.focus();
    if (reason === 'hidden') vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    fake.set({ phase: 'ready' });
    expect(document.activeElement).toBe(reason === 'discard' ? action('record') : reason === 'moved' ? other : document.body);
  });

  it.each(['stress', 'connected-speech', 'rhythm'])('preserves Shadowing through verified Next lesson in %s', async activity => {
    const { player } = await openWithRecording();
    if (activity === 'rhythm') { await openRhythm(); wholePhrase(); }
    else {
      click(one('[data-activity="' + activity + '"]'));
      if (activity === 'stress') { await stressLesson('object-verb'); click(stressButton('Speak')); }
      else connectedStep('speak');
    }
    await vi.waitFor(() => expect(one('[data-method="shadowing"]')).toBeTruthy());
    await selectShadowing();
    player.retain(new Float32Array(16000));
    flushSync();
    let release!: () => void;
    const gate = new Promise<void>(done => { release = done; });
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    vi.spyOn(crypto.subtle,'digest').mockImplementationOnce(async (...args) => { await gate; return digest(...args); });
    click(action('next-after-result'));
    expect(get(player).seconds).toBeNull();
    expect(action('start-shadowing')).toBeNull();
    release();
    await vi.waitFor(() => expect(action('start-shadowing')?.disabled).toBe(false));
    expect(one('[data-method="shadowing"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(fake.calls.some(c => /record|install|prepare/.test(c))).toBe(false);
    expect(voice.calls.some(c => c.startsWith('speak'))).toBe(false);
  });

  it.each(['permission', 'speaking', 'stopping', 'unmount'] as const)('revokes %s work even if an old callback arrives after Next or disposal', async stage => {
    const recorders = vi.spyOn(await import('./capture/capture'), 'createRecorder');
    const coordinators = vi.spyOn(await import('./shadowing'), 'createShadowing');
    const { player } = await openWithRecording();
    const recorder = recorders.mock.results[0].value as import('./capture/capture').Recorder;
    const owner = coordinators.mock.results[0].value as ReturnType<typeof import('./shadowing').createShadowing>;
    const close = vi.spyOn(recorder, 'close');
    const cancel = vi.fn();
    const track = { readyState: 'live', muted: false } as MediaStreamTrack;
    let finish!: (samples: Float32Array) => void;
    const stop = vi.fn(() => new Promise<Float32Array>(resolve => { finish = resolve; }));
    const capture = { track, microphone: { label: 'fixture', deviceId: null }, seconds: () => 1.25, level: () => .1, cancel, stop };
    let grant!: (value: typeof capture) => void;
    const request = vi.spyOn(recorder, 'start').mockImplementation(() => new Promise<typeof capture>(resolve => { grant = resolve; }));
    voice.set({ selectedId: 'local' });
    voice.reference.currentVoice = () => 'local';
    const speak = vi.spyOn(voice.reference, 'speak').mockImplementation((_text, _end, on) => {
      voice.set({ speaking: true });
      on?.started();
      return true;
    });
    await selectShadowing();
    const started = owner.start('A whole phrase.', null, 'local');
    if (stage !== 'permission') {
      grant(capture);
      await started;
      await vi.waitFor(() => expect(get(owner).phase).toBe('speaking'));
      expect(action('stop-reference')).toBeNull();
    }
    const saving = stage === 'stopping' ? owner.stop() : undefined;
    flushSync();
    if (stage === 'unmount') {
      await unmount(component!);
      component = null;
      expect(close).toHaveBeenCalledOnce();
      expect(fake.calls).toContain('dispose');
      expect(voice.calls).toContain('dispose');
    } else {
      click(action('next'));
      expect(one('[data-method="shadowing"]')?.getAttribute('aria-pressed')).toBe('true');
      expect(action('start-shadowing')?.disabled).toBe(false);
    }
    expect(request.mock.calls[0][0].signal?.aborted).toBe(true);
    if (stage === 'permission') { grant(capture); await started; }
    if (saving) {
      const late = new Float32Array(20000).fill(.2);
      finish(late);
      await saving;
      expect(late.every(sample => sample === 0)).toBe(true);
    }
    speak.mock.calls[0]?.[2]?.started();
    speak.mock.calls[0]?.[1]?.('ended');
    expect(cancel).toHaveBeenCalledOnce();
    expect(owner.active()).toBe(false);
    expect(request).toHaveBeenCalledOnce();
    expect(speak).toHaveBeenCalledTimes(stage === 'permission' ? 0 : 1);
    expect(get(player).seconds).toBeNull();
  });

  it.each(['starting','recording','recognizing'] as const)('locks out Shadowing during Echo %s', phase => {
    open({phase});
    const button = one('[data-method="shadowing"]') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    click(button);
    expect(one('[data-shadow-state]')).toBeNull();
  });

  it.each(['phrase','word','verb','phonetic'])('waits for another explicit Echo click after queued speech in %s', async kind => {
    open();
    if (kind === 'word') topic(vocabulary.id, vocabulary.items.findIndex(item => item.target.text === 'orchestrator'));
    if (kind === 'verb') topic(VERBS_GROUP_ID);
    if (kind === 'phonetic') { click(one('[data-activity="phonetic"]')); click(one('[data-phonetic-mode="speak"]')); }
    vi.mocked(voice.reference.outputPending!).mockReturnValueOnce(true);
    const before = voice.calls.length;
    click(action('record'));
    expect(voice.calls.slice(before)).toContain('stop');
    expect(text(one('[data-echo-wait]'))).toContain('Microphone off');
    voice.finish('ended');
    await Promise.resolve();
    expect(fake.calls.some(c => c.startsWith('record'))).toBe(false);
    click(action('record'));
    expect(fake.calls.filter(c => c.startsWith('record'))).toHaveLength(1);
    expect(one('[data-echo-wait]')).toBeNull();
  });

  it('clears ordinary text, timing and audio before method changes and keeps the saved panel collapsed', async () => {
    const { summary, player } = await openWithRecording();
    fake.set({ outcome: { kind: 'heard', text: 'previous words', ...TIMING } });
    click(summary);
    expect(one('[data-speech-timing]')).toBeTruthy();
    const writes = vi.spyOn(Storage.prototype, 'setItem');
    click(one('[data-method="shadowing"]'));
    expect(fake.calls.slice(-2)).toEqual(['cancel', 'clearOutcome']);
    expect(one('[data-outcome], [data-speech-timing], [data-comparison]')).toBeNull();
    expect(text()).not.toContain('previous words');
    expect(get(player).seconds).toBeNull();
    player.retain(new Float32Array(16000));
    flushSync();
    expect(one('[data-layout-panel="self-listening"]')?.hasAttribute('open')).toBe(false);
    expect(writes).not.toHaveBeenCalled();
    click(one('[data-method="echo"]'));
    expect(get(player).seconds).toBeNull();
    click(action('record'));
    expect(last(fake.calls)).toBe('record {"oneWord":false}');
  });

  async function mountReplaceableCatalog(initial: ReturnType<typeof createCatalog>) {
    const { fromStore, writable } = await import('svelte/store');
    const catalogs = writable(initial);
    const current = fromStore(catalogs);
    fake = fakeSession();
    voice = fakeReference();
    component = mount(PronunciationPage, { target: root, props: {
      get catalog() { return current.current; },
      createSession: () => fake.session, createReference: () => voice.reference
    } });
    flushSync();
    return (next: ReturnType<typeof createCatalog>) => { catalogs.set(next); flushSync(); };
  }

  const connectedStep = (mode: string) => click(one('[data-connected] [data-mode="' + mode + '"]'));
  function selectConnected(id: string) {
    const select = one('[data-connected] select') as HTMLSelectElement;
    select.value = id;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();
  }

  it('teaches all ten whole phrases without a model and withholds the written key even when expanded', async () => {
    const { CONNECTED_LESSONS, sources } = await import('./connected/lessons');
    open({ phase: 'no-model', installed: false });
    expect(one('[data-activity="practice"]')?.getAttribute('aria-pressed')).toBe('true');
    click(one('[data-activity="connected-speech"]'));
    const layout = one('[data-layout-actions]') as HTMLSelectElement;
    const bulk = (value: string) => {
      layout.value = value;
      layout.dispatchEvent(new Event('change', { bubbles: true }));
      flushSync();
    };
    const proceed = () => [...root.querySelectorAll<HTMLButtonElement>('[data-connected] button')]
      .find(button => text(button) === 'Continue to Listen and Echo');
    bulk('expand');
    for (const lesson of CONNECTED_LESSONS) {
      selectConnected(lesson.id);
      const phrase = realMaterials.phrases.find(p => p.id === lesson.source.entryId)!;
      await vi.waitFor(() => expect(text(one('[data-connected-phrase]'))).toBe(phrase.phrase));
      expect(text(one('[data-connected] [lang="uk"]'))).toBe(phrase.translation);
      expect(text(one('[data-connected-guide]'))).toContain(lesson.cue);
      connectedStep('practise');
      const concealed = () => {
        expect(one('[data-practice-method]')).toBeNull();
        expect(one('[data-connected-phrase] strong, [data-connected-guide], [data-connected] details')).toBeNull();
        for (const value of [lesson.cue, lesson.note, lesson.technique, ...lesson.references.map(key => sources[key])]) {
          expect(text(one('[data-connected]'))).not.toContain(value);
        }
        expect(proceed()).toBeUndefined();
      };
      concealed();
      const choices = root.querySelectorAll<HTMLButtonElement>('[aria-labelledby="connected-question"] button');
      expect([...choices].map(c => text(c))).toEqual(lesson.choices);
      expect([...choices].every(c => c.getAttribute('aria-pressed') === 'false')).toBe(true);
      for (const [index, choice] of choices.entries()) {
        if (index === lesson.answer) continue;
        click(choice);
        expect(text(one('[data-connected] [role="status"]'))).toBe('Try again. Read the phrase and the question.');
        expect([...choices].map(c => c.getAttribute('aria-pressed'))).toEqual(lesson.choices.map((_, i) => String(i === index)));
        concealed();
        bulk('collapse');
        bulk('expand');
        concealed();
      }
      click(choices[lesson.answer]);
      expect(text(one('[data-connected] [role="status"]'))).toBe('Yes. ' + lesson.cue);
      expect([...root.querySelectorAll('[data-connected-phrase] strong')].map(text)).toEqual(lesson.boundaries);
      expect(text(one('[data-layout-panel="guide"][open]'))).toContain(lesson.note);
      expect(text(one('[data-layout-panel="sources"][open]'))).toContain(sources[lesson.references[0]]);
      click(proceed()!);
      expect(document.activeElement).toBe(one('[data-connected] [data-mode="echo"]'));
      click(action('connected-play'));
      expect(last(voice.calls)).toBe('speak ' + phrase.phrase);
      voice.finish('ended');
      expect(text(one('[data-connected-playback]'))).toContain('Your turn.');
      connectedStep('practise');
      expect(text(one('[data-connected] [role="status"]'))).toBe('');
      expect(one('[data-connected-phrase] strong')).toBeNull();
    }
    connectedStep('speak');
    expect(action('record')).toBeNull();
    expect(one('[data-record-unavailable]')?.closest('details')).toBeNull();
    expect(fake.calls.some(call => /install|prepare|record/.test(call))).toBe(false);
  });

  it('keeps each step independently available during a retry and clears the response on leaving', async () => {
    open({ phase: 'no-model', installed: false });
    click(one('[data-activity="connected-speech"]'));
    await vi.waitFor(() => expect(one('[data-connected-guide]')).toBeTruthy());
    for (const mode of ['learn', 'echo', 'speak']) {
      connectedStep('practise');
      expect(text(one('[data-connected] [role="status"]'))).toBe('');
      click(one('[aria-labelledby="connected-question"] button'));
      expect(text(one('[data-connected] [role="status"]'))).toContain('Try again.');
      connectedStep(mode);
      expect(one('[data-connected] [data-mode="' + mode + '"]')?.getAttribute('aria-pressed')).toBe('true');
      expect(one('[data-connected-guide]')).toBeTruthy();
    }
    expect(fake.calls.some(call => /install|prepare|record/.test(call))).toBe(false);
  });

  it('keeps Connected Speech capture across equivalent material and panels, then invalidates a revised reference', async () => {
    const replace = await mountReplaceableCatalog(catalog);
    click(one('[data-activity="connected-speech"]'));
    await vi.waitFor(() => expect(one('[data-connected-guide]')).toBeTruthy());
    connectedStep('speak');
    click(action('connected-play'));
    click(action('record'));
    expect(last(voice.calls)).toBe('stop');
    expect(last(fake.calls)).toBe('record {"oneWord":false}');
    fake.set({ phase: 'recording' });
    const before = fake.calls.length;
    const change = (phrase: string) => createCatalog({ ...realMaterials, phrases: realMaterials.phrases.map(p =>
      p.id === 'conditionals-first-01' ? { ...p, phrase } : p) });
    click(one('[data-layout-panel="guide"] summary'));
    replace(change("If I finish work  early, I'll go for a walk."));
    expect(fake.calls.slice(before)).toEqual([]);
    expect(action('connected-play')?.disabled).toBe(true);
    expect(action('stop')?.closest('details')).toBeNull();
    replace(change("If I finish work early, I'll go for a run."));
    expect(fake.calls.slice(before)).toEqual(['cancel', 'clearOutcome']);
    expect(one('[data-connected-phrase], [data-outcome], [data-action="record"]')).toBeNull();
    await vi.waitFor(() => expect(text(one('[data-connected]'))).toContain('unavailable for the current catalog'));
  });

  it('rejects a delayed catalog check and keeps playback errors outside closed panels', async () => {
    open();
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    vi.spyOn(crypto.subtle, 'digest').mockImplementationOnce(async (...args) => {
      const value = await digest(...args);
      await pending;
      return value;
    });
    click(one('[data-activity="connected-speech"]'));
    expect(one('[data-connected-phrase]')).toBeNull();
    selectConnected('coffee');
    await vi.waitFor(() => expect(text(one('[data-connected-phrase]'))).toBe('Would you like to grab a coffee?'));
    release();
    await new Promise(resolve => setTimeout(resolve, 0));
    connectedStep('echo');
    click(action('connected-play'));
    expect(last(voice.calls)).toBe('speak Would you like to grab a coffee?');
    voice.finish('failed');
    expect(text(one('[data-connected-playback]'))).toContain('Playback failed');
    expect(one('[data-connected-playback]')!.closest('details')).toBeNull();
    voice.set({ availability: 'unavailable-voice' });
    expect(action('connected-play')?.disabled).toBe(true);
    expect(text(one('[data-connected]'))).toContain('Local English playback is unavailable');
  });

  async function stressLesson(id: string) {
    const selector = one('[data-stress] select') as HTMLSelectElement;
    selector.value = id;
    selector.dispatchEvent(new Event('change', {bubbles:true}));
    flushSync();
    return selector;
  }
  function stressButton(label: string) {
    const button = [...root.querySelectorAll<HTMLButtonElement>('[data-stress] button')].find(b => text(b) === label);
    if (!button) throw Error('Missing Stress Training button ' + label);
    return button;
  }
  it('uses textual answers and only a full contextual utterance for a homograph before model installation', async () => {
    open({phase:'no-model'});
    click(one('[data-activity="stress"]'));
    expect(text(one('[data-stress-guide]'))).toContain('syllable 1 of 2');
    await stressLesson('record-verb');
    click(stressButton('Practise'));
    expect(one('[data-method]')).toBeNull();
    expect(one('[data-stress-guide]')).toBeNull();
    click(stressButton('1 · re'));
    expect(text(one('[data-stress] [role="status"]'))).toContain('Try again');
    click(stressButton('2 · cord'));
    expect(text(one('[data-stress] [role="status"]'))).toContain('Yes');
    click(stressButton('Listen and Echo'));
    click(action('stress-play'));
    expect(last(voice.calls)).toBe('speak May I record our conversation?');
    expect(text(one('[data-stress]'))).toContain('ordinary sentence');
    click(stressButton('Speak'));
    expect(one('[data-method="shadowing"]')).toBeTruthy();
    click(stressButton('Sentence Stress'));
    voice.finish('ended');
    expect(one('[data-stress-playback]')).toBeNull();
    expect(fake.calls.some(c => /record|prepare|install/.test(c))).toBe(false);
  });

  it('distinguishes spelling cues from sound boundaries and conceals the primary cue before answering', async () => {
    open({phase:'no-model'});
    click(one('[data-activity="stress"]'));
    await stressLesson('meeting');
    await vi.waitFor(() => expect(text(one('[data-stress-sentence]'))).toContain('long meeting'));
    const note = 'Letter groups are spelling cues for stress. Exact sound boundaries can fall elsewhere.';
    expect(text(one('#stress-spelling-cues'))).toBe(note);
    const guide = text(one('[data-stress-guide]'));
    expect(guide).toContain('syllable 1 of 2. Its spelling cue is “meet”.');
    expect(guide).toContain('ing');
    expect(text(one('.syllables .emphasis'))).toBe('meet');

    click(stressButton('Practise'));
    const question = one('[aria-label="Written exercise"]')!;
    expect(question.getAttribute('aria-describedby')).toBe('stress-spelling-cues');
    expect(text(one('#stress-spelling-cues'))).toBe(note);
    expect(text(question)).toContain('Which spelling cue');
    expect([...question.querySelectorAll('button')].map(b => b.textContent?.trim())).toEqual(['1 · meet','2 · ing']);
    expect(question.querySelector('[aria-pressed="true"]')).toBeNull();
    expect(one('[data-stress-guide], .syllables, .emphasis')).toBeNull();
    for (const answerText of ['/ˈmitɪŋ/', 'Its spelling cue is', 'Keep the first syllable prominent']) {
      expect(text(one('[data-stress]'))).not.toContain(answerText);
    }
    click(stressButton('1 · meet'));
    expect(text(question.querySelector('[role="status"]'))).toBe('Yes. Primary stress falls on syllable 1. Its spelling cue is “meet”.');
  });

  it('shows the Ukrainian agenda interpretation in Learn and after the contextual answer', async () => {
    open({phase:'no-model'});
    click(one('[data-activity="stress"]'));
    click(stressButton('Sentence Stress'));
    await stressLesson('agenda-focus');
    await vi.waitFor(() => expect(text(one('[data-stress-sentence]'))).toBe('Here is the agenda for today.'));
    const uk = 'Це саме порядок денний, а не протокол.';
    expect(text(one('[data-stress]'))).toContain('Ось план на сьогодні.');
    expect(text(one('[data-stress]'))).toContain(uk);
    expect(text(one('[data-stress-sentence] strong'))).toBe('agenda');
    click(stressButton('Practise'));
    expect(text(one('[data-stress]'))).not.toContain(uk);
    click(stressButton('agenda'));
    expect(text(one('[data-stress] [role="status"]'))).toBe('Yes. ' + uk);
  });

  it('preserves an equivalent active catalog target and clears a changed revision before showing the new guide', async () => {
    const replace = await mountReplaceableCatalog(catalog);
    click(one('[data-activity="stress"]'));
    await stressLesson('agenda');
    await vi.waitFor(() => expect(text(one('[data-stress-sentence]'))).toBe('Here is the agenda for today.'));
    click(stressButton('Speak'));
    await vi.waitFor(() => expect(action('record')).toBeTruthy());
    click(action('record'));
    expect(last(fake.calls)).toBe('record {"oneWord":false}');
    fake.set({phase:'recording'});
    const change = (s:string) => createCatalog({...realMaterials, phrases:realMaterials.phrases.map(p =>
      p.id === 'presentation-phrase-011' ? {...p,phrase:s} : p)});
    const before = fake.calls.length;
    replace(change('Here  is the agenda for today.'));
    expect(fake.calls).toHaveLength(before);
    expect(action('stop')).toBeTruthy();
    replace(change('Here is our revised agenda for today.'));
    expect(fake.calls.slice(-2)).toEqual(['cancel','clearOutcome']);
    expect(one('[data-stress-sentence], [data-outcome]')).toBeNull();
    await vi.waitFor(() => expect(text(one('[data-stress]'))).toContain('unavailable for the current reference'));
  });

  it('keeps focus on a persistent control across post-result progression and delayed catalog verification', async () => {
    open();
    click(one('[data-activity="stress"]'));
    await stressLesson('object-verb');
    click(stressButton('Speak'));
    click(action('record'));
    fake.set({outcome:{kind:'heard', text:'some heard words', ...TIMING}});
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    vi.spyOn(crypto.subtle,'digest').mockImplementationOnce(async (...args) => { await gate; return digest(...args); });
    const next = action('next-after-result')!;
    next.focus(); click(next);
    const selector = one('[data-stress] select') as HTMLSelectElement;
    expect(selector.value).toBe('agenda');
    expect(document.activeElement).toBe(selector);
    expect(text(one('[data-stress]'))).toContain('Checking the lesson');
    const elsewhere = stressButton('Word Stress');
    elsewhere.focus();
    release();
    await vi.waitFor(() => expect(text(one('[data-stress-sentence]'))).toContain('agenda for today'));
    expect(document.activeElement).toBe(elsewhere);
  });

  async function openRhythm() {
    click(one('[data-activity="rhythm"]'));
    await vi.waitFor(() => expect(one('[data-rhythm-guide]')).toBeTruthy());
  }
  function wholePhrase() {
    click(action('rhythm-groups'));
    click(action('rhythm-next'));
    click(action('rhythm-whole'));
  }

  it('guides local playback and manual echoes without a model or any microphone request', async () => {
    open({phase:'no-model'});
    await openRhythm();
    click(action('rhythm-play'));
    expect(last(voice.calls)).toBe('speak Good morning everyone, thank you for joining.');
    voice.finish('ended');
    expect(text(one('[data-rhythm-status]'))).toContain('Phrase finished');
    click(action('rhythm-groups'));
    click(action('rhythm-play'));
    expect(last(voice.calls)).toBe('speak Good morning everyone,');
    expect(text(one('[data-rhythm-status]'))).not.toContain('Your turn');
    voice.finish('ended');
    expect(text(one('[data-rhythm-status]'))).toContain('Your turn');
    click(action('rhythm-sequence'));
    voice.finish('ended');
    expect(last(voice.calls)).toBe('speak thank you for joining.');
    click(action('rhythm-stop'));
    expect(text(one('[data-rhythm-status]'))).toBe('Playback stopped.');
    click(action('rhythm-prev'));
    click(action('rhythm-play'));
    voice.finish('failed');
    expect(text(one('[data-rhythm-status]'))).toContain('Playback failed');
    click(action('rhythm-next'));
    click(action('rhythm-whole'));
    expect(text(one('[data-rhythm-guide] h3'))).toBe('Practice the complete phrase');
    expect(action('record')).toBeNull();
    expect(fake.calls.filter(call => /record|prepare|install/.test(call))).toEqual([]);
    click(action('rhythm-restart'));
    expect(one('[data-rhythm-guide]')?.dataset.stage).toBe('listen');
  });

  it('invalidates the whole phrase on returning to groups, even without changing the lesson', async () => {
    open();
    await openRhythm();
    wholePhrase();
    click(action('record'));
    fake.set({ outcome: { kind: 'heard', text: 'welcome back', ...TIMING } });
    expect(one('[data-layout-panel="self-listening"]')).toBeTruthy();
    click(action('rhythm-back'));
    expect(fake.calls.slice(-2)).toEqual(['cancel', 'clearOutcome']);
    expect(one('[data-layout-panel="self-listening"]')).toBeNull();
  });

  it('conceals the reference and groups, then uses the phrase policy and the shared comparison', async () => {
    open();
    await openRhythm();
    click(one('[data-rhythm] input[type="checkbox"]'));
    expect(one('[data-practice-method]')).toBeNull();
    wholePhrase();
    expect(one('[data-method="shadowing"]')).toBeTruthy();
    expect(one('[data-rhythm-phrase], [data-rhythm-translation]')).toBeNull();
    expect(text(one('[data-rhythm]'))).not.toContain('Good morning everyone');
    click(action('rhythm-play'));
    click(action('record'));
    expect(last(voice.calls)).toBe('stop');
    expect(last(fake.calls)).toBe('record {"oneWord":false}');
    fake.set({outcome:{kind:'heard',text:'welcome back',...TIMING}});
    expect(text(one('[data-heard-text]'))).toBe('welcome back');
    expect(one('[data-comparison]')).toBeNull();
    click(one('[data-rhythm] input[type="checkbox"]'));
    expect(one('[data-comparison]')).toBeTruthy();
    expect(one('[data-speech-timing]')).toBeTruthy();
    click(one('[data-activity="practice"]'));
    expect(fake.calls.slice(-2)).toEqual(['cancel','clearOutcome']);
  });

  it('focuses the lesson selector after a recording and preserves subsequent focus through verification', async () => {
    open();
    await openRhythm();
    const select = one('[data-control="rhythm-lesson"]') as HTMLSelectElement;
    select.value = 'walk';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(() => expect(text(one('[data-rhythm-phrase]'))).toContain('finish work early'));
    wholePhrase();
    click(action('record'));
    fake.set({ outcome: { kind: 'heard', text: 'a complete recording', ...TIMING } });

    // Hold the new lesson's verification so the focus destination must already exist.
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    vi.spyOn(crypto.subtle, 'digest').mockImplementationOnce(async (...args) => {
      await held;
      return digest(...args);
    });
    const next = action('next-after-result')!;
    next.focus();
    click(next);
    expect(select.value).toBe('contrast');
    expect(fake.calls.slice(-2)).toEqual(['cancel', 'clearOutcome']);
    expect(one('[data-rhythm-guide], [data-heard-text], [data-attempt-comparison]')).toBeNull();
    expect(document.activeElement?.getAttribute('data-control')).toBe('rhythm-lesson');

    const elsewhere = one('[data-activity="rhythm"]')!;
    elsewhere.focus();
    release();
    await vi.waitFor(() => expect(text(one('[data-rhythm-phrase]'))).toContain('measurable improvement'));
    expect(document.activeElement).toBe(elsewhere);
  });

  it('keeps the newer lesson when a previous revision check finishes late', async () => {
    open();
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    const first = vi.spyOn(crypto.subtle, 'digest').mockImplementationOnce(async (algorithm, data) => {
      await held;
      return digest(algorithm, data);
    });
    click(one('[data-activity="rhythm"]'));
    expect(first).toHaveBeenCalledTimes(1);
    const select = one('[data-control="rhythm-lesson"]') as HTMLSelectElement;
    select.value = 'walk';
    select.dispatchEvent(new Event('change', {bubbles:true}));
    flushSync();
    await vi.waitFor(() => expect(text(one('[data-rhythm-phrase]'))).toContain('finish work early'));
    click(action('rhythm-groups'));
    release();
    await first.mock.results[0].value;
    // Let the caller of the digest settle its own asynchronous revision check.
    await Promise.resolve();
    flushSync();
    expect(one('[data-rhythm-guide]')?.dataset.stage).toBe('groups');
    expect(text(one('[data-rhythm-phrase]'))).toContain('finish work early');
  });

  it('stops a sequential preview when a catalog update makes the reference ambiguous', async () => {
    const replace = await mountReplaceableCatalog(catalog);
    await openRhythm();
    click(action('rhythm-groups'));
    click(action('rhythm-sequence'));
    const plays = () => voice.calls.filter(call => call.startsWith('speak '));
    expect(plays()).toEqual(['speak Good morning everyone,']);
    const readings = ['/θæŋk/', '/θɪŋk/'].map((transcription, i) => ({
      ...realMaterials.phrases[0], id: 'synthetic-reading-' + i, phrase: 'thank', transcription
    }));
    replace(createCatalog({...realMaterials, phrases:[...realMaterials.phrases, ...readings]}));
    expect(action('rhythm-play')?.disabled).toBe(true);
    voice.finish('ended');
    expect(plays()).toEqual(['speak Good morning everyone,']);
    expect(text(one('[data-rhythm-status]'))).toBe('Playback stopped.');
  });

  it('retains an equivalent catalog during recording and rejects a stale lesson immediately', async () => {
    const rebuild = (phrase: string) => createCatalog({...realMaterials, phrases: realMaterials.phrases.map(p =>
      p.id === 'presentation-phrase-001' ? {...p, phrase} : p)});
    const replace = await mountReplaceableCatalog(catalog);
    await openRhythm();
    wholePhrase();
    click(action('record'));
    fake.set({phase:'recording'});
    const before = fake.calls.length;
    replace(rebuild('Good  morning everyone, thank you for joining.'));
    expect(fake.calls).toHaveLength(before);
    expect(one('[data-rhythm-guide]')?.dataset.stage).toBe('whole');
    replace(rebuild('Good evening everyone, thank you for joining.'));
    expect(fake.calls.slice(-2)).toEqual(['cancel','clearOutcome']);
    expect(one('[data-rhythm-guide], [data-outcome], [data-speech-timing]')).toBeNull();
    await vi.waitFor(() => expect(text(one('[data-rhythm]'))).toContain('unavailable for the current catalog'));
    replace(catalog);
    await vi.waitFor(() => expect(one('[data-rhythm-guide]')?.dataset.stage).toBe('listen'));
    expect(action('record')).toBeNull();
  });

  it('cancels pending results on catalog identity or revision changes, including equal text under a new ID', async () => {
    const material = (id: string, phrase: string) => createCatalog({
      ...realMaterials, phrases: [{ ...realMaterials.phrases[0], id, phrase }], irregularVerbs: [], wordIndex: []
    });
    const replace = await mountReplaceableCatalog(material('first', 'Hello.'));
    for (const [id, phrase] of [['first', 'Hello again.'], ['first', 'Revised phrase here.'],
      ['second', 'Revised phrase here.'], ['second', 'Goodbye.'], ['first', 'Hello.']]) {
      fake.set({ phase: 'ready' });
      click(action('record'));
      fake.set({ phase: 'recognizing' });
      const before = fake.calls.length;
      replace(material(id, phrase));
      expect(fake.calls.slice(before)).toEqual(['cancel', 'clearOutcome']);
      expect(one('[data-reference]')?.dataset.targetEntry).toBe(id);
      expect(text(one('[data-target-text]'))).toBe(phrase);
    }
  });

  const nfc = 'Résumé.';
  const nfd = nfc.normalize('NFD');
  it.each([
    { change: 'policy alone', before: nfc, after: nfd, wordsBefore: true, wordsAfter: true },
    { change: 'timing scope alone', before: nfd, after: nfd, wordsBefore: false, wordsAfter: true },
    { change: 'word to timed phrase', before: nfc, after: nfd, wordsBefore: false, wordsAfter: false },
    { change: 'timed phrase to word', before: nfd, after: nfc, wordsBefore: false, wordsAfter: false }
  ])('invalidates the same canonical target on a change of $change', async ({ before, after, wordsBefore, wordsAfter }) => {
    const material = (text: string, wordList: boolean) => createCatalog({
      ...realMaterials, irregularVerbs: [],
      phrases: wordList ? [] : [{ ...realMaterials.phrases[0], id: 'same', phrase: text }],
      wordIndex: wordList ? [{ id: 'same', term: text, category: 'Fixture', meaning: '', pronunciation: '', examples: [] }] : []
    });
    const initial = material(before, wordsBefore);
    const revised = material(after, wordsAfter);
    const revision = (catalog: typeof initial) => targetRevisionInput(practiceGroups(catalog)[0].items[0].target);
    expect(revision(revised)).toBe(revision(initial));
    const replace = await mountReplaceableCatalog(initial);
    click(action('record'));
    expect(fake.calls[fake.calls.length - 1]).toBe(`record {"oneWord":${before === nfc}}`);
    fake.set({ phase: 'recording' });
    const count = fake.calls.length;
    replace(material(before, wordsBefore));
    expect(fake.calls.slice(count)).toEqual([]);
    replace(revised);
    expect(fake.calls.slice(count)).toEqual(['cancel', 'clearOutcome']);
    expect(one('[data-reference]')?.dataset.targetEntry).toBe('same');
    expect(text(one('#reference-title'))).toContain(after === nfc ? 'word to say' : 'phrase to say');
  });

  it('F3: imported alternatives use phrase session options after navigation; contractions and hyphenated words stay words', () => {
    const terms = ['pen', 'yes/no', 'one,two', "don't", 'event-driven'];
    const imported = createCatalog({ ...realMaterials, phrases: [], irregularVerbs: [], wordIndex: terms.map((term, index) => ({ id: `import-${index}`, collectionId: 'import', term, category: 'Imported', meaning: '', pronunciation: '', examples: [] })) });
    open({}, {}, imported);
    for (let index = 0; index < terms.length; index += 1) {
      expect(text(one('[data-target-text]'))).toBe(terms[index]);
      expect(one('[data-reference]')!.dataset.targetEntry).toBe(`import-${index}`);
      click(action('record'));
      expect(fake.calls.slice(-1)[0]).toBe(`record ${JSON.stringify({ oneWord: ![1, 2].includes(index) })}`);
      click(action('next'));
    }
  });

  it.each(['checking', 'no-model', 'installing', 'loading', 'unsupported'] as const)('references work during %s without requesting model installation or loading', (phase) => {
    open({ phase, installed: false });
    expect(action('record')).toBeNull();
    expect(one('[data-record-unavailable]')).not.toBeNull();
    topic(vocabulary.id);
    expect(text(one('[data-target-transcription]'))).toBe('/kɔːst ˌɑːptəmaɪˈzeɪʃən/');
    expect(text(one('[data-target-translation]'))).toBe('оптимізація витрат');
    click(action('listen'));
    expect(voice.calls).toContain('speak cost optimization');
    click(action('stop-reference'));
    expect(action('stop-reference')).toBeNull();
    click(action('next'));
    click(action('previous'));
    expect(text(one('[data-target-text]'))).toBe('cost optimization');
    topic(VERBS_GROUP_ID);
    click(variants()[3]);
    expect(text(one('[data-target-transcription]'))).toBe('/wɜːr/');
    click(action('listen'));
    expect(voice.calls.slice(-1)[0]).toBe('speak were');
    expect(fake.calls.some((call) => /^(install|prepare|record)/.test(call))).toBe(false);
    fake.set({ phase: 'ready', installed: true });
    click(action('record'));
    expect(fake.calls.slice(-1)[0]).toBe('record {"oneWord":true}');
  });

  it('F1: the real read entry keeps its IPA and labels but disables individual and combined references', () => {
    open({ phase: 'no-model', installed: false });
    topic(VERBS_GROUP_ID, groups.find((group) => group.id === VERBS_GROUP_ID)!.items.findIndex((item) => item.target.entryId === 'iv-016-read'));
    expect(variants().map(text)).toEqual(['All three forms', 'Base form: read', 'Past simple and past participle: read']);
    for (const [index, ipa] of ['read /riːd/ — read /red/ — read /red/', '/riːd/', '/red/'].entries()) {
      click(variants()[index]);
      expect(text(one('[data-target-transcription]'))).toBe(ipa);
      expect(action('listen')!.disabled).toBe(true);
      expect(text(one('[data-reference-unavailable]'))).toContain('cannot select the intended pronunciation');
      click(action('listen'));
    }
    expect(voice.calls.some((call) => call.startsWith('speak'))).toBe(false);
  });

  it('hiding a reference-only page stops playback and retains capture cancellation', () => {
    open({ phase: 'no-model', installed: false });
    click(action('listen'));
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    flushSync();
    expect(voice.calls.slice(-1)[0]).toBe('stop');
    expect(fake.calls.slice(-1)[0]).toBe('pageHidden');
    expect(action('stop-reference')).toBeNull();
  });

  it('says so when the learning material has no transcription, and writes none', () => {
    open();
    const group = groups.find((candidate) => candidate.id === 'phrases:AI Certification Vocabulary')!;
    expect(group.items[0].transcription).toBe('');
    topic(group.id);
    expect(one('[data-target-transcription]')).toBeNull();
    expect(text(one('[data-no-transcription]'))).toBe('The learning material has no transcription for this phrase.');
    expect(root.querySelector('.ipa')).toBeNull();
  });

  it('a part of an entry names the entry it comes from, with the entry\'s meaning', () => {
    open();
    const group = groups.find((candidate) => candidate.id === 'phrases:Hedging Phrases')!;
    topic(group.id);
    expect(text(one('[data-target-text]'))).toBe('I would say');
    expect(text(one('[data-target-transcription]'))).toBe('/aɪ wʊd seɪ/');
    expect(text(one('[data-target-source]'))).toBe('From: I would say … · Я б сказав…');
    expect(one('[data-target-translation]')).toBeNull();
  });

  it('Listen reads the reference with the voice of this device, and names that voice', () => {
    open();
    topic(vocabulary.id);
    expect(text(action('listen'))).toBe('Listen');
    expect(text(one('[data-reference-voice]'))).toBe('Listen reads the phrase aloud with a voice of this device (Device voice). It is a synthetic voice, not a recording of a speaker.');
    click(action('listen'));
    expect(voice.calls).toContain('speak cost optimization');
    expect(text(action('listen'))).toBe('Listen again');
    // Reading the reference records nothing and asks the session for nothing.
    expect(fake.calls).toEqual(['init', 'cancel', 'clearOutcome']);
  });

  it('offers no Listen where no English voice runs on this device, and says why', () => {
    open({}, { availability: 'no-voice', voice: null });
    expect(action('listen')).toBeNull();
    expect(text(one('[data-reference-voice]'))).toBe('There is nothing to listen to here: this browser offers no English voice that runs on this device. A voice that would send the text to a server is not used.');
    voice.set({ availability: 'ready', voice: 'Late voice' });
    expect(action('listen')).not.toBeNull();

    voice.set({ availability: 'unsupported', voice: null });
    expect(action('listen')).toBeNull();
    expect(text(one('[data-reference-voice]'))).toBe('There is nothing to listen to here: this browser cannot read text aloud.');
  });

  it('the reference cannot be played while the microphone is open, and another text ends a reading', () => {
    open();
    click(action('listen'));
    const stopsBefore = voice.calls.filter((call) => call === 'stop').length;
    click(action('next'));
    expect(voice.calls.filter((call) => call === 'stop').length).toBe(stopsBefore + 1);

    for (const phase of ['starting', 'recording', 'recognizing'] as const) {
      fake.set({ phase });
      expect(action('listen')!.disabled, phase).toBe(true);
    }
    const spoken = voice.calls.filter((call) => call.startsWith('speak')).length;
    action('listen')!.click();
    flushSync();
    expect(voice.calls.filter((call) => call.startsWith('speak')).length).toBe(spoken);
  });

  it('leaving the screen ends a reading', () => {
    open();
    click(action('listen'));
    unmount(component!);
    component = null;
    expect(voice.calls.slice(-1)).toEqual(['dispose']);
  });

  it('an irregular verb offers its three forms together and each form by itself, with the transcription of that form', () => {
    open();
    topic(VERBS_GROUP_ID);
    expect(text(one('.prompt-card .muted'))).toBe('Verb forms 1 of 339');
    expect(variants().map((button) => `${text(button)} [${button.getAttribute('aria-pressed')}]`)).toEqual(['All three forms [true]', 'Base form: be [false]', 'Past simple: was [false]', 'Past simple: were [false]', 'Past participle: been [false]']);
    expect(text(one('[data-target-text]'))).toBe('be, was/were, been');
    expect(text(one('[data-target-transcription]'))).toBe('be /biː/ — was/were /wəz, wɜːr/ — been /bɪn/');
    expect(text(one('[data-target-translation]'))).toBe('бути');
    expect(text(one('[data-reference] h3'))).toBe('Reference: the phrase to say');

    click(variants()[3]);
    expect(variants().map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false', 'true', 'false']);
    expect(text(one('[data-target-text]'))).toBe('were');
    expect(text(one('[data-target-transcription]'))).toBe('/wɜːr/');
    expect(one('[data-reference]')!.getAttribute('data-target-kind')).toBe('verb-past-simple');
    expect(one('[data-reference]')!.getAttribute('data-target-entry')).toBe('iv-001-be');
    expect(text(one('[data-reference] h3'))).toBe('Reference: the word to say');
    // The meaning is the verb's, whichever form is said.
    expect(text(one('[data-target-translation]'))).toBe('бути');
    // The position in the list is the verb's: a form is not another entry.
    expect(text(one('.prompt-card .muted'))).toBe('Verb forms 1 of 339');

    click(action('listen'));
    expect(voice.calls).toContain('speak were');
    click(action('record'));
    expect(fake.calls.filter((call) => call.startsWith('record'))).toEqual(['record {"oneWord":true}']);
  });

  it('another form ends a recording and clears the last result; the next verb starts with its three forms', () => {
    open({ outcome: { kind: 'heard', text: 'Were.', ...TIMING } });
    topic(VERBS_GROUP_ID);
    fake.calls.length = 0;
    click(variants()[1]);
    expect(fake.calls).toEqual(['cancel', 'clearOutcome']);
    expect(text(one('[data-target-text]'))).toBe('be');
    click(action('next'));
    expect(text(one('.prompt-card .muted'))).toBe('Verb forms 2 of 339');
    expect(variants()[0].getAttribute('aria-pressed')).toBe('true');
    expect(text(one('[data-target-text]'))).toBe(groups.find((group) => group.id === VERBS_GROUP_ID)!.items[1].target.text);
  });

  it('a verb with an unverified form set shows no transcription for any form', () => {
    open();
    topic(VERBS_GROUP_ID);
    const verbs = groups.find((group) => group.id === VERBS_GROUP_ID)!.items;
    const withheld = realMaterials.irregularVerbs.find(entry => entry.base === 'retell')!;
    expect(withheld.transcription).toBe('');
    const position = verbs.findIndex((item) => item.target.entryId === withheld.id);
    expect(position).toBeGreaterThan(0);
    for (let step = 0; step < position; step += 1) click(action('next'));
    expect(one('[data-target-transcription]')).toBeNull();
    for (const button of variants()) {
      click(button);
      expect(one('[data-target-transcription]')).toBeNull();
      expect(one('[data-no-transcription]')).not.toBeNull();
    }
  });

  it('the forms cannot be changed while a recording runs', () => {
    open();
    topic(VERBS_GROUP_ID);
    fake.set({ phase: 'recording' });
    expect(variants().every((button) => button.disabled)).toBe(true);
  });

  it('under a result: the same text again, or the next one', () => {
    open({ outcome: { kind: 'heard', text: 'Cost optimization.', ...TIMING } });
    topic(vocabulary.id);
    // Choosing the topic cleared the result of the screen's first text: a result belongs to one text.
    expect(fake.calls).toEqual(['init', 'cancel', 'clearOutcome']);
    fake.set({ outcome: { kind: 'heard', text: 'Cost optimization.', ...TIMING } });
    expect(text(one('[data-result-actions]'))).toBe('Record this phrase again Next');

    click(action('record-again'));
    expect(fake.calls.slice(-1)).toEqual(['record {"oneWord":false}']);

    click(action('next-after-result'));
    expect(fake.calls.slice(-2)).toEqual(['cancel', 'clearOutcome']);
    expect(text(one('[data-target-text]'))).toBe(vocabulary.items[1].target.text);
  });

  it('the two ways on follow every kind of result, and are absent without one and while a recording runs', () => {
    open();
    expect(one('[data-result-actions]')).toBeNull();
    const outcomes: PracticeState['outcome'][] = [
      { kind: 'heard', text: 'Let me explain.', ...TIMING },
      { kind: 'empty', ...TIMING },
      { kind: 'no-activity', reason: 'brief', message: 'No speech was found in this recording.', recordedSeconds: 3 },
      { kind: 'failed', message: 'The recognizer stopped working.' },
      { kind: 'unable', message: 'The recording is shorter than one second. Record the whole phrase.' }
    ];
    for (const outcome of outcomes) {
      fake.set({ outcome });
      expect(action('record-again'), outcome!.kind).not.toBeNull();
      expect(action('next-after-result'), outcome!.kind).not.toBeNull();
    }
    fake.set({ phase: 'recording', outcome: null });
    expect(one('[data-result-actions]')).toBeNull();
    fake.set({ phase: 'recognizing' });
    expect(one('[data-result-actions]')).toBeNull();
    // Also where an earlier result is still in the state: a second Record button next to Stop would start nothing good.
    for (const phase of ['starting', 'recording', 'recognizing'] as const) {
      fake.set({ phase, outcome: outcomes[0] });
      expect(one('[data-result-actions]'), phase).toBeNull();
    }
    fake.set({ phase: 'ready' });
    expect(one('[data-result-actions]')).not.toBeNull();
  });

  it('the reference and what the recognizer heard are two cards, and nothing lays one over the other', () => {
    open({ outcome: { kind: 'heard', text: 'Coast optimization.', ...TIMING } });
    const reference = one('[data-reference]')!;
    const recognized = one('[data-recognized]')!;
    expect(reference.contains(recognized)).toBe(false);
    expect(recognized.contains(reference)).toBe(false);
    expect(reference.querySelector('[data-heard-text]')).toBeNull();
    expect(recognized.querySelector('[data-target-text]')).toBeNull();
    // Each says what it is.
    expect(text(reference.querySelector('h3'))).toMatch(/^Reference: /);
    expect(text(recognized.querySelector('.heard__label'))).toBe('The recognizer heard:');
    // The reference shows nothing of the recognizer's text, and the result nothing of the reference.
    expect(text(reference)).not.toContain('Coast');
    expect(text(recognized)).not.toContain(text(one('[data-target-text]')));
    // ENG-V3-03B compares text in a third region; the original cards remain intact.
    const comparison = one('[data-comparison]')!;
    expect(reference.contains(comparison)).toBe(false);
    expect(recognized.contains(comparison)).toBe(false);
    expect(comparison.querySelectorAll('tbody tr').length).toBeGreaterThan(0);
    expect(root.querySelector('mark, ins, del, [data-diff], [data-score], [data-match]')).toBeNull();
    // Only these exact cautions may name words that would otherwise imply a verdict.
    const caution = 'A recognizer can mishear correct speech, and it can also turn a mispronounced word into the expected one. A difference is not a mistake, and a match is not a proof.';
    const panel = text(one('section[aria-labelledby="say-this"]'));
    expect(panel).toContain(caution);
    const comparisonCaution = 'This compares written words. Matching words do not prove correct pronunciation. Differences can come from the recognizer; they are not a verdict about your speech.';
    expect(panel).toContain(comparisonCaution);
    expect(panel.replace(caution, '').replace(comparisonCaution, '')).not.toMatch(/\d\s?%|\bpoints?\b|\bscore\b|\bcorrect\b|\bincorrect\b|\bwrong\b|\bwell done\b|\bmatch(?:es|ed)?\b|\bmistakes?\b/i);
  });

  it('compares only a completed transcript; empty, unavailable and failed captures have no word verdicts', () => {
    open();
    const outcomes: PracticeState['outcome'][] = [null, { kind: 'empty', ...TIMING }, { kind: 'failed', message: 'Worker failed' }, { kind: 'unable', message: 'Unavailable' }, { kind: 'no-activity', reason: 'brief', message: 'No speech', recordedSeconds: 1 }];
    for (const outcome of outcomes) {
      fake.set({ outcome });
      expect(one('[data-comparison]')).toBeNull();
    }
    fake.set({ outcome: { kind: 'heard', text: ' ... ', ...TIMING } });
    expect(one('[data-comparison-unavailable]')).not.toBeNull();
    expect(one('[data-relation]')).toBeNull();
    const target = text(one('[data-target-text]'));
    fake.set({ outcome: { kind: 'heard', text: target, ...TIMING } });
    expect(root.querySelectorAll('[data-relation="matching"]').length).toBeGreaterThan(0);
    expect(one('[data-relation="substituted"]')).toBeNull();
    fake.set({ phase: 'recording' });
    expect(one('[data-comparison]')).toBeNull();
  });
  it('describes an empty recognition using the actual Practice target kind', () => {
    open(); topic(vocabulary.id);
    fake.set({ outcome: { kind: 'empty', ...TIMING } });
    expect(text(one('[data-empty-meaning]'))).toContain('how you said the phrase');
    topic(VERBS_GROUP_ID);
    click(variants()[1]);
    fake.set({ outcome: { kind: 'empty', ...TIMING } });
    expect(text(one('[data-empty-meaning]'))).toContain('how you said the word');
  });
});
