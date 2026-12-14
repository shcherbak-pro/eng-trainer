import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';
import { describeExperimental } from '../../test/product';
import { CaptureError, CHOSEN_UNAVAILABLE, type Capture, type CaptureOptions, type Recorder } from './capture/capture';
import type { ReferenceSpeech } from './referenceSpeech';
import { createSelfListening } from './selfListening';
import { createShadowing, SHADOW_MESSAGES } from './shadowing';

const delay = (ms: number) => vi.advanceTimersByTimeAsync(ms);
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(yes => { resolve = yes; });
  return { promise, resolve };
}

function setup() {
  let seconds = 0;
  let eligible = true;
  const track = { readyState: 'live', muted: false, onmute: null, getSettings: () => ({ deviceId: 'chosen' }) } as unknown as MediaStreamTrack;
  const source = Float32Array.from({ length: 24000 }, (_, i) => i % 2 ? .25 : -.25);
  const stop = vi.fn<Capture['stop']>(async () => source);
  const capture: Capture = {
    track, microphone: { label: 'fixture', deviceId: 'chosen' },
    stop, cancel: vi.fn(), seconds: () => seconds, level: () => 0
  };
  const request = vi.fn(async (_options: CaptureOptions) => capture);
  const prepare = vi.fn(async (_signal?: AbortSignal) => {});
  const recorder: Recorder = {
    prepare, start: request, close: vi.fn(), microphones: async () => [], onMicrophonesChanged: () => () => {}
  };
  const speak = vi.fn<ReferenceSpeech['speak']>(() => true);
  const voice = {
    speak, stop: vi.fn(), currentVoice: vi.fn<() => string | null>(() => 'voice'), outputPending: vi.fn(() => false),
    dispose: vi.fn(), subscribe: () => () => {}, configure: vi.fn()
  };
  const output = vi.fn((): AudioContext => { throw Error('Unexpected playback'); });
  const listening = createSelfListening(voice, (): boolean => !shadow.active(), output);
  const save = listening.retain;
  const retain = vi.spyOn(listening, 'retain');
  const shadow = createShadowing(recorder, voice, listening, () => eligible);
  const start = () => shadow.start('A whole phrase.', 'chosen', 'voice');
  const phase = () => get(shadow).phase;
  const feed = async (amount = .25) => { seconds += amount; await delay(50); };
  const speakNow = () => speak.mock.calls[speak.mock.calls.length - 1][2]!.started();
  const ended = () => speak.mock.calls[speak.mock.calls.length - 1][1]!('ended');
  async function live() { await shadow.prepare(); await start(); await feed(); speakNow(); }
  function empty() {
    expect(shadow.active()).toBe(false);
    expect(get(listening).seconds).toBeNull();
    expect(output).not.toHaveBeenCalled();
  }
  return { shadow, voice, listening, source, output, prepare, speak, track, request, recorder, capture, stop, retain, save,
    start, phase, feed, speakNow, ended, live, empty, invalidate: () => { eligible = false; } };
}

