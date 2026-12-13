import { stopSectionSpeech } from '../../shared/speech/sectionSpeech';
import { DEFAULT_REFERENCE_RATE, isReferenceRate, isReferenceVoice, voiceIdentity, type ReferencePreferences } from '../../state/referencePreferences';
import { spokenText } from './spokenTarget.js';
export { spokenText } from './spokenTarget.js';

/**
 * The reference pronunciation of the Pronunciation screen (ENG-V3-03A): the text to say,
 * read aloud by the browser's speech synthesis, as the Listen buttons of the other screens do.
 *
 * One thing is different here. This screen says that speech is processed on this device, so
 * the reference is played only with a voice that the browser itself reports as running on
 * this device (`localService`). Some browsers also offer voices that send the text to a
 * server to be spoken. Such a voice is never chosen here, and the browser's default voice is
 * never used unnamed, because it may be one of them. Where no English voice runs on the
 * device, there is no reference to listen to, and the screen says so.
 *
 * What is spoken is the learning text, never anything of the learner's: no recording and no
 * recognized text reaches this module. It keeps nothing and requests nothing.
 */
export type ReferenceState = {
  /** A saved preference that is missing stays unavailable, even if another local voice exists. */
  availability: 'ready' | 'no-voice' | 'unsupported' | 'unavailable-voice';
  /** The name of the voice that is used, as the browser gives it. */
  voice: string | null;
  voices: { id: string; name: string; lang: string }[];
  selectedId: string | null;
  preferredId: string;
  rate: number;
  speaking: boolean;
};

export type ReferenceSpeech = {
  subscribe(run: (state: ReferenceState) => void): () => void;
  /** Settings come from the existing v3 store; this module does not persist anything. */
  configure(preferences: ReferencePreferences): void;
  /** Reads the text aloud. Returns false, and says nothing, when there is no voice of this device. */
  speak(text: string, completed?: (result: 'ended' | 'failed' | 'cancelled') => void,
    start?: { voiceId: string; started: () => void }): boolean;
  /** Recheck the exact selected voice before requesting input, even without voiceschanged. */
  currentVoice?(): string | null;
  /** Some engines still report queued speech in the task that calls cancel(). */
  outputPending?(): boolean;
  /** Ends a reading, also one that another screen's control started. */
  stop(): void;
  dispose(): void;
};

type Voice = Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'localService' | 'default'>;

export type ReferenceEnvironment = {
  synthesis: (Pick<SpeechSynthesis, 'getVoices' | 'speak' | 'cancel' | 'addEventListener' | 'removeEventListener'> &
    Partial<Pick<SpeechSynthesis, 'speaking' | 'pending'>>) | undefined;
  createUtterance: ((text: string) => SpeechSynthesisUtterance) | undefined;
};

const eligible = (voice: Voice): boolean => voice.localService === true && /^en(?:[-_]|$)/i.test(voice.lang);

/**
 * The voice for the reference: English, and on this device by the browser's own word. Among
 * those, American English first, as the other screens ask for, then the browser's default.
 */
export function localEnglishVoice<T extends Voice>(voices: readonly T[]): T | null {
  const local = voices.filter(eligible);
  const rank = (voice: T): number => (/^en[-_]US$/i.test(voice.lang) ? 0 : 2) + (voice.default ? 0 : 1);
  return local.length ? [...local].sort((a, b) => rank(a) - rank(b))[0] : null;
}

export function browserReferenceEnvironment(): ReferenceEnvironment {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  return { synthesis: supported ? window.speechSynthesis : undefined, createUtterance: supported ? (text) => new SpeechSynthesisUtterance(text) : undefined };
}

export function createReferenceSpeech(environment: ReferenceEnvironment = browserReferenceEnvironment()): ReferenceSpeech {
  const { synthesis, createUtterance } = environment;
  const listeners = new Set<(state: ReferenceState) => void>();
  let state: ReferenceState = { availability: synthesis && createUtterance ? 'no-voice' : 'unsupported', voice: null, voices: [], selectedId: null, preferredId: '', rate: DEFAULT_REFERENCE_RATE, speaking: false };
  let voice: SpeechSynthesisVoice | null = null;
  /** The reading that runs. An ended or replaced one changes nothing any more. */
  let current: SpeechSynthesisUtterance | null = null;
  let completion: ((result: 'ended' | 'failed' | 'cancelled') => void) | undefined;
  let disposed = false;

  function set(next: Partial<ReferenceState>): void {
    if (disposed) return;
    state = { ...state, ...next };
    for (const listener of listeners) listener(state);
  }

  // A browser may give its voices only after a moment, and the list can change.
  function readVoices(): void {
    if (disposed || !synthesis || !createUtterance) return;
    const local = new Map(synthesis.getVoices().filter(eligible).map(candidate => [voiceIdentity(candidate), candidate]));
    const next = state.preferredId ? local.get(state.preferredId) ?? null : localEnglishVoice([...local.values()]);
    const selectedId = next ? voiceIdentity(next) : null;
    if (current && state.selectedId !== selectedId) stop();
    voice = next;
    set({
      availability: voice ? 'ready' : state.preferredId ? 'unavailable-voice' : 'no-voice',
      voice: voice?.name ?? null, selectedId,
      voices: [...local].map(([id, candidate]) => ({ id, name: candidate.name, lang: candidate.lang }))
    });
  }
  readVoices();
  synthesis?.addEventListener('voiceschanged', readVoices);

  function stop(): void {
    current = null;
    const callback = completion;
    completion = undefined;
    stopSectionSpeech();
    synthesis?.cancel();
    if (state.speaking) set({ speaking: false });
    callback?.('cancelled');
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      listener(state);
      return () => listeners.delete(listener);
    },

    configure(preferences) {
      if (disposed) return;
      const preferredId = isReferenceVoice(preferences.referenceVoice) ? preferences.referenceVoice : '';
      const rate = isReferenceRate(preferences.referenceRate) ? preferences.referenceRate : DEFAULT_REFERENCE_RATE;
      if (preferredId === state.preferredId && rate === state.rate) return;
      stop();
      set({ preferredId, rate });
      readVoices();
    },

    outputPending: () => Boolean(synthesis?.speaking || synthesis?.pending),

    currentVoice() {
      readVoices();
      return !disposed && state.voice?.trim() ? state.selectedId : null;
    },

    speak(text, completed, start) {
      // Recheck on every click as well: some browsers change voices without an event.
      readVoices();
      const words = spokenText(text);
      if (disposed || !synthesis || !createUtterance || !voice || !words) return false;
      if (start && (state.selectedId !== start.voiceId || !voice.name.trim())) return false;
      stop();
      const utterance = createUtterance(words);
      // The voice is named, so the browser cannot take another one in its place.
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = state.rate;
      if (start) utterance.onstart = () => {
        if (current === utterance) start.started();
      };
      const ended = (result: 'ended' | 'failed'): void => {
        if (current !== utterance) return;
        current = null;
        completion = undefined;
        set({ speaking: false });
        completed?.(result);
      };
      utterance.onend = () => ended('ended');
      utterance.onerror = () => ended('failed');
      current = utterance;
      completion = completed;
      set({ speaking: true });
      try { synthesis.speak(utterance); }
      catch { ended('failed'); return false; }
      return true;
    },

    stop,

    dispose() {
      stop();
      disposed = true;
      listeners.clear();
      synthesis?.removeEventListener('voiceschanged', readVoices);
    }
  };
}
