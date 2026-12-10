// Browser-only fixture infrastructure. The real recorder/worklet still receives every sample.
// Start the finite source only after the recorder has connected its collector. Two seconds
// of trailing context keep it supplying samples through the planned capture window, as in
// the review's extended-fixture control. Never fabricate counts or lower the precondition.
export function installSyntheticCapture({ encoded }) {
  const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
  const clip = new Float32Array(bytes.buffer);
  window.__requests = []; window.__streams = []; window.__players = [];
  window.__collectors = []; window.__fixtures = []; window.__raw = [];
  window.__fixtureConfig = {};
  navigator.mediaDevices.getUserMedia = async () => {
    window.__requests.push({ referencePlaying: window.__speaking });
    if (window.__rejectMic) throw new DOMException('Synthetic denied microphone', 'NotAllowedError');
    if (window.__holdMic) await new Promise(done => { window.__releaseMic = done; });
    if (window.__fixtureClosing) throw new DOMException('Fixture context is closing', 'AbortError');
    const player = new AudioContext({ sampleRate: 16000 });
    const config = { ...window.__fixtureConfig };
    const destination = player.createMediaStreamDestination();
    const source = player.createBufferSource();
    const buffer = player.createBuffer(1, clip.length + (config.finiteBeforeCollector ? 4000 : 32000), 16000);
    buffer.copyToChannel(clip, 0, config.finiteBeforeCollector ? 4000 : 0);
    source.buffer = buffer; source.connect(destination);
    const fixture = { player, source, destination, required: clip.length, started: false,
      completed: false, stopped: false, error: null, rawAtStart: 0, handoff: null,
      connectedAt: null, firstCollector: null, startTime: null, endTime: null, plannedSeconds: buffer.duration, finite: Boolean(config.finiteBeforeCollector) };
    window.__fixtures.push(fixture); window.__players.push(player); window.__streams.push(destination.stream);
    const stop = () => {
      if (fixture.stopped) return;
      fixture.stopped = true;
      try { source.stop(); source.disconnect(); } catch {}
      void player.close();
    };
    for (const track of destination.stream.getTracks()) {
      const original = track.stop.bind(track);
      track.stop = () => { original(); stop(); };
    }
    fixture.start = () => {
      if (fixture.started || fixture.stopped) return;
      fixture.started = true;
      fixture.rawAtStart = window.__raw.reduce((n, p) => n + p.length, 0);
      fixture.startTime = player.currentTime;
      source.start();
    };
    source.onended = () => {
      fixture.completed = true; fixture.endTime = player.currentTime;
      if (!fixture.stopped && fixture.endTime + 128 / 16000 < fixture.startTime + fixture.plannedSeconds)
        fixture.error = 'Synthetic source ended before the planned capture window.';
    };
    if (fixture.finite) fixture.start();
    try {
      const waitingAt = performance.now();
      await player.resume();
      const handoff = config.handoffSeconds ?? 0.15;
      if (fixture.finite) {
        for (let waited = 0; waited < 3000 && player.currentTime < handoff; waited += 5) await new Promise(done => setTimeout(done, 5));
      } else {
        // Delay handoff without playing/consuming any of the clip. A silent context's
        // clock is not a stream-readiness signal; the collector connection starts it.
        await new Promise(done => setTimeout(done, handoff * 1000));
      }
      if (player.state !== 'running' || (fixture.finite && player.currentTime < handoff)) throw new Error('Synthetic source readiness exhausted.');
      fixture.handoff = player.currentTime;
      fixture.handoffWaitMs = performance.now() - waitingAt;
      return destination.stream;
    } catch (error) {
      fixture.error = String(error);
      for (const track of destination.stream.getTracks()) track.stop();
      throw error;
    }
  };
  const RealNode = window.AudioWorkletNode;
  window.AudioWorkletNode = class extends RealNode {
    constructor(...args) {
      super(...args);
      window.__raw = [];
      const mine = window.__raw, fixture = window.__fixtures.at(-1);
      this.fixture = fixture;
      const observation = { context: args[0], messages: 0, activeMessages: 0, dataType: null };
      window.__collectors.push(observation);
      this.port.addEventListener('message', event => {
        observation.messages++; observation.dataType = Object.prototype.toString.call(event.data);
        if (this.port.onmessage && event.data instanceof Float32Array) {
          observation.activeMessages++; mine.push(event.data.slice());
          if (fixture.firstCollector === null) fixture.firstCollector = fixture.player.currentTime;
        }
      });
    }
    connect(...args) {
      const result = super.connect(...args);
      // Production has resumed the collector context, assigned port.onmessage and
      // connected its microphone input before this final graph connection.
      this.fixture.connectedAt = this.fixture.player.currentTime;
      this.fixture.start();
      return result;
    }
  };
  window.__captureStatus = () => {
    const f = window.__fixtures.at(-1);
    const rawSamples = window.__raw.reduce((n, p) => n + p.length, 0);
    let peak = 0;
    for (const part of window.__raw) for (const sample of part) peak = Math.max(peak, Math.abs(sample));
    const details = f && { rawSamples, peak, required: f.required, rawAtStart: f.rawAtStart,
      handoff: f.handoff, handoffWaitMs: f.handoffWaitMs, connectedAt: f.connectedAt, firstCollector: f.firstCollector, startTime: f.startTime, endTime: f.endTime, plannedSeconds: f.plannedSeconds,
      completed: f.completed, stopped: f.stopped, error: f.error, finite: f.finite };
    if (!f) return { state: 'failed', error: 'No synthetic microphone fixture.' };
    if (f.error || f.stopped) return { ...details, state: 'failed', error: f.error ?? 'Capture stopped before fixture completion.' };
    if (!f.finite && f.started && f.player.currentTime > f.startTime + 0.5 && (f.firstCollector === null || f.firstCollector > f.startTime + 0.5))
      return { ...details, state: 'failed', error: 'Collector did not receive the leading context before speech.' };
    // Observe actual drained samples after the end event; a live track is not evidence
    // of live delivery. The legacy regression deliberately reaches this shortfall.
    if (f.completed && f.player.currentTime - f.endTime > 0.2 && rawSamples - f.rawAtStart < f.required)
      return { ...details, state: 'failed', error: 'Finite synthetic source exhausted below the required capture count.' };
    return { ...details, state: f.completed && rawSamples - f.rawAtStart >= f.required && peak > 0.005 ? 'ready' : 'pending' };
  };
  window.__cleanupCapture = async () => {
    window.__fixtureClosing = true;
    window.__releaseMic?.(); window.__holdMic = false;
    for (const stream of window.__streams) for (const track of stream.getTracks()) track.stop();
    await Promise.allSettled([...new Set([...window.__players, ...window.__collectors.map(c => c.context)])].map(c => c.state === 'closed' ? Promise.resolve() : c.close()));
    return { tracksEnded: window.__streams.every(s => s.getTracks().every(t => t.readyState === 'ended')),
      playersClosed: window.__players.every(p => p.state === 'closed'), collectorsClosed: window.__collectors.every(c => c.context.state === 'closed') };
  };
}

export async function waitForCapture(page) {
  try { await page.waitForFunction(() => window.__captureStatus().state !== 'pending'); }
  catch (error) { throw new Error(`Capture precondition was not met: ${JSON.stringify(await page.evaluate(() => window.__captureStatus()))}; ${error}`); }
  const status = await page.evaluate(() => window.__captureStatus());
  if (status.state !== 'ready') throw new Error(`Capture precondition failed: ${JSON.stringify(status)}`);
  return status;
}
