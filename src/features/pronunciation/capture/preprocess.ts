import { SAMPLE_RATE } from '../audio';

/**
 * A finished recording, made ready for the recognizer (ENG-V3-02A-R2, changed in RC1).
 *
 * Why this exists. The recognizer's model answers with no words when the speech begins
 * later than about one second after the recording starts, and when the signal rides on a
 * large constant offset. A person who chooses Record and then looks at the phrase begins
 * later than that. So the silence before and after the sound is cut away here, in the
 * page, before the samples go to the recognizer. The model and the Worker are not changed.
 *
 * What it can know. It measures how loud each short block is and for how long a sound
 * lasts. From that it cannot tell a word from a breath, a cough or a chair: a quiet "No"
 * and a breath look alike. So it does not try to. What it removes is silence: the part
 * before the first sound and the part after the last one. Every sound that lasts as long as
 * the shortest word is kept, however quiet it is next to the rest and however long the pause
 * after it. (Until RC1 a faint sound that stood alone before the rest was passed over as "a
 * breath". That took whole quiet first words away, and the rule is gone.)
 *
 * What it does, in this order:
 *
 * 1. Checks the input: 16 kHz mono floats, not empty, every value a number.
 * 2. Removes a constant offset: the mean of the recording.
 * 3. Measures blocks of 20 ms, every 10 ms, in two ways: how far the samples of the block
 *    move around the block's own mean, and the same for their fast changes, which is where
 *    quiet consonants such as "s", "f" and "th" show. Because each block is measured around
 *    its own mean, an offset adds nothing to a silent block, whatever is left of it.
 * 4. Calls a block active when either measure is twice that of the quiet blocks of the same
 *    recording. Where those are digital silence, a block is active from a thousandth of the
 *    loudest part on.
 * 5. Keeps everything from the first to the last lasting sound, with 0.3 s on each side.
 *    Pauses between them are kept as they are, whatever their length.
 * 6. Checks the result and hands it over in the same form: 16 kHz mono floats from -1 to 1.
 *
 * It is careful in one direction: when it is not sure, it keeps the audio. The price is
 * known: a sound long before the speech, also a faint one, is kept with the silence after
 * it, and the recognizer's model may then answer with no words, as it does for late speech.
 *
 * - "found": lasting sound stands out clearly from the quiet blocks. The recording is cut.
 * - "unclear": something stands out, but not clearly (speech close to the noise). Nothing
 *   is cut: the whole recording goes to the recognizer, with its offset removed.
 * - "none": what stands out clearly is shorter than any word (a click), or the sound is
 *   steady from beginning to end (a hum, a fan, noise, silence). The recognizer is not asked.
 *
 * It is a pure function of the samples: the same recording gives the same result. It
 * keeps nothing, sends nothing and judges no pronunciation. It reports what it did, in
 * seconds, so that the screen can say how much of a recording the recognizer got.
 */
export { SAMPLE_RATE };

/** One block that is measured: 20 ms. */
const BLOCK = 320;
/** A new block every 10 ms. */
const STEP = 160;
/**
 * What is kept before the first and after the last lasting sound.
 *
 * Before: the model needs the speech to begin within its first second, so this cannot be much longer.
 * After: 0.5 s was measured too and was not better (ENG-V3-02A-R2, the handoff says how).
 */
export const PADDING_SECONDS = 0.3;
/** The recognizer's model may repeat itself on less than about a second, so a short word keeps more of what follows it. */
export const MIN_PROCESSED_SECONDS = 1;
/**
 * A block is active when it is this many times louder than the quiet blocks: 6 dB. Even noise does
 * not come near it. A higher number loses quiet words: with 3, whole last words were lost that 2 keeps.
 * A lower number lies inside noise that is uneven, such as noise that is low in pitch: with 1.5 such
 * noise counts as sound, and nothing is cut. Noise that swells to several times its level counts as
 * sound with 2 as well. Then the recording is kept as it is, which is the safe side.
 */
const ABOVE_QUIET = 2;
/**
 * Only where the quiet blocks are digital silence, so that there is no quiet level to compare with: a
 * block is active from this share of the loudest part on, 60 dB below it. (It was 0.02 until RC1, and
 * that removed words spoken at a tenth and a twentieth of the level of the rest.)
 */
