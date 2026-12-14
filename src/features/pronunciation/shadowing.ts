import { writable } from 'svelte/store';
import { SAMPLE_RATE } from './audio';
import { CaptureError, CHOSEN_UNAVAILABLE, type Capture, type Recorder } from './capture/capture';
import { checkLevels, LEVEL_MESSAGES, MAX_SECONDS } from './capture/levels';
import type { ReferenceSpeech } from './referenceSpeech';
import type { SelfListening } from './selfListening';

type Phase = 'off' | 'preparing' | 'unavailable' | 'ready' | 'permission' | 'input' | 'starting' | 'speaking' | 'tail' | 'stopping';
type State = { phase: Phase; busy: boolean; error: string };
type Attempt = {
  control: AbortController;
  voiceId: string;
  capture?: Capture;
  deadline?: ReturnType<typeof setTimeout>;
  watchdog?: ReturnType<typeof setInterval>;
  until: number;
  progress: number;
  seconds: number;
};

const limit = MAX_SECONDS * 1000;
const stalled = 'The microphone stopped sending audio. Check your input and try again.';
const voiceError = 'The local reference could not play. Check your voice settings and try again.';
/**
 * One message per cause, so a learner (and a report) can tell them apart (ENG-V3-FINAL-F02).
 * Every cause still cancels the attempt, releases the microphone and discards the clip.
 */
export const SHADOW_MESSAGES = {
  mutedAtStart: 'Your microphone is muted. Unmute it on the headset or in the system settings, then press Start Shadowing again.',
  muted: 'Your microphone was muted during the recording. Unmute it, then press Start Shadowing again.',
  ended: 'The microphone stopped. It may have been disconnected, used by another app, or its permission withdrawn. Check it, then try again.',
  changed: 'Shadowing stopped because the exercise or the page changed. Press Start Shadowing to try again.',
  finishing: 'The recording took too long to finish and was discarded. Try again.',
  unusable: 'The recording could not be kept. Try again.'
} as const;

/**
 * The page gives only this coordinator the unwrapped local voice. All previews
 * and replays still pass through SelfListening's exclusion guard. No model,
 * result pipeline, storage or lesson controller has a reference to this capture.
 */
