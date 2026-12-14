// Run after assemble and rehearse:promotion. Only disposable browser contexts,
// intercepted files from the two inventories, invented learners and no microphone.
// PROBE_PLAYWRIGHT=<package folder> node scripts/acceptance/promotion.mjs chromium|firefox [receipt.json]
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
import { sha256 } from '../content-build.mjs';
import { PRODUCTION_SITE_DIR } from '../generated-dirs.mjs';
import { readPromotionLocks } from '../promotion-locks.mjs';
import { repoRoot } from '../site-config.mjs';

const [engine, out] = process.argv.slice(2);
assert.ok(['chromium', 'firefox'].includes(engine));
const { promotion, rollback } = readPromotionLocks();
const current = PRODUCTION_SITE_DIR;
const previous = '.rehearsal/rollback/site';
const files = new Map([[current, promotion.files], [previous, rollback]]);
const base = 'http://127.0.0.1:49733/eng-trainer/';
const state = 'englishAssessmentTrainer.svelteState.v1';
const theme = 'englishAssessmentTrainer.theme.v1';
const voice = JSON.stringify(['local:review', 'Review voice', 'en-US']);
const types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json',
  '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const browser = await createRequire(import.meta.url)(process.env.PROBE_PLAYWRIGHT)[engine].launch();
const results = { engine, version: browser.version(), inventory: promotion.filesSha256, checks: [] };
function passed(name, evidence = {}) {
  results.checks.push({ name, ...evidence });
  console.log('pass  ' + name);
}

