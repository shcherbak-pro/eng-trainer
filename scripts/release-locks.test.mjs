import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { jsonText, sha256 } from './content-build.mjs';
import { ACTIVE_RELEASE, CATALOG_LOCK_FILE, SITE_LOCK_FILE, readActiveLocks, verifyRecord } from './release-locks.mjs';
import { PRIOR, PROMOTION, readPromotionLocks, verifyPromotion } from './promotion-locks.mjs';
import { repoRoot } from './site-config.mjs';

const read = path => readFileSync(join(repoRoot, path));
const selected = 'scripts/locks/releases/eng-v3-final-02.files.json';
const record = read(selected);
const { historicalLock, siteLock } = readActiveLocks();
const substitute = (name, bytes) => readActiveLocks(path => path === name ? bytes : read(path));

test('the selected inventory is the reviewed FINAL-02 inventory only', () => {
  assert.equal(ACTIVE_RELEASE.path, selected);
  assert.equal(sha256(JSON.stringify(siteLock.files)), '1273020d77fc9191a106d3698ca9984cbdd13229571158ffb9af59061fcbb343');
  assert.equal(siteLock.files.filter(file => file.path.startsWith('v1/')).length, 5);
  assert.deepEqual(siteLock.delta, {
    changed: ['index.html'], removed: ['assets/index-CggR75Uk.js'], added: ['assets/index-rlszSye5.js']
  });
});

for (const [label, mutate, expected] of [
  ['one changed byte in an entry', r => { r.files.find(f => f.path === 'index.html').bytes++; }, /filesSha256/],
  ['extra path', r => r.files.push({ ...r.files[0], path: 'extra' }), /exactly 33/],
  ['missing path', r => r.files.pop(), /exactly 33/],
  ['duplicate path', r => { r.files[1].path = r.files[0].path; }, /Duplicate/],
  ['case alias', r => { r.files[1].path = r.files[0].path.toUpperCase(); }, /Duplicate/],
  ['negative size', r => { r.files[0].bytes = -1; }, /Invalid release entry/],
  ['malformed hash', r => { r.files[0].sha256 = 'g'.repeat(64); }, /Invalid release entry/],
  ['extra field', r => { r.files[0].url = 'alternative'; }, /Invalid release entry/],
  ['wrong filesSha256', r => { r.filesSha256 = '0'.repeat(64); }, /filesSha256/],
  ['rehashed edit', r => {
    r.files.find(f => f.path === 'index.html').sha256 = '0'.repeat(64);
    r.filesSha256 = sha256(JSON.stringify(r.files));
  }, /filesSha256/],
  ['wrong previous lock', r => { r.previousLockSha256 = '0'.repeat(64); }, /previousLockSha256/],
  ['malformed source tree', r => { r.sourceTree = 'HEAD'; }, /sourceTree/],
  ['extra delta', r => r.delta.changed.push('favicon.svg'), /release delta/],
  ['missing delta', r => r.delta.removed.pop(), /release delta/],
  ['undeclared content edit', r => { r.files.find(f => f.path === 'data/manifest.json').bytes++; }, /release delta/],
  ['frozen v1 edit', r => { r.files.at(-1).bytes++; }, /Frozen v1/],
  ...['../outside', 'a/../b', '/absolute', 'C:/drive', 'a\\b', 'a//b', './a', 'a/', 'a\0b']
    .map(path => ['unsafe path ' + JSON.stringify(path), r => { r.files[0].path = path; }, /Unsafe/])
]) {
  test('release rejects ' + label, () => {
    const edited = JSON.parse(record);
    mutate(edited);
    assert.throws(() => substitute(selected, Buffer.from(jsonText(edited))), expected);
  });
}

test('reject duplicate JSON keys and a missing selected record without fallback', () => {
  const duplicate = record.toString().replace('  "sourceTree":', '  "sourceTree": "ignored",\n  "sourceTree":');
  assert.throws(() => substitute(selected, Buffer.from(duplicate)), /Non-canonical/);
  assert.throws(() => readActiveLocks(path => {
    if (path === selected) throw new Error('missing selected record');
    return read(path);
  }), /missing selected record/);
});

