// Test-only measurements of the captured signal. No recognition result participates in qualification.
export function humFacts(samples) {
  const rate = 16000;
  let first = 0, end = samples.length;
  while (first < end && Math.abs(samples[first]) < 1e-8) first++;
  while (end > first && Math.abs(samples[end - 1]) < 1e-8) end--;
  const rms = [];
  for (let start = 0; start + 320 <= samples.length; start += 160) {
    let mean = 0, power = 0;
    for (let i = start; i < start + 320; i++) mean += samples[i];
    mean /= 320;
    for (let i = start; i < start + 320; i++) power += (samples[i] - mean) ** 2;
    rms.push(Math.sqrt(power / 320));
  }
  const sorted = [...rms].sort((a, b) => a - b);
  // Fit a 50 Hz sine/cosine to complete 20 ms periods, independently of oscillator phase.
  const tone = (start, length) => {
    const segment = samples.slice(start, start + length);
    let sin = 0, cos = 0;
    for (let i = 0; i < segment.length; i++) {
      sin += segment[i] * Math.sin(2 * Math.PI * 50 * i / rate);
      cos += segment[i] * Math.cos(2 * Math.PI * 50 * i / rate);
    }
    sin *= 2 / segment.length; cos *= 2 / segment.length;
    let residual = 0;
    for (let i = 0; i < segment.length; i++) residual += (segment[i] - sin * Math.sin(2 * Math.PI * 50 * i / rate) - cos * Math.cos(2 * Math.PI * 50 * i / rate)) ** 2;
    return { amplitude: Math.hypot(sin, cos), residualRms: Math.sqrt(residual / segment.length) };
  };
  let speechFirst = -1, speechLast = -1;
  for (let i = 0; i < samples.length; i++) if (Math.abs(samples[i]) > 0.04) {
    if (speechFirst < 0) speechFirst = i;
    speechLast = i;
  }
  return {
    seconds: samples.length / rate, leadingDigitalSilence: first / rate,
    trailingDigitalSilence: (samples.length - end) / rate,
    quietFloorRms: sorted[Math.floor(sorted.length * .1)] ?? 0,
    firstRms: rms.slice(0, 45), lastRms: rms.slice(-70),
    speechFrom: speechFirst / rate, speechTo: speechLast / rate,
    leadingTone: tone(8000, 16000), trailingTone: tone(Math.max(0, samples.length - 8000), 8000)
  };
}

export function qualifySteadyHum(samples, speechSeconds) {
  const facts = humFacts(samples);
  const tone = value => value.amplitude >= .0095 && value.amplitude <= .0105 && value.residualRms < .0001;
  const conditions = {
    quietFloor: facts.quietFloorRms >= .0065 && facts.quietFloorRms <= .0076,
    noDigitalTail: facts.trailingDigitalSilence < .002,
    steadyLead: tone(facts.leadingTone), steadyTail: tone(facts.trailingTone),
    speechAfterLead: facts.speechFrom >= 2.5 && facts.speechFrom <= 3.5,
    wholeSpeechSpan: facts.speechTo - facts.speechFrom >= speechSeconds - .35,
    enoughTail: facts.seconds - facts.speechTo >= .6
  };
  return { qualified: Object.values(conditions).every(Boolean), conditions, facts };
}

export async function capturedSamples(page, handed = false) {
  const encoded = await page.evaluate(handed => {
    const samples = handed ? window.__handedSamples ?? new Float32Array() : new Float32Array(window.__raw.reduce((n, chunk) => n + chunk.length, 0));
    let at = 0;
    if (!handed) for (const chunk of window.__raw) { samples.set(chunk, at); at += chunk.length; }
    const bytes = new Uint8Array(samples.buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  }, handed);
  const bytes = Buffer.from(encoded, 'base64');
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
}
