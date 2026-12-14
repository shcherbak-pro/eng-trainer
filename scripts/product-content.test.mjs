import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { buildContent, jsonText, sha256 } from './content-build.mjs';
import { buildProductContent, readOverlay, stageProductPublic, CONTENT_NOTICES } from './product-content.mjs';
import { CATALOG_LOCK_FILE, SPEECH_SCREEN, inventory } from './product-gates.mjs';
import { checkV3RehearsalAttribution, checkV3RehearsalCatalog, prepareV3RehearsalContent } from './rehearsal-content.mjs';
import { EXPERIMENTAL_PRODUCT, LEGACY_PRODUCT, STABLE_PRODUCT, loadSiteConfig, productBuild, rollbackSite, repoRoot } from './site-config.mjs';

const site = loadSiteConfig();
const lock = JSON.parse(await readFile(join(repoRoot, CATALOG_LOCK_FILE), 'utf8'));
const committedOverlay = JSON.parse(await readFile(join(repoRoot, 'content', 'v3', 'overlay.json'), 'utf8'));

/** The catalog a content build would publish: manifest hash and size, and every pack. */
const published = ({ manifest, assets }) => ({
  manifestSha256: sha256(jsonText(manifest)),
  manifestBytes: Buffer.byteLength(jsonText(manifest)),
  packs: manifest.packs.map((entry) => {
    const text = assets.find((asset) => asset.url === entry.url).text;
    return { id: entry.id, order: entry.order, url: entry.url, bytes: Buffer.byteLength(text), sha256: sha256(text) };
  })
});
const released = { manifestSha256: lock.manifestSha256, manifestBytes: lock.manifestBytes, packs: lock.packs };

