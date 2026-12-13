import { expect, it } from 'vitest';
import { describeExperimental } from '../../test/product';
import { voiceIdentity } from '../../state/referencePreferences';
import { createReferenceSpeech, localEnglishVoice, spokenText, type ReferenceEnvironment, type ReferenceState } from './referenceSpeech';

/**
 * The reference pronunciation (ENG-V3-03A): read aloud only by a voice that the browser
 * reports as running on this device. A voice that works through a server is never used,
 * and neither is the browser's unnamed default.
 */
type FakeVoice = { name: string; lang: string; localService: boolean; default: boolean };
const voice = (name: string, lang: string, localService: boolean, isDefault = false): FakeVoice => ({ name, lang, localService, default: isDefault });
const DEVICE_US = voice('Device US', 'en-US', true);
const DEVICE_GB = voice('Device GB', 'en-GB', true);
const REMOTE_US = voice('Remote US', 'en-US', false, true);
const DEVICE_UK = voice('Device Ukrainian', 'uk-UA', true);

type Spoken = { text: string; voice: FakeVoice | null; lang: string; rate: number; onend: (() => void) | null; onerror: (() => void) | null };

function fakeEnvironment(initial: FakeVoice[]) {
  let voices = initial;
  const spoken: Spoken[] = [];
  let cancels = 0;
  const listeners = new Set<() => void>();
  const environment = {
    synthesis: {
      getVoices: () => voices,
      speak: (utterance: Spoken) => void spoken.push(utterance),
      cancel: () => void (cancels += 1),
      addEventListener: (_type: string, listener: () => void) => void listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => void listeners.delete(listener)
    },
    createUtterance: (text: string): Spoken => ({ text, voice: null, lang: '', rate: 1, onend: null, onerror: null })
  } as unknown as ReferenceEnvironment;
  return {
    environment,
    spoken,
    cancels: () => cancels,
    listening: () => listeners.size,
    change(next: FakeVoice[], emit = true): void {
      voices = next;
      if (emit) for (const listener of [...listeners]) listener();
    }
  };
}

function watch(speech: ReturnType<typeof createReferenceSpeech>): ReferenceState[] {
  const states: ReferenceState[] = [];
  speech.subscribe((state) => void states.push(state));
  return states;
}
const lastOf = <T,>(list: T[]): T => list[list.length - 1];

describeExperimental('reference pronunciation: the voice', () => {
  it('pins the selected voice through permission and rejects stale start events', () => {
    const env = fakeEnvironment([DEVICE_US, REMOTE_US]);
    const speech = createReferenceSpeech(env.environment);
    const id = voiceIdentity(DEVICE_US);
    expect(speech.currentVoice?.()).toBe(id);
    let starts = 0;
    const request = { voiceId: id, started: () => { starts++; } };
    env.change([DEVICE_GB], false);
    expect(speech.speak('Test phrase', undefined, request)).toBe(false);
    expect(env.spoken).toHaveLength(0);
    env.change([DEVICE_US]);
    speech.speak('Test phrase', undefined, request);
    const late = (env.spoken[0] as Spoken & { onstart: () => void }).onstart;
    speech.stop();
    speech.speak('Other phrase', undefined, request);
    late();
    expect(starts).toBe(0);
    (env.spoken[1] as Spoken & { onstart: () => void }).onstart();
    expect(starts).toBe(1);
    speech.dispose();
  });

  it('takes an English voice of this device, American English first', () => {
    expect(localEnglishVoice([DEVICE_UK, DEVICE_GB, DEVICE_US])).toBe(DEVICE_US);
    expect(localEnglishVoice([DEVICE_GB, DEVICE_UK])).toBe(DEVICE_GB);
    expect(localEnglishVoice([voice('A', 'en_US', true), voice('B', 'en-US', true, true)])!.name).toBe('B');
  });

  it('never takes a voice that works through a server, also when it is the browser\'s default and the only English one', () => {
    expect(localEnglishVoice([REMOTE_US, DEVICE_GB])).toBe(DEVICE_GB);
    expect(localEnglishVoice([REMOTE_US])).toBeNull();
    expect(localEnglishVoice([REMOTE_US, DEVICE_UK])).toBeNull();
    // A voice that does not say where it runs is not taken for a voice of this device.
    expect(localEnglishVoice([{ name: 'Unknown', lang: 'en-US', default: true } as unknown as FakeVoice])).toBeNull();
    expect(localEnglishVoice([])).toBeNull();
    // Another language whose code begins with the same letters is not English.
    expect(localEnglishVoice([voice('Other', 'enm', true)])).toBeNull();
  });

  it('reads two forms as two words', () => {
    expect(spokenText('be, was/were, been')).toBe('be, was, were, been');
    expect(spokenText('  got / gotten ')).toBe('got, gotten');
    expect(spokenText('cost   optimization')).toBe('cost optimization');
  });
});