describeExperimental('Shadowing attempt ownership', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); });

  // Adapted from Astra's retention probe. Silence must be replayable so a
  // person can check their own headphones for audible reference leakage.
  it.each([
    ['one second of silence', () => new Float32Array(16000)],
    ['quiet input', () => Float32Array.from({ length: 32000 }, (_, i) => (i % 7 - 3) * .005)],
    ['one sample below cutoff', () => new Float32Array(319999).fill(.1)]
  ] as const)('retains %s on deliberate Stop', async (_, make) => {
    const x = setup();
    const pcm = make();
    x.stop.mockResolvedValueOnce(pcm);
    await x.live();
    await x.shadow.stop();
    expect(x.retain).toHaveBeenCalledOnce();
    expect(get(x.listening).seconds).toBe(pcm.length / 16000);
    x.listening.analyzePitch();
    expect(get(x.listening).pitch).toBeUndefined();
    expect(x.output).not.toHaveBeenCalled();
  });

  it.each(['input', 'starting'])('Stop during %s cancels without accepting a pre-reference clip', async phase => {
    const x = setup();
    await x.shadow.prepare();
    await x.start();
    if (phase === 'starting') await x.feed();
    expect(x.phase()).toBe(phase);
    await x.shadow.stop();
    if (phase === 'starting') { x.speakNow(); x.ended(); }
    expect(x.stop).not.toHaveBeenCalled();
    expect(x.capture.cancel).toHaveBeenCalledOnce();
    expect(get(x.shadow).error).toBe('');
    x.empty();
  });

  it.each(['muted', 'ended', 'sample cap'])('detects %s even before a device event arrives', async cause => {
    const x = setup();
    await x.live();
    if (cause === 'muted') Object.assign(x.track, { muted: true });
    if (cause === 'ended') Object.assign(x.track, { readyState: 'ended' });
    await x.feed(cause === 'sample cap' ? 20 : .25);
    expect(x.capture.cancel).toHaveBeenCalledOnce();
    expect(get(x.shadow).error).toBeTruthy();
    x.empty();
  });

  // ENG-V3-FINAL-F02: the owner saw one message for every cause. Each cause now has its own,
  // and each still cancels the attempt, releases the microphone and keeps no clip.
  it.each([
    ['muted when acquired', 'mutedAtStart'],
    ['mute event', 'muted'],
    ['muted, seen by the watchdog', 'muted'],
    ['track ended', 'ended'],
    ['track not live', 'ended'],
    ['exercise changed', 'changed'],
    ['another device', 'chosen'],
    ['Stop does not finish', 'finishing'],
    ['invalid samples at Stop', 'unusable'],
    ['exercise changed during Stop', 'changed']
  ] as const)('names the cause: %s', async (cause, key) => {
    const x = setup();
    const early = cause === 'muted when acquired' || cause === 'another device';
    if (cause === 'muted when acquired') Object.assign(x.track, { muted: true });
    if (cause === 'another device') x.track.getSettings = () => ({ deviceId: 'other' });
    await x.shadow.prepare();
    await x.start();
    if (!early) { await x.feed(); x.speakNow(); }
    if (cause === 'mute event') x.track.onmute!.call(x.track, new Event('mute'));
    if (cause === 'muted, seen by the watchdog') { Object.assign(x.track, { muted: true }); await x.feed(); }
    if (cause === 'track ended') x.request.mock.calls[0][0].onLost();
    if (cause === 'track not live') { Object.assign(x.track, { readyState: 'ended' }); await x.feed(); }
    if (cause === 'exercise changed') { x.invalidate(); await x.feed(); }
    if (cause === 'Stop does not finish') {
      x.stop.mockImplementationOnce(() => new Promise<Float32Array>(() => {}));
      void x.shadow.stop();
      await delay(2000);
    }
    if (cause === 'invalid samples at Stop') { x.stop.mockResolvedValueOnce(Float32Array.of(0, Number.NaN)); await x.shadow.stop(); }
    if (cause === 'exercise changed during Stop') { const saving = x.shadow.stop(); x.invalidate(); await saving; }
    expect(get(x.shadow).error).toBe(key === 'chosen' ? CHOSEN_UNAVAILABLE : SHADOW_MESSAGES[key]);
    expect(x.capture.cancel).toHaveBeenCalledOnce();
    expect(x.request.mock.calls[0][0].signal?.aborted).toBe(true);
    if (early) expect(x.speak).not.toHaveBeenCalled();
    x.empty();
  });

  // ENG-V3-FINAL-F02: the owner saw the idle hint next to the error. The hint now waits for the next attempt.
  it('hides the idle hint while a cause is shown', async () => {
    const { mount, unmount, flushSync, tick } = await import('svelte');
    const { default: Controls } = await import('./ShadowingControls.svelte');
    const x = setup();
    Object.assign(x.track, { muted: true });
    await x.shadow.prepare();
    const root = document.createElement('div');
    document.body.append(root);
    const component = mount(Controls, { target: root, props: {
      shadow: x.shadow, start: () => void x.start(), seconds: 0, preview: false, ready: true, hasRecording: false
    } });
    const hint = 'The reference starts when microphone input arrives.';
    try {
      flushSync();
      expect(root.textContent).toContain(hint);
      root.querySelector<HTMLButtonElement>('[data-action="start-shadowing"]')!.click();
      await delay(0);
      await tick();
      expect(root.querySelector('[role="alert"]')?.textContent).toBe(SHADOW_MESSAGES.mutedAtStart);
      expect(root.textContent).not.toContain(hint);
      expect(x.capture.cancel).toHaveBeenCalledOnce();
      x.empty();
    } finally {
      x.shadow.dispose();
      await unmount(component);
      root.remove();
    }
  });

  it('revokes ownership before synchronous speech cancellation calls back', async () => {
    const x = setup();
    await x.live();
    x.voice.stop.mockImplementationOnce(() => x.speak.mock.calls[0][1]!('cancelled'));
    x.shadow.cancel();
    expect(x.capture.cancel).toHaveBeenCalledOnce();
    expect(get(x.shadow).error).toBe('');
    x.empty();
  });

  it('discards a Stop result if the exercise is no longer eligible at completion', async () => {
    const x = setup();
    await x.live();
    const saving = x.shadow.stop();
    x.invalidate();
    await saving;
    expect(x.retain).not.toHaveBeenCalled();
    x.empty();
  });

  it('a mute notification during track release cannot revoke a valid manual Stop', async () => {
    const x = setup();
    await x.live();
    x.stop.mockImplementationOnce(async () => {
      x.track.onmute?.call(x.track, new Event('mute'));
      return x.source;
    });
    await x.shadow.stop();
    expect(get(x.listening).seconds).toBe(1.5);
  });

  it.each(['Escape', 'stall', 'focus elsewhere', 'hidden', 'disabled'])('handles controls and focus on %s', async cause => {
    const { mount, unmount, flushSync, tick } = await import('svelte');
    const { default: Controls } = await import('./ShadowingControls.svelte');
    const x = setup();
    await x.shadow.prepare();
    const root = document.createElement('div');
    const other = document.createElement('button');
    document.body.append(root, other);
    const { fromStore, writable } = await import('svelte/store');
    const ready = fromStore(writable(true));
    const component = mount(Controls, { target: root, props: {
      shadow: x.shadow, start: () => void x.start(), seconds: 0, preview: false, get ready() { return ready.current; }, hasRecording: false
    } });
    const button = (name: string) => root.querySelector<HTMLButtonElement>('[data-action="' + name + '"]')!;
    try {
      flushSync();
      button('start-shadowing').focus();
      button('start-shadowing').click();
      await delay(0);
      expect(document.activeElement).toBe(button('cancel'));
      if (cause === 'focus elsewhere') other.focus();
      if (cause === 'disabled') ready.current = false;
      if (cause === 'hidden') vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      if (cause === 'Escape') {
        await x.feed(); x.speakNow();
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      } else await delay(1500);
      await tick();
      await tick();
      expect(x.capture.cancel).toHaveBeenCalledOnce();
      x.empty();
      if (cause !== 'Escape') expect(root.querySelector('[role="alert"]')?.textContent).toContain('stopped sending');
      if (cause === 'hidden') expect(document.activeElement).not.toBe(button('start-shadowing'));
      else if (cause === 'disabled') {
        expect(button('start-shadowing').disabled).toBe(true);
        expect(document.activeElement).toBe(root.querySelector('[data-record-status]'));
      }
      else expect(document.activeElement).toBe(cause === 'focus elsewhere' ? other : button('start-shadowing'));
    } finally {
      x.shadow.dispose();
      await unmount(component);
      root.remove(); other.remove();
    }
  });

  it('prepares without acquisition, allows only the attempt reference after frames and retains original PCM once', async () => {
    const x = setup();
    await x.start();
    await x.shadow.prepare();
    expect(x.request).not.toHaveBeenCalled();
    await x.start();
    await x.start();
    expect(x.request).toHaveBeenCalledTimes(1);
    expect(x.request.mock.calls[0][0]).toMatchObject({ maxSeconds: 20, deviceId: 'chosen' });
    await delay(400);
    expect(x.speak).not.toHaveBeenCalled();
    expect(x.listening.reference.speak('other')).toBe(false);
    x.listening.play('reference', 'other');
    await x.feed();
    expect(x.phase()).toBe('starting');
    expect(x.speak.mock.calls[0][0]).toBe('A whole phrase.');
    expect(x.speak.mock.calls[0][2]?.voiceId).toBe('voice');
    x.speakNow();
    await x.feed();
    x.ended();
    await x.feed();
    expect(x.phase()).toBe('tail');
    expect(x.speak).toHaveBeenCalledTimes(1);
    expect(x.stop).not.toHaveBeenCalled();
    const copy = x.source.slice();
    let raw: Float32Array | undefined;
    x.retain.mockImplementation(pcm => { raw = pcm.slice(); x.save(pcm); });
    await x.shadow.stop();
    expect(raw).toEqual(copy);
    expect(x.source.every(sample => !sample)).toBe(true);
    expect(get(x.listening).seconds).toBe(1.5);
    expect(x.retain).toHaveBeenCalledOnce();
    expect(x.output).not.toHaveBeenCalled();
    await x.start();
    expect(get(x.listening).seconds).toBeNull();
    x.shadow.leave();
    x.empty();
    expect(x.listening.reference.speak('ordinary preview')).toBe(true);
  });

  it.each(['cancel', 'leave', 'dispose', 'stop', 'timeout'] as const)('revokes pending permission on %s and rejects a late grant', async action => {
    const x = setup();
    const grant = deferred<Capture>();
    x.request.mockReturnValueOnce(grant.promise);
    await x.shadow.prepare();
    const run = x.start();
    if (action === 'timeout') await delay(20000);
    else await x.shadow[action]();
    expect(x.request.mock.calls[0][0].signal?.aborted).toBe(true);
    grant.resolve(x.capture);
    await run;
    expect(x.capture.cancel).toHaveBeenCalledOnce();
    expect(x.speak).not.toHaveBeenCalled();
    x.empty();
  });

  it('cannot rearm on late recorder preparation, including after a timed out load', async () => {
    const x = setup();
    const pending = deferred<void>();
    x.prepare.mockReturnValueOnce(pending.promise);
    const opening = x.shadow.prepare();
    await delay(10000);
    expect(x.phase()).toBe('unavailable');
    expect(x.prepare.mock.calls[0][0]?.aborted).toBe(true);
    x.shadow.dispose();
    pending.resolve();
    await opening;
    await x.shadow.prepare();
    await x.start();
    expect(x.phase()).toBe('off');
    expect(x.request).not.toHaveBeenCalled();
  });

  it('refuses a missing or changed voice before permission and surfaces a denied request', async () => {
    const x = setup();
    await x.shadow.prepare();
    x.voice.outputPending.mockReturnValueOnce(true);
    await x.start();
    expect(get(x.shadow).error).toContain('still stopping');
    x.voice.currentVoice.mockReturnValueOnce(null).mockReturnValueOnce('other');
    await x.start();
    await x.start();
    expect(x.request).not.toHaveBeenCalled();
    x.request.mockRejectedValueOnce(new CaptureError('Permission denied'));
    await x.start();
    expect(get(x.shadow).error).toBe('Permission denied');
    expect(x.speak).not.toHaveBeenCalled();
    x.empty();
  });

  it.each(['wrong input','lost','mute','no frames','stall','refused','timeout','error','missing start','cancel','hidden','sample cap','clock cap'] as const)(
    'drops both operations on %s', async cause => {
      const x = setup();
      if (cause === 'wrong input') x.track.getSettings = () => ({ deviceId: 'other' });
      if (cause === 'refused') x.speak.mockReturnValueOnce(false);
      await x.shadow.prepare();
      await x.start();
      if (cause !== 'no frames') await x.feed();
      if (cause === 'timeout' || cause === 'clock cap') {
        if (cause === 'clock cap') x.speakNow();
        for (let step = 0; step < (cause === 'timeout' ? 82 : 402); step++) await x.feed(.01);
      } else if (cause === 'missing start') x.ended();
      else if (cause === 'error') x.speak.mock.calls[0][1]!('failed');
      else if (cause !== 'refused' && cause !== 'wrong input' && cause !== 'no frames') x.speakNow();
      if (cause === 'mute') x.track.onmute!.call(x.track, new Event('mute'));
      if (cause === 'lost') x.request.mock.calls[0][0].onLost();
      if (cause === 'sample cap') x.request.mock.calls[0][0].onLimit();
      if (cause === 'cancel') x.shadow.cancel();
      if (cause === 'hidden') { x.invalidate(); await delay(50); }
      if (cause === 'no frames' || cause === 'stall') await delay(1500);
      expect(x.capture.cancel).toHaveBeenCalledOnce();
      expect(x.voice.stop.mock.calls.length).toBeGreaterThanOrEqual(2);
      expect(x.request.mock.calls[0][0].signal?.aborted).toBe(true);
      expect(x.retain).not.toHaveBeenCalled();
      if (cause !== 'cancel') expect(get(x.shadow).error).not.toBe('');
      x.empty();
    });

  it('ignores late speech and capture callbacks, including completion from an older attempt', async () => {
    const x = setup();
    await x.live();
    const [, oldEnd, oldStart] = x.speak.mock.calls[0];
    x.shadow.cancel();
    await x.start();
    await x.feed();
    oldStart!.started();
    oldEnd!('ended');
    oldEnd!('failed');
    x.request.mock.calls[0][0].onLost();
    x.request.mock.calls[0][0].onLimit();
    expect(x.phase()).toBe('starting');
    x.speakNow();
    expect(x.phase()).toBe('speaking');
    await x.shadow.stop();
    expect(get(x.listening).seconds).toBe(1.5);
    x.shadow.dispose();
    x.empty();
  });

  it.each(['leave','cancel','timeout'] as const)('never retains late Stop samples after %s', async action => {
    const x = setup();
    const pending = deferred<Float32Array>();
    x.stop.mockReturnValueOnce(pending.promise);
    await x.live();
    const saving = x.shadow.stop();
    if (action === 'timeout') await delay(2000);
    else x.shadow[action]();
    pending.resolve(x.source);
    await saving;
    expect(x.source.every(s => s === 0)).toBe(true);
    expect(x.retain).not.toHaveBeenCalled();
    x.empty();
  });

  it.each(['short','clipped','nan','cap','stop failure'] as const)('rejects %s captures', async problem => {
    const x = setup();
    if (problem === 'stop failure') x.stop.mockRejectedValueOnce(new Error());
    else x.stop.mockResolvedValueOnce(problem === 'short' ? new Float32Array(15999) : problem === 'cap' ?
      new Float32Array(320000) : x.source.fill(problem === 'nan' ? NaN : 1));
    await x.live();
    await x.shadow.stop();
    expect(x.retain).not.toHaveBeenCalled();
    x.empty();
  });
});