for (const path of [SITE_LOCK_FILE, CATALOG_LOCK_FILE, 'src/test/fixtures/content-baseline.json',
  'src/test/fixtures/legacy-pack-urls.json', 'src/test/fixtures/eng-v2-03-editorial.json']) {
  test('reject even a whitespace edit to ' + path, () => {
    assert.throws(() => substitute(path, Buffer.concat([read(path), Buffer.from('\n')])), /SHA-256 mismatch/);
  });
}

test('reject a different selection path even with the same bytes', () => {
  assert.throws(() => verifyRecord('scripts/locks/releases/other.files.json', record, historicalLock), /Wrong release selection/);
});

test('environment and arguments cannot select the historical file', () => {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e',
    "import { readActiveLocks } from './scripts/release-locks.mjs'; console.log(readActiveLocks().siteLock.filesSha256)",
    SITE_LOCK_FILE], {
    cwd: repoRoot, encoding: 'utf8',
    env: { ...process.env, ENG_RELEASE_LOCK: SITE_LOCK_FILE, ENG_RELEASE_RECORD: SITE_LOCK_FILE, ACTIVE_RELEASE: SITE_LOCK_FILE }
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), ACTIVE_RELEASE.filesSha256);
});

// Feed the actual CLI a disposable Git object fixture. No checkout, index, branch,
// commit command or access to the project's Git database. The record is the only
// file in releases/ for FINAL-02. FINAL-03 must preserve the older sibling too.
test('publication CLI checks the committed tree only, rejecting a mismatched sourceTree', t =>
  publicationFixture(t, 'release', selected, readActiveLocks, 'siteLock'));
test('promotion CLI includes the repaired lock and rejects a mismatched sourceTree', t =>
  publicationFixture(t, 'promotion', PROMOTION.path, readPromotionLocks, 'promotion'));