describeExperimental('reference pronunciation: reading aloud', () => {
  it('uses browser speech flags even after cancel and clears only when both are idle', () => {
    const { environment } = fakeEnvironment([DEVICE_US]);
    const service = createReferenceSpeech(environment);
    const synthesis = environment.synthesis!;
    for (const [speaking, pending] of [[true, false], [false, true], [true, true], [false, false]]) {
      Object.assign(synthesis, { speaking, pending });
      service.stop();
      expect(service.outputPending?.()).toBe(speaking || pending);
    }
    service.dispose();
  });
  it('reports completion, cancellation and synthesis errors once; ignores stale completions', () => {
    const fake = fakeEnvironment([DEVICE_US]);
    const speech = createReferenceSpeech(fake.environment);
    const results: string[] = [];
    speech.speak('ship', result => results.push(result));
    speech.stop();
    fake.spoken[0].onend!();
    expect(results).toEqual(['cancelled']);
    speech.speak('sheep', result => results.push(result));
    fake.spoken[1].onerror!();
    fake.spoken[1].onend!();
    expect(results).toEqual(['cancelled', 'failed']);
    speech.speak('thin', result => results.push(result));
    fake.spoken[2].onend!();
    speech.dispose();
    expect(results).toEqual(['cancelled', 'failed', 'ended']);
  });
  it('reads the text with the named voice of this device, at the pace of the other screens', () => {
    const fake = fakeEnvironment([REMOTE_US, DEVICE_US]);
    const speech = createReferenceSpeech(fake.environment);
    const states = watch(speech);
    expect(lastOf(states)).toMatchObject({ availability: 'ready', voice: 'Device US', speaking: false, rate: 0.88, preferredId: '' });

    expect(speech.speak('was/were')).toBe(true);
    expect(fake.spoken).toHaveLength(1);
    expect(fake.spoken[0]).toMatchObject({ text: 'was, were', voice: DEVICE_US, lang: 'en-US', rate: 0.88 });
    expect(lastOf(states).speaking).toBe(true);
    fake.spoken[0].onend!();
    expect(lastOf(states).speaking).toBe(false);
  });

  it('says nothing when no English voice runs on this device', () => {
    const fake = fakeEnvironment([REMOTE_US, DEVICE_UK]);
    const speech = createReferenceSpeech(fake.environment);
    const states = watch(speech);
    expect(lastOf(states)).toMatchObject({ availability: 'no-voice', voice: null, speaking: false, voices: [] });
    expect(speech.speak('baseline')).toBe(false);
    expect(fake.spoken).toEqual([]);
  });

  it('follows the browser\'s list: a voice that arrives later is used, one that goes is not', () => {
    const fake = fakeEnvironment([]);
    const speech = createReferenceSpeech(fake.environment);
    const states = watch(speech);
    expect(lastOf(states).availability).toBe('no-voice');
    fake.change([DEVICE_GB]);
    expect(lastOf(states)).toMatchObject({ availability: 'ready', voice: 'Device GB' });
    fake.change([REMOTE_US]);
    expect(lastOf(states)).toMatchObject({ availability: 'no-voice', voice: null });
    expect(speech.speak('baseline')).toBe(false);
  });

  it('a new reading ends the one before it, and the earlier one changes nothing any more', () => {
    const fake = fakeEnvironment([DEVICE_US]);
    const speech = createReferenceSpeech(fake.environment);
    const states = watch(speech);
    speech.speak('first');
    const cancelsBefore = fake.cancels();
    speech.speak('second');
    expect(fake.cancels()).toBe(cancelsBefore + 1);
    // The browser reports the end of the first one late: the second one is still being read.
    fake.spoken[0].onend!();
    expect(lastOf(states).speaking).toBe(true);
    fake.spoken[1].onerror!();
    expect(lastOf(states).speaking).toBe(false);
  });

  it('stop ends a reading; leaving the screen ends it and stops listening to the browser', () => {
    const fake = fakeEnvironment([DEVICE_US]);
    const speech = createReferenceSpeech(fake.environment);
    const states = watch(speech);
    speech.speak('baseline');
    speech.stop();
    expect(lastOf(states).speaking).toBe(false);
    expect(fake.cancels()).toBeGreaterThan(0);

    speech.speak('baseline');
    expect(fake.listening()).toBe(1);
    const cancels = fake.cancels();
    speech.dispose();
    expect(fake.cancels()).toBe(cancels + 1);
    expect(fake.listening()).toBe(0);
    expect(speech.speak('baseline')).toBe(false);
    expect(fake.spoken).toHaveLength(2);
  });

  it('a browser without speech synthesis has no reference, and nothing is called', () => {
    const speech = createReferenceSpeech({ synthesis: undefined, createUtterance: undefined });
    const states = watch(speech);
    expect(lastOf(states)).toMatchObject({ availability: 'unsupported', voice: null, speaking: false, voices: [] });
    expect(speech.speak('baseline')).toBe(false);
    speech.stop();
    speech.dispose();
  });

  it('reads nothing for a text without words', () => {
    const fake = fakeEnvironment([DEVICE_US]);
    const speech = createReferenceSpeech(fake.environment);
    expect(speech.speak('   ')).toBe(false);
    expect(fake.spoken).toEqual([]);
  });
});

