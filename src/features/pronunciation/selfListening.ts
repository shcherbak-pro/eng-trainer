import { writable } from 'svelte/store';
import { SAMPLE_RATE } from './audio';
import { MAX_SECONDS } from './capture/levels';
import type { ReferenceSpeech } from './referenceSpeech';

type Mode = 'reference' | 'recording' | 'compare';
type Status = {
  seconds: number | null;
  playing: 'reference' | 'recording' | null;
  error: string;
};
type Operation = {
  context?: AudioContext;
  source?: AudioBufferSourceNode;
  ready: boolean;
  waitingForVoice: boolean;
};

export type SelfListening = ReturnType<typeof createSelfListening>;

/** One page owns one private capture. Only duration and control state reach the UI.
 * Each click owns a distinct operation, including while resume or speech is pending. */
export function createSelfListening(
  voice: ReferenceSpeech,
  allowed: () => boolean,
  openContext = () => new AudioContext()
) {
  let pcm: Float32Array | null = null;
  let active: Operation | null = null;
  let disposed = false;
  const status = writable<Status>({ seconds: null, playing: null, error: '' });

  function publish(error = '') {
    status.set({
      seconds: pcm && pcm.length / SAMPLE_RATE,
      playing: active ? active.waitingForVoice ? 'reference' : 'recording' : null,
      error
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
    if (active) stop();
    pcm?.fill(0);
    pcm = null;
    publish();
  }

  function retain(samples: Float32Array) {
    discard();
    // Capture has already enforced its word/phrase level and duration policy.
    // Never retain a view of a larger allocation, or a buffer that may be transferred.
    if (disposed || !(samples instanceof Float32Array) || !samples.length ||
      samples.length > SAMPLE_RATE * MAX_SECONDS || !samples.every(Number.isFinite)) return;
    pcm = new Float32Array(samples);
    publish();
  }

  function fail(job: Operation) {
    if (job === active) stop('Playback failed. Check your audio output and local voice, then try again.');
  }

  function startIfReady(job: Operation) {
    if (job !== active || !job.ready || job.waitingForVoice || job.source) return;
    if (!allowed() || !pcm) return stop();
    const context = job.context!;
    try {
      if (context.state !== 'running') return fail(job);
      const buffer = context.createBuffer(1, pcm.length, SAMPLE_RATE);
      buffer.getChannelData(0).set(pcm);
      const source = job.source = context.createBufferSource();
      source.buffer = buffer;
      source.onended = () => { if (active === job) stop(); };
      source.connect(context.destination);
      source.start();
    } catch { fail(job); }
  }

  function play(mode: Mode, text: string) {
    if (disposed || !allowed() || (mode !== 'reference' && !pcm)) return;
    stop();
    voice.stop();
    const job: Operation = { ready: false, waitingForVoice: mode !== 'recording' };
    active = job;
    publish();
    try {
      if (mode !== 'reference') {
        // Request output in the click handler, even if the reference must finish first.
        // No samples are copied into Web Audio until both conditions hold.
        const context = job.context = openContext();
        context.onstatechange = () => {
          if (job.ready && context.state !== 'running') fail(job);
        };
        void context.resume().then(() => {
          if (job !== active) return;
          if (context.state !== 'running') return fail(job);
          job.ready = true;
          startIfReady(job);
        }, () => fail(job));
      }
      if (job.waitingForVoice) {
        const started = voice.speak(text, result => {
          if (active !== job || !job.waitingForVoice) return;
          job.waitingForVoice = false;
          if (result === 'failed') return fail(job);
          if (result !== 'ended' || mode === 'reference') return stop();
          publish();
          startIfReady(job);
        });
        if (!started) fail(job);
      }
    } catch { fail(job); }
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
  return { subscribe: status.subscribe, retain, discard, reference, play, stop: () => stop() };
}
