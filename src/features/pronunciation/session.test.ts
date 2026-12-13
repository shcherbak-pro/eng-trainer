import { get } from 'svelte/store';
import { beforeEach, expect, it, vi } from 'vitest';
import { createSelfListening } from './selfListening';
import { createReferenceSpeech } from './referenceSpeech';
import { describeExperimental } from '../../test/product';
import { fakeModelStorage, last, speechLike } from './testing';
import { CaptureError, type Capture, type CaptureOptions, type MicrophoneInfo, type Recorder } from './capture/capture';
import { LEVEL_MESSAGES, MAX_SECONDS, MIN_WORD_SECONDS, SAMPLE_RATE, WORD_TOO_SHORT_MESSAGE } from './capture/levels';
import { InstallError } from './models/install';
import type { Installation } from './models/store';
import { DownloadNotOffered, ModelFilesError } from './recognition/localMl';
import { RecognitionCancelled, type LiveCapture, type Recognition, type RecognizerState, type SpeechRecognizer } from './recognition/types';
import { createPracticeSession, type PracticeSession, type PracticeState } from './session';
import { wordCount } from './practiceItems';
import { PHRASE_POLICY, WORD_POLICY, prepareForRecognition } from './capture/preprocess';
import { analyzeTiming } from './speechTiming';

/**
 * The practice session with a fake recognizer and a fake recorder (ENG-V3-02, stage A):
 * the order of things, retry, cancellation, and that late results are dropped.
 *
 * ENG-V3-02A-R2 added: a recording is prepared before the recognizer gets it, four results
 * are kept apart, and the session knows which microphone is recorded and which one the
 * learner chose.
 */
const speech = (seconds: number, level = 0.2): Float32Array => speechLike(seconds, { level });
/** A plain tone from beginning to end: sound, but nothing that begins or ends. */
const hum = (seconds: number): Float32Array => Float32Array.from({ length: Math.round(seconds * SAMPLE_RATE) }, (_, index) => Math.sin(index / 20) * 0.1);
const BUILT_IN: MicrophoneInfo = { deviceId: 'built-in', label: 'Built-in microphone' };
const HEADSET: MicrophoneInfo = { deviceId: 'headset', label: 'Headset microphone' };
const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const ABSENT: Installation = { state: 'absent', bytes: 0, otherBytes: 0 };
const INSTALLED: Installation = { state: 'installed', bytes: 46_792_602, otherBytes: 0 };

function fakes() {
  const log: string[] = [];
  let recognizerState: RecognizerState = { status: 'needs-download', bytes: 46_792_602 };
  let install: (options: { confirmed: boolean; signal: AbortSignal; onProgress: (loaded: number, total: number) => void }) => Promise<void> = async ({ onProgress }) => {
    onProgress(10, 100);
    onProgress(100, 100);
    recognizerState = { status: 'installed' };
  };
  /** Loading: it downloads nothing, and refuses when there is nothing to load. */
  let prepare: (options: { signal: AbortSignal }) => Promise<void> = async () => {
    if (recognizerState.status === 'needs-download') throw new ModelFilesError('not-installed', 'The speech model is not installed in this browser.');
    recognizerState = { status: 'ready' };
  };
  /** Runs that wait for the fake recognizer's answer. */
  const runs: { samples: Float32Array | null; resolve: (value: Recognition) => void; reject: (error: Error) => void; cancelled: boolean }[] = [];
  /** Recordings that were started. */
  const captures: { options: CaptureOptions; samples: Float32Array; stopped: boolean; cancelled: boolean }[] = [];
  let startCapture: (() => Promise<void>) | null = null;
  let stopCapture: (() => Promise<void>) | null = null;
  let recorderPrepare: () => Promise<void> = async () => undefined;
  /** What the browser lists, and who listens for a change of it. */
  let devices: MicrophoneInfo[] = [BUILT_IN, HEADSET];
  const deviceListeners = new Set<() => void>();
  let level = 0;

  const recognizer: SpeechRecognizer = {
    descriptor: { provider: 'local-ml', model: 'test', revision: 'abc', runtime: 'test' },
    state: async () => recognizerState,
    install: (options) => {
      log.push('recognizer.install');
      return install(options);
    },
    prepare: (options) => {
      log.push('recognizer.prepare');
      return prepare(options);
    },
    begin(capture: LiveCapture, { signal }) {
      if (recognizerState.status !== 'ready') throw new Error('The recognizer is not ready: prepare it before recording.');
      log.push('recognizer.begin');
      const run = { samples: null as Float32Array | null, resolve: (_: Recognition): void => undefined, reject: (_: Error): void => undefined, cancelled: false };
      runs.push(run);
      signal.addEventListener('abort', () => { run.cancelled = true; });
      return {
        finish: async () => {
          run.samples = await capture.pcm();
          log.push('recognizer.finish');
          return new Promise<Recognition>((resolve, reject) => {
            run.resolve = resolve;
            run.reject = reject;
          });
        },
        cancel: () => {
          run.cancelled = true;
          run.reject(new RecognitionCancelled());
        }
      };
    },
    release: async () => {
      log.push('recognizer.release');
      if (recognizerState.status === 'ready') recognizerState = { status: 'installed' };
    },
    remove: async () => {
      log.push('recognizer.remove');
      recognizerState = { status: 'needs-download', bytes: 46_792_602 };
    }
  };

  const recorder: Recorder = {
    prepare: () => {
      log.push('recorder.prepare');
      return recorderPrepare();
    },
    async start(options) {
      log.push('recorder.start');
      if (startCapture) await startCapture();
      const record = { options, samples: speech(2), stopped: false, cancelled: false };
      captures.push(record);
      // As a browser does: the chosen device, or its own first one.
      const device = devices.find((entry) => entry.deviceId === options.deviceId) ?? devices[0] ?? { deviceId: '', label: '' };
      const capture: Capture = {
        track: {} as MediaStreamTrack,
        microphone: { label: device.label, deviceId: device.deviceId || null },
        level: () => level,
        stop: async () => {
          if (stopCapture) await stopCapture();
          record.stopped = true;
          log.push('capture.stop');
          return record.samples;
        },
        cancel: () => {
          record.cancelled = true;
          log.push('capture.cancel');
        },
        seconds: () => 1.5
      };
      return capture;
    },
    close: () => void log.push('recorder.close'),
    microphones: async () => devices.map((entry) => ({ ...entry })),
    onMicrophonesChanged: (listener) => {
      deviceListeners.add(listener);
      return () => void deviceListeners.delete(listener);
    }
  };

  return {
    recognizer, recorder, log, runs, captures,
    setDevices: (next: MicrophoneInfo[]) => {
      devices = next;
      for (const listener of [...deviceListeners]) listener();
    },
    deviceListeners: () => deviceListeners.size,
    setLevel: (next: number) => { level = next; },
    setState: (next: RecognizerState) => { recognizerState = next; },
    status: (): RecognizerState['status'] => recognizerState.status,
    setInstall: (next: typeof install) => { install = next; },
    setPrepare: (next: typeof prepare) => { prepare = next; },
    setRecorderPrepare: (next: typeof recorderPrepare) => { recorderPrepare = next; },
    setStopCapture: (next: typeof stopCapture) => { stopCapture = next; },
    setStartCapture: (next: typeof startCapture) => { startCapture = next; },
    makeReady: () => { recognizerState = { status: 'ready' }; }
  };
}