/** A disposable content folder with the released sources and a chosen overlay folder. */
async function contentCopy(t, overlay, extra = () => {}) {
  const dir = await mkdtemp(join(tmpdir(), 'eng-trainer-overlay-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await cp(join(repoRoot, 'content', 'catalog.json'), join(dir, 'catalog.json'));
  await cp(join(repoRoot, 'content', 'packs'), join(dir, 'packs'), { recursive: true });
  if (overlay !== undefined) {
    await mkdir(join(dir, 'v3'));
    await writeFile(join(dir, 'v3', 'overlay.json'), typeof overlay === 'string' ? overlay : jsonText(overlay));
  }
  await extra(dir);
  return dir;
}

test('the released-catalog lock is the catalog of ENG-V2-03: 14 packs, written from the released artifact', () => {
  assert.equal(lock.commit, '498705a075e6f71b04e22e4437c50ec587de38dd');
  assert.equal(lock.manifestSha256, 'db99f2172b7c30c9ada8299ab2c3f463c4fe600b39878b150e321b3e5e57776b');
  assert.equal(lock.packs.length, 14);
  // A digest of the pack list, so that an edit of the lock is a deliberate, visible act.
  assert.equal(sha256(JSON.stringify(lock.packs)), '307fdd776a112d525a95579ae409156b03dadc9b891568dd707d865410c1efb5');
  for (const pack of lock.packs) assert.equal(pack.url, `packs/${pack.id}.${pack.sha256.slice(0, 16)}.json`);
});

test('the stable product generates exactly the released catalog', async () => {
  assert.deepEqual(published(await buildProductContent(STABLE_PRODUCT)), released);
  // The stable product is the plain content build: content/v3/ plays no part in it.
  assert.deepEqual(published(await buildContent(join(repoRoot, 'content'))), released);
});

test('an empty experimental overlay still generates exactly the released catalog', async (t) => {
  const emptyOverlay = {
    schemaVersion: 1,
    variant: EXPERIMENTAL_PRODUCT,
    baseline: { commit: lock.commit, manifestSha256: lock.manifestSha256 },
    blocks: [],
    changes: []
  };
  assert.deepEqual(published(await buildProductContent(EXPERIMENTAL_PRODUCT, await contentCopy(t, emptyOverlay))), released);
  assert.deepEqual(committedOverlay.baseline, emptyOverlay.baseline);
  assert.deepEqual(committedOverlay.blocks, []);
  assert.ok(committedOverlay.changes.length > 0);
  assert.notDeepEqual(published(await buildProductContent(EXPERIMENTAL_PRODUCT)), released);
});

test('the stable product ignores the overlay folder entirely, whatever it contains', async (t) => {
  const dir = await contentCopy(t, 'this is not JSON', async (root) => {
    await mkdir(join(root, 'v3', 'packs'));
    await writeFile(join(root, 'v3', 'packs', 'new-pack.json'), '{}');
  });
  assert.deepEqual(published(await buildProductContent(STABLE_PRODUCT, dir)), released);
  await assert.rejects(buildProductContent(EXPERIMENTAL_PRODUCT, dir), /unexpected packs/);
});

test('v3 content build itself rejects empty/whitespace translations and meanings', async (t) => {
  for(const field of ['translation','meaning'])for(const value of ['', ' \t\n ']){
    const ledger=structuredClone(committedOverlay);
    const cell=ledger.changes.find(c=>c.field===field);cell.value=value;
    await assert.rejects(buildProductContent(EXPERIMENTAL_PRODUCT,await contentCopy(t,ledger)),new RegExp(`Invalid content correction: .*: ${field} must be nonempty text`));
  }
});

test('v3 build rejects a nonempty but inconsistent linked meaning before generating assets', async (t) => {
  const ledger=structuredClone(committedOverlay);
  ledger.changes.find(c=>c.collection==='wordIndex'&&c.field==='meaning').value='Ненавмисно інше значення';
  await assert.rejects(buildProductContent(EXPERIMENTAL_PRODUCT,await contentCopy(t,ledger)),/Invalid content mirror: .*: meaning differs/);
});

test('the overlay rejects unsupported operations, navigation changes and malformed envelopes', async (t) => {
  const overlay = (edit) => {
    const value = structuredClone(committedOverlay);
    edit(value);
    return value;
  };
  const cases = [
    [undefined, /overlay\.json is missing/],
    [overlay((value) => { value.changes.push({ op: 'update-entry', id: 'phrase-002', class: 'translation', set: { translation: 'x' }, reason: 'test' }); }), /Invalid content correction: expected pack/],
    [overlay((value) => { value.blocks.push({ id: 'new-block' }); }), /blocks is not empty/],
    [overlay((value) => { value.packs = []; }), /must have exactly the keys/],
    [overlay((value) => { delete value.baseline; }), /must have exactly the keys/],
    [overlay((value) => { value.schemaVersion = 2; }), /unsupported schemaVersion 2/],
    [overlay((value) => { value.variant = STABLE_PRODUCT; }), /does not name this product/],
    [overlay((value) => { value.baseline.commit = 'main'; }), /must be a full commit id/],
    [overlay((value) => { value.baseline.manifestSha256 = 'db99f217'; }), /must be a SHA-256/],
    [overlay((value) => { value.baseline.extra = true; }), /baseline must have exactly the keys/],
    [overlay((value) => { value.changes = {}; }), /changes must be a list/],
    ['[]', /must have exactly the keys/]
  ];
  for (const [value, pattern] of cases) {
    await assert.rejects(buildProductContent(EXPERIMENTAL_PRODUCT, await contentCopy(t, value)), pattern);
  }
  // Anything beside overlay.json would be content that nothing reviews or applies yet.
  const withFile = await contentCopy(t, committedOverlay, (root) => writeFile(join(root, 'v3', 'notes.md'), 'x'));
  await assert.rejects(readOverlay(join(withFile, 'v3'), EXPERIMENTAL_PRODUCT), /unexpected notes\.md/);
});

test('an overlay whose baseline is not the released catalog fails: released content must not change under it', async (t) => {
  const other = structuredClone(committedOverlay);
  other.baseline.manifestSha256 = 'a'.repeat(64);
  await assert.rejects(buildProductContent(EXPERIMENTAL_PRODUCT, await contentCopy(t, other)), /its baseline is a{64}, but the released sources now build db99f217/);

  // The same check from the other side: a changed released pack no longer matches the committed overlay.
  const edited = await contentCopy(t, committedOverlay, async (root) => {
    const file = join(root, 'packs', 'small-talk.json');
    const pack = JSON.parse(await readFile(file, 'utf8'));
    pack.title += ' (edited)';
    await writeFile(file, jsonText(pack));
  });
  await assert.rejects(buildProductContent(EXPERIMENTAL_PRODUCT, edited), /the released sources now build/);
});

test('no content is generated for the frozen v1 project or an unknown product', async () => {
  await assert.rejects(buildProductContent(LEGACY_PRODUCT), /No built-in content is generated/);
  await assert.rejects(buildProductContent('experimental-v4'), /No built-in content is generated/);
  await assert.rejects(stageProductPublic(site, STABLE_PRODUCT), /never staged/);
  await assert.rejects(stageProductPublic(site, LEGACY_PRODUCT), /no staged public folder/);
});

// Staging itself is tested in safe-destinations.test.mjs, in a disposable copy of the
// repository: the staged folder is fixed (ENG-V3-01-RC1), so a test can no longer point it
// at a folder of its own, and it must not replace the folder that a build may be using.

test('promotion content expectations come from validated v3 sources, independently of output and the stable lock', async () => {
  const expected = await prepareV3RehearsalContent();
  assert.equal(expected.catalog.length, lock.packs.length + 1);
  assert.deepEqual(checkV3RehearsalCatalog(expected.catalog, expected), []);
  const releasedFiles = [
    { path: 'data/manifest.json', bytes: lock.manifestBytes, sha256: lock.manifestSha256 },
    ...lock.packs.map(pack => ({ path: `data/${pack.url}`, bytes: pack.bytes, sha256: pack.sha256 }))
  ];
  // A complete, internally consistent stable catalog is nevertheless wrong for v3.
  assert.ok(checkV3RehearsalCatalog(releasedFiles, expected).some(problem => problem.includes('data/manifest.json')));
  for (const index of [0, 1]) {
    const corrupted = structuredClone(expected.catalog);
    corrupted[index].sha256 = '0'.repeat(64);
    assert.ok(checkV3RehearsalCatalog(corrupted, expected).some(problem => problem.includes(corrupted[index].path)));
  }
  assert.match(checkV3RehearsalCatalog(expected.catalog.slice(1), expected).join(';'), /missing file: data\/manifest.json/);
  assert.match(checkV3RehearsalCatalog([...expected.catalog, { path: 'data/packs/stale.json', bytes: 0, sha256: sha256('') }], expected).join(';'), /extra file: data\/packs\/stale.json/);
});

test('the real banner plugin follows the resolved build base, including promotion overrides', async () => {
  const { resolveConfig } = await import('vite');
  const previous = process.env.ENG_PRODUCT;
  process.env.ENG_PRODUCT = EXPERIMENTAL_PRODUCT;
  try {
    for (const base of [productBuild(rollbackSite(site), EXPERIMENTAL_PRODUCT).base, site.base]) {
      const config = await resolveConfig({ root: repoRoot, configFile: join(repoRoot, 'vite.config.ts'), base, logLevel: 'silent' }, 'build');
      const plugin = config.plugins.find(plugin => plugin.name === 'eng-trainer:version-navigation');
      assert.ok(plugin);
      assert.equal(config.base, base);
      const result = plugin.transformIndexHtml('<title>English Assessment Trainer</title><div id="app"></div>');
      assert.ok(result.html.includes('data-version-banner'));
      assert.ok(result.html.includes('Continue in v2'));
      assert.doesNotMatch(result.html, /Experimental v3|preview-banner/);
      assert.ok(result.html.includes(`<a href="${base}licenses/content/">Content sources and licences</a>`));
      if (base === site.base) assert.ok(!result.html.includes(`${productBuild(rollbackSite(site), EXPERIMENTAL_PRODUCT).base}licenses/content/`));
    }
  } finally {
    if (previous === undefined) delete process.env.ENG_PRODUCT;
    else process.env.ENG_PRODUCT = previous;
  }
});

test('rehearsal attribution checks require both effective-base links and every source notice in both arrangements', async (t) => {
  const expected = await prepareV3RehearsalContent();
  const dir = await mkdtemp(join(tmpdir(), 'eng-trainer-rehearsal-notices-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const write = async (path, value) => { await mkdir(dirname(join(dir, path)), { recursive: true }); await writeFile(join(dir, path), value); };
  for (const name of CONTENT_NOTICES) await write(`licenses/content/${name}`, await readFile(join(repoRoot, 'docs/content-quality', name)));
  for (const notice of expected.speechNotices) await write(`assets/${notice.name}-fixture.txt`, await readFile(join(repoRoot, 'src/features/pronunciation/licences', `${notice.name}.txt`)));
  const links = async (bannerBase, speechBase = bannerBase) => {
    await write('index.html', `<p data-preview-banner><a href="${bannerBase}licenses/content/">Content sources and licences</a></p>`);
    await write('assets/speech.js', `/* ${SPEECH_SCREEN} */\n"data-content-licences";${JSON.stringify(`${speechBase}licenses/content/`)};`);
  };
  const check = async base => checkV3RehearsalAttribution({ dir, files: await inventory(dir), base, expected });
  const previewBase = productBuild(rollbackSite(site), EXPERIMENTAL_PRODUCT).base;
  for (const base of [previewBase, site.base]) {
    await links(base);
    assert.deepEqual(await check(base), []);
    const wrongBase = base === previewBase ? site.base : previewBase;
    await links(wrongBase, base);
    assert.ok((await check(base)).some(problem => problem.startsWith('banner content attribution')));
    await links(base, wrongBase);
    assert.ok((await check(base)).some(problem => problem.startsWith('Pronunciation content attribution')));
    await links(base);
    await write('index.html', '<p data-preview-banner>No attribution link</p>');
    assert.ok((await check(base)).some(problem => problem.startsWith('banner content attribution')));
    await links(base);
    for (const notice of expected.notices) {
      const bytes = await readFile(join(dir, notice.path));
      await rm(join(dir, notice.path));
      assert.ok((await check(base)).some(problem => problem.includes(`missing file: ${notice.path}`)));
      await write(notice.path, Buffer.from('Incorrect content notice'));
      assert.ok((await check(base)).some(problem => problem.includes(`changed file: ${notice.path}`)));
      await write(notice.path, bytes);
    }
    for (const notice of expected.speechNotices) {
      const path = `assets/${notice.name}-fixture.txt`;
      const bytes = await readFile(join(dir, path));
      await rm(join(dir, path));
      assert.ok((await check(base)).some(problem => problem.endsWith(notice.name)));
      await write(path, 'Incorrect model/runtime notice');
      assert.ok((await check(base)).some(problem => problem.endsWith(notice.name)));
      await write(path, bytes);
    }
    assert.deepEqual(await check(base), []);
  }
});
