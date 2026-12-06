import { expect, it } from 'vitest';
import { describeExperimental } from '../../../test/product';
import { InvalidAudioError, MIN_PROCESSED_SECONDS, PADDING_SECONDS, PHRASE_POLICY, SAMPLE_RATE, WORD_PADDING_BEFORE_SECONDS, WORD_POLICY, assertRecognizerInput, prepareForRecognition } from './preprocess';

/**
 * The preparation of a recording for the recognizer (ENG-V3-02A-R2), with synthetic signals
 * only: what is cut, what is kept, and what is refused. The numbers of real synthetic
 * speech, before and after, are measured in the browser by the acceptance scripts.
 *
 * The signals: a tone whose level rises and falls as syllables do stands for voiced speech,
 * a faint hiss for a quiet consonant such as "s" or "f", and a low hiss for the noise of a room.
 */
const count = (seconds: number): number => Math.round(seconds * SAMPLE_RATE);
const silence = (seconds: number): Float32Array => new Float32Array(count(seconds));
const voiced = (seconds: number, level = 0.2): Float32Array => Float32Array.from({ length: count(seconds) }, (_, index) => Math.sin(index / 5) * level * (0.6 + 0.4 * Math.sin(index / 640)));
/** One short word: a voice with overtones that swells and falls once. `level` is its highest value. */
const spokenWord = (seconds: number, level: number): Float32Array =>
  Float32Array.from({ length: count(seconds) }, (_, index) => Math.sin((Math.PI * index) / count(seconds)) * level * (0.62 * Math.sin(index / 9) + 0.28 * Math.sin(index / 4.4) + 0.1 * Math.sin(index / 2.1)));
const tone = (seconds: number, level = 0.1, every = 20): Float32Array => Float32Array.from({ length: count(seconds) }, (_, index) => Math.sin(index / every) * level);
/** Noise that is the same in every run: a small generator with a fixed start. */
function hiss(seconds: number, level: number, seed = 1): Float32Array {
  let state = seed * 2654435761;
  return Float32Array.from({ length: count(seconds) }, () => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0;
    return (state / 2147483648) * level;
  });
}
function join(...parts: Float32Array[]): Float32Array {
  const whole = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}
const mix = (recording: Float32Array, other: Float32Array): Float32Array => recording.map((value, index) => value + other[index]);
/** The same recording in a room: a noise floor is added to all of it. */
const inRoom = (recording: Float32Array, level = 0.002): Float32Array => mix(recording, hiss(recording.length / SAMPLE_RATE, level, 7));
const mean = (samples: Float32Array): number => samples.reduce((sum, value) => sum + value, 0) / samples.length;
const peak = (samples: Float32Array): number => samples.reduce((top, value) => Math.max(top, Math.abs(value)), 0);

