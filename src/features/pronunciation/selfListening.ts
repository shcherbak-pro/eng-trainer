import { writable } from 'svelte/store';
import { SAMPLE_RATE } from './audio';
import { MAX_SECONDS } from './capture/levels';
import { createPitchEstimator, type PitchContour } from './intonation/pitch';
import type { ReferenceSpeech } from './referenceSpeech';

type Mode = 'reference' | 'recording' | 'compare';
type Status = {
  seconds: number | null;
  playing: 'reference' | 'recording' | null;
  error: string;
  pitch?: 'ready' | 'estimating' | 'unavailable' | PitchContour;
};
type Operation = {
  context?: AudioContext;
  source?: AudioBufferSourceNode;
  ready: boolean;
  waitingForVoice: boolean;
};

export type SelfListening = ReturnType<typeof createSelfListening>;

export const PLAYBACK_MESSAGES = {
  voice: 'Playback failed: the local reference voice could not play. Check Reference voice and speed, then try again. You can try “Play your recording” separately.',
  output: 'Playback failed: audio output could not start or was interrupted. Check your speakers or headset, then try again.'
} as const;

/** One page owns one private capture. Only duration, control state and
 * an explicitly requested phrase contour reach the UI.
 * Each click owns a distinct operation, including while resume or speech is pending. */
export function createSelfListening(
  voice: ReferenceSpeech,
  allowed: () => boolean,
  openContext = () => new AudioContext()
) {
  let pcm: Float32Array | null = null;
  let active: Operation | null = null;
  let pitch: Status['pitch'];
  let estimate: ReturnType<typeof createPitchEstimator> = null;
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  const status = writable<Status>({ seconds: null, playing: null, error: '' });

  function publish(error = '') {
    status.set({
      seconds: pcm && pcm.length / SAMPLE_RATE,
      playing: active ? active.waitingForVoice ? 'reference' : 'recording' : null,
      error,
      ...(pitch && { pitch })
    });
  }

  function stop(error = '') {
    const job = active;
    active = null; // Invalidate first, even if cancel synchronously dispatches completion.
    if (job?.source) {
      job.source.onended = null;
      try { job.source.stop(); } catch { /* Already ended or never started. */ }
      job.source.disconnect();
      job.source = undefined;
    }
    if (job?.context) {
      job.context.onstatechange = null;
      void job.context.close().catch(() => undefined);
      job.context = undefined;
    }
    if (job?.waitingForVoice) voice.stop();
    publish(error);
  }

  function discard() {
    generation++;
    clearTimeout(timer);
    estimate = null;
    pitch = undefined;
    if (active) stop();
    pcm?.fill(0);
    pcm = null;
    publish();
  }

  // Only the ordinary session can supply a verified whole-phrase scope.
  // The default (including every simultaneous recording) is replay only.
  function retain(samples: Float32Array, phraseScope?: symbol) {
    discard();
    // Capture has already enforced its word/phrase level and duration policy.
    // Never retain a view of a larger allocation, or a buffer that may be transferred.
    if (disposed || !(samples instanceof Float32Array) || !samples.length ||
      samples.length > SAMPLE_RATE * MAX_SECONDS || !samples.every(Number.isFinite)) return;
    pcm = new Float32Array(samples);
    if (phraseScope) pitch = 'ready';
    publish();
  }

  // A queued callback holds just the generation. It cannot carry the previous
  // recording, estimator or partial result across a discard or replacement.
  function advance(mine: number) {
    if (generation !== mine || !estimate) return;
    if (disposed || !allowed()) return discard();
    const contour = estimate();
    if (!contour) {
      timer = setTimeout(() => advance(mine), 0);
      return;
    }
    estimate = null;
    pitch = contour;
    status.update(current => ({ ...current, pitch }));
  }

  function analyzePitch() {
    if (disposed || !allowed() || !pcm || pitch !== 'ready') return;
    estimate = createPitchEstimator(pcm);
    pitch = estimate ? 'estimating' : 'unavailable';
    const mine = generation;
    if (estimate) timer = setTimeout(() => advance(mine), 0);
    status.update(current => ({ ...current, pitch }));
  }

  // Says whether the voice or the audio output failed (ENG-V3-FINAL-F01). Stopping is unchanged.
  function fail(job: Operation, cause: keyof typeof PLAYBACK_MESSAGES) {
    if (job === active) stop(PLAYBACK_MESSAGES[cause]);
  }

  function startIfReady(job: Operation) {
    if (job !== active || !job.ready || job.waitingForVoice || job.source) return;
    if (!allowed() || !pcm) return stop();
    const context = job.context!;
    try {
      if (context.state !== 'running') return fail(job, 'output');
      const buffer = context.createBuffer(1, pcm.length, SAMPLE_RATE);
      buffer.getChannelData(0).set(pcm);
      const source = job.source = context.createBufferSource();
      source.buffer = buffer;
      source.onended = () => { if (active === job) stop(); };
      source.connect(context.destination);
      source.start();
    } catch { fail(job, 'output'); }
  }

  function play(mode: Mode, text: string) {
    if (disposed || !allowed() || (mode !== 'reference' && !pcm)) return;
    stop();
    voice.stop();
    const job: Operation = { ready: false, waitingForVoice: mode !== 'recording' };
    active = job;
    publish();
    let cause: keyof typeof PLAYBACK_MESSAGES = 'output';
    try {
      if (mode !== 'reference') {
        // Request output in the click handler, even if the reference must finish first.
        // No samples are copied into Web Audio until both conditions hold.
        const context = job.context = openContext();
        context.onstatechange = () => {
          if (job.ready && context.state !== 'running') fail(job, 'output');
        };
        void context.resume().then(() => {
          if (job !== active) return;
          if (context.state !== 'running') return fail(job, 'output');
          job.ready = true;
          startIfReady(job);
        }, () => fail(job, 'output'));
      }
      if (job.waitingForVoice) {
        cause = 'voice';
        const started = voice.speak(text, result => {
          if (active !== job || !job.waitingForVoice) return;
          job.waitingForVoice = false;
          if (result === 'failed') return fail(job, 'voice');
          if (result !== 'ended' || mode === 'reference') return stop();
          publish();
          startIfReady(job);
        });
        if (!started) fail(job, 'voice');
      }
    } catch { fail(job, cause); }
  }

  // Every existing lesson receives the same reference service through this guard.
  // An ordinary Listen click supersedes panel playback, but collapsing an idle
  // panel never interrupts a lesson's own reference or group sequence.
  const reference: ReferenceSpeech = {
    ...voice,
    speak(text, completed) {
      if (disposed || !allowed()) return false;
      if (active) stop();
      return voice.speak(text, completed);
    },
    stop() {
      if (active) stop();
      voice.stop();
    },
    dispose() {
      disposed = true;
      discard();
      voice.dispose();
    }
  };
  return { subscribe: status.subscribe, retain, discard, analyzePitch, reference, play, stop: () => stop() };
}
