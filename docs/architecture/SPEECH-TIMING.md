# Speech Timing in Pronunciation Practice

## Measurement contract and acceptance criteria

Defined before candidate evaluation. Policy 1 describes the microphone signal and the words in a completed local transcript. It supplies no phonetic labels, alignment to speech sounds, reference rhythm, ideal pace or fluency rating.

| Measurement | Definition |
| --- | --- |
| Recording duration | Number of captured mono PCM samples divided by the verified capture rate in Hz. The recorder checks for 16,000 Hz. Use the actual partial final window. Permission time, button latency outside the capture, processing and inference time are excluded. |
| Higher and low energy | Divide the original, untrimmed PCM into consecutive windows of `max(1, round(rate × 0.020))` samples. In each, compute RMS about its own mean in full-scale units. At or above 0.010 (−40 dBFS RMS) is higher energy. Merge adjacent windows of the same class. Boundaries are half-open sample offsets. No smoothing, padding or fitted noise floor. |
| Leading and trailing low energy | Runs before the first and after the last higher-energy window. With no higher-energy window the whole recording is low energy and the two edges and internal pauses are undefined. |
| Estimated internal pauses | Count fully enclosed low-energy runs at least 0.200 s long. Sum their sample counts and divide by rate for the total in seconds. Shorter gaps still appear on the timeline. This cutoff defines which gaps are reported and has no pedagogical meaning. |
| Activity span | From the start of the first higher-energy window through the end of the last, including every intervening gap. Active duration is the sum of higher-energy windows alone. |
| Estimated recognized-word rate | 60 × observed transcript tokens / activity span in seconds. Count with the lexical comparison's tokenizer, including repetitions. Tokens start with a Unicode letter or number and may include combining marks. Internal apostrophes and hyphens stay in a token. Omit rate unless phrase recognition succeeds, preparation reports clear activity, the transcript has 3–256 tokens and contains letters, the span is at least 1.5 s and higher energy totals at least 0.75 s. Square brackets, parentheses or angle brackets anywhere in the text exclude it as potentially annotated. Display whole words/min and the observed count and denominator. |
| Timeline | Proportional segments cover the recording in order. A text list gives every segment's start, end and energy class. Values displayed in seconds use two decimals. |

### Engineering tolerances

- Known sample lengths and edge-aligned boundaries must agree to one sample at each fixture rate. For abrupt off-grid changes, allow one 20 ms window per boundary, 40 ms for the length of one enclosed gap. Sum tolerances per measured gap. Test the 200 ms counting boundary in integer samples.
- The timeline must tile the entire recording exactly without overlaps, holes or padded samples. Verify the rate from the unrounded denominator to floating-point precision. UI rounding allows 0.005 s and 0.5 words/min.
- Check clean gated signals, different rates and pause arrangements, a partial window, very short and very quiet signals, DC, silence, steady hum, noise and clipping. Strong noise/hum can occupy higher-energy windows. A very quiet modulated signal can be entirely below threshold. Invalid samples or missing PCM yield unavailable analysis. Interrupted and cancelled captures must never enter comparisons.
- Integration must preserve one acquisition and byte-identical prepared PCM. Timing failure must still return the normal transcript. Empty, failed, unclear and insufficient attempts must yield no numeric rate. Verify isolation across target identity, revision, navigation and disposal.
- Exercise the corrected synthetic capture harness and a local synthesized speech fixture in Chromium and Firefox. Inspect the timing panel at desktop and mobile widths and verify textual access to the timeline. These checks validate arithmetic, integration and presentation only.

## Interpretation

Input gain, automatic level control, room noise, breath, unvoiced consonants and quiet syllables affect threshold crossings. A low-energy run can occur within a word. Changing background noise can fill a real pause or extend the measured span. The recognizer can omit, insert or repeat words. Moonshine supplies no calibrated word confidence. Its recognized-word rate describes its text under the above eligibility rules. Human speech activity discrimination and pronunciation, rhythm or fluency assessment remain unsupported.

## Capture and result lifecycle