describeExperimental('preparing a recording for the recognizer', () => {
  it('keeps the input contract: 16 kHz mono floats in, the same out, and the recording itself is not changed', () => {
    const recording = join(silence(2), voiced(1.5), silence(1));
    const copy = Float32Array.from(recording);
    const prepared = prepareForRecognition(recording);
    expect(SAMPLE_RATE).toBe(16000);
    expect(prepared.samples).toBeInstanceOf(Float32Array);
    expect(prepared.samples.every((value) => Number.isFinite(value) && value >= -1 && value <= 1)).toBe(true);
    expect(recording).toEqual(copy);
    expect(prepared.samples.buffer).not.toBe(recording.buffer);
  });

  it('refuses what is not a recording, as a fault of the application and not of the speaker', () => {
    const broken = voiced(2);
    broken[5] = Number.NaN;
    const endless = voiced(2);
    endless[5] = Number.POSITIVE_INFINITY;
    for (const [input, words] of [
      [Array.from(voiced(1)), 'The recording is not a list of 32-bit samples.'],
      [new Float64Array(16000), 'The recording is not a list of 32-bit samples.'],
      [null, 'The recording is not a list of 32-bit samples.'],
      [new Float32Array(0), 'The recording is empty.'],
      [broken, 'The recording holds a value that is not a number.'],
      [endless, 'The recording holds a value that is not a number.']
    ] as const) {
      expect(() => prepareForRecognition(input as unknown as Float32Array)).toThrow(InvalidAudioError);
      expect(() => prepareForRecognition(input as unknown as Float32Array)).toThrow(words);
    }
  });

  it('checks what it hands on: samples from -1 to 1, at least one, and nothing that is not a number', () => {
    const good = Float32Array.from([0, 1, -1, 0.5]);
    expect(assertRecognizerInput(good)).toBe(good);
    for (const [input, words] of [
      [new Float32Array(0), 'The prepared recording is empty.'],
      [Array.from(good), 'The prepared recording is empty.'],
      [Float32Array.from([0, 1.01]), 'The prepared recording holds a value that is not a sample.'],
      [Float32Array.from([-1.5, 0]), 'The prepared recording holds a value that is not a sample.'],
      [Float32Array.from([0, Number.NaN]), 'The prepared recording holds a value that is not a sample.'],
      [Float32Array.from([Number.NEGATIVE_INFINITY]), 'The prepared recording holds a value that is not a sample.']
    ] as const) {
      expect(() => assertRecognizerInput(input as unknown as Float32Array)).toThrow(InvalidAudioError);
      expect(() => assertRecognizerInput(input as unknown as Float32Array)).toThrow(words);
    }
    // A recording that the offset pushes out of the range comes back inside it, and passes.
    const pushed = prepareForRecognition(join(silence(1), voiced(1.5, 0.99), silence(1)).map((value) => value + 0.4));
    expect(() => assertRecognizerInput(pushed.samples)).not.toThrow();
  });

  it('is a pure function: the same recording gives the same result, sample for sample', () => {
    const recording = inRoom(join(silence(2.3), voiced(1.2), silence(0.9), voiced(0.7), silence(1.4)));
    const first = prepareForRecognition(recording);
    const second = prepareForRecognition(Float32Array.from(recording));
    expect(second).toEqual(first);
  });

  it('cuts the silence before the speech, whatever its length, and keeps 0.3 s of it', () => {
    for (const lead of [0.5, 1, 2, 3, 5]) {
      for (const room of [false, true]) {
        const plain = join(silence(lead), voiced(1.6), silence(0.5));
        const prepared = prepareForRecognition(room ? inRoom(plain) : plain);
        expect(prepared.activity).toBe('found');
        // The activity is found where the speech begins, to within two blocks.
        expect(Math.abs(prepared.activeFromSeconds! - lead)).toBeLessThan(0.03);
        // What the recognizer gets begins 0.3 s earlier: the speech starts well inside its first second.
        expect(prepared.cutBeforeSeconds).toBeCloseTo(prepared.activeFromSeconds! - PADDING_SECONDS, 5);
        expect(prepared.recordedSeconds).toBeCloseTo(lead + 2.1, 5);
        expect(Math.abs(prepared.processedSeconds - (1.6 + 2 * PADDING_SECONDS))).toBeLessThan(0.05);
      }
    }
  });

  it('leaves a recording alone that begins and ends with speech', () => {
    const recording = join(silence(0.2), voiced(1.6), silence(0.2));
    const prepared = prepareForRecognition(recording);
    expect(prepared).toMatchObject({ activity: 'found', cutBeforeSeconds: 0, cutAfterSeconds: 0, recordedSeconds: 2, processedSeconds: 2 });
    // Only the offset is taken away, and here there is next to none.
    expect(peak(prepared.samples.map((value, index) => value - recording[index]))).toBeLessThan(0.001);
  });

  it('cuts the silence after the speech and keeps 0.3 s of it', () => {
    expect(PADDING_SECONDS).toBe(0.3);
    for (const tail of [1, 3, 6]) {
      const prepared = prepareForRecognition(inRoom(join(silence(0.2), voiced(1.6), silence(tail))));
      expect(prepared.activity).toBe('found');
      expect(Math.abs(prepared.activeToSeconds! - 1.8)).toBeLessThan(0.03);
      expect(prepared.cutBeforeSeconds).toBe(0);
      expect(prepared.cutAfterSeconds).toBeCloseTo(0.2 + 1.6 + tail - prepared.activeToSeconds! - PADDING_SECONDS, 5);
    }
  });

  it('accounts for every second: what was cut before, what is handed over and what was cut after make the recording', () => {
    const prepared = prepareForRecognition(inRoom(join(silence(3), voiced(1.1), silence(2.5))));
    expect(prepared.cutBeforeSeconds + prepared.processedSeconds + prepared.cutAfterSeconds).toBeCloseTo(prepared.recordedSeconds, 5);
    expect(prepared.processedSeconds).toBe(prepared.samples.length / SAMPLE_RATE);
    expect(prepared.cutBeforeSeconds).toBeGreaterThan(2.6);
    expect(prepared.cutAfterSeconds).toBeGreaterThan(2.1);
  });

  it('keeps a pause inside the speech as it is, also a long one', () => {
    for (const pause of [0.4, 1, 2.5]) {
      const recording = inRoom(join(silence(2), voiced(0.8), silence(pause), voiced(0.9), silence(2)));
      const prepared = prepareForRecognition(recording);
      expect(prepared.activity).toBe('found');
      expect(Math.abs(prepared.activeFromSeconds! - 2)).toBeLessThan(0.03);
      expect(Math.abs(prepared.activeToSeconds! - (2 + 0.8 + pause + 0.9))).toBeLessThan(0.03);
      // The inside is the recording, sample for sample: nothing was taken out of the pause.
      const from = count(prepared.cutBeforeSeconds);
      const offset = prepared.offset;
      for (const at of [count(0.5), count(0.3 + 0.8 + pause / 2), count(0.3 + 0.8 + pause + 0.5)]) expect(prepared.samples[at]).toBeCloseTo(recording[from + at] - offset, 6);
      expect(Math.abs(prepared.processedSeconds - (0.8 + pause + 0.9 + 2 * PADDING_SECONDS))).toBeLessThan(0.05);
    }
  });

  it('removes a constant offset, and finds the speech under it', () => {
    for (const shift of [0.05, 0.1, -0.2]) {
      const plain = join(silence(2), voiced(1.5), silence(1));
      const prepared = prepareForRecognition(plain.map((value) => value + shift));
      expect(prepared.offset).toBeCloseTo(shift + mean(plain), 5);
      expect(prepared.activity).toBe('found');
      expect(Math.abs(prepared.activeFromSeconds! - 2)).toBeLessThan(0.03);
      // What is left of the offset in the silent margins is next to nothing.
      expect(Math.abs(prepared.samples[count(0.1)])).toBeLessThan(0.002);
      expect(Math.abs(mean(prepared.samples))).toBeLessThan(0.002);
    }
  });

  it('brings a value back to the range that the offset pushed out of it', () => {
    const recording = join(silence(1), voiced(1, 0.95), silence(1)).map((value) => Math.max(-1, Math.min(1, value - 0.3)));
    const prepared = prepareForRecognition(recording);
    expect(prepared.samples.every((value) => value >= -1 && value <= 1)).toBe(true);
    expect(peak(prepared.samples)).toBeGreaterThan(0.9);
  });

  it('keeps a quiet consonant at the beginning: a faint hiss right before the voice belongs to the speech', () => {
    // "s", 120 ms at a fiftieth of the voice's level, then the voice.
    for (const room of [false, true]) {
      const plain = join(silence(2), hiss(0.12, 0.004), voiced(1.2), silence(1));
      const prepared = prepareForRecognition(room ? inRoom(plain, 0.0004) : plain);
      expect(prepared.activity).toBe('found');
      expect(prepared.activeFromSeconds!).toBeLessThan(2.03);
      expect(prepared.cutBeforeSeconds).toBeLessThan(2 - PADDING_SECONDS + 0.03);
    }
  });

  it('keeps a quiet consonant at the end, also after a short closure', () => {
    // The voice, a closure of 80 ms, then a faint "t" or "s".
    for (const room of [false, true]) {
      const plain = join(silence(0.5), voiced(1.2), silence(0.08), hiss(0.1, 0.004), silence(2));
      const prepared = prepareForRecognition(room ? inRoom(plain, 0.0004) : plain);
      expect(prepared.activity).toBe('found');
      expect(prepared.activeToSeconds!).toBeGreaterThan(0.5 + 1.2 + 0.08 + 0.1 - 0.03);
    }
  });

  it('keeps a quiet consonant over a hum: it shows in the fast changes, where the level alone does not show it', () => {
    // A hum of 50 Hz at 0.01 under all of it. The "s" adds a twentieth to the level of a block,
    // and raises the level of its fast changes more than tenfold.
    const hum = (recording: Float32Array): Float32Array => mix(recording, tone(recording.length / SAMPLE_RATE, 0.01, 51));
    const beginning = prepareForRecognition(hum(join(silence(2), hiss(0.12, 0.004), voiced(1.2), silence(1))));
    expect(beginning.activity).toBe('found');
    expect(beginning.activeFromSeconds!).toBeLessThan(2.03);
    const end = prepareForRecognition(hum(join(silence(0.5), voiced(1.2), silence(0.08), hiss(0.1, 0.004), silence(2))));
    expect(end.activity).toBe('found');
    expect(end.activeToSeconds!).toBeGreaterThan(0.5 + 1.2 + 0.08 + 0.1 - 0.03);
  });

  it('keeps a short word whole and gives the recognizer at least a second: the end is extended first', () => {
    const recording = join(silence(3), voiced(0.1), silence(3));
    const prepared = prepareForRecognition(recording);
    expect(prepared.activity).toBe('found');
    expect(prepared.activeFromSeconds!).toBeLessThan(3.02);
    expect(prepared.activeToSeconds!).toBeGreaterThan(3.08);
    expect(prepared.processedSeconds).toBeCloseTo(MIN_PROCESSED_SECONDS, 5);
    // 0.3 s before the word, the rest after it.
    expect(prepared.cutBeforeSeconds).toBeCloseTo(prepared.activeFromSeconds! - PADDING_SECONDS, 5);

    // At the end of a recording there is nothing to extend with: then the beginning gives the rest.
    const late = prepareForRecognition(join(silence(3), voiced(0.1), silence(0.1)));
    expect(late.processedSeconds).toBeCloseTo(MIN_PROCESSED_SECONDS, 5);
    expect(late.cutAfterSeconds).toBe(0);
    // A recording that is shorter than that is handed over whole.
    const short = prepareForRecognition(join(silence(0.2), voiced(0.3), silence(0.2)));
    expect(short).toMatchObject({ activity: 'found', cutBeforeSeconds: 0, cutAfterSeconds: 0 });
    expect(short.processedSeconds).toBeCloseTo(0.7, 5);
  });

  it('finds quiet speech: the level is compared with the quiet parts of the same recording, not with a fixed number', () => {
    // The whole recording at a fiftieth of an ordinary level, over a noise floor that is lower still.
    for (const level of [0.2, 0.02, 0.004]) {
      const prepared = prepareForRecognition(mix(join(silence(3), voiced(1.5, level), silence(1)), hiss(5.5, level / 100, 3)));
      expect(prepared.activity).toBe('found');
      expect(Math.abs(prepared.activeFromSeconds! - 3)).toBeLessThan(0.03);
      expect(Math.abs(prepared.activeToSeconds! - 4.5)).toBeLessThan(0.03);
      // The level itself is not changed.
      expect(peak(prepared.samples)).toBeGreaterThan(level * 0.9);
      expect(peak(prepared.samples)).toBeLessThan(level * 1.1);
    }
  });

  it('has no fixed level: a low and quiet voice is found, and so is speech in a room that is louder than that voice', () => {
    // A low voice has little in its fast changes, so only its level can show it.
    const low = (seconds: number, level: number): Float32Array => Float32Array.from({ length: count(seconds) }, (_, index) => Math.sin(index / 20) * level * (0.6 + 0.4 * Math.sin(index / 640)));
    const quietVoice = prepareForRecognition(mix(join(silence(2), low(1.5, 0.01), silence(1.5)), hiss(5, 0.0005, 11)));
    expect(quietVoice.activity).toBe('found');
    expect(Math.abs(quietVoice.activeFromSeconds! - 2)).toBeLessThan(0.05);
    expect(Math.abs(quietVoice.activeToSeconds! - 3.5)).toBeLessThan(0.05);

    // The noise of this room alone is louder than the whole of the voice above.
    const loudRoom = prepareForRecognition(mix(join(silence(2), voiced(1.5, 0.5), silence(1.5)), hiss(5, 0.06, 13)));
    expect(loudRoom.activity).toBe('found');
    expect(Math.abs(loudRoom.activeFromSeconds! - 2)).toBeLessThan(0.05);
    expect(Math.abs(loudRoom.activeToSeconds! - 3.5)).toBeLessThan(0.05);
    expect(loudRoom.cutBeforeSeconds).toBeGreaterThan(1.6);
  });

  it('when the speech does not stand out clearly from the noise, cuts nothing', () => {
    // Speech that is about three times as loud as the noise around it: there, but with edges that cannot be trusted.
    const recording = mix(join(silence(2), voiced(1.5, 0.02), silence(1.5)), hiss(5, 0.0085, 5)).map((value) => value + 0.03);
    const prepared = prepareForRecognition(recording);
    expect(prepared).toMatchObject({ activity: 'unclear', reason: null, cutBeforeSeconds: 0, cutAfterSeconds: 0, activeFromSeconds: null, activeToSeconds: null, recordedSeconds: 5, processedSeconds: 5 });
    // The offset is removed all the same.
    expect(Math.abs(mean(prepared.samples))).toBeLessThan(0.0001);
    expect(prepared.samples).toHaveLength(recording.length);
  });

  it('finds no activity in silence, a hum, a fan or noise: a steady sound has no beginning', () => {
    const cases: [string, Float32Array][] = [
      ['digital silence', silence(4)],
      ['a low noise floor', hiss(4, 0.001)],
      ['a 50 Hz hum', tone(4, 0.1, 51)],
      ['a hum with its harmonics', tone(4, 0.05, 51).map((value, index) => value + Math.sin(index / 17) * 0.03 + Math.sin(index / 8.5) * 0.02)],
      ['loud noise', hiss(4, 0.3)],
      ['a tone from beginning to end', tone(4, 0.2, 5)],
      ['a constant offset and nothing else', silence(4).fill(0.25)]
    ];
    for (const [name, recording] of cases) {
      const prepared = prepareForRecognition(recording);
      expect([name, prepared.activity, prepared.reason]).toEqual([name, 'none', 'steady']);
      expect(prepared.samples).toHaveLength(0);
      expect(prepared).toMatchObject({ processedSeconds: 0, recordedSeconds: 4, activeFromSeconds: null, activeToSeconds: null });
    }
  });

  it('finds no activity in a click or a knock: it does not last', () => {
    const click = silence(4);
    for (let index = 32000; index < 32040; index += 1) click[index] = 0.5;
    const knock = join(silence(2), tone(0.03, 0.4, 3), silence(2));
    const twoClicks = join(silence(1), tone(0.02, 0.4, 3), silence(1.5), tone(0.02, 0.4, 3), silence(1));
    for (const [name, recording] of [['a click', click], ['a knock', knock], ['two clicks', twoClicks], ['a click in a room', inRoom(click)], ['a knock in a room', inRoom(knock)]] as const) {
      const prepared = prepareForRecognition(recording);
      expect([name, prepared.activity, prepared.reason]).toEqual([name, 'none', 'brief']);
      expect(prepared.samples).toHaveLength(0);
    }
  });

  it('a click does not move the beginning of the speech far away from it, and speech after a click is found', () => {
    const recording = inRoom(join(silence(1), tone(0.02, 0.4, 3), silence(2.5), voiced(1.4), silence(1)));
    const prepared = prepareForRecognition(recording);
    expect(prepared.activity).toBe('found');
    expect(Math.abs(prepared.activeFromSeconds! - 3.52)).toBeLessThan(0.03);
  });

  it('RC1: keeps a faint sound that stands alone before the speech, because it cannot tell a breath from a quiet word', () => {
    // A breath at a twentieth of the voice's level, a second before the speech. Until RC1 it was passed over,
    // and so was a quiet "No" in its place. Level and length do not tell the two apart, so both stay.
    const recording = inRoom(join(silence(1), hiss(0.3, 0.012), silence(1), voiced(1.4), silence(1)), 0.0005);
    const prepared = prepareForRecognition(recording);
    expect(prepared.activity).toBe('found');
    expect(Math.abs(prepared.activeFromSeconds! - 1)).toBeLessThan(0.03);
    expect(prepared.cutBeforeSeconds).toBeCloseTo(prepared.activeFromSeconds! - PADDING_SECONDS, 5);
    // The price, which is known: the voice now begins 1.6 s into what the recognizer gets.
    expect(2.3 - prepared.cutBeforeSeconds).toBeGreaterThan(1.5);
    // The sound itself is handed over, sample for sample.
    const from = count(prepared.cutBeforeSeconds);
    for (const at of [count(1.05), count(1.15), count(1.25)]) expect(prepared.samples[at - from]).toBeCloseTo(recording[at] - prepared.offset, 6);
  });

  it('RC1: keeps a quiet first word before a pause (the first finding of the review)', () => {
    // A word of 0.235 s at a tenth, a twentieth and a fiftieth of the level of what follows, then a pause to
    // think, then the sentence. The numbers of the first two are the reviewer's "No" before a sentence.
    for (const share of [0.1, 0.05, 0.02]) {
      for (const pause of [0.4, 0.5, 1, 2.5]) {
        for (const room of [false, true]) {
          const plain = join(silence(1), spokenWord(0.235, 0.6 * share), silence(pause), voiced(1.4, 0.6), silence(1));
          const recording = room ? inRoom(plain, 0.0004) : plain;
          const prepared = prepareForRecognition(recording);
          const name = `a word at ${share} of the sentence, ${pause} s before it${room ? ', in a room' : ''}`;
          expect([name, prepared.activity]).toEqual([name, 'found']);
          // It is found where it begins, and what is handed over begins 0.3 s before that.
          expect([name, prepared.activeFromSeconds! < 1.07]).toEqual([name, true]);
          expect([name, prepared.cutBeforeSeconds <= 1.07 - PADDING_SECONDS]).toEqual([name, true]);
          // The whole word is in what the recognizer gets, sample for sample, and so is the pause after it.
          const from = count(prepared.cutBeforeSeconds);
          for (const at of [count(1.001), count(1.06), count(1.1175), count(1.2), count(1.234), count(1.235 + pause / 2)]) expect(prepared.samples[at - from]).toBeCloseTo(recording[at] - prepared.offset, 6);
        }
      }
    }
  });

  it('RC1: keeps a quiet last word after a pause (the second finding of the review)', () => {
    for (const share of [0.1, 0.05, 0.02]) {
      for (const pause of [0.4, 0.5, 1, 2.5]) {
        for (const room of [false, true]) {
          const plain = join(silence(0.3), voiced(1.4, 0.6), silence(pause), spokenWord(0.235, 0.6 * share), silence(2));
          const recording = room ? inRoom(plain, 0.0004) : plain;
          const prepared = prepareForRecognition(recording);
          const name = `a word at ${share} of the sentence, ${pause} s after it${room ? ', in a room' : ''}`;
          const wordFrom = 0.3 + 1.4 + pause;
          expect([name, prepared.activity]).toEqual([name, 'found']);
          expect([name, prepared.activeToSeconds! > wordFrom + 0.235 - 0.07]).toEqual([name, true]);
          expect([name, prepared.cutBeforeSeconds]).toEqual([name, 0]);
          const keptTo = prepared.recordedSeconds - prepared.cutAfterSeconds;
          expect([name, keptTo >= wordFrom + 0.235 + PADDING_SECONDS - 0.07]).toEqual([name, true]);
          for (const at of [count(wordFrom + 0.001), count(wordFrom + 0.06), count(wordFrom + 0.1175), count(wordFrom + 0.2), count(wordFrom + 0.234), count(0.3 + 1.4 + pause / 2)]) expect(prepared.samples[at]).toBeCloseTo(recording[at] - prepared.offset, 6);
        }
      }
    }
  });

  it('RC1: speech with a mean of its own does not hide a quiet word: each block is measured around its own mean', () => {
    // A voice has a mean of its own while it speaks. The mean of the recording is then not the level of
    // its silent parts: after it is taken away they sit on what is left, here -0.011, as in the review. Measured
    // around the recording's mean, that was the "quiet level", and three times it was above the quiet word.
    // The second word is low and quiet: around the recording's mean, neither its level nor the level of its
    // fast changes reaches twice that of the silence. Around the mean of its own blocks it is far above it.
    const sentence = voiced(3.3, 0.36).map((value) => value + 0.018);
    const lowWord = Float32Array.from({ length: count(0.275) }, (_, index) => Math.sin((Math.PI * index) / count(0.275)) * 0.012 * Math.sin(index / 30));
    for (const [name, recording, wordFrom] of [
      ['before', join(silence(0.3), spokenWord(0.275, 0.047), silence(0.5), sentence, silence(1)), 0.3],
      ['after', join(silence(0.3), sentence, silence(0.5), spokenWord(0.275, 0.047), silence(1)), 0.3 + 3.3 + 0.5],
      ['before', join(silence(0.3), lowWord, silence(0.5), sentence, silence(1)), 0.3],
      ['after', join(silence(0.3), sentence, silence(0.5), lowWord, silence(1)), 0.3 + 3.3 + 0.5]
    ] as const) {
      const prepared = prepareForRecognition(recording);
      expect(Math.abs(prepared.offset - 0.011)).toBeLessThan(0.002);
      expect([name, prepared.activity]).toEqual([name, 'found']);
      const keptTo = prepared.recordedSeconds - prepared.cutAfterSeconds;
      expect([name, prepared.cutBeforeSeconds <= wordFrom, keptTo >= wordFrom + 0.275]).toEqual([name, true, true]);
      if (name === 'before') expect(prepared.activeFromSeconds!).toBeLessThan(0.36);
      else expect(prepared.activeToSeconds!).toBeGreaterThan(wordFrom + 0.275 - 0.06);
    }
  });

  it('RC1: an offset under the recording changes nothing of what is found', () => {
    const plain = inRoom(join(silence(2), spokenWord(0.235, 0.03), silence(0.8), voiced(1.4, 0.6), silence(0.7), spokenWord(0.3, 0.02), silence(1.5)), 0.0004);
    const without = prepareForRecognition(plain);
    expect(without.activity).toBe('found');
    for (const shift of [0.05, 0.2, -0.3]) {
      const prepared = prepareForRecognition(plain.map((value) => value + shift));
      expect([shift, prepared.activity, prepared.activeFromSeconds, prepared.activeToSeconds, prepared.cutBeforeSeconds, prepared.cutAfterSeconds]).toEqual([shift, 'found', without.activeFromSeconds, without.activeToSeconds, without.cutBeforeSeconds, without.cutAfterSeconds]);
      expect(prepared.offset).toBeCloseTo(without.offset + shift, 5);
    }
  });

  it('RC1: a sound is not weighed against the rest: how loud the sentence is does not decide about the word before it', () => {
    const starts = [0.05, 0.2, 0.6, 0.95].map((level) => prepareForRecognition(inRoom(join(silence(1), spokenWord(0.235, 0.02), silence(1.2), voiced(1.4, level), silence(1)), 0.0004)).activeFromSeconds!);
    for (const start of starts) expect(Math.abs(start - starts[0])).toBeLessThan(0.011);
    expect(starts[0]).toBeLessThan(1.07);
  });

  it('RC1: keeps the end of a phrase whose level falls, and the beginning of one whose level rises', () => {
    const falling = voiced(2, 0.5).map((value, index, all) => value * (1 - 0.97 * (index / all.length)));
    const rising = Float32Array.from(falling).reverse();
    for (const room of [false, true]) {
      const end = prepareForRecognition(room ? inRoom(join(silence(0.5), falling, silence(2)), 0.0004) : join(silence(0.5), falling, silence(2)));
      expect(end.activity).toBe('found');
      expect(end.activeToSeconds!).toBeGreaterThan(2.5 - 0.05);
      const start = prepareForRecognition(room ? inRoom(join(silence(2), rising, silence(0.5)), 0.0004) : join(silence(2), rising, silence(0.5)));
      expect(start.activity).toBe('found');
      expect(start.activeFromSeconds!).toBeLessThan(2.05);
    }
  });

  it('RC1: a quiet word of 60 ms after a pause is long enough to be kept', () => {
    const recording = inRoom(join(silence(0.5), voiced(1.2, 0.5), silence(0.8), voiced(0.06, 0.02), silence(1.5)), 0.0004);
    const prepared = prepareForRecognition(recording);
    expect(prepared.activity).toBe('found');
    expect(prepared.activeToSeconds!).toBeGreaterThan(0.5 + 1.2 + 0.8 + 0.06 - 0.02);
  });

  it('RC1: in a room, a quiet word counts from twice the noise on: one at two and a half times is kept', () => {
    // The noise of the room is 0.00115. The loudest part of the word is two and a half times that, and it is
    // above twice the noise for about a tenth of a second.
    for (const [name, recording, wordFrom] of [
      ['before', inRoom(join(silence(1), spokenWord(0.235, 0.00545), silence(1), voiced(1.4, 0.6), silence(1)), 0.002), 1],
      ['after', inRoom(join(silence(0.3), voiced(1.4, 0.6), silence(1), spokenWord(0.235, 0.00545), silence(2)), 0.002), 2.7]
    ] as const) {
      const prepared = prepareForRecognition(recording);
      const keptTo = prepared.recordedSeconds - prepared.cutAfterSeconds;
      expect([name, prepared.activity, prepared.cutBeforeSeconds <= wordFrom, keptTo >= wordFrom + 0.235]).toEqual([name, 'found', true, true]);
    }
  });

  it('RC1: twice the noise is not less: in a room whose noise is low in pitch, the silence before the speech is still cut', () => {
    // Noise that is mostly below 100 Hz is uneven: a block of 20 ms holds a few of its waves, so one block
    // is louder than the next. A threshold at one and a half times the quiet blocks lies inside that noise:
    // the noise then counts as sound, and nothing is cut.
    for (const seed of [3, 5, 9]) {
      let value = 0;
      const plain = join(silence(3), voiced(1.5), silence(2));
      const rumble = hiss(plain.length / SAMPLE_RATE, 0.021, seed).map((next) => (value = 0.96 * value + 0.04 * next));
      const prepared = prepareForRecognition(mix(plain, rumble));
      expect(prepared.activity).toBe('found');
      expect([seed, prepared.cutBeforeSeconds > 2.6, prepared.cutBeforeSeconds <= 3 - PADDING_SECONDS + 0.001]).toEqual([seed, true, true]);
      expect(prepared.recordedSeconds - prepared.cutAfterSeconds).toBeLessThan(3 + 1.5 + PADDING_SECONDS + 0.05);
    }
  });

  it('RC1: next to digital silence a sound counts down to a thousandth of the loudest part, and no further', () => {
    // No microphone gives digital silence. A test does, and a recording has no quiet level then.
    const at = (share: number) => prepareForRecognition(join(silence(1), spokenWord(0.235, 0.6 * share), silence(1), voiced(1.4, 0.6), silence(1)));
    for (const share of [0.02, 0.005]) expect([share, at(share).activeFromSeconds! < 1.07]).toEqual([share, true]);
    // A ten-thousandth of the level is not a sound that a 16-bit recording could hold.
    expect(Math.abs(at(0.0001).activeFromSeconds! - 2.235)).toBeLessThan(0.03);
  });

  it('but keeps what may be speech: a loud early sound, a faint one close to the speech, and anything after the speech began', () => {
    // As loud as speech: it may be a word. It stays, with the pause after it.
    const loud = prepareForRecognition(inRoom(join(silence(1), voiced(0.3, 0.1), silence(1), voiced(1.4), silence(1)), 0.0005));
    expect(Math.abs(loud.activeFromSeconds! - 1)).toBeLessThan(0.03);

    // Faint, but only 0.25 s before the voice: it may be the first consonant.
    const close = prepareForRecognition(inRoom(join(silence(1), hiss(0.15, 0.012), silence(0.25), voiced(1.4), silence(1)), 0.0005));
    expect(Math.abs(close.activeFromSeconds! - 1)).toBeLessThan(0.03);

    // Faint and alone, but after the speech began: the end of the speech is not guessed.
    const after = prepareForRecognition(inRoom(join(silence(1), voiced(1.4), silence(1), hiss(0.3, 0.012), silence(1)), 0.0005));
    expect(Math.abs(after.activeToSeconds! - 3.7)).toBeLessThan(0.03);

    // Only a faint sound in the whole recording: it is all there is, and it is kept.
    const only = prepareForRecognition(inRoom(join(silence(1), hiss(0.5, 0.012), silence(1)), 0.0005));
    expect(only.activity).toBe('found');
    expect(Math.abs(only.activeFromSeconds! - 1)).toBeLessThan(0.03);
  });

  it('fades the edges that it cut, so that a cut is not a click, and leaves the edges of the recording alone', () => {
    // A loud hum under everything, so that a hard cut would be a step.
    const cut = prepareForRecognition(join(silence(2), voiced(1.5), silence(2)).map((value, index) => value + Math.sin(index / 51) * 0.01));
    expect(cut.activity).toBe('found');
    expect(Math.abs(cut.samples[0])).toBe(0);
    expect(Math.abs(cut.samples[cut.samples.length - 1])).toBe(0);
    // A few samples later the sound is there again: the fade is 5 ms, not a part of the margin.
    expect(peak(cut.samples.subarray(0, 400))).toBeGreaterThan(0.005);

    const whole = join(silence(0.1), voiced(1.5), silence(0.1)).map((value, index) => value + Math.cos(index / 51) * 0.01);
    const kept = prepareForRecognition(whole);
    expect(kept).toMatchObject({ cutBeforeSeconds: 0, cutAfterSeconds: 0 });
    expect(kept.samples[0]).toBeCloseTo(whole[0] - kept.offset, 6);
    expect(Math.abs(kept.samples[0])).toBeGreaterThan(0.005);
  });

  it('handles a recording that is shorter than one block', () => {
    const tiny = prepareForRecognition(voiced(0.01));
    expect(tiny.recordedSeconds).toBeCloseTo(0.01, 5);
    expect(['none', 'unclear', 'found']).toContain(tiny.activity);
    expect(prepareForRecognition(new Float32Array(1)).activity).toBe('none');
  });
});

