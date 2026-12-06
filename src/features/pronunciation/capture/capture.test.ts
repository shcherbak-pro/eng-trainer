import { beforeEach, expect, it } from 'vitest';
import { describeExperimental } from '../../../test/product';
import { fakeAudio } from '../testing';
import { CaptureError, createRecorder, type CaptureOptions } from './capture';
import { LEVEL_MESSAGES, MAX_SECONDS, MIN_SECONDS, MIN_WORD_SECONDS, SAMPLE_RATE, WORD_TOO_SHORT_MESSAGE, checkLevels } from './levels';

/**
 * Microphone recording with a fake microphone and a fake audio context (ENG-V3-02,
 * stage A): when the microphone is asked for, and that it is always released.
 */
const tone = (length: number, level = 0.2): Float32Array => Float32Array.from({ length }, (_, index) => Math.sin(index / 5) * level);

describeExperimental('recording levels', () => {
  it('accepts ordinary speech levels', () => {
    const report = checkLevels(tone(2 * SAMPLE_RATE));
    expect(report.problem).toBeNull();
    expect(report.seconds).toBe(2);
    expect(report.peak).toBeGreaterThan(0.19);
  });

  it('names the problem: too short, silence, clipped, too long', () => {
    expect(checkLevels(tone(SAMPLE_RATE * MIN_SECONDS - 1)).problem).toBe('too-short');
    expect(checkLevels(tone(SAMPLE_RATE * MIN_SECONDS)).problem).toBeNull();
    expect(checkLevels(new Float32Array(2 * SAMPLE_RATE)).problem).toBe('silence');
    expect(checkLevels(tone(2 * SAMPLE_RATE, 0.019)).problem).toBe('silence');
    expect(checkLevels(tone(2 * SAMPLE_RATE, 1.5).map((value) => Math.max(-1, Math.min(1, value)))).problem).toBe('clipped');
    // A recording that was stopped by the time limit is not recognized, whatever it holds.
    expect(checkLevels(tone(MAX_SECONDS * SAMPLE_RATE), true).problem).toBe('too-long');
  });

  it('ENG-V3-03A: the least length can be named, and is one second when it is not', () => {
    expect(MIN_SECONDS).toBe(1);
    expect(MIN_WORD_SECONDS).toBe(0.6);
    const short = tone(SAMPLE_RATE * 0.8);
    expect(checkLevels(short).problem).toBe('too-short');
    expect(checkLevels(short, false, MIN_SECONDS).problem).toBe('too-short');
    expect(checkLevels(short, false, MIN_WORD_SECONDS).problem).toBeNull();
    expect(checkLevels(tone(SAMPLE_RATE * MIN_WORD_SECONDS - 1), false, MIN_WORD_SECONDS).problem).toBe('too-short');
    expect(checkLevels(tone(SAMPLE_RATE * MIN_WORD_SECONDS), false, MIN_WORD_SECONDS).problem).toBeNull();
    // The other checks do not move with it.
    expect(checkLevels(new Float32Array(SAMPLE_RATE * 0.8), false, MIN_WORD_SECONDS).problem).toBe('silence');
    expect(checkLevels(tone(SAMPLE_RATE * 0.8, 1.5).map((value) => Math.max(-1, Math.min(1, value))), false, MIN_WORD_SECONDS).problem).toBe('clipped');
    expect(checkLevels(tone(MAX_SECONDS * SAMPLE_RATE), true, MIN_WORD_SECONDS).problem).toBe('too-long');
    expect(WORD_TOO_SHORT_MESSAGE).not.toMatch(/wrong|incorrect|mistake|score|pronunciation/i);
  });

  it('allows a few loud samples: a single peak is not distortion', () => {
    const samples = tone(2 * SAMPLE_RATE);
    for (let index = 0; index < 100; index += 1) samples[index * 7] = 1;
    expect(checkLevels(samples).problem).toBeNull();
    expect(checkLevels(new Float32Array(0)).problem).toBe('too-short');
  });

  it('has a message for the learner for every problem, without a judgement of the speaker', () => {
    expect(Object.keys(LEVEL_MESSAGES).sort()).toEqual(['clipped', 'silence', 'too-long', 'too-short']);
    for (const message of Object.values(LEVEL_MESSAGES)) expect(message).not.toMatch(/wrong|incorrect|mistake|score|pronunciation/i);
  });
});