async function profile(test, javaScriptEnabled = true) {
  const context = await browser.newContext({ javaScriptEnabled, serviceWorkers: 'block' });
  const mode = { site: previous, staleEntries: false, requests: [] };
  const failures = [];
  context.on('page', page => page.on('pageerror', error => failures.push(error.message)));
  await context.route('**/*', async route => {
    const url = route.request().url().split(/[?#]/)[0];
    if (!url.startsWith(base)) {
      if (!/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(url) && !url.endsWith('/favicon.ico')) failures.push(url);
      return route.abort();
    }
    const path = url.slice(base.length) + (url.endsWith('/') ? 'index.html' : '');
    const site = mode.staleEntries && ['index.html', 'v3/index.html'].includes(path) ? previous : mode.site;
    const file = files.get(site).find(row => row.path === path);
    mode.requests.push({ path, site });
    if (!file) {
      failures.push(path);
      return route.fulfill({ status: 404, body: '' });
    }
    const body = readFileSync(join(repoRoot, site, path));
    if (sha256(body) !== file.sha256 || body.length !== file.bytes) failures.push('wrong bytes ' + path);
    await route.fulfill({ body, contentType: types[extname(path)] ?? 'application/octet-stream' });
  });
  try {
    await test(await context.newPage(), mode);
    assert.deepEqual(failures, []);
  } finally {
    await context.close();
  }
}

// Read every key and value without creating a database that has never been used.
async function snapshot(page) {
  return page.evaluate(async () => {
    const read = request => new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const result = { local: { ...localStorage } };
    for (const { name } of await indexedDB.databases()) {
      const db = await read(indexedDB.open(name));
      const stores = { version: db.version };
      for (const store of db.objectStoreNames) {
        const tx = db.transaction(store);
        const table = tx.objectStore(store);
        const [keys, values] = await Promise.all([read(table.getAllKeys()), read(table.getAll())]);
        stores[store] = Object.fromEntries(keys.map((key, index) => [key, values[index]]));
      }
      db.close();
      result[name] = stores;
    }
    return result;
  });
}

const v2 = 'eng-trainer-v2';
const v3 = 'eng-trainer-v3';
const digest = data => sha256(JSON.stringify(data));
const learned = page => page.getByRole('button', { name: 'Mark as not learned', exact: true });
async function phrases(page, route) {
  if (route !== undefined) await page.goto(base + route + '#phrases');
  await page.locator('.phrase-card').first().waitFor();
  await page.waitForTimeout(400);
}
async function seed(page, name) {
  await phrases(page, name === v3 ? 'v3/' : '');
  await page.getByRole('button', { name: 'Mark as learned', exact: true }).nth(name === v3 ? 1 : 0).click();
  await learned(page).first().waitFor();
  if (name === v3) {
    await page.evaluate(([database, selection]) => new Promise((resolve, reject) => {
      const request = indexedDB.open(database);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('settings', 'readwrite');
        tx.objectStore('settings').put(selection, 'referenceVoice');
        tx.objectStore('settings').put(0.71, 'referenceRate');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => reject(tx.error);
      };
      request.onerror = () => reject(request.error);
    }), [name, voice]);
  }
  await page.waitForTimeout(600);
  assert.equal((await snapshot(page))[name].progress.learnedPhrases.length, 1);
}

try {
  for (const [name, has2, has3] of [['fresh', false, false], ['v1', false, false], ['v2', true, false],
    ['v3', false, true], ['both', true, true]]) {
    await profile(async (page, mode) => {
      // An inert same-origin file permits inspection before either product has booted.
      await page.goto(base + 'favicon.svg');
      if (name === 'v1') {
        await page.evaluate(([key, other]) => {
          localStorage.setItem(key, JSON.stringify({ activePage: 'phrases', learnedPhrases: ['phrase-101'] }));
          localStorage.setItem(other, 'dark');
        }, [state, theme]);
        await page.goto(base + 'v1/');
        await page.waitForFunction(() => document.body.innerText.length > 200);
      }
      if (has2) await seed(page, v2);
      if (has3) await seed(page, v3);
      const before = await snapshot(page);
      assert.equal(Boolean(before[v2]), has2);
      assert.equal(Boolean(before[v3]), has3);
      if (has3) {
        assert.equal(before[v3].settings.referenceVoice, voice);
        assert.equal(before[v3].settings.referenceRate, 0.71);
      }
      if (has2 && has3) assert.notDeepEqual(before[v2].progress, before[v3].progress);
      mode.site = current;
      await phrases(page, '');
      // A navigation between fragments alone can keep the old document alive.
      await page.reload();
      await phrases(page);
      assert.equal(await page.title(), 'Eng Trainer v3');
      assert.equal(await learned(page).count(), Number(has3));
      const first = await snapshot(page);
      assert.deepEqual(first.local, before.local);
      assert.deepEqual(first[v2], before[v2]);
      if (has3) assert.deepEqual(first[v3], before[v3]);
      else assert.deepEqual(first[v3].progress.learnedPhrases ?? [], []);
      const link = page.getByRole('link', { name: 'Continue in v2', exact: true });
      assert.equal(await link.evaluate(a => a.href), base + 'v2/#phrases');
      await link.click();
      await page.waitForURL(base + 'v2/#phrases');
      await phrases(page);
      await page.reload();
      await phrases(page);
      assert.equal(await page.title(), 'Eng Trainer v2 archive');
      assert.equal(await learned(page).count(), Number(has2));
      const after = await snapshot(page);
      assert.deepEqual(after.local, before.local);
      assert.deepEqual(after[v3], first[v3]);
      if (has2) assert.deepEqual(after[v2], before[v2]);
      else assert.deepEqual(after[v2].progress.learnedPhrases ?? [], []);
      assert.equal(after[v2].version, 2);
      assert.equal(after[v3].version, 1);
      await page.getByRole('link', { name: 'Open v3', exact: true }).first().click();
      await page.locator('[data-continue]').waitFor();
      await page.locator('.app-shell').waitFor();
      assert.equal(new URL(page.url()).pathname, '/eng-trainer/');
      if (name === 'v1') {
        await page.getByRole('link', { name: 'Legacy v1', exact: true }).first().click();
        await page.waitForFunction(() => document.body.innerText.length > 200 && location.pathname.endsWith('/v1/'));
        assert.deepEqual((await snapshot(page)).local, before.local);
        assert.deepEqual(JSON.parse(before.local[state]).learnedPhrases, ['phrase-101']);
      }
      mode.site = previous;
      await phrases(page, 'v3/');
      await phrases(page, '');
      await page.reload();
      await phrases(page);
      assert.equal(await learned(page).count(), Number(has2));
      const restored = await snapshot(page);
      assert.deepEqual(restored, after);
      passed(name + ' history across PR #28, promotion and rollback', {
        original: digest(before), after: digest(after), restored: digest(restored), requests: mode.requests.length
      });
    });
  }

  await profile(async (page, mode) => {
    mode.site = current;
    await phrases(page, 'v2/');
    for (const [path, target, selector] of [
      ['v3/?from=old%20link#topic/conditionals', '?from=old%20link#topic/conditionals', '.topic-section .phrase-card'],
      ['v3/index.html#backup', '#backup', '.backup-page'],
      ['v3/#pronunciation', '#pronunciation', '[data-experimental-feature="pronunciation-prototype"]']
    ]) {
      const count = mode.requests.length;
      await page.goto(base + path, { waitUntil: 'commit' });
      await page.waitForURL(base + target);
      await page.locator(selector).first().waitFor();
      await page.reload();
      await page.locator(selector).first().waitFor();
      assert.equal(page.url(), base + target);
      assert.deepEqual(mode.requests.slice(count).filter(f => /^(v3\/)?index\.html$/.test(f.path)).map(f => f.path),
        ['v3/index.html', 'index.html', 'index.html']);
      await page.goBack();
      await page.waitForURL(base + 'v2/#phrases');
      await phrases(page);
      passed('compatibility, reload and Back for ' + path);
    }
  });

  for (const cached of [false, true]) {
    await profile(async (page, mode) => {
      mode.site = cached ? current : previous;
      mode.staleEntries = cached;
      const oldV2 = await page.context().newPage();
      await phrases(oldV2, '');
      await phrases(page, 'v3/');
      assert.equal(await page.isVisible('[data-preview-banner]'), true);
      mode.site = current;
      const count = mode.requests.length;
      for (const [hash, selector] of [['backup', '.backup-page'], ['pronunciation', '[data-layout-panel=model]']]) {
        await page.evaluate(route => { location.hash = route; }, hash);
        await page.locator(selector).first().waitFor();
      }
      const lazy = mode.requests.slice(count).filter(f => /^v3\/assets\/(BackupPage|PronunciationPage)-.*\.js$/.test(f.path));
      assert.equal(lazy.length, 2);
      assert.ok(lazy.every(f => f.site === current));
      if (cached) {
        assert.equal(mode.requests.filter(f => f.site === previous).length, 2);
        for (const path of ['data/manifest.json', 'v3/data/manifest.json']) {
          assert.ok(mode.requests.some(f => f.path === path && f.site === current));
        }
      }
      assert.equal(await oldV2.isVisible('.phrase-card >> nth=0'), true);
      passed(cached ? 'old HTML with current assets and both catalogs' : 'open PR #28 tabs load both lazy screens after cutover', { lazy });
    });
  }

  await profile(async (page, mode) => {
    mode.site = current;
    await page.goto(base + 'v3/#backup');
    assert.deepEqual(await page.locator('a').evaluateAll(links => links.map(link => link.href)), [base, base + 'v2/', base + 'v1/']);
    passed('manual fallback for blocked compatibility script');
  }, false);
  if (out) writeFileSync(out, JSON.stringify(results, null, 2) + '\n');
} finally {
  await browser.close();
}
