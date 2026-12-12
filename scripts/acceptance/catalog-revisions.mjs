import { build } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { loadSiteConfig, productBuild, EXPERIMENTAL_PRODUCT } from '../site-config.mjs';
import { startWriteObservation } from './speech-timing.mjs';
import { connectedCatalogChanges } from './connected-speech.mjs';
import { rhythmCatalogChanges } from './rhythm-training.mjs';
import { waitForCapture } from './synthetic-capture.mjs';

// The normal release page has no catalog-editing control during a recording. Mount the
// same component with a replaceable catalog in a second tab on the installed model's origin.
export async function checkCatalogRevisions({ context, origin, check, facts, rhythmChecks = false, connectedChecks = false }) {
  const product = productBuild(loadSiteConfig(), EXPERIMENTAL_PRODUCT);
  const { output } = await build({ configFile: false, publicDir: false, base: product.base,
    define: product.define, plugins: [svelte()], worker: { format: 'es' }, logLevel: 'warn',
    build: { write: false, target: 'es2020', rollupOptions: { input: 'scripts/acceptance/catalog-revision-page.mjs' } }
  });
  const assets = new Map(output.map(asset => [product.base + asset.fileName, asset]));
  const entry = output.find(asset => asset.type === 'chunk' && asset.isEntry);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  const button = name => page.locator('[data-action="' + name + '"]');
  const phase = name => page.locator('[data-phase="' + name + '"]').waitFor();
  const snapshot = change => page.evaluate(change => {
    if (change) window.reviseCatalog(change.text, change.wordList);
    return {
      target: document.querySelector('[data-target-text]')?.textContent,
      phase: document.querySelector('[data-phase]')?.dataset.phase,
      label: document.querySelector('#reference-title')?.textContent,
      outcome: document.querySelector('[data-outcome]')?.dataset.outcome,
      resultVisible: !!document.querySelector('[data-heard-text], [data-speech-timing], [data-comparison], [data-attempt-comparison]')
    };
  }, change);
  async function revise(text, wordList = false) {
    const state = await snapshot({ text, wordList });
    check('catalog-revision-clears-' + facts.revisions.length, state.target === text && state.phase === 'ready' && state.outcome === 'none' && !state.resultVisible, state);
    facts.revisions.push(state);
  }
  async function record(mode, text = 'old recorded words') {
    await page.evaluate(reply => {
      window.__releaseReply = undefined;
      window.__reply = reply;
    }, { mode, text });
    await button('record').click();
    await phase('recording');
    await waitForCapture(page);
    await button('stop').click();
    if (mode === 'deferred') await page.waitForFunction(() => typeof window.__releaseReply === 'function');
    else await phase('ready');
  }
  const tracksEnded = () => window.__streams.every(stream => stream.getTracks().every(track => track.readyState === 'ended'));
  async function reviseDuringPermission(text, checkId) {
    const before = await page.evaluate(() => {
      window.__releaseMic = undefined;
      window.__holdMic = true;
      return window.__streams.length;
    });
    await button('record').click();
    await page.waitForFunction(() => typeof window.__releaseMic === 'function');
    await revise(text);
    await phase('ready');
    await page.evaluate(() => { window.__holdMic = false; window.__releaseMic(); });
    await page.waitForFunction(n => window.__streams.length === n + 1 && window.__streams.at(-1).getTracks().every(track => track.readyState === 'ended'), before);
    check(checkId, await page.evaluate(tracksEnded));
  }
  try {
    await page.route(origin + product.base + '**', async route => {
      const url = new URL(route.request().url());
      if (url.pathname === product.base && url.search === '?revision-fixture') {
        return route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><title>Catalog fixture</title><body><script type="module" src="' + product.base + entry.fileName + '"></script>' });
      }
      const asset = assets.get(url.pathname);
      if (!asset) return route.continue();
      const type = asset.fileName.endsWith('.js') ? 'text/javascript' : asset.fileName.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream';
      return route.fulfill({ contentType: type, body: asset.type === 'chunk' ? asset.code : Buffer.from(asset.source) });
    });
    await page.goto(origin + product.base + '?revision-fixture');
    await button('load-model').click();
    await phase('ready');
    await startWriteObservation(page);
    facts.revisions = [];
    await record('text');
    check('catalog-completed-word-result', (await snapshot()).outcome === 'heard' && await page.locator('[data-speech-timing]').count() === 0);
    await revise('Hello again.');
    await record('text');
    check('catalog-timed-result-visible', await page.locator('[data-pace]').count() === 1);
    await revise('Another phrase.');
    await record('text');
    check('catalog-new-revision-has-no-previous', await page.locator('[data-pace]').count() === 1 && await page.locator('[data-attempt-comparison]').count() === 0);
    await revise('Hello.');
    await reviseDuringPermission('Hello again.', 'catalog-late-permission-released');
    await revise('Hello.');
    await record('deferred');
    await revise('Hello again.');
    await phase('ready');
    await page.evaluate(() => window.__releaseReply());
    const late = await snapshot();
    check('catalog-late-worker-reply-rejected', !late.resultVisible && late.outcome === 'none', late);
    await record('text');
    check('catalog-revisited-phrase-starts-fresh', await page.locator('[data-pace]').count() === 1 && await page.locator('[data-attempt-comparison]').count() === 0);

    const word = 'Résumé.';
    const phrase = word.normalize('NFD');
    await revise(word);
    await record('real');
    const recordedWord = await snapshot();
    check('policy-real-word', recordedWord.outcome === 'heard' && recordedWord.label.includes('word to say') && await page.locator('[data-speech-timing]').count() === 0, recordedWord);
    await revise(phrase);
    await record('real');
    check('policy-real-phrase', (await snapshot()).label.includes('phrase to say') && await page.locator('[data-pace]').count() === 1);
    await record('text');
    check('policy-two-eligible-attempts', await page.locator('[data-attempt-comparison]').count() === 1);
    await revise(word);
    await revise(phrase);
    await record('text');
    check('policy-return-starts-fresh', await page.locator('[data-pace]').count() === 1 && await page.locator('[data-attempt-comparison]').count() === 0);

    // The same text and phrase policy can also move between timed and untimed catalogs.
    await revise(phrase, true);
    await record('text');
    const untimedPhrase = await snapshot();
    check('scope-only-untimed-phrase', untimedPhrase.outcome === 'heard' && untimedPhrase.label.includes('phrase to say') && await page.locator('[data-speech-timing]').count() === 0, untimedPhrase);
    await revise(phrase);
    await button('record').click();
    await phase('recording');
    // Compose only the final accent. The spelling changes, but this remains the same timed phrase.
    const equivalent = await snapshot({ text: word.replace('é', 'é'.normalize('NFD')) });
    check('equivalent-context-keeps-capture', equivalent.target !== phrase && equivalent.target.normalize('NFC') === word && equivalent.label.includes('phrase to say') &&
      equivalent.phase === 'recording' && !(await page.evaluate(tracksEnded)), equivalent);
    await waitForCapture(page);
    await button('stop').click();
    await phase('ready');
    check('equivalent-context-finishes-with-fresh-comparison', await page.locator('[data-pace]').count() === 1 && await page.locator('[data-attempt-comparison]').count() === 0);

    await button('record').click();
    await phase('recording');
    await revise(word);
    check('policy-change-ends-active-capture', await page.evaluate(tracksEnded));
    await reviseDuringPermission(phrase, 'policy-change-releases-late-grant');
    await record('deferred');
    await page.evaluate(() => { window.__oldReply = window.__releaseReply; });
    await revise(word);
    await record('deferred', 'fresh recording');
    await page.evaluate(() => window.__oldReply());
    const afterReply = await snapshot();
    check('policy-stale-reply-during-new-generation', afterReply.phase === 'recognizing' && afterReply.outcome === 'none' && !afterReply.resultVisible, afterReply);
    await page.evaluate(() => window.__releaseReply());
    await phase('ready');
    check('policy-new-generation-receives-own-reply', (await page.locator('[data-heard-text]').innerText()) === 'fresh recording');
    if (rhythmChecks) await rhythmCatalogChanges(page, check);
    if (connectedChecks) await connectedCatalogChanges(page, check);
    await button('record').click();
    await phase('recording');
    await page.evaluate(() => window.disposeFixture());
    check('catalog-disposal-releases-capture', await page.evaluate(tracksEnded) && await page.locator('[data-phase]').count() === 0);
    facts.revisionWrites = await page.evaluate(() => window.__attemptWrites.slice());
    check('catalog-revisions-zero-storage-writes', facts.revisionWrites.length === 0, facts.revisionWrites);
    check('catalog-revisions-no-page-errors', !errors.length, errors);
  } finally {
    facts.revisionCleanup = await page.evaluate(() => window.__cleanupCapture()).catch(error => ({ error: String(error) }));
    await page.close();
  }
}