describeExperimental('reference voice preferences (ENG-V3-03B)', () => {
  it('offers every local English locale and distinguishes identical names by locale and URI', () => {
    const gb = { ...DEVICE_GB, name: 'Same', voiceURI: 'gb' };
    const au = { ...DEVICE_GB, name: 'Same', lang: 'en-AU', voiceURI: 'au' };
    const fake = fakeEnvironment([REMOTE_US, DEVICE_US, gb, au, DEVICE_UK, gb]);
    const speech = createReferenceSpeech(fake.environment);
    const states = watch(speech);
    expect(lastOf(states).voices).toEqual([DEVICE_US, gb, au].map(v => ({ id: voiceIdentity(v), name: v.name, lang: v.lang })));
    speech.configure({ referenceVoice: voiceIdentity(au), referenceRate: 0.5 });
    speech.speak('hello');
    expect(lastOf(fake.spoken)).toMatchObject({ voice: au, lang: 'en-AU', rate: 0.5 });
    speech.configure({ referenceVoice: voiceIdentity(gb), referenceRate: 1.25 });
    expect(lastOf(states).speaking).toBe(false);
    speech.speak('hello');
    expect(lastOf(fake.spoken)).toMatchObject({ voice: gb, lang: 'en-GB', rate: 1.25 });
  });

  it('waits explicitly for a saved voice, with no automatic substitution, and accepts its delayed arrival', () => {
    const fake = fakeEnvironment([DEVICE_US]);
    const speech = createReferenceSpeech(fake.environment);
    const states = watch(speech);
    speech.configure({ referenceVoice: voiceIdentity(DEVICE_GB), referenceRate: 0.73 });
    expect(lastOf(states)).toMatchObject({ availability: 'unavailable-voice', preferredId: voiceIdentity(DEVICE_GB), voice: null });
    expect(speech.speak('hello')).toBe(false);
    fake.change([{ ...DEVICE_GB, localService: false }, DEVICE_US]);
    expect(speech.speak('hello')).toBe(false);
    expect(fake.spoken).toHaveLength(0);
    fake.change([DEVICE_GB]);
    expect(speech.speak('hello')).toBe(true);
    expect(lastOf(fake.spoken)).toMatchObject({ voice: DEVICE_GB, rate: 0.73 });
  });

  it('stops an active removed voice, ignores its stale callbacks and rechecks eligibility even without an event', () => {
    const fake = fakeEnvironment([DEVICE_US, DEVICE_GB]);
    const speech = createReferenceSpeech(fake.environment);
    const states = watch(speech);
    speech.configure({ referenceVoice: voiceIdentity(DEVICE_US), referenceRate: 0.88 });
    speech.speak('first');
    const cancels = fake.cancels();
    fake.change([DEVICE_GB]);
    expect(fake.cancels()).toBe(cancels + 1);
    expect(lastOf(states)).toMatchObject({ availability: 'unavailable-voice', speaking: false });
    speech.configure({ referenceVoice: voiceIdentity(DEVICE_GB), referenceRate: 0.88 });
    speech.speak('second');
    fake.spoken[0].onend!();
    expect(lastOf(states).speaking).toBe(true);
    fake.change([{ ...DEVICE_GB, localService: false }], false);
    expect(speech.speak('third')).toBe(false);
    expect(lastOf(states).speaking).toBe(false);
    expect(fake.spoken).toHaveLength(2);
  });

  it('stops on a rate change, ignores unchanged settings and uses the original default for invalid input', () => {
    const fake = fakeEnvironment([DEVICE_US]);
    const speech = createReferenceSpeech(fake.environment);
    const states = watch(speech);
    speech.speak('hello');
    const cancels = fake.cancels();
    speech.configure({ referenceVoice: '', referenceRate: 0.88 });
    expect(fake.cancels()).toBe(cancels);
    speech.configure({ referenceVoice: '', referenceRate: 1 });
    expect(fake.cancels()).toBe(cancels + 1);
    expect(lastOf(states).speaking).toBe(false);
    for (const rate of [NaN, Infinity, 0.49, 1.26]) {
      speech.configure({ referenceVoice: 'invalid', referenceRate: rate });
      speech.speak('hello');
      expect(lastOf(fake.spoken)).toMatchObject({ rate: 0.88, voice: DEVICE_US });
    }
  });
});
