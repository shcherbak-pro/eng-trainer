// Load the browser component only inside the product-scoped suite's setup.
let flushSync: typeof import('svelte').flushSync;
let mount: typeof import('svelte').mount;
let unmount: typeof import('svelte').unmount;
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
let createCatalog: typeof import('../../content/catalog').createCatalog;
let realMaterials: typeof import('../../test/content').realMaterials;
import { describeExperimental } from '../../test/product';
let PronunciationPage: typeof import('./PronunciationPage.svelte').default;
import type { ReferenceSpeech, ReferenceState } from './referenceSpeech';
import type { PracticeSession, PracticeState } from './session';

/**
 * ENG-V3-03C-03 page integration with synthetic session and voice states.
 * Exercises share the existing model, recording and comparison controls.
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
    clearOutcome: () => { calls.push('clearOutcome'); state = { ...state, outcome: null }; for (const listener of listeners) listener(state); },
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
  let state: ReferenceState = { availability: 'ready', voice: 'Device voice', voices: [], selectedId: null, preferredId: '', rate: 0.88, speaking: false, ...initial };
  const listeners = new Set<(state: ReferenceState) => void>();
  const calls: string[] = [];
  const set = (next: Partial<ReferenceState>): void => {
    state = { ...state, ...next };
    for (const listener of listeners) listener(state);
  };
  const reference: ReferenceSpeech = {
    configure: () => undefined,
    subscribe(run) {
      listeners.add(run);
      run(state);
      return () => listeners.delete(run);
    },
    speak(text, completed) {
      if (state.availability !== 'ready') return false;
      calls.push(`speak ${text}`);
      set({ speaking: false });
      completed?.('ended');
      return true;
    },
    stop() {
      calls.push('stop');
      set({ speaking: false });
    },
    dispose: () => void calls.push('dispose')
  };
  return { reference, calls, set: (next: Partial<ReferenceState>): void => { set(next); flushSync(); } };
}


describeExperimental('Phonetic training integration', () => {
  beforeAll(async () => {
    ({ flushSync, mount, unmount } = await import('svelte'));
    ({ createCatalog } = await import('../../content/catalog'));
    ({ realMaterials } = await import('../../test/content'));
    ({ default: PronunciationPage } = await import('./PronunciationPage.svelte'));
  });

  let root: HTMLElement;
  let component: ReturnType<typeof mount>;
  let fake: ReturnType<typeof fakeSession>;
  let voice: ReturnType<typeof fakeReference>;
  const one = (selector: string) => root.querySelector(selector) as HTMLElement;
  const click = (selector: string) => { (one(selector) as HTMLButtonElement).click(); flushSync(); };
  const action = (name: string) => click('[data-action="'+name+'"]');
  const mode = (name: string) => click('[data-phonetic-mode="'+name+'"]');
  function open(initial: Partial<PracticeState> = {}, reference: Partial<ReferenceState> = {}) {
    fake = fakeSession(initial); voice = fakeReference(reference);
    component = mount(PronunciationPage, { target: root, props: { catalog: createCatalog(realMaterials), createSession: () => fake.session, createReference: () => voice.reference } });
    flushSync(); click('[data-activity="phonetic"]');
  }
  beforeEach(() => { root=document.createElement('div'); document.body.appendChild(root); });
  afterEach(async () => { if (component) await unmount(component); root.remove(); vi.restoreAllMocks(); });
  it.each(['checking','no-model','installing','loading','unsupported'] as const)('Learn and Listen require no recognition model during %s', phase => {
    open({phase, installed:false});
    expect(one('[data-phonetic]').textContent).toContain('/ʃɪp/');
    expect(one('[data-phonetic]').textContent).toContain('корабель');
    click('[data-play-word="ship"]'); expect(voice.calls).toContain('speak ship');
    mode('listen'); action('phonetic-play');
    expect((one('[data-answer="0"]') as HTMLButtonElement).disabled).toBe(false);
    expect(fake.calls.some(c => /prepare|install|record /.test(c))).toBe(false);
    mode('speak'); expect(one('[data-action="record"]')).toBeNull();
  });
  it('conceals the intended answer, replays it, gives both result types, resets retry and next', () => {
    vi.spyOn(Math,'random').mockReturnValue(0.99); open(); mode('listen');
    expect(one('[data-listening-result]')).toBeNull(); expect(one('[data-contrast-guidance]')).toBeNull();
    expect((one('[data-answer="0"]') as HTMLButtonElement).disabled).toBe(true);
    action('phonetic-play'); action('phonetic-play');
    expect(voice.calls.filter(c => c.startsWith('speak'))).toEqual(['speak sheep','speak sheep']);
    click('[data-answer="0"]'); expect(one('[data-listening-result]').textContent).toContain('Different selection. Intended reference: sheep');
    expect(one('[data-contrast-guidance]')).not.toBeNull();
    click('[data-answer="1"]'); expect(one('[data-listening-result]').textContent).toContain('Different selection');
    action('phonetic-retry'); expect(one('[data-listening-result]')).toBeNull();
    action('phonetic-play'); click('[data-answer="1"]'); expect(one('[data-listening-result]').textContent).toContain('Correct identification');
    action('phonetic-next'); expect(one('[data-listening-result]')).toBeNull();
    expect((one('[data-answer="0"]') as HTMLButtonElement).disabled).toBe(true);
    expect(one('[data-answer="0"]').textContent?.trim()).toBe('thin');
    action('phonetic-previous'); expect(one('[data-answer="0"]').textContent?.trim()).toBe('ship');
  });
  it.each(['no-voice','unavailable-voice','unsupported'] as const)('blocks reference playback explicitly for %s', availability => {
    open({}, {availability}); mode('listen');
    expect((one('[data-action="phonetic-play"]') as HTMLButtonElement).disabled).toBe(true);
    expect(one('[data-phonetic-voice]').textContent).toMatch(/unavailable|no local|unsupported/);
    action('phonetic-play'); expect(voice.calls.filter(c => c.startsWith('speak'))).toEqual([]);
  });
  it('skips ambiguous synthesis without a result and resets on a voice/rate change or page hiding', () => {
    open(); mode('listen'); action('phonetic-play'); action('phonetic-unclear');
    expect(one('[data-listening-result]')).toBeNull(); expect(one('[data-listening-unclear]')).not.toBeNull();
    voice.set({rate:1}); expect(one('[data-listening-unclear]')).toBeNull();
    action('phonetic-play');
    fake.set({ phase: 'recognizing' });
    vi.spyOn(document,'visibilityState','get').mockReturnValue('hidden'); document.dispatchEvent(new Event('visibilitychange')); flushSync();
    expect((one('[data-answer="0"]') as HTMLButtonElement).disabled).toBe(true);
    expect(fake.calls).toContain('pageHidden');
    expect(fake.calls.slice(-3)).toEqual(['pageHidden', 'cancel', 'clearOutcome']);
  });
  it('uses the existing recording controls and lexical comparison; navigation clears results', () => {
    open(); mode('speak'); click('[data-speak-word="1"]');
    expect(one('[data-target-text]').textContent).toBe('sheep');
    action('record'); expect(fake.calls).toContain('record {"oneWord":true}');
    expect(voice.calls[voice.calls.length - 1]).toBe('stop');
    fake.set({outcome:{kind:'heard',text:'ship',...TIMING}});
    expect(one('[data-heard-text]').textContent).toBe('ship');
    expect(one('[data-relation="substituted"]')).not.toBeNull();
    expect(root.textContent).toContain('not proof of phonetic correctness');
    click('[data-speak-word="0"]'); expect(one('[data-heard-text]')).toBeNull();
    fake.set({outcome:{kind:'empty',...TIMING}}); expect(one('[data-empty-meaning]').textContent).toContain('not a result about your pronunciation');
    expect(one('[data-empty-meaning]').textContent).toContain('how you said the word');
    mode('learn'); expect(one('[data-heard-text]')).toBeNull();
    mode('speak'); expect(one('[data-heard-text]')).toBeNull();
    fake.set({phase:'recognizing'}); action('phonetic-next'); expect(fake.calls.slice(-2)).toEqual(['cancel','clearOutcome']);
    click('[data-activity="practice"]'); expect(one('[data-control="group"]')).not.toBeNull();
  });
  it.each(['learn', 'listen', 'speak'])('uses mode-specific playback cancellation copy in %s', name => {
    open(); mode(name); voice.set({speaking: true}); action('phonetic-stop');
    expect(one('[data-phonetic-playback]').textContent).toBe(name === 'listen' ? 'Playback stopped. Replay to choose an answer.' : 'Playback stopped.');
  });
  it('publishes translation attribution, contributor history, adaptation and licence scope', () => {
    open(); action('phonetic-next');
    const attribution = one('[data-phonetic-attribution]');
    expect(attribution.textContent).toContain('Wiktionary contributors and Eng Trainer lesson authors');
    expect(attribution.textContent).toContain('Adaptations: IPA normalized to broad General American');
    expect(attribution.querySelector('a[href="https://en.wiktionary.org/wiki/sin/translations"]')).not.toBeNull();
    expect(attribution.querySelector('a[href="https://en.wiktionary.org/wiki/sin/translations?action=history"]')).not.toBeNull();
    expect(attribution.textContent).toContain('phonetic lesson text, including adapted IPA and Ukrainian meanings, guidance and examples');
  });
});
