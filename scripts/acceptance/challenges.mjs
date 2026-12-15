// Compiled, disposable, loopback only. Supply a directory containing playwright, jsqr and pngjs.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, extname, sep } from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(resolve(process.env.CHALLENGE_TOOLS || '.local/tools', 'package.json'));
const engine = process.argv[2];
assert(['chromium', 'firefox'].includes(engine));
const root = resolve(process.env.CHALLENGE_BUILD || 'site-dist');
const out = resolve(process.env.CHALLENGE_EVIDENCE || '.local/evidence/browser', engine);
mkdirSync(out, { recursive: true });
const server = createServer((req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    assert(path.startsWith('/eng-trainer/'));
    const file = resolve(root, path.slice('/eng-trainer/'.length) + (path.endsWith('/') ? 'index.html' : ''));
    assert(file.startsWith(root + sep));
    res.setHeader('Content-Type', ({'.js':'application/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2','.wasm':'application/wasm'})[extname(file)] || 'application/octet-stream');
    res.end(readFileSync(file));
  } catch { res.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const base = 'http://127.0.0.1:' + server.address().port + '/eng-trainer/';
const browser = await require('playwright')[engine].launch({ headless: true });
const issues = [], passes = [];
const pass = s => { passes.push(s); console.log('OK', s); };
const button = (p, name) => p.getByRole('button', {name, exact: true});
const click = (p, name) => button(p, name).click();
const go = (p, hash) => p.goto(base + '#' + hash);
const screenshot = async (p, name) => {
  await p.evaluate(async () => { await document.fonts.ready; window.scrollTo(0,0); });
  await p.screenshot({ path: resolve(out, name + '.png'), fullPage: true });
};
async function page(context) {
  const p = await (context || await browser.newContext({viewport:{width:1220,height:950}})).newPage();
  p.setDefaultTimeout(6000);
  p.on('pageerror', e => issues.push(e.message));
  await p.route('**/*', r => {
    if (!r.request().url().startsWith(base) || r.request().url().includes('/models/')) {
      issues.push('Unexpected request outside the app or for a speech model');
      return r.abort();
    }
    return r.continue();
  });
  await p.addInitScript(() => {
    window.probe = {mic:0, playback:0};
    Object.defineProperty(navigator, 'mediaDevices', { value: {
      getUserMedia: () => { window.probe.mic++; throw Error('Physical input forbidden'); }
    }});
    Object.defineProperty(navigator,'clipboard',{value:{writeText: async () => { throw Error('Simulated permission denial'); }}});
    Object.defineProperty(navigator,'share',{value: async ({url}) => { window.probe.shared = url; }});
    Object.defineProperty(window,'SpeechSynthesisUtterance',{value:class { constructor(text){ this.text = text; } }});
    Object.defineProperty(window,'speechSynthesis',{value:{
      getVoices:()=>[{name:'Synthetic English',lang:'en-US',default:true,localService:true}],
      addEventListener(){}, removeEventListener(){}, cancel(){},
      speak(utterance){ window.fakeUtterance = utterance; window.probe.playback++; }
    }});
  });
  return p;
}
async function inspect(p) {
  return p.evaluate(async () => {
    const read = request => new Promise((ok, fail) => {
      request.onsuccess = () => ok(request.result);
      request.onerror = () => fail(request.error);
    });
    const db = await read(indexedDB.open('eng-trainer-v3'));
    const tx = db.transaction([...db.objectStoreNames]);
    const stores = await Promise.all([...db.objectStoreNames].map(async name => {
      const store = tx.objectStore(name);
      const [keys, values] = await Promise.all([read(store.getAllKeys()), read(store.getAll())]);
      return [name, Object.fromEntries(keys.map((key,i) => [key, values[i]]))];
    }));
    db.close();
    return Object.fromEntries(stores);
  });
}
const custom = 'Orchid pairing';
const csv = 'english,translation,topic,kind\nOrchid pairing,Пара орхідей,Test,word\n';
async function importFocus(p) {
  await go(p, 'collections');
  await p.setInputFiles('#import-file', {name:'synthetic.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
  await click(p, 'Import 1 entry');
  await p.getByText('Import complete', {exact:true}).waitFor();
  await go(p, 'wordIndex');
  await p.getByLabel('Search words').fill(custom);
  await click(p, 'Add to Focus List');
  await button(p, 'Remove from Focus List').waitFor();
}
async function backup(p, recipient) {
  await go(p, 'backup');
  const wait = p.waitForEvent('download');
  await p.click('[data-backup-action=make]');
  const data = readFileSync(await (await wait).path());
  await go(recipient, 'backup');
  await recipient.setInputFiles('#backup-file', {name:'synthetic-backup.json',mimeType:'application/json',buffer:data});
  await recipient.click('[data-backup-action=recover][data-backup-product=experimental-v3]');
  await recipient.click('[data-backup-action=confirm-recover]');
  await recipient.locator('dialog[open]').waitFor({ state:'detached' });
  assert.deepEqual((await inspect(recipient)).progress, (await inspect(p)).progress);
  await go(recipient, 'challenges');
  await recipient.getByText('Completed', {exact:false}).first().waitFor();
  pass('v3 backup and verified recovery preserve the custom challenge and run');
}
async function manual(p, focus) {
  await p.locator('.source').nth(focus ? 1 : 0).click();
  await click(p,'Build manually');
  const checkbox = p.locator('.picker .choice input').first();
  await checkbox.check();
  await click(p, 'Preview challenge');
  await button(p, 'Start').waitFor();
  return p.getByLabel('Challenge link',{exact:true}).inputValue();
}
async function scan(p, expected) {
  const jsQR = require('jsqr');
  const { PNG } = require('pngjs');
  const png = PNG.sync.read(await p.locator('.challenges canvas').screenshot());
  const decoded = jsQR(new Uint8ClampedArray(png.data),png.width,png.height);
  assert(decoded && decoded.data === expected, 'Displayed QR must decode to the exact URL');
  return decoded.data;
}

const key = async (p, name) => button(p,name).press('Enter');
const linkValue = p => p.getByLabel('Challenge link',{exact:true}).inputValue();
const titleField = p => p.getByLabel('Challenge title',{exact:true});
const cardLines = p => p.locator('.steps .line').allTextContents();
const planIn = url => JSON.parse(Buffer.from(url.split('/').at(-1),'base64url').toString());
const toLink = obj => base+'#challenges/'+Buffer.from(JSON.stringify(obj)).toString('base64url');

async function exerciseBuilder(p) {
  await go(p,'challenges');
  await p.locator('.source').first().press('Enter');
  await p.getByRole('combobox',{name:'Topic',exact:true}).selectOption({label:'Small Talk'});
  await key(p,'Generate');
  await p.locator('[data-step]').nth(4).waitFor();
  await titleField(p).fill('Small Talk · Quick recall');
  const first = await cardLines(p);
  assert.equal(new Set(first).size,5);
  await screenshot(p,'01-topic');
  await key(p,'Preview challenge');
  const five = await linkValue(p);
  await scan(p,five);
  const lengthsPath = resolve(out,'lengths.json');
  const lengths = JSON.parse(readFileSync(lengthsPath));
  lengths.smallTalkFive = five.length-base.length+'https://shcherbak-pro.github.io/eng-trainer/'.length;
  writeFileSync(lengthsPath,JSON.stringify(lengths,null,2));
  await key(p,'Edit steps');
  await key(p,'Move step 1 down');
  assert.deepEqual((await cardLines(p)).slice(0,2), [first[1],first[0]]);
  assert.equal(await p.locator('[data-step]').nth(1).evaluate(e=>e===document.activeElement),true);
  await key(p,'Replace step 2');
  await p.locator('.picker input[type=checkbox]:enabled').first().press('Space');
  await key(p,'Remove step 4');
  assert.equal((await cardLines(p)).length,4);
  assert(!(await cardLines(p)).includes(first[0]));
  await screenshot(p,'03-editing');
  await key(p,'Preview challenge');
  const link = await linkValue(p);
  const plan = planIn(link);
  assert.equal(plan.steps.length,4);
  assert(plan.steps.every(s=>s[0]==='recall'));
  await scan(p,link);
  await screenshot(p,'04-sharing');
  await key(p,'Copy link');
  await p.getByText(/Link selected/).waitFor();
  assert.equal(await p.evaluate(()=>document.activeElement.selectionEnd - document.activeElement.selectionStart),link.length);
  await key(p,'Share…');
  assert.equal(await p.evaluate(()=>window.probe.shared),link);
  pass('keyboard Generate, move, replace, remove, fixed catalogue QR, manual copy fallback and intercepted system share');
  await key(p,'Start');
  await key(p,'Reveal answer');
  await key(p,'Confirm and continue');
  await p.getByText(/Step 2 of 4/).waitFor();
  await p.reload();
  await key(p,'Resume');
  await p.getByText(/Step 2 of 4/).waitFor();
  await screenshot(p,'06-resumed');
  await key(p,'Pause and return');
  await key(p,'View plan');
  assert.equal(await linkValue(p),link);
  await key(p,'Edit a copy');
  await titleField(p).fill('Different order');
  await key(p,'Move step 1 down');
  await key(p,'Preview challenge');
  const other = await linkValue(p);
  assert.notEqual(link,other);
  await key(p,'Save for later');
  await p.locator('.saved-row').nth(1).waitFor();
  const records = (await inspect(p)).progress.challengeLibrary.items;
  assert.equal(records.length,2);
  assert.deepEqual(records[1].plan,plan);
  assert.equal(records[1].position,1);
  pass('reload, exact resume, immutable revision and existing progress survive a second adoption');
  await p.locator('.source').first().click();
  await p.getByRole('combobox',{name:'Topic',exact:true}).selectOption('');
  await click(p,'Surprise me');
  await p.locator('[data-step]').nth(4).waitFor();
  assert(await p.getByRole('combobox',{name:'Topic',exact:true}).inputValue());
  await click(p,'Preview challenge');
  assert.equal(planIn(await linkValue(p)).steps.length,5);
  await click(p,'My challenges');
  pass('Surprise selects a real catalogue topic and resolves a five-step proposal');
  await p.setViewportSize({width:320,height:785});
  await p.locator('.source').first().click();
  await click(p,'Generate');
  await p.locator('[data-step]').nth(4).waitFor();
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await click(p,'Preview challenge');
  await linkValue(p);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await screenshot(p,'07-narrow');
  pass('320 px builder and preview fit the viewport');
  return link;
}

async function exerciseFocus(p) {
  await go(p,'challenges');
  await p.locator('.source').last().click();
  await p.getByText(/No eligible Focus items/).waitFor();
  await importFocus(p);
  await go(p,'phrases');
  await button(p,'Add to Focus List').first().click();
  await button(p,'Remove from Focus List').first().waitFor();
  await go(p,'challenges');
  await p.locator('.source').last().click();
  await p.locator('.challenges summary').first().click();
  await click(p,'Clear selection');
  await p.locator('.challenges details label').filter({hasText:custom}).locator('input').check();
  await click(p,'Generate');
  await p.getByText(/smaller proposal/).waitFor();
  assert.deepEqual(await cardLines(p),[custom]);
  await screenshot(p,'02-focus');
  await click(p,'Surprise me');
  assert.deepEqual(await cardLines(p),[custom]);
  await click(p,'Preview challenge');
  const url = await linkValue(p);
  await scan(p,url);
  await click(p,'Save for later');
  await p.getByText(/Saved for later on this device/).waitFor();
  await go(p,'wordIndex');
  await p.getByLabel('Search words').fill(custom);
  await click(p,'Remove from Focus List');
  await button(p,'Add to Focus List').waitFor();
  await go(p,'challenges');
  await click(p,'View plan');
  assert.equal(await linkValue(p),url);
  await go(p,'wordIndex');
  await p.getByLabel('Search words').fill(custom);
  await button(p,'Hide item').first().click();
  await go(p,'challenges');
  await click(p,'View plan');
  await p.locator('.challenges [role=alert]').filter({hasText:/hidden/}).waitFor();
  pass('empty Focus guidance, subset Generate and Surprise, undersized proposal, frozen snapshot and later hiding');
}

async function receiving(p,url,second) {
  await p.goto(base+'v3/?check=1'+new URL(url).hash);
  await button(p,'Dismiss').waitFor();
  assert.equal(p.url(),base+'?check=1'+new URL(url).hash);
  await screenshot(p,'05-receiving');
  await key(p,'Dismiss');
  await p.getByText('My challenges',{exact:true}).waitFor();
  assert.deepEqual((await inspect(p)).progress,{});
  await p.goto(url);
  await key(p,'Save for later');
  await p.locator('.saved-row').waitFor();
  await p.goto(url);
  await p.reload();
  await p.getByText(/Already on this device/).waitFor();
  assert.equal(await button(p,'Save for later').count(),0);
  await key(p,'Start');
  await button(p,'Reveal answer').waitFor();
  await p.goto(second);
  await button(p,'Dismiss').waitFor();
  await p.goBack();
  await button(p,'Resume').waitFor();
  await p.goForward();
  await button(p,'Dismiss').waitFor();
  await key(p,'Dismiss');
  assert.equal((await inspect(p)).progress.challengeLibrary.items.length,1);
  await key(p,'Resume');
  await key(p,'Reveal answer');
  const peer = await page(p.context());
  await go(peer,'challenges');
  await click(peer,'Resume');
  await click(peer,'Reveal answer');
  await button(p,'Confirm and finish').evaluate(node=>{node.click();node.click();});
  await p.getByText('Challenge complete').waitFor();
  await click(peer,'Confirm and finish');
  await peer.locator('.challenges [role=alert]').filter({hasText:/reload/i}).waitFor();
  assert.equal((await inspect(p)).progress.challengeLibrary.items[0].completions,1);
  await peer.close();
  await click(p,'Start again');
  await button(p,'Reveal answer').waitFor();
  assert.equal(await button(p,'Confirm and finish').count(),0);
  await click(p,'Reveal answer');
  await click(p,'Confirm and finish');
  await p.getByText('Challenge complete').waitFor();
  assert.equal((await inspect(p)).progress.challengeLibrary.items[0].completions,2);
  pass('compatibility entry, keyboard dismiss/save, repeated receipt, Back/Forward, tab conflict, duplicate clicks, deliberate repeat');

  const clean = await inspect(p);
  const plan = planIn(url);
  for (const bad of [url.slice(0,-6), base+'#challenges/'+ 'A'.repeat(2701),
    toLink({...plan,version:7}), toLink({...plan,title:'<script>throw 1</script>'}),
    toLink({...plan,steps:[['stress','my-word','something','hello']]}),
    toLink({...plan,steps:[['recall','my-word','X','Y',{id:'user:1'}]]}),
    toLink({...plan,steps:[['recall','phrase','not-found','0'.repeat(24)]]})]) {
    await p.goto(bad);
    await p.locator('.challenges [role=alert]').waitFor();
    assert.equal(await button(p,'Start').count(),0);
    await click(p,'Dismiss');
  }
  assert.deepEqual((await inspect(p)).progress,clean.progress);
  assert.equal(await p.evaluate(()=>window.probe.mic + window.probe.playback),0);
  pass('malformed, oversized, markup, unsupported, forged ID and missing reference links refused without learner changes');
}

async function filesAndSpeech(p,url) {
  const plan = planIn(url);
  const file = {'version':1,title:'Long translation',steps:[['recall','my-phrase','Synthetic', 'ї'.repeat(1500)]]};
  const upload = async (obj) => p.setInputFiles('.challenges input[type=file]', {name:'test.json', mimeType:'application/json', buffer:Buffer.from(JSON.stringify(obj))});
  await go(p,'challenges');
  await upload(file);
  await click(p,'Save for later');
  await click(p,'View plan');
  await p.getByText(/full URL would be/).waitFor();
  assert.equal(await p.locator('.challenges canvas').count(),0);
  assert.equal(await button(p,'Copy link').count(),0);
  const download = p.waitForEvent('download');
  await click(p,'Download challenge file');
  const bytes = readFileSync(await (await download).path());
  assert.deepEqual(JSON.parse(bytes),file);
  await click(p,'My challenges');
  await p.setInputFiles('.challenges input[type=file]',{name:'roundtrip.json',mimeType:'application/json',buffer:bytes});
  await p.getByText(/Already on this device/).waitFor();
  await click(p,'Dismiss');
  pass('large Unicode file survives export and import without truncation or duplicate save');

  plan.steps[0][0] = 'listen';
  await upload(plan);
  await button(p,'Start').waitFor();
  assert.equal(await p.evaluate(()=>window.probe.playback),0);
  await click(p,'Start');
  await click(p,'Listen');
  await button(p,'Stop listening').waitFor();
  assert.equal(await button(p,'Confirm and finish').count(),0);
  await click(p,'Stop listening');
  await p.evaluate(()=>window.fakeUtterance.onend());
  assert.equal(await button(p,'Confirm and finish').count(),0);
  await click(p,'Listen');
  await p.evaluate(()=>window.fakeUtterance.onend());
  await click(p,'Confirm and finish');
  await p.getByText('Challenge complete').waitFor();
  const record = (await inspect(p)).progress.challengeLibrary.items[0];
  assert.equal(record.completions,1);
  assert(!/microphone|recording|pitch|recognition|transcript|voiceId|deviceId|attempt/i.test(JSON.stringify(record)));
  assert.equal(await p.evaluate(()=>window.probe.mic),0);
  pass('synthetic local Listen requires end and explicit confirmation, cancelled callbacks are inert, no microphone');
}

async function exerciseLimits(p,link) {
  const plan = planIn(link);
  const catalogue = 'https://shcherbak-pro.github.io/eng-trainer/';
  const sizes = {};
  const fullSize = plan => toLink(plan).length - base.length + catalogue.length;
  for (const [label,translation] of Object.entries({english:'Trial',unicode:'Ранкова практика 🌿',medium:'ї'.repeat(260),large:'ї'.repeat(1500)})) {
    const sample = {...plan,steps:[['recall','my-word','Orchid',translation]]};
    sizes[label] = fullSize(sample);
  }
  sizes.customFocus = fullSize(plan);
  const sample = {...plan,title:'QR boundary',steps:[['recall','my-word','Orchid','X']]};
  while (toLink(sample).length < 618) sample.steps[0][3]+='a';
  await p.goto(toLink(sample));
  await click(p,'Save for later');
  await click(p,'View plan');
  const qr = await linkValue(p);
  assert.equal(qr,toLink(sample));
  assert(qr.length >= 618 && qr.length <= 620);
  await scan(p,qr);
  sizes.decodedLoopbackBoundary = qr.length;
  await click(p,'My challenges');
  sample.steps[0][3]+='extra';
  await p.goto(toLink(sample));
  await click(p,'Save for later');
  await button(p,'View plan').first().click();
  await p.getByText(/Too long for a clear QR/).waitFor();
  assert.equal(await p.locator('.challenges canvas').count(),0);
  assert.equal(await linkValue(p),toLink(sample));
  assert(sizes.large > 2000 && sizes.medium > 620 && sizes.medium < 2000);
  writeFileSync(resolve(out,'lengths.json'),JSON.stringify(sizes,null,2));
  pass('QR presentation boundary decodes, longer URLs keep their full payload, production-base lengths measured');
}

async function interruption(p) {
  await go(p,'challenges');
  await p.locator('.source').first().click();
  await p.getByRole('combobox',{name:'Topic',exact:true}).selectOption({label:'Small Talk'});
  await p.getByRole('combobox',{name:'Activity',exact:true}).selectOption('listen');
  await click(p,'Generate');
  await click(p,'Preview challenge');
  const original = await linkValue(p);
  assert(planIn(original).steps.every(s=>s[0]==='listen'));
  await p.evaluate(()=>{
    window.speechSynthesis.getVoices=()=>[];
    const original=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(value, key) {
      if (key==='challengeLibrary') {
        IDBObjectStore.prototype.put=original;
        this.transaction.abort();
        throw new DOMException('Synthetic interrupted write','AbortError');
      }
      return original.apply(this,arguments);
    };
  });
  await click(p,'Start');
  await p.locator('.challenges [role=alert]').waitFor();
  assert(!(await inspect(p)).progress.challengeLibrary);
  assert.equal(await linkValue(p),original);
  await click(p,'Start');
  await p.getByText(/No local English voice/).waitFor();
  await click(p,'Make a recall copy');
  await click(p,'Preview challenge');
  const adapted = planIn(await linkValue(p));
  assert(adapted.steps.every(s=>s[0]==='recall'));
  await click(p,'Save for later');
  await p.locator('.saved-row').nth(1).waitFor();
  const items = (await inspect(p)).progress.challengeLibrary.items;
  assert.deepEqual(items[1].plan,planIn(original));
  assert.equal(items[1].position,0);
  pass('aborted transaction leaves a retryable preview, no-voice adaptation preserves the started plan');
}

async function conflictAfterReversion(a, recreate) {
  const amber = {version:1,title:'Amber',steps:[['recall','my-word','Radiant','сяйливий']]};
  const conflict = a.locator('.challenges [role=alert]').filter({hasText:/reload/i});
  await a.goto(toLink(amber));
  await click(a,'Start');
  await click(a,'Pause and return');
  const before = await inspect(a);
  const b = await page(a.context());
  await go(b,'challenges');
  await button(b,'Resume').waitFor();
  await click(a,'Remove');
  const stale = await button(a,'Confirm removal').elementHandle();
  const remove = async p => {
    await click(p,'Confirm removal');
    await p.getByText('Challenge removed from this device.').waitFor();
  };
  if (recreate) {
    await click(b,'Remove');
    await remove(b);
  } else {
    await b.goto(toLink({...amber,title:'Winter'}));
    await click(b,'Save for later');
    await b.getByText('Saved for later on this device.').waitFor();
  }
  await click(a,'Confirm removal');
  await conflict.waitFor();
  const refusal = await conflict.innerText();
  if (recreate) {
    await b.goto(toLink(amber));
    await click(b,'Start');
    await button(b,'Reveal answer').waitFor();
  } else {
    await click(b.locator('.saved-row').filter({hasText:'Winter'}),'Remove');
    await remove(b);
  }
  const replacement = await inspect(a);
  assert.deepEqual(replacement.progress,before.progress);
  // Even a reference to the detached element cannot authorize another write.
  assert.equal(await stale.evaluate(node=>{node.click();return node.isConnected;}),false);
  assert.equal(await button(a,'Confirm removal').count(),0);
  assert.equal(await a.locator('.challenges .success').count(),0);
  assert.deepEqual(await inspect(a),replacement);
  await go(a,'settings');
  await button(a,'Reset learning progress…').waitFor();
  await go(a,'challenges');
  await conflict.waitFor();
  assert.equal(await button(a,'Remove').count(),0);
  assert.equal(await a.locator('.challenges .success').count(),0);
  const remounted = await inspect(a);
  assert.deepEqual(remounted.progress,before.progress);
  await b.close();
  await a.reload();
  await button(a,'Resume').waitFor();
  assert.equal(await button(a,'Confirm removal').count(),0);
  assert.deepEqual((await inspect(a)).progress,before.progress);
  await click(a,'Remove');
  await remove(a);
  const after = await inspect(a);
  assert.equal(after.progress.challengeLibrary,undefined);
  const name = recreate ? 'restart' : 'add-remove';
  writeFileSync(resolve(out,name+'.json'),JSON.stringify({refusal,before,replacement,remounted,after},null,2));
  pass('conflict survives peer '+name+', stale activation and remount until fresh read and confirmation');
}

let last;
try {
  const sender = last = await page();
  await importFocus(sender);
  await go(sender, 'challenges');
  const topicURL = await manual(sender, false);
  assert(topicURL.startsWith(base + '#challenges/'));
  await click(sender, 'My challenges');
  const url = await manual(sender, true);
  assert(url.startsWith(base + '#challenges/'));
  assert(!Buffer.from(url.split('/').at(-1),'base64url').toString().includes('user:'));
  await click(sender, 'Start');
  await button(sender, 'Reveal answer').waitFor();
  pass('topic and imported Focus manual assembly, portable link, explicit start');
  const recipient = last = await page();
  await recipient.goto(url);
  await button(recipient, 'Start').waitFor();
  await recipient.getByText(custom, {exact:true}).waitFor();
  assert.deepEqual((await inspect(recipient)).progress, {});
  assert.deepEqual((await inspect(recipient)).userEntries, {});
  assert.deepEqual(await recipient.evaluate(() => window.probe), {mic:0,playback:0});
  await click(recipient, 'Start');
  await click(recipient, 'Reveal answer');
  await click(recipient, 'Confirm and finish');
  await recipient.getByText('Challenge complete').waitFor();
  assert.equal((await inspect(sender)).progress.challengeLibrary.items[0].position, 0);
  assert.equal((await inspect(recipient)).progress.challengeLibrary.items[0].completions, 1);
  pass('clean profile preview and independent completion, no collection merge, model or microphone');
  await backup(recipient, last = await page());
  await exerciseLimits(last = await page(), url);
  const generated = await exerciseBuilder(last = await page());
  await exerciseFocus(last = await page());
  await receiving(last = await page(),url,generated);
  await filesAndSpeech(last = await page(),url);
  await interruption(last = await page());
  await conflictAfterReversion(last = await page(),true);
  await conflictAfterReversion(last = await page(),false);
  assert.deepEqual(issues, []);
  writeFileSync(resolve(out,'checks.json'), JSON.stringify({engine,version:browser.version(),passes,issues},null,2));
} catch (e) {
  console.log('Page errors', issues);
  if (last) await screenshot(last,'failure');
  if(last) console.log((await last.locator('body').innerText()).slice(-900));
  throw e;
} finally {
  await browser.close();
  server.close();
}