const BELOW_LOUDEST = 0.001;
/** Active blocks that are no further apart than this are one sound: a pause inside a word, a closed consonant. 0.2 s. */
const BRIDGE_BLOCKS = 20;
/** A sound lasts when it has this many active blocks: about 50 ms. No word is shorter. A click is. */
const LASTING_BLOCKS = 6;
/** Below this the loudest part does not stand out from the quiet blocks at all: a steady sound. */
const STEADY_CONTRAST = 2;
/** From this on the loudest part stands out clearly, and the edges of the sound can be trusted. */
const CLEAR_CONTRAST = 4;
/** A cut edge fades in or out over this long, so that the cut itself is not a click. */
const FADE = 80;
const PRE_EMPHASIS = 0.97;

/**
 * How much is kept around the sound (ENG-V3-03A). What counts as sound is the same for every policy: the
 * thresholds and the rules above do not depend on it. A policy changes only the margins of the cut.
 */
export type PreparationPolicy = {
  /** Kept before the first lasting sound. */
  paddingBeforeSeconds: number;
  /** Kept after the last lasting sound. */
  paddingAfterSeconds: number;
  /** A shorter result keeps more of what follows the sound, then of what precedes it, up to this length. */
  minProcessedSeconds: number;
};

/** The policy of ENG-V3-02A-R2-RC1, for every recording unless another one is named. */
export const PHRASE_POLICY: PreparationPolicy = Object.freeze({ paddingBeforeSeconds: PADDING_SECONDS, paddingAfterSeconds: PADDING_SECONDS, minProcessedSeconds: MIN_PROCESSED_SECONDS });

/**
 * What is kept before the sound when the text to say is one word (ENG-V3-03A).
 *
 * The recognizer's model answers a single short word less often the more silence stands before it. Measured
 * with 1,056 synthetic recordings of 66 single words: with 0.3 s before the word 608 were recognized as the
 * word and 130 gave no words; with 0.25 s 650 and 90; with 0.2 s 676 and 41; with 0.15 s 671 and 39; with
 * 0.1 s 686 and 45; with 0.05 s 627 and 74. From 0.15 s down the cut begins to reach into a quiet first
 * consonant (2, 19 and 26 recordings). 0.2 s is the shortest margin that cut into none of these words, so it
 * is the one that is used: keeping the speech whole comes before a few more recognized words.
 *
 * It is not a promise for every voice. With the same words spoken slower and faster (another 1,056
 * recordings) 0.2 s cut into the faint edge of 4: at most 0.06 s, never louder than 1.5 % of the loudest
 * part of the word, all of them quiet recordings with noise. The phrase policy cut into 2 of the same set.
 */
export const WORD_PADDING_BEFORE_SECONDS = 0.2;

/**
 * For a recording of one word. One number differs from the phrase policy: the silence kept before the sound.
 * After the sound and for the least length it is the phrase policy: a longer or a shorter end, a shorter
 * least length and added silence were measured too, and none was better (the handoff of ENG-V3-03A says how).
 */
export const WORD_POLICY: PreparationPolicy = Object.freeze({ paddingBeforeSeconds: WORD_PADDING_BEFORE_SECONDS, paddingAfterSeconds: PADDING_SECONDS, minProcessedSeconds: MIN_PROCESSED_SECONDS });

export type NoActivityReason =
  /** Nothing lasts longer than a click. */
  | 'brief'
  /** A steady sound from beginning to end: a hum, a fan, noise. */
  | 'steady';

export type PreparedAudio = {
  /** What the recognizer gets: 16 kHz mono, from -1 to 1. Empty when there is no activity. */
  samples: Float32Array;
  activity: 'found' | 'unclear' | 'none';
  /** Why there is no activity. Only with `activity: 'none'`. */
  reason: NoActivityReason | null;
  /** The length of the recording as it was made. */
  recordedSeconds: number;
  /** The length of what the recognizer gets. */
  processedSeconds: number;
  /** Where the first lasting sound begins and the last one ends in the recording. Only with `activity: 'found'`. */
  activeFromSeconds: number | null;
  activeToSeconds: number | null;
  /** How much was cut away before and after. */
  cutBeforeSeconds: number;
  cutAfterSeconds: number;
  /** The constant offset that was removed. */
  offset: number;
};