export function createShadowing(
  recorder: Recorder,
  voice: ReferenceSpeech,
  listening: Pick<SelfListening, 'discard' | 'retain'>,
  eligible: () => boolean
) {
  let phase: Phase = 'off';
  const view = writable<State>({ phase, busy: false, error: '' });
  let preparing: AbortController | null = null;
  let active: Attempt | null = null;
  let disposed = false;

  function publish(next: Phase, error = '') {
    phase = next;
    view.set({ phase, busy: active !== null, error });
  }

  function revoke(attempt: Attempt) {
    active = null; // Synchronous speech cancellation can call back immediately.
    clearTimeout(attempt.deadline);
    clearInterval(attempt.watchdog);
    if (attempt.capture) attempt.capture.track.onmute = null;
    attempt.control.abort();
    attempt.capture?.cancel();
    voice.stop();
  }

  function cancel(error = '') {
    if (!active) return;
    revoke(active);
    listening.discard();
    publish('ready', error);
  }

  function fail(attempt: Attempt, message: string) {
    if (attempt === active) cancel(message);
  }

  // A new phrase may reuse the prepared worklet, never the old stream or clip.
  function clearTarget() {
    if (active) return cancel();
    listening.discard();
    if (phase === 'ready') publish('ready');
  }

  function leave() {
    if (phase === 'off') return;
    preparing?.abort();
    preparing = null;
    if (active) revoke(active);
    listening.discard();
    recorder.close();
    publish('off');
  }

  // Preparation loads just the existing collector and suspends its context.
  // A late resolution can never acquire a microphone or start a reference.
  async function prepare() {
    if (disposed || (phase !== 'off' && phase !== 'unavailable')) return;
    listening.discard();
    const control = preparing = new AbortController();
    publish('preparing');
    function unavailable() {
      if (preparing !== control) return;
      preparing = null;
      control.abort();
      recorder.close();
      publish('unavailable', 'Cannot prepare the recorder. Check browser audio support or retry.');
    }
    const timer = setTimeout(unavailable, 10000);
    control.signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    try {
      await recorder.prepare(control.signal);
      if (preparing !== control) return;
      preparing = null;
      publish('ready');
    } catch {
      unavailable();
    } finally {
      clearTimeout(timer);
    }
  }

  function healthy(a: Attempt, now: number) {
    if (active !== a || !a.capture || phase === 'stopping') return false;
    const { track } = a.capture;
    if (!eligible()) cancel(SHADOW_MESSAGES.changed);
    else if (track.readyState !== 'live') cancel(SHADOW_MESSAGES.ended);
    // Still 'permission' only for the check made as the track arrives, before any input.
    else if (track.muted) cancel(phase === 'permission' ? SHADOW_MESSAGES.mutedAtStart : SHADOW_MESSAGES.muted);
    else if (now >= a.until || a.capture.seconds() >= MAX_SECONDS) cancel(LEVEL_MESSAGES['too-long']);
    else if (now - a.progress >= 1500) cancel(stalled);
    return active === a;
  }

  function reference(a: Attempt, text: string) {
    publish('starting');
    a.deadline = setTimeout(() => fail(a, voiceError), 4000);
    try {
      const sent = voice.speak(text, result => {
        if (active !== a || phase === 'stopping' || phase === 'tail') return;
        if (phase !== 'speaking' || result !== 'ended') return cancel(voiceError);
        publish('tail');
      }, {
        voiceId: a.voiceId,
        started: () => {
          if (active !== a || phase !== 'starting') return;
          clearTimeout(a.deadline);
          publish('speaking');
        }
      });
      if (!sent) fail(a, voiceError);
    } catch {
      fail(a, voiceError);
    }
  }

  async function start(text: string, deviceId: string | null, selectedVoice: string | null) {
    if (disposed || active || phase !== 'ready' || !text.trim() || !eligible()) return;
    listening.discard();
    voice.stop();
    if (voice.outputPending?.()) return publish('ready', 'The reference is still stopping. Wait a moment, then press Start Shadowing again.');
    let voiceId: string | null | undefined;
    try { voiceId = voice.currentVoice?.(); } catch { return publish('ready', voiceError); }
    if (!voiceId || voiceId !== selectedVoice) return publish('ready', voiceError);
    const a: Attempt = { control: new AbortController(), voiceId, seconds: 0, progress: 0, until: 0 };
    active = a;
    publish('permission');
    a.deadline = setTimeout(() => fail(a, 'Microphone timed out. Dismiss any old permission request and try again.'), limit);
    try {
      const capture = await recorder.start({
        signal: a.control.signal, deviceId, maxSeconds: MAX_SECONDS,
        onLimit: () => fail(a, LEVEL_MESSAGES['too-long']),
        onLost: () => fail(a, SHADOW_MESSAGES.ended)
      });
      if (active !== a) return capture.cancel();
      clearTimeout(a.deadline);
      a.capture = capture;
      a.progress = performance.now();
      a.until = a.progress + limit;
      capture.track.onmute = () => fail(a, SHADOW_MESSAGES.muted);
      if (deviceId && capture.track.getSettings?.().deviceId !== deviceId) return cancel(CHOSEN_UNAVAILABLE);
      if (!healthy(a, a.progress)) return;
      publish('input');
      a.watchdog = setInterval(() => {
        const now = performance.now();
        if (!healthy(a, now)) return;
        const seconds = capture.seconds();
        if (seconds > a.seconds) {
          a.progress = now;
          a.seconds = seconds;
          // Only this transition can issue speech, exactly once and after frames.
          if (phase === 'input') reference(a, text);
        }
      }, 50);
    } catch (error) {
      fail(a, error instanceof CaptureError ? error.message : 'Microphone unavailable. Check permission and input.');
    }
  }

  async function stop() {
    const a = active;
    if (!a || phase === 'stopping') return;
    if (!a.capture || (phase !== 'speaking' && phase !== 'tail')) return cancel();
    if (!healthy(a, performance.now())) return;
    publish('stopping');
    clearInterval(a.watchdog);
    a.capture.track.onmute = null;
    voice.stop();
    a.deadline = setTimeout(() => fail(a, SHADOW_MESSAGES.finishing), 2000);
    let samples: Float32Array | undefined;
    try {
      samples = await a.capture.stop();
      if (active !== a) return;
      if (!eligible()) return cancel(SHADOW_MESSAGES.changed);
      if (!(samples instanceof Float32Array) || samples.length >= MAX_SECONDS * SAMPLE_RATE ||
          !samples.every(Number.isFinite)) return cancel(SHADOW_MESSAGES.unusable);
      const { problem } = checkLevels(samples);
      // A quiet, manually stopped recording can be reviewed for leakage.
      if (problem && problem !== 'silence') return cancel(LEVEL_MESSAGES[problem]);
      revoke(a);
      listening.retain(samples);
      publish('ready');
    } catch {
      fail(a, SHADOW_MESSAGES.unusable);
    } finally {
      if (samples instanceof Float32Array) samples.fill(0);
    }
  }

  return {
    subscribe: view.subscribe, prepare, start, stop, cancel, clearTarget, leave,
    active: () => active !== null,
    seconds: () => active?.capture?.seconds() ?? 0,
    microphone: () => active?.capture?.microphone.label,
    dispose() { disposed = true; leave(); }
  };
}