function publicationFixture(t, type, selection, load, key) {
  const dir = mkdtempSync(join(tmpdir(), 'eng-trainer-release-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'refs'));
  writeFileSync(join(dir, 'HEAD'), 'ref: refs/heads/unused\n');
  function object(type, data) {
    const content = Buffer.concat([Buffer.from(type + ' ' + data.length + '\0'), data]);
    const id = createHash('sha1').update(content).digest('hex');
    const path = join(dir, 'objects', id.slice(0, 2), id.slice(2));
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, deflateSync(content));
    return id;
  }
  function tree(files) {
    const entries = [...files].sort(([a], [b]) => a < b ? -1 : 1).map(([name, value]) => {
      const folder = value instanceof Map;
      const id = folder ? tree(value) : object('blob', value);
      return Buffer.concat([Buffer.from((folder ? '40000 ' : '100644 ') + name + '\0'), Buffer.from(id, 'hex')]);
    });
    return object('tree', Buffer.concat(entries));
  }
  const root = new Map([['README.md', Buffer.from('committed\n')]]);
  function put(path, bytes) {
    const parts = path.split('/');
    const name = parts.pop();
    let node = root;
    for (const part of parts) {
      if (!node.has(part)) node.set(part, new Map());
      node = node.get(part);
    }
    node.set(name, bytes);
  }
  const original = load(path => {
    const bytes = read(path);
    if (path !== selection) put(path, bytes);
    return bytes;
  });
  const sourceTree = tree(root);
  const siteLock = original[key];
  function invoke(claim) {
    const bytes = Buffer.from(jsonText({ ...siteLock, sourceTree: claim }));
    // A well-formed claim has no effect on subsequent output-only checks.
    assert.equal(load(path => path === selection ? bytes : read(path))[key].filesSha256, siteLock.filesSha256);
    put(selection, bytes);
    const id = object('commit', Buffer.from('tree ' + tree(root) + '\n\nfixture\n'));
    return spawnSync(process.execPath, [join(repoRoot, 'scripts/verify-' + type + '-source.mjs'), id], {
      cwd: dir, env: { ...process.env, GIT_DIR: dir }, encoding: 'utf8'
    });
  }
  const valid = invoke(sourceTree);
  assert.equal(valid.status, 0, valid.stderr);
  const evidence = JSON.parse(valid.stdout);
  assert.equal(evidence.sourceTree, sourceTree);
  assert.equal(evidence.tree, tree(root));
  assert.equal(evidence.recordSha256, sha256(jsonText({ ...siteLock, sourceTree })));
  const wrong = invoke('0'.repeat(40));
  assert.equal(wrong.status, 1);
  assert.match(wrong.stderr, /sourceTree mismatch: recorded 0{40}, computed [0-9a-f]{40}/);
  put('README.md', Buffer.from('later change\n'));
  const later = invoke(sourceTree);
  assert.equal(later.status, 1);
  assert.match(later.stderr, /sourceTree mismatch: recorded [0-9a-f]{40}, computed [0-9a-f]{40}/);
}

const prior = readPromotionLocks();
const promoted = read(PROMOTION.path);
const changed = (path, bytes) => readPromotionLocks(name => name === path ? bytes : read(name));
test('promotion selection binds both earlier releases and the 83-file Linux inventory', () => {
  assert.equal(prior.rollback.length, 83);
  assert.equal(prior.promotion.files.length, 150);
  assert.equal(prior.promotion.filesSha256, '2ee28d507a02a0ce04fd72f1cd239f03503d029cef0ff0c3fb5078a088b21dfa');
  assert.throws(() => verifyPromotion(selected, promoted, prior), /Wrong promotion selection/);
  assert.throws(() => changed(selected, Buffer.from(jsonText({ ...siteLock, sourceTree: 'a'.repeat(40) }))), /Repaired release/);
  assert.throws(() => changed(PRIOR.inventory, Buffer.from(jsonText(prior.rollback.slice(1)))), /exactly 83/);
  assert.throws(() => changed(PRIOR.inventory, Buffer.concat([read(PRIOR.inventory), Buffer.from(' ')])), /Non-canonical/);
  assert.throws(() => changed(PROMOTION.path, record));
  assert.throws(() => changed(PROMOTION.path, Buffer.from(promoted.toString().replace('{', '{"release":"ignored",'))), /Non-canonical/);
  assert.throws(() => readPromotionLocks(path => {
    if (path === PROMOTION.path) throw new Error('no promotion');
    return read(path);
  }), /no promotion/);
});

for (const [label, mutate] of [
  ['release', r => { r.release = siteLock.release; }],
  ['source', r => { r.sourceTree = 'main'; }],
  ['previous commit', r => { r.previousCommit = 'a'.repeat(40); }],
  ['repaired record', r => { r.previousRecordSha256 = 'a'.repeat(64); }],
  ['Linux digest', r => { r.previousFilesSha256 = 'a'.repeat(64); }],
  ['extra field', r => { r.delta = {}; }],
  ['extra file', r => r.files.push(r.files[0])],
  ['missing file', r => r.files.pop()],
  ['unsafe path', r => { r.files[0].path = '../oops'; }],
  ['case alias', r => { r.files[1].path = r.files[0].path.toUpperCase(); }],
  ['order', r => r.files.reverse()],
  ...['v1/index.html', 'v2/data/manifest.json', 'data/manifest.json', 'v3/index.html', 'v3/continue.js',
    'index.html', 'data-v3/manifest.json', 'v2/index.html'].map(path =>
    [path, r => { r.files.find(f => f.path === path).bytes++; }])
]) {
  test('promotion rejects changes even with a recomputed digest: ' + label, () => {
    const copy = JSON.parse(promoted);
    mutate(copy);
    copy.filesSha256 = sha256(JSON.stringify(copy.files));
    assert.throws(() => changed(PROMOTION.path, Buffer.from(jsonText(copy))));
  });
}

test('environment and arguments cannot select a different promotion record', () => {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e',
    "import { readPromotionLocks } from './scripts/promotion-locks.mjs'; console.log(readPromotionLocks().promotion.filesSha256)",
    selected], {
    cwd: repoRoot, encoding: 'utf8',
    env: { ...process.env, ENG_RELEASE_LOCK: selected, ENG_RELEASE_RECORD: selected, ACTIVE_RELEASE: selected, PROMOTION: selected }
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), PROMOTION.filesSha256);
});
