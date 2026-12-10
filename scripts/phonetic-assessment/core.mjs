// Pure, shared Node/browser research algorithms. No ASR text or target enters decoding.
export const POLICY = Object.freeze({ maxSeconds: 20, minSeconds: 0.15, minRms: 0.0001, minPhonePosterior: 0.55 });
const INVENTORY = new Set('p b t d k g f v θ ð s z ʃ ʒ h m n ŋ l r j w tʃ dʒ iː ɪ e æ ɑː ɒ ɔː ʊ uː ʌ ə ɜː eɪ aɪ ɔɪ aʊ oʊ əʊ ɪə eə ʊə'.split(' '));
// Notation conversions only. Do NOT merge /ɪ,iː/, /æ,e/, /θ,s/, or voiced pairs.
const ALIASES = { 'ɹ': ['r'], 'ɛ': ['e'], 'ɡ': ['g'], 'ɚ': ['ə', 'r'], 'ɝ': ['ɜː', 'r'], 'ɜːɹ': ['ɜː', 'r'], 'əl': ['ə', 'l'], 'ən': ['ə', 'n'], 'əm': ['ə', 'm'] };
export function mapPhone(token) {
  if (INVENTORY.has(token)) return [token];
  return ALIASES[token] ?? null; // Unfamiliar phones stay explicit; no closest-phone guessing.
}
export function parseWav(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = p => String.fromCharCode(...bytes.subarray(p, p + 4));
  if (bytes.length < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Unsupported input: expected RIFF WAV.');
  let fmt, pcm;
  for (let p = 12; p + 8 <= bytes.length;) {
    const size = d.getUint32(p + 4, true), start = p + 8;
    if (start + size > bytes.length) throw new Error('Truncated WAV chunk.');
    if (tag(p) === 'fmt ' && size >= 16) fmt = { format: d.getUint16(start, true), channels: d.getUint16(start + 2, true), rate: d.getUint32(start + 4, true), bits: d.getUint16(start + 14, true) };
    if (tag(p) === 'data') pcm = { start, size };
    p = start + size + (size % 2);
  }
  if (!fmt || !pcm || fmt.format !== 1 || fmt.channels !== 1 || fmt.rate !== 16000 || fmt.bits !== 16 || pcm.size % 2) throw new Error('Unsupported WAV: supply 16 kHz mono signed 16-bit PCM.');
  if (pcm.size / 32000 > POLICY.maxSeconds) throw new Error('Unsupported input: maximum duration is 20 seconds.');
  const samples = new Float32Array(pcm.size / 2);
  for (let i = 0; i < samples.length; i++) samples[i] = d.getInt16(pcm.start + 2 * i, true) / 32768;
  return samples;
}
export function prepare(samples) {
  const seconds = samples.length / 16000;
  if (!(samples instanceof Float32Array) || seconds < POLICY.minSeconds || seconds > POLICY.maxSeconds) return { status: 'unsupported', reason: 'duration-or-format' };
  let sum = 0, sq = 0, peak = 0, clipped = 0, crossings = 0;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    if (!Number.isFinite(x) || Math.abs(x) > 1) return { status: 'unsupported', reason: 'non-finite-or-out-of-range-pcm' };
    sum += x; sq += x * x; peak = Math.max(peak, Math.abs(x));
    if (Math.abs(x) >= 0.999) clipped++;
    if (i && x * samples[i - 1] < 0) crossings++;
  }
  const mean = sum / samples.length, variance = Math.max(0, sq / samples.length - mean * mean);
  const quality = { seconds, rms: Math.sqrt(variance), peak, clippedFraction: clipped / samples.length, zeroCrossingRate: crossings / samples.length };
  if (quality.rms < POLICY.minRms) return { status: 'abstained', reason: 'silence-or-too-quiet', quality };
  if (quality.clippedFraction > 0.05) return { status: 'abstained', reason: 'heavily-clipped', quality };
  if (quality.zeroCrossingRate > 0.35) return { status: 'abstained', reason: 'noise-like-input', quality };
  const normalized = Float32Array.from(samples, x => (x - mean) / Math.sqrt(variance + 1e-7));
  return { status: 'prepared', quality, normalized };
}
export function logSoftmax(logits, width) {
  if (!Number.isInteger(width) || width < 2 || logits.length % width) throw new Error('Invalid logits shape.');
  const result = new Float32Array(logits.length);
  for (let t = 0; t < logits.length; t += width) {
    let max = -Infinity;
    for (let c = 0; c < width; c++) { if (!Number.isFinite(logits[t + c])) throw new Error('Non-finite model output.'); max = Math.max(max, logits[t + c]); }
    let sum = 0;
    for (let c = 0; c < width; c++) sum += Math.exp(logits[t + c] - max);
    const z = max + Math.log(sum);
    for (let c = 0; c < width; c++) result[t + c] = logits[t + c] - z;
  }
  return result;
}
export function decode(logp, vocab, blank = 0) {
  const tokens = Object.keys(vocab).sort((a, b) => vocab[a] - vocab[b]), width = tokens.length;
  const events = [];
  let previous = blank, last;
  for (let t = 0; t < logp.length / width; t++) {
    let best = 0;
    for (let c = 1; c < width; c++) if (logp[t * width + c] > logp[t * width + best]) best = c;
    if (best !== blank && best !== previous) {
      const top = tokens.map((token, c) => ({ token, posterior: Math.exp(logp[t * width + c]) })).sort((a, b) => b.posterior - a.posterior).slice(0, 3);
      last = { raw: tokens[best], id: best, frameStart: t, frameEnd: t + 1, peakPosterior: top[0].posterior, alternatives: top, ipa: mapPhone(tokens[best]) };
      events.push(last);
    } else if (best !== blank && last) {
      last.frameEnd = t + 1;
      last.peakPosterior = Math.max(last.peakPosterior, Math.exp(logp[t * width + best]));
    }
    previous = best;
  }
  const unsupported = [...new Set(events.filter(e => !e.ipa).map(e => e.raw))];
  const uncertain = events.filter(e => e.peakPosterior < POLICY.minPhonePosterior).length;
  return {
    status: !events.length ? 'abstained' : unsupported.length ? 'unsupported-vocabulary' : uncertain ? 'uncertain' : 'observed',
    reason: !events.length ? 'blank-only' : unsupported.length ? 'unmapped-acoustic-labels' : uncertain ? 'low-model-posterior' : null,
    rawPhones: events.map(e => e.raw), phones: events.flatMap(e => e.ipa ?? [`?${e.raw}`]), events, unsupported, uncertain,
    caution: 'Acoustic model posteriors are not calibrated probabilities of correct pronunciation.'
  };
}
export function editAlignment(reference, observed) {
  const n = reference.length, m = observed.length;
  if (n > 256 || m > 1000) throw new Error('Sequence too long.');
  const cost = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = 0; i <= n; i++) cost[i][0] = i;
  for (let j = 0; j <= m; j++) cost[0][j] = j;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) cost[i][j] = Math.min(cost[i - 1][j - 1] + (reference[i - 1] === observed[j - 1] ? 0 : 1), cost[i - 1][j] + 1, cost[i][j - 1] + 1);
  const operations = [];
  let i = n, j = m;
  while (i || j) {
    if (i && j && cost[i][j] === cost[i - 1][j - 1] + (reference[i - 1] === observed[j - 1] ? 0 : 1)) {
      operations.push({ type: reference[i - 1] === observed[j - 1] ? 'match' : 'substitution', referenceIndex: i - 1, observedIndex: j - 1, expected: reference[--i], observed: observed[--j] });
    } else if (i && cost[i][j] === cost[i - 1][j] + 1) operations.push({ type: 'omission', referenceIndex: i - 1, expected: reference[--i], observed: null });
    else operations.push({ type: 'insertion', referenceIndex: i, observedIndex: j - 1, expected: null, observed: observed[--j] });
  }
  operations.reverse();
  return { distance: cost[n][m], referenceLength: n, operations };
}
export function compare(recognition, variants) {
  if (!Array.isArray(variants) || !variants.length || variants.some(v => !Array.isArray(v) || !v.length || v.some(p => !INVENTORY.has(p)))) return { status: 'unsupported-reference', reason: 'Provide independently reviewed, tokenized IPA variants.' };
  if (['abstained', 'unsupported-vocabulary', 'unsupported'].includes(recognition.status)) return { status: 'abstained', reason: recognition.reason };
  const comparisons = variants.map((v, variant) => ({ variant, reference: v, ...editAlignment(v, recognition.phones) }));
  const chosen = comparisons.reduce((a, b) => b.distance < a.distance ? b : a);
  return { status: recognition.status === 'uncertain' ? 'uncertain' : 'provisional', ...chosen, alternatives: comparisons.map(({ variant, distance }) => ({ variant, distance })), caveat: 'Possible differences; recognition and alignment errors can mimic learner errors. A match does not prove correct articulation.' };
}
// CTC Viterbi alignment. It is conditioned on the reference and MUST NOT replace decode().
export function alignCTC(logp, width, targetIds, blank = 0) {
  if (!targetIds.length || targetIds.length > 256 || targetIds.some(id => !Number.isInteger(id) || id <= 0 || id >= width)) return { status: 'unsupported-reference' };
  const T = logp.length / width, labels = [blank];
  for (const id of targetIds) labels.push(id, blank);
  const S = labels.length, back = new Int16Array(T * S).fill(-1);
  let previous = new Float64Array(S).fill(-Infinity);
  previous[0] = logp[blank]; previous[1] = logp[targetIds[0]];
  for (let t = 1; t < T; t++) {
    const current = new Float64Array(S).fill(-Infinity);
    for (let s = 0; s < S; s++) {
      let from = s, best = previous[s];
      if (s > 0 && previous[s - 1] > best) { from = s - 1; best = previous[from]; }
      if (s > 1 && labels[s] !== blank && labels[s] !== labels[s - 2] && previous[s - 2] > best) { from = s - 2; best = previous[from]; }
      current[s] = best + logp[t * width + labels[s]];
      back[t * S + s] = from;
    }
    previous = current;
  }
  let s = previous[S - 1] >= previous[S - 2] ? S - 1 : S - 2;
  if (!Number.isFinite(previous[s])) return { status: 'impossible-alignment' };
  const frames = Array.from({ length: targetIds.length }, () => []);
  for (let t = T - 1; t >= 0; t--) {
    if (s % 2) frames[(s - 1) / 2].push(t);
    if (t) s = back[t * S + s];
  }
  return { status: 'aligned-not-verified', caveat: 'Forced occurrence is not evidence of production. CTC spikes are not phoneme duration boundaries; margins are uncalibrated GOP-like diagnostics.', phones: frames.map((ts, i) => {
    ts.reverse();
    let margin = 0, posterior = 0;
    const competitors = {};
    for (const t of ts) {
      let competitor = -1, best = -Infinity;
      for (let c = 0; c < width; c++) if (c !== blank && c !== targetIds[i] && logp[t * width + c] > best) { competitor = c; best = logp[t * width + c]; }
      margin += logp[t * width + targetIds[i]] - best;
      posterior += Math.exp(logp[t * width + targetIds[i]]);
      competitors[competitor] = (competitors[competitor] ?? 0) + 1;
    }
    return { targetIndex: i, tokenId: targetIds[i], frameStart: ts[0], frameEnd: ts.at(-1) + 1, meanPosterior: posterior / ts.length, meanLogMargin: margin / ts.length, competitorId: Number(Object.entries(competitors).sort((a, b) => b[1] - a[1])[0][0]) };
  }) };
}
export function referenceIds(phones, vocab) {
  const inverse = { r: 'ɹ', e: 'ɛ', g: 'ɡ' };
  return phones.map(p => vocab[inverse[p] ?? p]);
}
export function analyze(logits, dims, vocab, variants) {
  if (dims.length !== 3 || dims[0] !== 1 || dims[2] !== Object.keys(vocab).length || logits.length !== dims[1] * dims[2]) throw new Error('Unsupported model output contract.');
  const logp = logSoftmax(logits, dims[2]);
  const recognition = decode(logp, vocab);
  const comparison = variants ? compare(recognition, variants) : { status: 'no-reference' };
  const alignment = comparison.status === 'unsupported-reference' ? { status:'unsupported-reference' } : variants?.[0] ? alignCTC(logp, dims[2], referenceIds(variants[0], vocab)) : null;
  return { recognition, comparison, alignment };
}