describeExperimental('recorder', () => {
  let audio: ReturnType<typeof fakeAudio>;
  let limits: number;
  let lost: number;
  const options = (): CaptureOptions => ({ maxSeconds: 2, onLimit: () => { limits += 1; }, onLost: () => { lost += 1; } });

  beforeEach(() => {
    audio = fakeAudio();
    limits = 0;
    lost = 0;
  });

  it('prepare loads the recorder\'s script into a paused 16 kHz context, once, without touching the microphone', async () => {
    const recorder = createRecorder(audio.environment);
    await recorder.prepare();
    await recorder.prepare();
    expect(audio.log).toEqual(['createContext 16000', 'addModule /eng-trainer/v3/assets/pcm-collector.worklet-abc.js', 'context.suspend']);
    expect(audio.contexts[0].state).toBe('suspended');
  });

  it('refuses to record before it is prepared, and does not ask for the microphone', async () => {
    const recorder = createRecorder(audio.environment);
    await expect(recorder.start(options())).rejects.toThrow('The recorder is not prepared.');
    expect(audio.log).toEqual([]);
  });

  it('asks for the microphone only on start, for audio only, and loads nothing then', async () => {
    const recorder = createRecorder(audio.environment);
    await recorder.prepare();
    audio.log.length = 0;
    const capture = await recorder.start(options());
    expect(audio.log).toEqual(['getUserMedia {"audio":{"channelCount":1},"video":false}', 'context.resume', 'source.connect']);
    expect(audio.log.some((line) => line.startsWith('addModule'))).toBe(false);
    expect(capture.track).toBe(audio.tracks[0]);
    expect(audio.collectors[0].connected).toBe(true);
  });

  it('stop returns the samples in order and releases everything', async () => {
    const recorder = createRecorder(audio.environment);
    await recorder.prepare();
    const capture = await recorder.start(options());
    audio.hear(Float32Array.from([0.1, 0.2]));
    audio.hear(Float32Array.from([0.3]));
    expect(capture.seconds()).toBeCloseTo(3 / SAMPLE_RATE);

    const samples = await capture.stop();
    expect([...samples].map((value) => Math.round(value * 10))).toEqual([1, 2, 3]);
    expect(audio.tracks[0].stopped).toBe(true);
    expect(audio.collectors[0].connected).toBe(false);
    expect(audio.collectors[0].port.onmessage).toBeNull();
    expect(audio.contexts[0].state).toBe('suspended');
    // Late blocks are ignored, and a second stop or cancel does nothing more.
    audio.hear(Float32Array.from([0.9]));
    expect(capture.seconds()).toBe(0);
    capture.cancel();
    expect(audio.log.filter((line) => line === 'track.stop')).toHaveLength(1);
  });

  it('cancel releases the microphone and drops the samples', async () => {
    const recorder = createRecorder(audio.environment);
    await recorder.prepare();
    const capture = await recorder.start(options());
    audio.hear(tone(100));
    capture.cancel();
    expect(audio.tracks[0].stopped).toBe(true);
    expect(audio.contexts[0].state).toBe('suspended');
    expect(await capture.stop()).toHaveLength(0);
  });

  it('reports the time limit once and never returns more than the limit', async () => {
    const recorder = createRecorder(audio.environment);
    await recorder.prepare();
    const capture = await recorder.start(options());
    audio.hear(tone(SAMPLE_RATE));
    expect(limits).toBe(0);
    audio.hear(tone(SAMPLE_RATE + 500));
    audio.hear(tone(500));
    expect(limits).toBe(1);
    expect(capture.seconds()).toBe(2);
    expect(await capture.stop()).toHaveLength(2 * SAMPLE_RATE);
  });

  it('reports a microphone that ends by itself, but not one that the recorder stopped', async () => {
    const recorder = createRecorder(audio.environment);
    await recorder.prepare();
    const capture = await recorder.start(options());
    audio.tracks[0].onended?.();
    expect(lost).toBe(1);
    capture.cancel();
    expect(audio.tracks[0].onended).toBeNull();
  });

  it('a refused or missing microphone is explained, and nothing is left running', async () => {
    const recorder = createRecorder(audio.environment);
    await recorder.prepare();
    for (const [name, message] of [
      ['NotAllowedError', 'The microphone was not allowed. Allow it for this page in the browser, then record again.'],
      ['NotFoundError', 'No microphone was found.'],
      ['NotReadableError', 'The microphone could not be started. Another program may be using it.']
    ]) {
      audio.setMicrophone(async () => { throw new DOMException('refused', name); });
      const failure = await recorder.start(options()).catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(CaptureError);
      expect((failure as CaptureError).message).toBe(message);
    }
    expect(audio.tracks).toHaveLength(0);
    expect(audio.contexts[0].state).toBe('suspended');
    expect(audio.collectors).toHaveLength(0);
  });

  it('a microphone that is granted after the recording was cancelled is stopped at once', async () => {
    const recorder = createRecorder(audio.environment);
    await recorder.prepare();
    let grant: (stream: MediaStream) => void = () => undefined;
    audio.setMicrophone(() => new Promise<MediaStream>((resolve) => { grant = resolve; }));
    const starting = recorder.start(options());
    // The screen is left while the browser still asks for permission.
    recorder.close();
    grant(audio.stream());
    await expect(starting).rejects.toThrow('The recording was cancelled.');
    expect(audio.tracks[0].stopped).toBe(true);
    expect(audio.collectors).toHaveLength(0);
  });

  it('a new recording releases one that is still running', async () => {
    const recorder = createRecorder(audio.environment);
    await recorder.prepare();
    await recorder.start(options());
    await recorder.start(options());
    expect(audio.tracks.map((track) => track.stopped)).toEqual([true, false]);
  });

  it('close releases the microphone and ends the audio context; a later prepare makes a new one', async () => {
    const recorder = createRecorder(audio.environment);
    await recorder.prepare();
    await recorder.start(options());
    recorder.close();
    expect(audio.tracks[0].stopped).toBe(true);
    expect(audio.contexts[0].state).toBe('closed');
    await expect(recorder.start(options())).rejects.toThrow('The recorder is not prepared.');

    await recorder.prepare();
    expect(audio.contexts).toHaveLength(2);
    expect(audio.contexts[1].state).toBe('suspended');
  });

  it('a recorder script that cannot be loaded, or a browser without 16 kHz, fails the preparation and closes the context', async () => {
    audio.failModule();
    const recorder = createRecorder(audio.environment);
    await expect(recorder.prepare()).rejects.toThrow('The recorder could not be prepared: the script could not be loaded');
    expect(audio.contexts[0].state).toBe('closed');

    const other = fakeAudio();
    other.setSampleRate(48000);
    await expect(createRecorder(other.environment).prepare()).rejects.toThrow('This browser cannot record at 16000 Hz.');
    expect(other.contexts[0].state).toBe('closed');
    expect(other.log.some((line) => line.startsWith('getUserMedia'))).toBe(false);
  });

  // ENG-V3-02A-R2: which microphone, and how much sound arrives.
  const HEADSET = { deviceId: 'headset', label: 'Headset microphone' };
  const BUILT_IN = { deviceId: 'built-in', label: 'Built-in microphone' };
  const UNAVAILABLE = 'The microphone that you chose is not available. It may have been unplugged. No other microphone was used in its place. Choose another microphone, then record again.';

  it('R2: says which microphone it records: the label and the device of the track that the browser gave', async () => {
    const recorder = createRecorder(audio.environment);
    await recorder.prepare();
    const capture = await recorder.start(options());
    expect(capture.microphone).toEqual({ label: 'Built-in microphone', deviceId: 'built-in' });

    // A browser that names neither: the recording works, and nothing is made up.
    audio.setMicrophone(async () => audio.stream({ label: '' }));
    expect((await recorder.start(options())).microphone).toEqual({ label: '', deviceId: null });
  });

  it('R2: asks for a chosen microphone exactly, and for nothing else', async () => {
    audio.setInputs([BUILT_IN, HEADSET]);
    audio.setMicrophone(async () => audio.stream(HEADSET));
    const recorder = createRecorder(audio.environment);
    await recorder.prepare();
    audio.log.length = 0;
    const capture = await recorder.start({ ...options(), deviceId: 'headset' });
    expect(audio.log[0]).toBe('getUserMedia {"audio":{"channelCount":1,"deviceId":{"exact":"headset"}},"video":false}');
    expect(audio.log.filter((line) => line.startsWith('getUserMedia'))).toHaveLength(1);
    expect(capture.microphone).toEqual({ label: 'Headset microphone', deviceId: 'headset' });

    // No choice, said in either way, is the plain request: the browser chooses.
    for (const deviceId of [null, undefined]) {
      audio.log.length = 0;
      await recorder.start({ ...options(), deviceId });
      expect(audio.log.filter((line) => line.startsWith('getUserMedia'))).toEqual(['getUserMedia {"audio":{"channelCount":1},"video":false}']);
    }
  });

  it('R2: a chosen microphone that the browser cannot give fails the recording: no second request, no other microphone', async () => {
    const recorder = createRecorder(audio.environment);
    await recorder.prepare();
    for (const [name, message] of [
      ['OverconstrainedError', UNAVAILABLE],
      ['NotFoundError', UNAVAILABLE],
      ['NotReadableError', 'The microphone that you chose could not be started. Another program may be using it. No other microphone was used in its place.'],
      ['NotAllowedError', 'The microphone was not allowed. Allow it for this page in the browser, then record again.']
    ]) {
      audio.log.length = 0;
      // As a browser answers an exact request that it cannot meet. A plain request would succeed.
      audio.setMicrophone(async (constraints) => {
        if (typeof constraints.audio === 'object' && constraints.audio.deviceId) throw new DOMException('refused', name);
        return audio.stream();
      });
      const failure = await recorder.start({ ...options(), deviceId: 'headset' }).catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(CaptureError);
      expect((failure as CaptureError).message).toBe(message);
      expect(audio.log.filter((line) => line.startsWith('getUserMedia'))).toEqual(['getUserMedia {"audio":{"channelCount":1,"deviceId":{"exact":"headset"}},"video":false}']);
    }
    expect(audio.tracks).toHaveLength(0);
    expect(audio.collectors).toHaveLength(0);
    expect(audio.contexts[0].state).toBe('suspended');
  });

  it('R2: a browser that answers a choice with another microphone is not trusted: the track is stopped, and nothing is recorded', async () => {
    audio.setInputs([BUILT_IN, HEADSET]);
    // The browser ignores the exact request and hands over its own first device.
    audio.setMicrophone(async () => audio.stream(BUILT_IN));
    const recorder = createRecorder(audio.environment);
    await recorder.prepare();
    const failure = await recorder.start({ ...options(), deviceId: 'headset' }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(CaptureError);
    expect((failure as CaptureError).message).toBe(UNAVAILABLE);
    expect(audio.tracks).toHaveLength(1);
    expect(audio.tracks[0].stopped).toBe(true);
    expect(audio.collectors).toHaveLength(0);
    expect(audio.contexts[0].state).toBe('suspended');
  });

  it('R2: reports the level of the sound that arrives: the recent peak, which falls when the sound ends', async () => {
    const recorder = createRecorder(audio.environment);
    await recorder.prepare();
    const capture = await recorder.start(options());
    expect(capture.level()).toBe(0);
    const block = (level: number): Float32Array => new Float32Array(128).fill(level);

    audio.hear(block(0.25));
    expect(capture.level()).toBeCloseTo(0.25, 5);
    audio.hear(block(-0.5));
    expect(capture.level()).toBeCloseTo(0.5, 5);
    // Silence: the level falls by a tenth with every block, 8 ms. After a tenth of a second little is left.
    audio.hear(block(0));
    expect(capture.level()).toBeCloseTo(0.45, 5);
    for (let blocks = 0; blocks < 12; blocks += 1) audio.hear(block(0));
    expect(capture.level()).toBeLessThan(0.15);
    for (let blocks = 0; blocks < 100; blocks += 1) audio.hear(block(0));
    expect(capture.level()).toBeLessThan(0.001);
    // Never more than 1, whatever the browser delivers.
    audio.hear(block(3));
    expect(capture.level()).toBe(1);

    // The level changes nothing in the recording, and there is none after the recording.
    const samples = await capture.stop();
    expect(samples).toHaveLength(128 * 116);
    expect(samples[0]).toBeCloseTo(0.25, 5);
    expect(samples[samples.length - 1]).toBe(3);
    expect(capture.level()).toBe(0);
  });

  it('R2: lists the microphones without asking for one, and gives an empty list where the browser cannot say', async () => {
    audio.setInputs([BUILT_IN, HEADSET]);
    const recorder = createRecorder(audio.environment);
    expect(await recorder.microphones()).toEqual([BUILT_IN, HEADSET]);
    expect(audio.lists()).toBe(1);
    // Nothing was opened: no context, no microphone.
    expect(audio.log).toEqual([]);

    audio.failList();
    expect(await recorder.microphones()).toEqual([]);
  });

  it('R2: tells when a device comes or goes, until the listener is taken away', async () => {
    const recorder = createRecorder(audio.environment);
    let changes = 0;
    const forget = recorder.onMicrophonesChanged(() => { changes += 1; });
    audio.setInputs([BUILT_IN, HEADSET]);
    expect(changes).toBe(1);
    forget();
    expect(audio.deviceListeners()).toBe(0);
    audio.setInputs([BUILT_IN]);
    expect(changes).toBe(1);
  });
});
