import { get } from 'svelte/store';
import { expect, it, vi } from 'vitest';
import { describeExperimental } from '../../test/product';
import { SAMPLE_RATE, MAX_SECONDS } from './capture/levels';
import { createSelfListening, PLAYBACK_MESSAGES } from './selfListening';
import { createReferenceSpeech, type ReferenceSpeech } from './referenceSpeech';

const text = 'Pick it up.';
const samples = () => {
  const data = new Float32Array(SAMPLE_RATE);
  data.set([0.125, -0.35, 0.073], 3000);
  return data;
};

function fixture(lessonVoice?: ReferenceSpeech, events: string[] = []) {
  let permitted = true;
  let pending = false;
  let trouble = '';
  let completed: Parameters<ReferenceSpeech['speak']>[1];
  const voice: ReferenceSpeech = {
    subscribe: () => () => {},
    configure: vi.fn(),
    speak(phrase, callback) {
      events.push('say ' + phrase);
      completed = callback;
      if (trouble === 'speech') throw Error();
      return trouble !== 'unavailable';
    },
    stop() {
      events.push('stop voice');
      const callback = completed;
      completed = undefined;
      callback?.('cancelled');
    },
    dispose() { voice.stop(); }
  };
  const sources: ReturnType<typeof createSource>[] = [];
  const buffers: Float32Array[] = [];
  const contexts: ReturnType<typeof createContext>[] = [];
  function createSource() {
    const source = {
      onended: null as (() => void) | null,
      connect: vi.fn(),
      disconnect: vi.fn(),
      start() {
        if (trouble === 'start') throw Error();
        events.push(lessonVoice && get(lessonVoice).speaking ? 'start-while-speaking' : 'play');
      },
      stop() { events.push('stop output'); source.onended?.(); }
    };
    return source;
  }
  function createContext() {
    if (trouble === 'init') throw Error();
    let resolve!: () => void;
    let reject!: () => void;
    const wait = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
    const context = {
      state: 'running',
      resume: () => pending ? wait : Promise.resolve(),
      resolve, reject,
      close: vi.fn(async () => { context.state = 'closed'; }),
      onstatechange: null as (() => void) | null,
      createBuffer: vi.fn((_channels: number, count: number, _rate: number) => {
        const data = new Float32Array(count);
        buffers.push(data);
        return { getChannelData: () => data };
      }),
      createBufferSource() {
        const source = createSource();
        sources.push(source);
        return source;
      }
    };
    return context;
  }
  const player = createSelfListening(lessonVoice ?? voice, () => permitted, () => {
    const context = createContext();
    contexts.push(context);
    return context as unknown as AudioContext;
  });
  return { player, events, sources, buffers, contexts, completion: () => completed!,
    hold: () => { pending = true; }, block: () => { permitted = false; }, fail: (what: string) => { trouble = what; } };
}