describeExperimental('practice session', () => {
  let fake: ReturnType<typeof fakes>;
  let storage: ReturnType<typeof fakeModelStorage>;
  let session: PracticeSession;
  let state: PracticeState;
  let history: PracticeState['phase'][];
  let playbackStopped: number;
  let listening: ReturnType<typeof createSelfListening>;

  let timingScope: symbol | null;
  function create(downloadOffered = true, analyzer = analyzeTiming): void {
    storage = fakeModelStorage();
    // What the cache holds follows the fake recognizer: the session takes "installed" from the cache.
    storage.like.inspect = async () => (fake.status() === 'needs-download' || fake.status() === 'unsupported' ? ABSENT : INSTALLED);
    listening = createSelfListening(createReferenceSpeech({ synthesis: undefined, createUtterance: undefined }), () => state.phase === 'ready');
    session = createPracticeSession({ listening, recognizer: fake.recognizer, modelStorage: storage.like, recorder: fake.recorder, downloadOffered, timingScope: () => timingScope, analyzeTiming: analyzer, stopPlayback: () => { playbackStopped += 1; } });
    history = [];
    session.subscribe((next) => {
      state = next;
      if (last(history) !== next.phase) history.push(next.phase);
    });
  }

  /** A session whose model is loaded. */
  async function ready(): Promise<void> {
    await session.init();
    await session.install({ confirmed: true });
    expect(state.phase).toBe('ready');
    history.length = 0;
  }

  /** Records, stops, and lets the recognizer answer with `text`. */
  async function recordAndHear(text: string): Promise<void> {
    await session.record();
    const stopping = session.stop();
    await tick();
    last(fake.runs).resolve({ text, uncertainty: null, audioSeconds: 2, elapsedMs: 310 });
    await stopping;
  }

  beforeEach(() => {
    timingScope = null;
    fake = fakes();
    playbackStopped = 0;
    create();
  });

  it.each(['clearOutcome', 'pageHidden', 'dispose', 'removeModel'] as const)('drops the completed capture on %s', async action => {
    timingScope = Symbol();
    await ready();
    await recordAndHear('first');
    expect(get(listening).seconds).toBe(2);
    listening.analyzePitch();
    expect(get(listening).pitch).toBe('estimating');
    await session[action]();
    expect(get(listening).seconds).toBeNull();
    expect(get(listening).pitch).toBeUndefined();
  });

  // Adapted from Astra's S5 and S6 probes with the session's existing recorder and storage fakes.
  it('discards the recording only when a storage refresh observes model removal', async () => {
    await ready();
    await recordAndHear('words');
    await session.refreshStorage();
    expect(state.installed).toBe(true);
    expect(get(listening).seconds).toBe(2);
    storage.like.inspect = async () => ABSENT;
    expect(get(listening).seconds).toBe(2);
    await session.refreshStorage();
    expect(state.installed).toBe(false);
    expect(get(listening).seconds).toBeNull();
  });

  it('discards retained audio when the recognizer cancels the current attempt', async () => {
    await ready();
    await session.record();
    const stopping = session.stop();
    await tick();
    expect(state.phase).toBe('recognizing');
    expect(get(listening).seconds).toBe(2);
    last(fake.runs).reject(new RecognitionCancelled());
    await stopping;
    expect(state).toMatchObject({ phase: 'ready', outcome: null });
    expect(get(listening).seconds).toBeNull();
  });

  it('keeps audio after empty and failed recognition, including Worker transfer and a model reload prompt', async () => {
    await ready();
    await recordAndHear('');
    expect(state.outcome?.kind).toBe('empty');
    expect(get(listening).seconds).toBe(2);
    await session.record({ oneWord: true });
    const raw = speech(1.3);
    last(fake.captures).samples = raw;
    const stopping = session.stop();
    await tick();
    const prepared = last(fake.runs).samples!;
    expect(prepared).toEqual(prepareForRecognition(raw, WORD_POLICY).samples);
    structuredClone(prepared.buffer, { transfer: [prepared.buffer] });
    fake.setState({ status: 'installed' });
    last(fake.runs).reject(Error('Worker stopped'));
    await stopping;
    expect(state).toMatchObject({ phase: 'no-model', outcome: { kind: 'failed' } });
    expect(get(listening).seconds).toBe(1.3);
    const outcome = state.outcome;
    listening.discard();
    expect(state.outcome).toBe(outcome);
    expect(get(listening).seconds).toBeNull();
  });

  it('drops the old audio before permission, even if a late grant succeeds after cancellation', async () => {
    await ready();
    await recordAndHear('first');
    let grant!: () => void;
    fake.setStartCapture(() => new Promise(done => { grant = done; }));
    const start = session.record();
    expect(state.phase).toBe('starting');
    expect(get(listening).seconds).toBeNull();
    session.cancel();
    grant();
    await start;
    expect(last(fake.captures).cancelled).toBe(true);
    expect(get(listening).seconds).toBeNull();
  });

  it('cannot restore a hidden capture from a delayed stop or Worker response', async () => {
    await ready();
    let finish!: () => void;
    fake.setStopCapture(() => new Promise(done => { finish = done; }));
    await session.record();
    const stopping = session.stop();
    session.pageHidden();
    finish();
    await tick();
    expect(get(listening).seconds).toBeNull();
    last(fake.runs).resolve({ text: 'late words', uncertainty: null, audioSeconds: 2, elapsedMs: 1 });
    await stopping;
    expect(state.outcome?.kind).toBe('heard');
    expect(get(listening).seconds).toBeNull();
  });

  it('cancels or discards during inference without reviving a stale recording', async () => {
    await ready();
    for (const cancel of [false, true]) {
      await session.record();
      const stopping = session.stop();
      await tick();
      expect(get(listening).seconds).toBe(2);
      // The recording owner cannot clear samples that capture or inference still owns.
      const capture = last(fake.captures).samples;
      const prepared = last(fake.runs).samples!;
      const rawCopy = capture.slice();
      const inputCopy = prepared.slice();
      if (cancel) session.cancel();
      else listening.discard();
      expect(capture.every((value, i) => Object.is(value, rawCopy[i]))).toBe(true);
      expect(prepared.every((value, i) => Object.is(value, inputCopy[i]))).toBe(true);
      last(fake.runs).resolve({ text: 'words', uncertainty: null, audioSeconds: 2, elapsedMs: 1 });
      await stopping;
      expect(get(listening).seconds).toBeNull();
    }
  });

  it('refuses incomplete, invalid, excessive, clipped and limit-interrupted audio, but preserves completed quiet sound', async () => {
    await ready();
    for (const bad of [speech(0.5), speech(21), new Float32Array(16000).fill(1), speech(2).fill(NaN, 100, 101)]) {
      await session.record();
      last(fake.captures).samples = bad;
      await session.stop();
      expect(get(listening).seconds).toBeNull();
    }
    await session.record();
    last(fake.captures).options.onLimit();
    await tick();
    expect(get(listening).seconds).toBeNull();
    await session.record();
    fake.setStopCapture(async () => { throw Error('lost'); });
    await session.stop();
    expect(state.outcome?.kind).toBe('unable');
    expect(get(listening).seconds).toBeNull();
    fake.setStopCapture(null);
    await session.record();
    last(fake.captures).samples = new Float32Array(SAMPLE_RATE);
    await session.stop();
    expect(state.outcome?.kind).toBe('no-activity');
    expect(get(listening).seconds).toBe(1);
  });

  it('times the original PCM after recognition receives byte-identical prepared input from one capture', async () => {
    timingScope = Symbol();
    const observed: Float32Array[] = [];
    create(true, (samples, rate) => {
      observed.push(samples);
      fake.log.push('timing');
      return analyzeTiming(samples, rate);
    });
    await ready();
    await session.record();
    const raw = speechLike(4, { lead: 0.8, tail: 1 });
    fake.captures[0].samples = raw;
    const original = raw.slice();
    const baseline = prepareForRecognition(raw, PHRASE_POLICY).samples;
    const stopping = session.stop();
    await tick();
    expect(observed).toHaveLength(1);
    expect(observed[0]).toBe(raw);
    expect(get(listening).seconds).toBe(4);
    expect(fake.captures).toHaveLength(1);
    expect(fake.log.indexOf('recognizer.finish')).toBeLessThan(fake.log.indexOf('timing'));
    const sent = new Uint8Array(fake.runs[0].samples!.buffer);
    const expected = new Uint8Array(baseline.buffer);
    expect(sent.length).toBe(expected.length);
    expect(sent.every((byte, i) => byte === expected[i])).toBe(true);
    fake.runs[0].resolve({ text: 'one two three four', uncertainty: null, audioSeconds: 4, elapsedMs: 100 });
    await stopping;
    listening.analyzePitch();
    await vi.waitFor(() => expect(Array.isArray(get(listening).pitch)).toBe(true));
    const contour = get(listening).pitch!;
    expect(contour).toHaveLength(198);
    expect(contour[0]).toBeNull();
    expect(raw.every((v, i) => Object.is(v, original[i]))).toBe(true);
    expect(sent.every((byte, i) => byte === expected[i])).toBe(true);
    expect(state.outcome?.speechTiming).toMatchObject({ energy: { seconds: 4, leading: 0.8, trailing: 1 }, pace: { words: 4 }, previous: null });
  });

  it('cannot authorize an estimate when the phrase scope changed during recording', async () => {
    timingScope = Symbol();
    await ready();
    await session.record();
    timingScope = Symbol();
    const stopping = session.stop();
    await tick();
    last(fake.runs).resolve({ text: '', uncertainty: null, audioSeconds: 2, elapsedMs: 1 });
    await stopping;
    listening.analyzePitch();
    expect(get(listening).pitch).toBeUndefined();
  });

  it('permits analysis after no activity or recognizer failure, excludes unscoped forms and clears on Record', async () => {
    await ready();
    await recordAndHear('ordinary unscoped text');
    expect(get(listening).pitch).toBeUndefined();
    timingScope = Symbol();
    await session.record({ oneWord: true });
    const word = session.stop();
    await tick();
    last(fake.runs).resolve({ text: 'word', uncertainty: null, audioSeconds: 2, elapsedMs: 1 });
    await word;
    expect(get(listening).pitch).toBeUndefined();
    await session.record();
    last(fake.captures).samples = new Float32Array(SAMPLE_RATE);
    await session.stop();
    expect(state.outcome?.kind).toBe('no-activity');
    listening.analyzePitch();
    await vi.waitFor(() => expect(get(listening).pitch).toEqual(Array(48).fill(null)));
    await session.record();
    expect(get(listening).pitch).toBeUndefined();
    const failed = session.stop();
    await tick();
    last(fake.runs).reject(Error('fixture failure'));
    await failed;
    expect(state.outcome?.kind).toBe('failed');
    listening.analyzePitch();
    expect(get(listening).pitch).toBe('estimating');
    await session.record();
    expect(get(listening).pitch).toBeUndefined();
  });

  it('still transcribes when the analyzer fails and bypasses the analyzer for an isolated word', async () => {
    timingScope = Symbol();
    let calls = 0;
    create(true, () => { calls++; throw new Error('synthetic timing failure'); });
    await ready();
    await recordAndHear('the words remain');
    expect(state.outcome).toMatchObject({ kind: 'heard', text: 'the words remain' });
    expect(state.outcome?.speechTiming).toBeUndefined();
    await session.record({ oneWord: true });
    const stopping = session.stop();
    await tick();
    last(fake.runs).resolve({ text: 'hello', uncertainty: null, audioSeconds: 2, elapsedMs: 10 });
    await stopping;
    expect(calls).toBe(1);
    expect(state.outcome?.speechTiming).toBeUndefined();
  });

  it('compares consecutive eligible results only within the same visit and revision', async () => {
    timingScope = Symbol();
    await ready();
    await recordAndHear('one two three');
    const first = state.outcome?.speechTiming!;
    expect(first.pace).toHaveProperty('words', 3);
    expect(first.previous).toBeNull();
    await recordAndHear('');
    expect(state.outcome?.speechTiming?.pace).toHaveProperty('reason');
    expect(state.outcome?.speechTiming?.previous).toBeNull();
    await session.record();
    const failed = session.stop();
    await tick();
    last(fake.runs).reject(new Error('fixture failure'));
    await failed;
    expect(state.outcome?.kind).toBe('failed');
    expect(state.outcome?.speechTiming?.pace).toHaveProperty('reason');
    await recordAndHear('four five six seven');
    expect(state.outcome?.speechTiming?.previous?.wpm).toBe('wpm' in first.pace && first.pace.wpm);
    const second = state.outcome?.speechTiming?.pace;
    await recordAndHear('eight nine ten');
    expect(state.outcome?.speechTiming?.previous?.wpm).toBe(second && 'wpm' in second && second.wpm);
    timingScope = Symbol();
    await recordAndHear('same reference spelling');
    expect(state.outcome?.speechTiming?.previous).toBeNull();
    session.clearOutcome();
    await recordAndHear('back to phrase');
    expect(state.outcome?.speechTiming?.previous).toBeNull();
  });

  it('publishes only measurements matching the capture and keeps the prior eligible summary through invalid attempts', async () => {
    timingScope = Symbol();
    let mode = '';
    create(true, (samples, rate) => {
      if (mode === 'different recording') return analyzeTiming(samples.subarray(320), rate);
      const valid = analyzeTiming(samples, rate)!;
      if (mode === 'negative gap') return { ...valid, pauseSeconds: -1 };
      if (mode === 'invented gap') return { ...valid, pauseCount: valid.pauseCount + 1 };
      if (mode === 'different clock') return analyzeTiming(samples, rate / 2);
      return valid;
    });
    await ready();
    await recordAndHear('first eligible transcript');
    const first = state.outcome!.speechTiming!;
    for (mode of ['different recording', 'negative gap', 'invented gap', 'different clock']) {
      await recordAndHear('still heard four words');
      expect(state.outcome).toMatchObject({ kind: 'heard', text: 'still heard four words' });
      expect(state.outcome?.speechTiming).toBeUndefined();
    }
    mode = '';
    await recordAndHear('another eligible phrase');
    expect(state.outcome?.speechTiming?.previous).toEqual({
      seconds: first.energy.seconds, pauseCount: first.energy.pauseCount, pauseSeconds: first.energy.pauseSeconds,
      wpm: 'wpm' in first.pace && first.pace.wpm
    });
  });

  it('retains the transcript when an optional timing value fails during rate calculation', async () => {
    timingScope = Symbol();
    create(true, (samples, rate) => ({
      ...analyzeTiming(samples, rate)!,
      get span(): number { throw new Error('unavailable span'); }
    }));
    await ready();
    await recordAndHear('a completed transcript');
    expect(state.outcome).toMatchObject({ kind: 'heard', text: 'a completed transcript' });
    expect(state.outcome?.speechTiming).toBeUndefined();
  });

  it('drops interrupted, cancelled, stale and disposed timing results', async () => {
    timingScope = Symbol();
    await ready();
    await session.record();
    last(fake.captures).options.onLost();
    expect(state.outcome?.kind).toBe('unable');
    expect(state.outcome?.speechTiming).toBeUndefined();
    await session.record();
    const cancelled = session.stop();
    await tick();
    session.cancel();
    await cancelled;
    expect(state.outcome).toBeNull();
    await session.record();
    const stale = session.stop();
    await tick();
    timingScope = Symbol();
    last(fake.runs).resolve({ text: 'late text result', uncertainty: null, audioSeconds: 2, elapsedMs: 10 });
    await stale;
    expect(state.outcome?.speechTiming).toBeUndefined();
    await recordAndHear('first eligible attempt');
    expect(state.outcome?.speechTiming?.previous).toBeNull();
    await session.record();
    const leaving = session.stop();
    await tick();
    session.dispose();
    await leaving;
    session.subscribe(current => { expect(current.outcome).toBeNull(); })();
  });

  it('starts by reading the model\'s state: no model, with the exact download size', async () => {
    expect(state.phase).toBe('checking');
    await session.init();
    expect(state).toMatchObject({ phase: 'no-model', installed: false, downloadOffered: true, downloadBytes: 46_792_602, notice: null, outcome: null });
  });

  it('shows an installed model, an unsupported browser and a page without a download', async () => {
    fake.setState({ status: 'installed' });
    await session.init();
    expect(state).toMatchObject({ phase: 'no-model', installed: true });

    fake.setState({ status: 'unsupported', reason: 'This browser has no Workers.' });
    create();
    await session.init();
    expect(state).toMatchObject({ phase: 'unsupported', notice: 'This browser has no Workers.' });

    fake.setState({ status: 'needs-download', bytes: 100 });
    create(false);
    await session.init();
    expect(state).toMatchObject({ phase: 'no-model', installed: false, downloadOffered: false });
  });

  it('prepares on request only: download with progress, then loading, then the recorder, then ready', async () => {
    await session.init();
    expect(fake.log).toEqual([]);
    const progress: (PracticeState['progress'])[] = [];
    session.subscribe((next) => progress.push(next.progress));
    await session.install({ confirmed: true });

    expect(history).toEqual(['checking', 'no-model', 'installing', 'loading', 'ready']);
    expect(progress).toContainEqual({ loaded: 10, total: 100 });
    expect(fake.log).toEqual(['recognizer.install', 'recognizer.prepare', 'recorder.prepare']);
    expect(state).toMatchObject({ phase: 'ready', installed: true, progress: null, notice: null });
  });

  it('loads an installed model without a download phase', async () => {
    fake.setState({ status: 'installed' });
    await session.init();
    fake.setPrepare(async () => fake.makeReady());
    await session.prepare();
    expect(fake.log).toEqual(['recognizer.prepare', 'recorder.prepare']);
    expect(history).toEqual(['checking', 'no-model', 'loading', 'ready']);
  });

  it('explains a failed preparation and stays without a model', async () => {
    const cases: [Error, string][] = [
      [new InstallError('not-offered', 'x'), 'This server does not provide the speech model files. Nothing was downloaded.'],
      [new InstallError('integrity', 'model/tokenizer.json: does not have the pinned SHA-256. The file was not stored.'), 'A downloaded file is not the expected one and was discarded. Nothing was installed.'],
      [new InstallError('redirect', 'model/config.json was answered with a redirect or from another address. It was not followed.'), 'The download was refused:'],
      [new InstallError('storage', 'model/weights could not be stored in this browser.'), 'The browser could not store the model. Nothing was installed.'],
      [new InstallError('network', 'model/config.json: the download was interrupted.'), 'The download failed and nothing was installed.'],
      [new DownloadNotOffered(), 'This page does not offer a model download.'],
      [new Error('The speech model could not be loaded: out of memory'), 'The speech model could not be loaded: out of memory']
    ];
    for (const [error, notice] of cases) {
      fake = fakes();
      create();
      await session.init();
      fake.setInstall(async () => { throw error; });
      await session.install({ confirmed: true });
      expect(state.phase).toBe('no-model');
      expect(state.notice).toContain(notice);
      expect(fake.log).not.toContain('recorder.prepare');
    }
  });

  it('a cancelled preparation is not an error', async () => {
    await session.init();
    fake.setInstall(({ signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new InstallError('cancelled', 'The download was cancelled.')))));
    const preparing = session.install({ confirmed: true });
    await tick();
    expect(state.phase).toBe('installing');
    session.cancelPrepare();
    await preparing;
    expect(state).toMatchObject({ phase: 'no-model', notice: null });
  });

  it('a recorder that cannot be prepared releases the model again and says why', async () => {
    await session.init();
    fake.setRecorderPrepare(async () => { throw new CaptureError('This browser cannot record at 16000 Hz.'); });
    await session.install({ confirmed: true });
    expect(fake.log).toEqual(['recognizer.install', 'recognizer.prepare', 'recorder.prepare', 'recorder.close', 'recognizer.release']);
    expect(state).toMatchObject({ phase: 'no-model', installed: true, notice: 'This browser cannot record at 16000 Hz.' });
  });

  it('does not record before the model is ready: the microphone is not asked for', async () => {
    await session.init();
    await session.record();
    expect(fake.log).toEqual([]);
    expect(state.phase).toBe('no-model');
  });

  it('records in order: stop playback, microphone, recognizer run, stop, level check, text', async () => {
    await ready();
    fake.log.length = 0;
    await session.record();
    expect(state.phase).toBe('recording');
    expect(playbackStopped).toBe(1);
    expect(fake.captures[0].options.maxSeconds).toBe(MAX_SECONDS);
    expect(session.recordedSeconds()).toBe(1.5);

    const stopping = session.stop();
    await tick();
    expect(state.phase).toBe('recognizing');
    // Speech that fills the recording is handed over whole: the same length, the same samples.
    expect(fake.runs[0].samples).toHaveLength(fake.captures[0].samples.length);
    expect(Math.max(...Array.from(fake.runs[0].samples!, (value, index) => Math.abs(value - fake.captures[0].samples[index])))).toBeLessThan(0.001);
    fake.runs[0].resolve({ text: '  Let me explain. ', uncertainty: null, audioSeconds: 2, elapsedMs: 310 });
    await stopping;

    expect(fake.log).toEqual(['recorder.start', 'recognizer.begin', 'capture.stop', 'recognizer.finish']);
    expect(history).toEqual(['starting', 'recording', 'recognizing', 'ready']);
    expect(state.outcome).toEqual({ kind: 'heard', text: 'Let me explain.', recordedSeconds: 2, processedSeconds: 2, elapsedMs: 310 });
    expect(session.recordedSeconds()).toBe(0);
  });

  it('retry: a new recording clears the last result and gives a new one', async () => {
    await ready();
    await recordAndHear('first');
    expect(state.outcome).toMatchObject({ kind: 'heard', text: 'first' });

    await session.record();
    expect(state).toMatchObject({ phase: 'recording', outcome: null });
    const stopping = session.stop();
    await tick();
    last(fake.runs).resolve({ text: 'second', uncertainty: null, audioSeconds: 2, elapsedMs: 1 });
    await stopping;
    expect(state.outcome).toMatchObject({ kind: 'heard', text: 'second' });
    expect(fake.captures).toHaveLength(2);
  });

  it('a recognition without words is its own result: it is not a text, and not a failure', async () => {
    await ready();
    await recordAndHear('   ');
    expect(state.outcome).toEqual({ kind: 'empty', recordedSeconds: 2, processedSeconds: 2, elapsedMs: 310 });
  });

  it('does not ask the recognizer about a recording that fails the level checks', async () => {
    for (const [samples, problem] of [
      [speech(0.5), 'too-short'],
      [speech(2, 3).map((value) => Math.max(-1, Math.min(1, value))), 'clipped']
    ] as const) {
      fake = fakes();
      create();
      await ready();
      await session.record();
      fake.captures[0].samples = samples as Float32Array;
      await session.stop();
      expect(state).toMatchObject({ phase: 'ready', outcome: { kind: 'unable', message: LEVEL_MESSAGES[problem] } });
      expect(fake.log).not.toContain('recognizer.finish');
      expect(fake.runs[0].cancelled).toBe(true);
    }
  });

  it('R2: a recording without usable sound activity is its own result, and the recognizer is not asked', async () => {
    const click = new Float32Array(2 * SAMPLE_RATE);
    for (let index = 16000; index < 16040; index += 1) click[index] = 0.5;
    for (const [samples, reason, words] of [
      [new Float32Array(2 * SAMPLE_RATE), 'quiet', LEVEL_MESSAGES.silence],
      [hum(2), 'steady', 'a steady sound, such as a hum or a fan'],
      [click, 'brief', 'only very short sounds, such as a click']
    ] as const) {
      fake = fakes();
      create();
      await ready();
      await session.record();
      fake.captures[0].samples = samples as Float32Array;
      await session.stop();
      expect(state).toMatchObject({ phase: 'ready', outcome: { kind: 'no-activity', reason, recordedSeconds: 2 } });
      expect(state.outcome).toMatchObject({ message: expect.stringContaining(words) });
      // Not a word about the speaker.
      expect(JSON.stringify(state.outcome)).not.toMatch(/wrong|incorrect|mistake|score|pronunciation/i);
      expect(fake.log).not.toContain('recognizer.finish');
      expect(fake.runs[0].samples).toBeNull();
      expect(fake.runs[0].cancelled).toBe(true);
    }
  });

  it('R2: the silence before and after the speech does not reach the recognizer, and the times say so', async () => {
    await ready();
    await session.record();
    // Three seconds of silence, 1.6 s of speech, two seconds of silence.
    fake.captures[0].samples = speechLike(6.6, { lead: 3, tail: 2 });
    const stopping = session.stop();
    await tick();
    const given = fake.runs[0].samples!;
    // 0.3 s is kept on each side of the speech.
    expect(given.length / SAMPLE_RATE).toBeGreaterThan(2.15);
    expect(given.length / SAMPLE_RATE).toBeLessThan(2.25);
    fake.runs[0].resolve({ text: 'Let me explain.', uncertainty: null, audioSeconds: given.length / SAMPLE_RATE, elapsedMs: 250 });
    await stopping;
    expect(state.outcome).toMatchObject({ kind: 'heard', text: 'Let me explain.', recordedSeconds: 6.6, elapsedMs: 250 });
    expect(state.outcome).toMatchObject({ processedSeconds: given.length / SAMPLE_RATE });
  });

  it('ENG-V3-03A: a recording of one word is cut closer before the sound, and a phrase is cut as before', async () => {
    await ready();
    // Two seconds of silence, 0.8 s of sound, 1.5 s of silence: the same recording three times.
    const recording = (): Float32Array => speechLike(4.3, { lead: 2, tail: 1.5 });
    const given: Float32Array[] = [];
    for (const options of [undefined, { oneWord: false }, { oneWord: true }] as const) {
      await session.record(options);
      last(fake.captures).samples = recording();
      const stopping = session.stop();
      await tick();
      given.push(last(fake.runs).samples!);
      last(fake.runs).resolve({ text: 'go', uncertainty: null, audioSeconds: 1, elapsedMs: 100 });
      await stopping;
      expect(state.outcome).toMatchObject({ kind: 'heard', text: 'go', recordedSeconds: 4.3, processedSeconds: last(given).length / SAMPLE_RATE });
    }
    // Without the flag and with "several words": the phrase policy, sample for sample.
    expect(given[1]).toEqual(given[0]);
    // One word: the same end, and a tenth of a second less before the sound.
    expect(given[0].length - given[2].length).toBe(SAMPLE_RATE / 10);
    expect(given[2].length / SAMPLE_RATE).toBeCloseTo(1.3, 1);
    const tail = (samples: Float32Array): number[] => [...samples.slice(-2000, -200)];
    expect(tail(given[2])).toEqual(tail(given[0]));
  });

  it('ENG-V3-03A: the flag of one recording does not stay for the next one', async () => {
    await ready();
    const lengths: number[] = [];
    for (const options of [{ oneWord: true }, undefined] as const) {
      await session.record(options);
      last(fake.captures).samples = speechLike(4.3, { lead: 2, tail: 1.5 });
      const stopping = session.stop();
      await tick();
      lengths.push(last(fake.runs).samples!.length);
      last(fake.runs).resolve({ text: 'go', uncertainty: null, audioSeconds: 1, elapsedMs: 100 });
      await stopping;
    }
    expect(lengths[1] - lengths[0]).toBe(SAMPLE_RATE / 10);
  });

  it('RC1 F3: normalized combined targets select the actual phrase preprocessing and capture minimum', async () => {
    await ready();
    for (const [text, word] of [['pen', true], ['yes/no', false], ['one,two', false], ["don't", true], ['event-driven', true]] as const) {
      const options = { oneWord: wordCount(text) === 1 };
      expect(options.oneWord, text).toBe(word);
      const samples = speechLike(4.3, { lead: 2, tail: 1.5 });
      await session.record(options);
      last(fake.captures).samples = samples;
      const stopping = session.stop();
      await tick();
      expect(last(fake.runs).samples, text).toEqual(prepareForRecognition(samples, word ? WORD_POLICY : PHRASE_POLICY).samples);
      last(fake.runs).resolve({ text: 'independent answer', uncertainty: null, audioSeconds: 1, elapsedMs: 1 });
      await stopping;

      await session.record(options);
      last(fake.captures).samples = speech(.8);
      const short = session.stop();
      await tick();
      if (word) {
        expect(last(fake.runs).samples, text).toHaveLength(.8 * SAMPLE_RATE);
        last(fake.runs).resolve({ text: 'independent answer', uncertainty: null, audioSeconds: .8, elapsedMs: 1 });
      } else {
        expect(last(fake.runs).samples, text).toBeNull();
        expect(state.outcome, text).toEqual({ kind: 'unable', message: LEVEL_MESSAGES['too-short'] });
      }
      await short;
    }
  });

  it('ENG-V3-03A: a recording of one word may be shorter than a second, and a phrase may not', async () => {
    await ready();
    // 0.8 s: refused for a phrase, as before, and recognized for one word. It is handed over whole.
    await session.record();
    last(fake.captures).samples = speech(0.8);
    await session.stop();
    expect(state.outcome).toEqual({ kind: 'unable', message: LEVEL_MESSAGES['too-short'] });
    expect(last(fake.runs).samples).toBeNull();

    await session.record({ oneWord: true });
    last(fake.captures).samples = speech(0.8);
    const stopping = session.stop();
    await tick();
    expect(last(fake.runs).samples).toHaveLength(0.8 * SAMPLE_RATE);
    last(fake.runs).resolve({ text: 'Go.', uncertainty: null, audioSeconds: 0.8, elapsedMs: 90 });
    await stopping;
    expect(state.outcome).toMatchObject({ kind: 'heard', text: 'Go.', recordedSeconds: 0.8, processedSeconds: 0.8 });

    // Below the least length of a word it is refused too, with a message about a word.
    await session.record({ oneWord: true });
    last(fake.captures).samples = speech(MIN_WORD_SECONDS - 0.05);
    await session.stop();
    expect(state.outcome).toEqual({ kind: 'unable', message: WORD_TOO_SHORT_MESSAGE });
    expect(WORD_TOO_SHORT_MESSAGE).toBe('The recording is shorter than 0.6 seconds. Record the whole word.');
    expect(last(fake.runs).samples).toBeNull();

    // The shorter length does not stay for the next recording.
    await session.record();
    last(fake.captures).samples = speech(0.8);
    await session.stop();
    expect(state.outcome).toEqual({ kind: 'unable', message: LEVEL_MESSAGES['too-short'] });
  });

  it('ENG-V3-03A: one word changes no other check: silence, a hum and a very short recording end without the recognizer, which gets nothing of the text', async () => {
    await ready();
    for (const [samples, kind] of [[new Float32Array(SAMPLE_RATE * 2), 'no-activity'], [hum(2), 'no-activity'], [speech(0.5), 'unable']] as const) {
      await session.record({ oneWord: true });
      last(fake.captures).samples = samples;
      await session.stop();
      expect(state.outcome).toMatchObject({ kind });
      expect(last(fake.runs).samples).toBeNull();
    }
    // What a recorder is started with holds nothing about the text either.
    expect(Object.keys(last(fake.captures).options).sort()).toEqual(['deviceId', 'maxSeconds', 'onLimit', 'onLost', 'signal']);
  });

  it('R2: a constant offset is removed before the recognizer gets the recording', async () => {
    await ready();
    await session.record();
    fake.captures[0].samples = speech(2).map((value) => value + 0.1);
    const stopping = session.stop();
    await tick();
    const given = fake.runs[0].samples!;
    expect(Math.abs(given.reduce((sum, value) => sum + value, 0) / given.length)).toBeLessThan(0.0001);
    last(fake.runs).resolve({ text: 'ok', uncertainty: null, audioSeconds: 2, elapsedMs: 1 });
    await stopping;
    expect(state.outcome).toMatchObject({ kind: 'heard', text: 'ok' });
  });

  it('R2: a recording that cannot be prepared is a technical failure, and the recognizer is not asked', async () => {
    await ready();
    await session.record();
    const broken = speech(2);
    broken[100] = Number.NaN;
    fake.captures[0].samples = broken;
    await session.stop();
    expect(state).toMatchObject({ phase: 'ready', outcome: { kind: 'failed', message: 'The recording could not be prepared for the recognizer: The recording holds a value that is not a number.' } });
    expect(fake.log).not.toContain('recognizer.finish');
    expect(fake.runs[0].cancelled).toBe(true);
  });

  it('R2: lists the microphones without asking for one, and follows a device that comes or goes', async () => {
    await session.init();
    await tick();
    expect(state).toMatchObject({ microphones: [BUILT_IN, HEADSET], chosenMicrophone: null, activeMicrophone: null });
    expect(fake.log).toEqual([]);

    fake.setDevices([BUILT_IN]);
    await tick();
    expect(state.microphones).toEqual([BUILT_IN]);
    await session.refreshMicrophones();
    expect(state.microphones).toEqual([BUILT_IN]);

    expect(fake.deviceListeners()).toBe(1);
    session.dispose();
    expect(fake.deviceListeners()).toBe(0);
  });

  it('R2: names the microphone that is recorded, and keeps the name after the recording', async () => {
    await ready();
    expect(state.activeMicrophone).toBeNull();
    await session.record();
    expect(fake.captures[0].options.deviceId).toBeNull();
    expect(state.activeMicrophone).toEqual({ label: 'Built-in microphone', deviceId: 'built-in' });
    session.cancel();
    expect(state.activeMicrophone).toEqual({ label: 'Built-in microphone', deviceId: 'built-in' });
  });

  it('R2: records from the chosen microphone, and the choice is the learner\'s alone', async () => {
    await ready();
    session.chooseMicrophone('headset');
    expect(state.chosenMicrophone).toBe('headset');
    await session.record();
    expect(fake.captures[0].options.deviceId).toBe('headset');
    expect(state.activeMicrophone).toEqual({ label: 'Headset microphone', deviceId: 'headset' });

    // Not while a recording runs: the recording would be from another microphone than the screen says.
    session.chooseMicrophone('built-in');
    expect(state.chosenMicrophone).toBe('headset');
    session.cancel();

    session.chooseMicrophone(null);
    expect(state.chosenMicrophone).toBeNull();
    await session.record();
    expect(fake.captures[1].options.deviceId).toBeNull();
  });

  it('R2: a chosen microphone that is gone fails the recording, and the choice is not changed', async () => {
    await ready();
    session.chooseMicrophone('headset');
    fake.setDevices([BUILT_IN]);
    await tick();
    expect(state).toMatchObject({ microphones: [BUILT_IN], chosenMicrophone: 'headset' });

    const refusal = 'The microphone that you chose is not available. It may have been unplugged. No other microphone was used in its place. Choose another microphone, then record again.';
    fake.setStartCapture(async () => { throw new CaptureError(refusal); });
    await session.record();
    expect(state).toMatchObject({ phase: 'ready', chosenMicrophone: 'headset', activeMicrophone: null, outcome: { kind: 'unable', message: refusal } });
    expect(fake.captures).toHaveLength(0);
    expect(fake.runs).toHaveLength(0);
  });

  it('R2: the input level is the recorder\'s while recording, and nothing otherwise', async () => {
    await ready();
    fake.setLevel(0.4);
    expect(session.inputLevel()).toBe(0);
    await session.record();
    expect(session.inputLevel()).toBe(0.4);
    session.cancel();
    expect(session.inputLevel()).toBe(0);
  });

  it('stops by itself at the time limit and gives no result for that recording', async () => {
    await ready();
    await session.record();
    fake.captures[0].options.onLimit();
    await tick();
    expect(fake.captures[0].stopped).toBe(true);
    expect(state).toMatchObject({ phase: 'ready', outcome: { kind: 'unable', message: LEVEL_MESSAGES['too-long'] } });
    expect(fake.log).not.toContain('recognizer.finish');
  });

  it('a microphone that is refused, or that stops by itself, ends the attempt with the reason', async () => {
    await ready();
    fake.setStartCapture(async () => { throw new CaptureError('The microphone was not allowed. Allow it for this page in the browser, then record again.'); });
    await session.record();
    expect(state).toMatchObject({ phase: 'ready', outcome: { kind: 'unable', message: 'The microphone was not allowed. Allow it for this page in the browser, then record again.' } });
    expect(fake.runs).toHaveLength(0);

    fake.setStartCapture(null);
    await session.record();
    fake.captures[0].options.onLost();
    expect(fake.captures[0].cancelled).toBe(true);
    expect(state).toMatchObject({ phase: 'ready', outcome: { kind: 'unable', message: 'The microphone stopped. Record again.' } });
  });

  it('cancel while recording releases the microphone and leaves no result', async () => {
    await ready();
    await session.record();
    session.cancel();
    expect(fake.captures[0].cancelled).toBe(true);
    expect(fake.runs[0].cancelled).toBe(true);
    expect(state).toMatchObject({ phase: 'ready', outcome: null });
    // Stop after a cancel does nothing.
    await session.stop();
    expect(fake.captures[0].stopped).toBe(false);
  });

  it('cancel while the browser asks for the microphone: the microphone is released as soon as it arrives', async () => {
    await ready();
    let grant: () => void = () => undefined;
    fake.setStartCapture(() => new Promise<void>((resolve) => { grant = resolve; }));
    const recording = session.record();
    await tick();
    expect(state.phase).toBe('starting');
    session.cancel();
    expect(state.phase).toBe('ready');
    grant();
    await recording;
    expect(fake.captures[0].cancelled).toBe(true);
    expect(fake.runs).toHaveLength(0);
    expect(state.phase).toBe('ready');
  });

  it('drops a result that arrives after a cancel', async () => {
    await ready();
    await session.record();
    const stopping = session.stop();
    await tick();
    expect(state.phase).toBe('recognizing');
    session.cancel();
    expect(state).toMatchObject({ phase: 'ready', outcome: null });
    fake.runs[0].resolve({ text: 'late', uncertainty: null, audioSeconds: 2, elapsedMs: 1 });
    await stopping;
    await tick();
    expect(state.outcome).toBeNull();
  });

  it('drops the result of an earlier recording when a new one has started', async () => {
    await ready();
    await session.record();
    const first = session.stop();
    await tick();
    session.cancel();
    await session.record();
    fake.runs[0].resolve({ text: 'old', uncertainty: null, audioSeconds: 2, elapsedMs: 1 });
    await first;
    await tick();
    expect(state).toMatchObject({ phase: 'recording', outcome: null });
  });

  it('a recognizer failure is reported as a technical failure, and the model\'s state is read again', async () => {
    await ready();
    await session.record();
    const stopping = session.stop();
    await tick();
    fake.setState({ status: 'installed' });
    fake.runs[0].reject(new Error('out of memory'));
    await stopping;
    expect(state).toMatchObject({ phase: 'no-model', installed: true, outcome: { kind: 'failed', message: 'The recognizer failed: out of memory' } });
  });

  it('a hidden page ends a recording and releases the microphone, and leaves a recognition alone', async () => {
    await ready();
    await session.record();
    session.pageHidden();
    expect(fake.captures[0].cancelled).toBe(true);
    expect(state).toMatchObject({ phase: 'ready', outcome: { kind: 'unable', message: 'The recording was stopped because the page was hidden. Record again.' } });

    await session.record();
    const stopping = session.stop();
    await tick();
    session.pageHidden();
    expect(state.phase).toBe('recognizing');
    last(fake.runs).resolve({ text: 'kept', uncertainty: null, audioSeconds: 2, elapsedMs: 1 });
    await stopping;
    expect(state.outcome).toMatchObject({ kind: 'heard', text: 'kept' });
  });

  it('another phrase clears the last result', async () => {
    await ready();
    await recordAndHear('first');
    session.clearOutcome();
    expect(state.outcome).toBeNull();
  });

  it('deleting the model ends a recording, closes the recorder and returns to "no model"', async () => {
    await ready();
    await session.record();
    fake.log.length = 0;
    await session.removeModel();
    expect(fake.captures[0].cancelled).toBe(true);
    expect(fake.log).toEqual(['capture.cancel', 'recorder.close', 'recognizer.remove']);
    expect(state).toMatchObject({ phase: 'no-model', installed: false, outcome: null });
  });

  it('leaving the screen releases the microphone, the recorder and the model, and nothing is reported afterwards', async () => {
    await ready();
    await session.record();
    const stopping = session.stop();
    await tick();
    fake.log.length = 0;
    const before = state;
    session.dispose();
    expect(fake.log).toEqual(['recorder.close', 'recognizer.release']);
    expect(fake.runs[0].cancelled).toBe(true);
    fake.runs[0].resolve({ text: 'late', uncertainty: null, audioSeconds: 2, elapsedMs: 1 });
    await stopping;
    await tick();
    expect(state).toBe(before);
  });

  it('leaving while the browser asks for the microphone releases it when it arrives', async () => {
    await ready();
    let grant: () => void = () => undefined;
    fake.setStartCapture(() => new Promise<void>((resolve) => { grant = resolve; }));
    const recording = session.record();
    await tick();
    session.dispose();
    grant();
    await recording;
    expect(fake.captures[0].cancelled).toBe(true);
  });
});