The existing worklet collects mono PCM. The recorder verifies the context rate, stops the track and returns one contiguous buffer at Stop. The existing level checks and phrase preparation read that buffer, and the session hands only the prepared samples to the existing recognition run. Once the run has consumed its PCM promise, the optional analyzer reads the original samples. A timing exception or an invalid buffer yields unavailable measurements. For a completed capture rejected by the existing recording checks, the original samples can still describe energy. A device loss or cancellation supplies no finished buffer.

For each window of length `n`, sum the differences `D = Σ(x − x₀)` from its first sample. In a second pass, sum `[n(x − x₀) − D]²`. The centered RMS is `sqrt(sum / n) / n`. Keeping the factor `n` until the last division avoids rounding a fractional mean before comparing it with the threshold. The inclusive 0.010 comparison also applies to the actual partial final window. Both passes are linear in sample count. At the existing 20 s capture limit the report contains at most 1,000 runs. The current report contains interval boundaries and scalar values. The previous eligible attempt contributes only four numbers. All are held in page/session memory.

The analyzer accepts a nonempty Float32Array of finite full-scale values from −1 through +1 and a positive integer sample rate representable exactly in JavaScript. Invalid input yields unavailable analysis. The additional fixture rates exercise the sample-clock arithmetic. Production continues to use the recorder’s verified 16 kHz context.

Duration measures delivered samples. A reported track loss cancels the recording. If a device silently stops delivering samples while its track remains live, the analyzer cannot infer the missing time or know whether the intended phrase was complete.

A multiword target from a Practice phrase group activates timing. Word lists, irregular-verb exercises and Phonetic Training use their existing paths. The page derives a local symbol from the same canonical input used by spoken-target revision contract 1 (contract, entry ID, kind and normalized text). The session receives only the opaque symbol. Navigation clears prior results even when returning to the same phrase. When Record is pressed, the page captures the target identity, the actual word/phrase policy and the current timing-scope token (or null). The session binds that recording to its existing attempt generation. The page retains the context while a result or comparison can survive. A change to any of its three fields cancels the attempt and clears both the outcome and the eligible comparison in the same reactive update. A catalog refresh with equal fields preserves the recording. The session releases late microphone grants and rejects recognition replies from older generations. Phonetic activity and word selection continue to reset the exercise. Only a current recording generation with the same scope can publish comparable timing.

Before publication, the session checks that the sample clock and the timeline end match the original capture. Runs must tile it from zero, alternate energy classes and change only at window boundaries. The session reconstructs every duration and count from those integer offsets and requires exact agreement with the analyzer. A malformed report or a throwing getter leaves any successful transcript and its independently known recording duration available. Only a finite, positive recognized-word rate from a validated report makes an attempt eligible for comparison. Empty, short, failed and cancelled attempts cannot displace the previous eligible result. The table shows the latest and previous eligible attempts side by side for duration, recognized words/min, internal gap count and total gap time. A session ending or model removal releases comparison state. The section introduces no storage or network operation.

## Measurement checks

At 8, 16, 44.1 and 48 kHz the aligned fixture has 0.30 s leading low energy, 0.80 s higher energy, a 0.42 s gap, 1.20 s higher energy and a final 0.307 s low-energy tail rounded to the nearest sample. All four rates gave one gap, a 2.42 s span and 2.00 s of higher energy. With separate 0.18, 0.20 and 0.60 s enclosed gaps, the analyzer counted two totaling 0.80 s. A four-token transcript on a 2.50 s span gave 96 words/min.

The existing synthesized “I would like to clarify the requirements before we start” fixture contains 70,320 samples at 16 kHz (4.395 s). The analyzer reported 0.22 s leading, 0.955 s trailing, 3.22 s of span and 2.96 s higher energy. Adding 0.40 s of digital silence before it and 0.60 s after it increased just the respective edges and recording duration by exactly those amounts. These checks use known sample edits. They provide no ground truth for where a human would hear a word or pause.

See [the review handoff](../handoffs/ENG-V3-03D-01.md) for the verification commands, browser observations, evidence location and outstanding release conditions.
