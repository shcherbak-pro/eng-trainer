// Independent arithmetic on the corrected harness's observed synthetic worklet messages.
import { createHash } from 'node:crypto';
import { createServer } from 'vite';

export async function checkPreparedPcm(page, check, facts, oneWord = false) {
  const { raw, digest } = await page.evaluate(async () => ({
    raw: window.__raw.flatMap(chunk => Array.from(chunk)),
    digest: Array.from(new Uint8Array(await window.__preparedDigest))
  }));
  const server = await createServer({ configFile: false, appType: 'custom',
    optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, watch: null } });
  try {
    const { prepareForRecognition, PHRASE_POLICY, WORD_POLICY } = await server.ssrLoadModule('/src/features/pronunciation/capture/preprocess.ts');
    const { samples } = prepareForRecognition(Float32Array.from(raw), oneWord ? WORD_POLICY : PHRASE_POLICY);
    const expected = createHash('sha256').update(samples).digest('hex');
    const handed = Buffer.from(digest).toString('hex');
    facts.preparedPcm = { originalSamples: raw.length, preparedSamples: samples.length, expected, handed };
    check('real-worker-prepared-pcm-byte-equivalence', expected === handed, facts.preparedPcm);
  } finally {
    await server.close();
  }
}

export async function checkTiming({ page, check, facts, words }) {
  const observed = await page.evaluate(() => {
    const pcm = window.__raw.flatMap(part => Array.from(part));
    const rate = window.__collectors.at(-1).context.sampleRate;
    const width = Math.round(rate * 0.02);
    const runs = [];
    for (let start = 0; start < pcm.length; start += width) {
      const frame = pcm.slice(start, start + width);
      const mean = frame.reduce((sum, x) => sum + x, 0) / frame.length;
      const higher = Math.sqrt(frame.reduce((sum, x) => sum + (x - mean) ** 2, 0) / frame.length) >= 0.01;
      if (runs.at(-1)?.higher === higher) runs.at(-1).end += frame.length;
      else runs.push({ start, end: start + frame.length, higher });
    }
    return { count: pcm.length, rate, runs };
  });
  const { count, rate, runs } = observed;
  const high = runs.filter(r => r.higher);
  const span = (high.at(-1).end - high[0].start) / rate;
  const gaps = runs.slice(1, -1).filter(r => !r.higher && (r.end - r.start) / rate >= 0.20);
  const gapSeconds = gaps.reduce((s, r) => s + r.end - r.start, 0) / rate;
  const panel = page.locator('[data-speech-timing]');
  const intervalTexts = await panel.locator('ol li').allTextContents();
  const sec = (samples) => (samples / rate).toFixed(2) + ' s';
  check('timing-duration-from-observed-samples', await panel.locator('[data-duration]').innerText() === sec(count));
  check('timing-every-interval-has-equivalent-text', JSON.stringify(intervalTexts) === JSON.stringify(runs.map(r => sec(r.start) + ' to ' + sec(r.end) + ' · ' + (r.higher ? 'Higher energy' : 'Low energy'))));
  check('timing-enclosed-gaps', (await panel.locator('dl > div').last().innerText()).replace(/\s+/g, ' ').includes(gaps.length + ' ' + gapSeconds.toFixed(2) + ' s total'));
  check('timing-rate-from-observed-words', await panel.locator('[data-pace]').innerText() === Math.round(words * 60 / span) + ' words/min');
  facts.timing = { samples: count, rate, energyRuns: runs.length, span, gaps: gaps.length, gapSeconds, recognizedWords: words, panel: await panel.innerText() };
}

export async function startWriteObservation(page) {
  await page.evaluate(() => {
    window.__attemptWrites = [];
    for (const [prototype, operations] of [[IDBObjectStore.prototype, ['add', 'put', 'delete', 'clear']], [Storage.prototype, ['setItem', 'removeItem', 'clear']], [Cache.prototype, ['put', 'add', 'addAll', 'delete']]]) {
      for (const method of operations) {
        const original = prototype[method];
        prototype[method] = function(...args) {
          const store = this instanceof IDBObjectStore ? this.name : prototype.constructor.name;
          const inlineValue = this instanceof IDBObjectStore && (method === 'add' || method === 'put');
          const key = args[inlineValue ? 1 : 0];
          const db = this instanceof IDBObjectStore ? this.transaction.db.name : null;
          const preference = db === 'eng-trainer-v3' && store === 'settings' && ['referenceVoice', 'referenceRate'].includes(key);
          window.__attemptWrites.push({ db, store, method, key: typeof key === 'string' ? key : null,
            ...(preference && inlineValue && { value: args[0] }) });
          return original.apply(this, args);
        };
      }
    }
  });
}

// Compare the entire trace. The marker locates the end of two committed preference changes.
export function validWriteTrace(writes, marker, voice, rate) {
  const expected = [['referenceVoice', voice], ['referenceRate', rate]];
  return marker === expected.length && writes.length === marker && expected.every(([key, value], index) => {
    const write = writes[index];
    return write.db === 'eng-trainer-v3' && write.store === 'settings' && write.method === 'put' &&
      write.key === key && write.value === value;
  });
}

export async function storageNegativeControls(browser, origin, check, facts) {
  const page = await browser.newPage(); // Isolated storage, separate from the recording context.
  try {
    await page.route(origin + '/observer', route => route.fulfill({ contentType: 'text/html', body: '<title>Storage observer controls</title>' }));
    await page.goto(origin + '/observer');
    await startWriteObservation(page);
    const traces = await page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('eng-trainer-v3');
        request.onupgradeneeded = () => request.result.createObjectStore('settings');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const results = [];
      for (const fault of ['none', 'before', 'after']) {
        window.__attemptWrites.length = 0;
        const tx = db.transaction('settings', 'readwrite');
        const store = tx.objectStore('settings');
        store.put('fixture voice', 'referenceVoice');
        if (fault === 'before') store.put(true, 'unrelated');
        store.put(0.88, 'referenceRate');
        await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = () => reject(tx.error); });
        const marker = window.__attemptWrites.length;
        if (fault === 'after') localStorage.setItem('unrelated', 'fixture');
        results.push({ fault, marker, writes: window.__attemptWrites.slice() });
      }
      db.close();
      return results;
    });
    facts.observerControls = traces;
    for (const { fault, marker, writes } of traces) {
      check('storage-observer-control-' + fault, validWriteTrace(writes, marker, 'fixture voice', 0.88) === (fault === 'none'), writes);
    }
  } finally {
    await page.close();
  }
}