/** The recording is not what the recognizer's input must be. A fault of the application or the browser, not of the speaker. */
export class InvalidAudioError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidAudioError';
  }
}

const seconds = (samples: number): number => samples / SAMPLE_RATE;

/**
 * What the recognizer gets must be samples from -1 to 1, and at least one of them. The steps of the
 * preparation give nothing else. This is checked all the same, on the way out, so that a later change
 * of a step cannot hand the recognizer something that is not a recording.
 */
export function assertRecognizerInput(samples: Float32Array): Float32Array {
  if (!(samples instanceof Float32Array) || samples.length === 0) throw new InvalidAudioError('The prepared recording is empty.');
  for (let index = 0; index < samples.length; index += 1) {
    const value = samples[index];
    // Written so that a value that is not a number fails too.
    if (!(value >= -1 && value <= 1)) throw new InvalidAudioError('The prepared recording holds a value that is not a sample.');
  }
  return samples;
}

/** The value below which the given share of the values lies. */
function percentile(values: Float32Array, share: number): number {
  const sorted = Float32Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
}

/** The loudest level that lasts for three blocks in a row: a single block is not enough. */
function lastingMaximum(levels: Float32Array): number {
  if (levels.length < 3) return Math.max(...levels);
  let best = 0;
  for (let index = 1; index < levels.length - 1; index += 1) best = Math.max(best, Math.min(levels[index - 1], levels[index], levels[index + 1]));
  return best;
}

