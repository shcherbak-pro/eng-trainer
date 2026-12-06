import { stopSectionSpeech } from '../../shared/speech/sectionSpeech';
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
  /** `ready`: a voice of this device was found. `no-voice`: none was. `unsupported`: the browser has no speech synthesis. */
  availability: 'ready' | 'no-voice' | 'unsupported';
  /** The name of the voice that is used, as the browser gives it. */
  voice: string | null;
  speaking: boolean;
};

export type ReferenceSpeech = {
  subscribe(run: (state: ReferenceState) => void): () => void;
  /** Reads the text aloud. Returns false, and says nothing, when there is no voice of this device. */
  speak(text: string): boolean;
  /** Ends a reading, also one that another screen's control started. */
  stop(): void;
  dispose(): void;
};

type Voice = Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'localService' | 'default'>;

export type ReferenceEnvironment = {
  synthesis: Pick<SpeechSynthesis, 'getVoices' | 'speak' | 'cancel' | 'addEventListener' | 'removeEventListener'> | undefined;
  createUtterance: ((text: string) => SpeechSynthesisUtterance) | undefined;
};

/** The same pace as the Listen buttons of the other screens. */
const RATE = 0.88;

/**
 * The voice for the reference: English, and on this device by the browser's own word. Among
 * those, American English first, as the other screens ask for, then the browser's default.
 */
export function localEnglishVoice<T extends Voice>(voices: readonly T[]): T | null {
  const local = voices.filter((voice) => voice.localService === true && /^en(?:[-_]|$)/i.test(voice.lang));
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
  let state: ReferenceState = { availability: synthesis && createUtterance ? 'no-voice' : 'unsupported', voice: null, speaking: false };
  let voice: SpeechSynthesisVoice | null = null;
  /** The reading that runs. An ended or replaced one changes nothing any more. */
  let current: SpeechSynthesisUtterance | null = null;
  let disposed = false;

  function set(next: Partial<ReferenceState>): void {
    if (disposed) return;
    state = { ...state, ...next };
    for (const listener of listeners) listener(state);
  }

  // A browser may give its voices only after a moment, and the list can change.
  function readVoices(): void {
    if (!synthesis) return;
    voice = localEnglishVoice(synthesis.getVoices());
    set({ availability: voice ? 'ready' : 'no-voice', voice: voice?.name ?? null });
  }
  readVoices();
  synthesis?.addEventListener('voiceschanged', readVoices);

  function stop(): void {
    current = null;
    stopSectionSpeech();
    synthesis?.cancel();
    if (state.speaking) set({ speaking: false });
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      listener(state);
      return () => listeners.delete(listener);
    },

    speak(text) {
      const words = spokenText(text);
      if (disposed || !synthesis || !createUtterance || !voice || !words) return false;
      stop();
      const utterance = createUtterance(words);
      // The voice is named, so the browser cannot take another one in its place.
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = RATE;
      const ended = (): void => {
        if (current !== utterance) return;
        current = null;
        set({ speaking: false });
      };
      utterance.onend = ended;
      utterance.onerror = ended;
      current = utterance;
      set({ speaking: true });
      synthesis.speak(utterance);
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