describeExperimental('self-listening', () => {
  it('keeps analysis private, explicit and independent of playback and its errors', async () => {
    const { player, events, contexts, buffers, fail } = fixture();
    const data = Float32Array.from({ length: SAMPLE_RATE }, (_, i) => .3 * Math.sin(i * Math.PI / 40));
    const original = data.slice();
    player.retain(data);
    player.analyzePitch();
    expect(get(player).pitch).toBeUndefined();
    player.retain(data, Symbol());
    expect(get(player).pitch).toBe('ready');
    data.fill(0);
    const write = vi.spyOn(Storage.prototype, 'setItem');
    const network = vi.spyOn(globalThis, 'fetch');
    player.analyzePitch();
    player.analyzePitch();
    expect(get(player).pitch).toBe('estimating');
    expect(contexts).toHaveLength(0);
    expect(events).toEqual([]);
    expect(Object.keys(player).sort()).toEqual(['analyzePitch', 'discard', 'play', 'reference', 'retain', 'stop', 'subscribe']);
    fail('init');
    player.play('recording', text);
    await vi.waitFor(() => expect(Array.isArray(get(player).pitch)).toBe(true));
    expect(write).not.toHaveBeenCalled();
    expect(network).not.toHaveBeenCalled();
    write.mockRestore();
    network.mockRestore();
    expect(get(player).error).toContain('Playback failed');
    const pitch = get(player).pitch!;
    expect(typeof pitch !== 'string' && pitch.length === 48 &&
      pitch.every(hz => hz !== null && Math.abs(hz - 200) < 1)).toBe(true);
    fail('');
    player.play('recording', text);
    await Promise.resolve();
    expect(buffers[0].every((v, i) => Object.is(v, original[i]))).toBe(true);
    player.discard();
    expect(get(player).pitch).toBeUndefined();
  });

  it.each(['discard', 'replace', 'dispose', 'revoked'])('rejects queued pitch work after %s', reason => {
    vi.useFakeTimers();
    const schedule = vi.spyOn(globalThis, 'setTimeout');
    try {
      const { player, block } = fixture();
      player.retain(samples(), Symbol());
      player.analyzePitch();
      vi.advanceTimersToNextTimer();
      const stale = lastCallback();
      if (reason === 'discard') player.discard();
      if (reason === 'dispose') player.reference.dispose();
      if (reason === 'revoked') block();
      if (reason === 'replace') {
        player.retain(new Float32Array(SAMPLE_RATE), Symbol());
        player.analyzePitch();
      }
      // Even a callback taken off the queue before clearTimeout cannot
      // publish the old result or advance the new recording's analysis.
      for (let i = 0; i < 6; i++) stale();
      expect(get(player).pitch).toBe(reason === 'replace' ? 'estimating' : undefined);
      vi.runAllTimers();
      if (reason === 'replace') expect(get(player).pitch).toEqual(Array(48).fill(null));
      else expect(get(player).seconds).toBeNull();
      function lastCallback() {
        return schedule.mock.calls[schedule.mock.calls.length - 1][0] as () => void;
      }
    } finally { schedule.mockRestore(); vi.useRealTimers(); }
  });

  it('copies just the captured view, preserves silence, sample bits, amplitude and rate, and survives transfer', async () => {
    const { player, contexts, buffers, sources } = fixture();
    const data = new Float32Array(SAMPLE_RATE * 3).subarray(200, SAMPLE_RATE + 200);
    data.set(samples());
    const expected = data.slice();
    player.retain(data);
    expect(get(player)).toEqual({ seconds: 1, playing: null, error: '' });
    expect(contexts).toHaveLength(0);
    data.fill(0);
    structuredClone(data.buffer, { transfer: [data.buffer] });
    expect(data.length).toBe(0);
    player.play('recording', text);
    await Promise.resolve();
    expect(contexts[0].createBuffer).toHaveBeenCalledWith(1, expected.length, 16000);
    const bytes = new Uint8Array(expected.buffer);
    expect(new Uint8Array(buffers[0].buffer).every((x, i) => x === bytes[i])).toBe(true);
    sources[0].onended!();
    expect(contexts[0].close).toHaveBeenCalledOnce();
    expect(get(player).seconds).toBe(1);
    player.retain(data);
    expect(get(player).seconds).toBeNull();
  });

  // Astra's C1 probe. Observe only the synchronous discard, without exposing a PCM getter.
  it('zeroes only the private array on discard and leaves the transferred input and output intact', async () => {
    const { player, buffers, contexts } = fixture();
    const parent = new Float32Array(400_000);
    const view = parent.subarray(1_000, 321_000);
    for (let i = 0; i < view.length; i++) view[i] = Math.sin(i / 7) * 0.4;
    view.set([0, -0, 1.4e-45, -1, 1, 0]);
    view.set([0.25, 0, 0, 0], view.length - 4);
    const expected = new Uint32Array(view.slice().buffer);
    const matches = (pcm: Float32Array) => pcm.length === expected.length &&
      new Uint32Array(pcm.buffer, pcm.byteOffset, pcm.length).every((bits, i) => bits === expected[i]);
    player.retain(view);
    parent.fill(0.5);
    const transferred = structuredClone(parent.buffer, { transfer: [parent.buffer] });
    expect(view.length).toBe(0);
    player.play('recording', text);
    await Promise.resolve();
    expect(matches(buffers[0])).toBe(true);

    const fill = Float32Array.prototype.fill;
    const cleared: Float32Array[] = [];
    const spy = vi.spyOn(Float32Array.prototype, 'fill').mockImplementation(function (this: Float32Array, ...args) {
      if (matches(this)) cleared.push(this);
      return fill.apply(this, args);
    });
    try { player.discard(); } finally { spy.mockRestore(); }
    expect(cleared).toHaveLength(1);
    const owned = cleared[0];
    expect(owned.byteOffset).toBe(0);
    expect(owned.buffer.byteLength).toBe(1_280_000);
    expect(new Uint32Array(owned.buffer).every(bits => bits === 0)).toBe(true);
    expect(new Float32Array(transferred).every(value => value === 0.5)).toBe(true);
    expect(matches(buffers[0])).toBe(true);
    expect(contexts[0].close).toHaveBeenCalledOnce();
    expect(get(player)).toEqual({ seconds: null, playing: null, error: '' });
  });

  // Astra's overlap probe uses the real ReferenceSpeech, including its cancellation callbacks.
  it.each(['recording', 'compare'] as const)('stops a speaking lesson before %s playback starts', async mode => {
    const events: string[] = [];
    const utterances: SpeechSynthesisUtterance[] = [];
    const voice = createReferenceSpeech({
      synthesis: {
        getVoices: () => [{ name: 'Local English', lang: 'en-US', localService: true, default: true, voiceURI: 'local' }],
        speak(utterance) { utterances.push(utterance); events.push('say ' + utterance.text); },
        cancel() { events.push('cancel'); },
        addEventListener() {}, removeEventListener() {}
      },
      createUtterance: phrase => ({ text: phrase } as SpeechSynthesisUtterance)
    });
    const { player } = fixture(voice, events);
    player.retain(samples());
    const lesson: string[] = [];
    expect(player.reference.speak('Lesson sentence', result => lesson.push(result))).toBe(true);
    expect(get(voice).speaking).toBe(true);
    events.length = 0; // Ignore any cancellation that preceded the lesson itself.
    player.play(mode, text);
    const finish = (u: SpeechSynthesisUtterance) => u.onend?.({} as SpeechSynthesisEvent);
    if (mode === 'compare') {
      expect(utterances[1].text).toBe(text);
      finish(utterances[1]);
    }
    await Promise.resolve();
    expect(events).not.toContain('start-while-speaking');
    expect(events[0]).toBe('cancel');
    expect(lesson).toEqual(['cancelled']);
    expect(get(voice).speaking).toBe(false);
    expect(events.filter(event => event === 'play')).toEqual(['play']);
    finish(utterances[0]);
    expect(lesson).toEqual(['cancelled']);
    expect(get(player).playing).toBe('recording');
    player.reference.dispose();
  });

  it('bounds the sole slot at 320,000 mono samples and refuses invalid replacements', () => {
    const { player } = fixture();
    expect(MAX_SECONDS * SAMPLE_RATE * Float32Array.BYTES_PER_ELEMENT).toBe(1_280_000);
    for (const bad of [new Float32Array(), new Float32Array(320001), Float32Array.of(NaN), Float32Array.of(Infinity)]) {
      player.retain(new Float32Array(320000));
      expect(get(player).seconds).toBe(20);
      player.retain(bad);
      expect(get(player).seconds).toBeNull();
    }
  });

  it.each([true, false])('waits for both successful reference completion and resume (voice first %s)', async voiceFirst => {
    const { player, contexts, completion, events, sources } = fixture();
    player.retain(samples());
    player.play('reference', text);
    expect(contexts).toHaveLength(0);
    completion()('ended');
    expect(get(player).playing).toBeNull();
    player.play('compare', text);
    const end = completion();
    if (voiceFirst) end('ended');
    else await Promise.resolve();
    expect(sources).toHaveLength(0);
    if (voiceFirst) await Promise.resolve();
    else end('ended');
    end('ended');
    expect(events.filter(e => e !== 'stop voice')).toEqual(['say ' + text, 'say ' + text, 'play']);
    expect(get(player).playing).toBe('recording');
    player.stop();
    expect(sources[0].disconnect).toHaveBeenCalledOnce();
    expect(contexts[0].close).toHaveBeenCalledOnce();
    expect(get(player).seconds).toBe(1);
  });

  it.each(['stop', 'discard', 'dispose', 'failed', 'cancelled', 'replace', 'block'])('rejects stale progression after %s during resume', async why => {
    const { player, hold, contexts, completion, sources, block } = fixture();
    hold();
    player.retain(samples());
    player.play('compare', text);
    const finish = completion();
    if (why === 'stop') player.stop();
    if (why === 'discard') player.discard();
    if (why === 'dispose') player.reference.dispose();
    if (why === 'replace') player.retain(new Float32Array(48000));
    if (why === 'block') block();
    if (why === 'failed' || why === 'cancelled') finish(why);
    finish('ended');
    contexts[0].resolve();
    await Promise.resolve();
    expect(sources).toHaveLength(0);
    expect(contexts[0].close).toHaveBeenCalledOnce();
    expect(get(player).playing).toBeNull();
    expect(get(player).seconds).toBe(why === 'replace' ? 3 : ['discard', 'dispose'].includes(why) ? null : 1);
  });

  it('interrupts in both directions and ignores late source and voice callbacks', async () => {
    const { player, completion, events, sources } = fixture();
    player.retain(samples());
    player.play('recording', text);
    await Promise.resolve();
    const ended = sources[0].onended!;
    player.reference.speak('Lesson');
    expect(events.slice(-2)).toEqual(['stop output', 'say Lesson']);
    player.play('compare', text);
    const callback = completion();
    player.play('recording', text);
    await Promise.resolve();
    ended();
    callback('ended');
    expect(events.slice(-2)).toEqual(['stop voice', 'play']);
    expect(sources).toHaveLength(2);
    expect(get(player).playing).toBe('recording');
    player.discard();
    expect(events[events.length - 1]).toBe('stop output');
    expect(get(player).seconds).toBeNull();
  });

  it.each(['init', 'resume', 'start', 'speech', 'unavailable', 'suspended'])('handles %s failure and releases output without losing the capture', async why => {
    const { player, contexts, hold, fail, completion } = fixture();
    player.retain(samples());
    fail(why);
    if (why === 'resume') hold();
    player.play('compare', text);
    if (why === 'resume') contexts[0].reject();
    if (why === 'start' || why === 'suspended') completion()('ended');
    await Promise.resolve();
    if (why === 'suspended') {
      contexts[0].state = 'suspended';
      contexts[0].onstatechange!();
    }
    // ENG-V3-FINAL-F01: the voice and the audio output each have their own message.
    const cause = why === 'speech' || why === 'unavailable' ? 'voice' : 'output';
    expect(get(player)).toMatchObject({ seconds: 1, playing: null, error: PLAYBACK_MESSAGES[cause] });
    for (const context of contexts) expect(context.close).toHaveBeenCalledOnce();
  });

  it('refuses both lesson and panel playback while busy and after disposal', () => {
    const { player, block, events } = fixture();
    player.retain(samples());
    block();
    expect(player.reference.speak(text)).toBe(false);
    for (const mode of ['reference', 'recording', 'compare'] as const) player.play(mode, text);
    expect(events).toEqual([]);
    player.reference.dispose();
    player.retain(samples());
    player.play('recording', text);
    expect(get(player).seconds).toBeNull();
  });
});