export function prepareForRecognition(recording: Float32Array, policy: PreparationPolicy = PHRASE_POLICY): PreparedAudio {
  if (!(recording instanceof Float32Array)) throw new InvalidAudioError('The recording is not a list of 32-bit samples.');
  if (recording.length === 0) throw new InvalidAudioError('The recording is empty.');
  let sum = 0;
  for (let index = 0; index < recording.length; index += 1) {
    const value = recording[index];
    if (!Number.isFinite(value)) throw new InvalidAudioError('The recording holds a value that is not a number.');
    sum += value;
  }

  // 1. The offset. What it pushes out of the range is brought back to the edge.
  const offset = sum / recording.length;
  const centred = new Float32Array(recording.length);
  for (let index = 0; index < recording.length; index += 1) centred[index] = Math.max(-1, Math.min(1, recording[index] - offset));

  const base = { recordedSeconds: seconds(recording.length), offset };
  const whole = (activity: 'unclear'): PreparedAudio => ({ ...base, samples: assertRecognizerInput(centred), activity, reason: null, processedSeconds: seconds(centred.length), activeFromSeconds: null, activeToSeconds: null, cutBeforeSeconds: 0, cutAfterSeconds: 0 });
  const nothing = (reason: NoActivityReason): PreparedAudio => ({ ...base, samples: new Float32Array(0), activity: 'none', reason, processedSeconds: 0, activeFromSeconds: null, activeToSeconds: null, cutBeforeSeconds: 0, cutAfterSeconds: 0 });

  // 2. Two levels for each block: of the signal, and of its fast changes. Each is how far the values move
  //    around the mean of their own block. The mean of the whole recording is not the level that a silent
  //    part sits on: speech has a mean of its own, so a silent part keeps a small offset after step 1. Measured
  //    around the recording's mean, that offset was the "quiet level", and quiet speech stayed below three
  //    times it.
  const blocks = recording.length < BLOCK ? 1 : Math.floor((recording.length - BLOCK) / STEP) + 1;
  const level = new Float32Array(blocks);
  const sharp = new Float32Array(blocks);
  // The fast change at a sample: the sample against the one before it.
  const changeAt = (index: number): number => centred[index] - PRE_EMPHASIS * (index > 0 ? centred[index - 1] : 0);
  for (let block = 0; block < blocks; block += 1) {
    const from = block * STEP;
    const to = Math.min(recording.length, from + BLOCK);
    const size = to - from;
    let values = 0;
    let changes = 0;
    for (let index = from; index < to; index += 1) {
      values += centred[index];
      changes += changeAt(index);
    }
    const middle = values / size;
    const middleChange = changes / size;
    let squares = 0;
    let changeSquares = 0;
    for (let index = from; index < to; index += 1) {
      const value = centred[index] - middle;
      const change = changeAt(index) - middleChange;
      squares += value * value;
      changeSquares += change * change;
    }
    level[block] = Math.sqrt(squares / size);
    sharp[block] = Math.sqrt(changeSquares / size);
  }

  // 3. What "quiet" and "loud" mean in this recording.
  const quiet = percentile(level, 0.1);
  const quietSharp = percentile(sharp, 0.1);
  const loudest = lastingMaximum(level);
  const loudestSharp = lastingMaximum(sharp);
  // Nothing that lasts stands out. When a single block does, it is a click: brief. Otherwise the sound is
  // steady from beginning to end, or there is none at all.
  if (loudest === 0 || loudest < quiet * STEADY_CONTRAST) {
    let top = 0;
    for (let block = 0; block < blocks; block += 1) top = Math.max(top, level[block]);
    return nothing(top > 0 && top >= quiet * CLEAR_CONTRAST ? 'brief' : 'steady');
  }
  // Something stands out, but not clearly: speech close to the noise. Neither its edges nor its absence can
  // be trusted. Everything is kept, and the recognizer decides.
  if (loudest < quiet * CLEAR_CONTRAST) return whole('unclear');

  // The quiet level decides. The share of the loudest part decides only where the quiet level is so low
  // that it says nothing: digital silence, which no microphone gives.
  const threshold = Math.max(quiet * ABOVE_QUIET, loudest * BELOW_LOUDEST);
  const thresholdSharp = Math.max(quietSharp * ABOVE_QUIET, loudestSharp * BELOW_LOUDEST);
  const active = (block: number): boolean => level[block] > threshold || sharp[block] > thresholdSharp;

  // 4. Sounds, and among them the ones that last. A sound is not weighed against the others: how loud it is
  //    next to the rest and how long the pause after it is say nothing about whether it is a word.
  let first = -1;
  let last = -1;
  for (let block = 0; block < blocks; ) {
    if (!active(block)) {
      block += 1;
      continue;
    }
    const start = block;
    let end = block;
    let count = 0;
    let gap = 0;
    for (; block < blocks && gap <= BRIDGE_BLOCKS; block += 1) {
      if (active(block)) {
        end = block;
        count += 1;
        gap = 0;
      } else {
        gap += 1;
      }
    }
    if (count < LASTING_BLOCKS) continue;
    if (first < 0) first = start;
    last = end;
  }
  // What stands out clearly is shorter than any word: a click, a knock.
  if (first < 0) return nothing('brief');

  // 5. The cut: from the first to the last lasting sound with their margins, and never less than the
  //    recognizer can use.
  const before = Math.round(policy.paddingBeforeSeconds * SAMPLE_RATE);
  const after = Math.round(policy.paddingAfterSeconds * SAMPLE_RATE);
  const least = Math.round(policy.minProcessedSeconds * SAMPLE_RATE);
  const activeFrom = first * STEP;
  const activeTo = Math.min(recording.length, last * STEP + BLOCK);
  let from = Math.max(0, activeFrom - before);
  let to = Math.min(recording.length, activeTo + after);
  // A short word: more of what follows it is kept first, because silence after the speech does no harm.
  if (to - from < least) to = Math.min(recording.length, from + least);
  if (to - from < least) from = Math.max(0, to - least);

  const samples = centred.slice(from, to);
  // A cut edge is faded, so that the cut is not heard as a click. An edge of the recording itself is left alone.
  const fade = Math.min(FADE, Math.floor(samples.length / 2));
  if (from > 0) for (let index = 0; index < fade; index += 1) samples[index] *= index / fade;
  if (to < recording.length) for (let index = 0; index < fade; index += 1) samples[samples.length - 1 - index] *= index / fade;

  return {
    ...base,
    samples: assertRecognizerInput(samples),
    activity: 'found',
    reason: null,
    processedSeconds: seconds(samples.length),
    activeFromSeconds: seconds(activeFrom),
    activeToSeconds: seconds(activeTo),
    cutBeforeSeconds: seconds(from),
    cutAfterSeconds: seconds(recording.length - to)
  };
}