/**
 * A recording of one word (ENG-V3-03A): the word policy keeps less silence before the sound and
 * changes nothing else. What counts as sound, the end of the cut, the least length, the offset
 * and the checks are the phrase policy's.
 */
describeExperimental('preparation of a recording: one word', () => {
  /** A short word in a room, after `lead` seconds of silence and before `tail` seconds of it. */
  const wordRecording = (lead: number, tail = 1.5, level = 0.2): Float32Array => inRoom(join(silence(lead), spokenWord(0.4, level), silence(tail)));

  it('the phrase policy is the reviewed one, and it is what a recording gets when no policy is named', () => {
    expect(PHRASE_POLICY).toEqual({ paddingBeforeSeconds: 0.3, paddingAfterSeconds: 0.3, minProcessedSeconds: 1 });
    expect(PADDING_SECONDS).toBe(0.3);
    expect(MIN_PROCESSED_SECONDS).toBe(1);
    expect(Object.isFrozen(PHRASE_POLICY)).toBe(true);
    for (const recording of [wordRecording(2), inRoom(join(silence(3), voiced(1.6), silence(2))), join(silence(0.1), voiced(2), silence(0.1)), tone(2), silence(2)]) {
      const plain = prepareForRecognition(Float32Array.from(recording));
      const named = prepareForRecognition(Float32Array.from(recording), PHRASE_POLICY);
      expect(named).toEqual(plain);
    }
  });

  it('the word policy differs in one number: 0.2 s before the sound', () => {
    expect(WORD_POLICY).toEqual({ paddingBeforeSeconds: 0.2, paddingAfterSeconds: 0.3, minProcessedSeconds: 1 });
    expect(WORD_PADDING_BEFORE_SECONDS).toBe(0.2);
    expect(Object.isFrozen(WORD_POLICY)).toBe(true);
  });

  it('keeps 0.2 s before a word where a phrase keeps 0.3 s, and finds the same sound', () => {
    const recording = wordRecording(2);
    const phrase = prepareForRecognition(Float32Array.from(recording));
    const word = prepareForRecognition(Float32Array.from(recording), WORD_POLICY);
    expect(phrase.activity).toBe('found');
    expect(word).toMatchObject({ activity: 'found', reason: null, offset: phrase.offset, recordedSeconds: phrase.recordedSeconds, activeFromSeconds: phrase.activeFromSeconds, activeToSeconds: phrase.activeToSeconds });
    expect(phrase.activeFromSeconds! - phrase.cutBeforeSeconds).toBeCloseTo(0.3, 6);
    expect(word.activeFromSeconds! - word.cutBeforeSeconds).toBeCloseTo(0.2, 6);
    // The sound itself is whole, with silence on both sides of it.
    expect(word.cutBeforeSeconds).toBeLessThan(2);
    expect(word.recordedSeconds - word.cutAfterSeconds).toBeGreaterThan(2.4);
  });

  it('what a word policy hands on is a part of the recording, in order, and no sample twice', () => {
    const recording = wordRecording(2);
    const word = prepareForRecognition(Float32Array.from(recording), WORD_POLICY);
    const from = Math.round(word.cutBeforeSeconds * SAMPLE_RATE);
    expect(word.samples.length).toBe(recording.length - from - Math.round(word.cutAfterSeconds * SAMPLE_RATE));
    // Away from the two faded edges every sample is the recording's own, less the offset.
    for (let index = 200; index < word.samples.length - 200; index += 97) expect(word.samples[index]).toBeCloseTo(recording[from + index] - word.offset, 6);
    expect(word.processedSeconds).toBeLessThanOrEqual(word.recordedSeconds);
  });

  it('a short word still gets at least one second, taken from the recording after it', () => {
    const word = prepareForRecognition(wordRecording(2), WORD_POLICY);
    expect(word.processedSeconds).toBeCloseTo(1, 3);
    // 0.2 s + 0.4 s + 0.3 s would be 0.9 s: the rest comes from what follows the word.
    expect(word.recordedSeconds - word.cutAfterSeconds - word.activeToSeconds!).toBeGreaterThan(0.3);
  });

  it('a word at the very beginning loses nothing: there is less than the margin to keep', () => {
    const recording = wordRecording(0.05);
    const word = prepareForRecognition(Float32Array.from(recording), WORD_POLICY);
    expect(word).toMatchObject({ activity: 'found', cutBeforeSeconds: 0 });
    expect(word.samples[0]).toBeCloseTo(recording[0] - word.offset, 6);
  });

  it('a quiet first consonant, a quiet word and a word said several times are kept whole, as for a phrase', () => {
    // A hiss of 80 ms before the voice, at a twentieth of its level.
    const consonant = inRoom(join(silence(2), hiss(0.08, 0.012, 3), spokenWord(0.4, 0.2), silence(1.5)));
    const prepared = prepareForRecognition(consonant, WORD_POLICY);
    expect(prepared.activity).toBe('found');
    expect(prepared.cutBeforeSeconds).toBeLessThanOrEqual(2 - 0.15);

    const quiet = prepareForRecognition(wordRecording(2, 1.5, 0.02), WORD_POLICY);
    expect(quiet.activity).toBe('found');
    expect(quiet.cutBeforeSeconds).toBeLessThan(2);
    expect(quiet.recordedSeconds - quiet.cutAfterSeconds).toBeGreaterThan(2.4);

    // The word three times, with pauses of 0.6 s: the pauses stay, and so does every repetition.
    const thrice = inRoom(join(silence(2), spokenWord(0.4, 0.2), silence(0.6), spokenWord(0.4, 0.2), silence(0.6), spokenWord(0.4, 0.2), silence(1.5)));
    const all = prepareForRecognition(thrice, WORD_POLICY);
    expect(all.cutBeforeSeconds).toBeLessThan(2);
    expect(all.recordedSeconds - all.cutAfterSeconds).toBeGreaterThan(2 + 0.4 * 3 + 0.6 * 2);
    expect(all.processedSeconds).toBeGreaterThan(0.4 * 3 + 0.6 * 2);
  });

  it('no speech stays no speech, and an unclear recording stays whole, whatever the policy', () => {
    for (const recording of [silence(2), tone(2), hiss(2, 0.01)]) {
      expect(prepareForRecognition(Float32Array.from(recording), WORD_POLICY)).toEqual(prepareForRecognition(Float32Array.from(recording)));
    }
    expect(prepareForRecognition(tone(2), WORD_POLICY).activity).toBe('none');
  });

  it('a policy moves the cut and nothing else: for any margins the sound that was found is the same', () => {
    const recording = inRoom(join(silence(3), voiced(1.6), silence(2)));
    const base = prepareForRecognition(Float32Array.from(recording));
    for (const paddingBeforeSeconds of [0, 0.1, 0.2, 0.5, 5]) for (const paddingAfterSeconds of [0, 0.3, 5]) for (const minProcessedSeconds of [0, 1, 30]) {
      const other = prepareForRecognition(Float32Array.from(recording), { paddingBeforeSeconds, paddingAfterSeconds, minProcessedSeconds });
      expect(other).toMatchObject({ activity: base.activity, activeFromSeconds: base.activeFromSeconds, activeToSeconds: base.activeToSeconds, offset: base.offset });
      expect(other.cutBeforeSeconds).toBeLessThanOrEqual(base.activeFromSeconds!);
      expect(other.recordedSeconds - other.cutAfterSeconds).toBeGreaterThanOrEqual(base.activeToSeconds! - 1e-9);
      expect(() => assertRecognizerInput(other.samples)).not.toThrow();
    }
  });
});
