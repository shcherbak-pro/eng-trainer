// Focused built-page content checks. Uses disposable browser profiles and synthetic learner data.
// No microphone capture, model installation or recognition campaign.
// PROBE_PLAYWRIGHT=<installed package> node scripts/acceptance/content-quality.mjs chromium --out <new-file.json>
import { createServer } from 'node:http';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { HOST, createPrototypeHandler } from '../prototype/server.mjs';
import { buildProductContent } from '../product-content.mjs';

const [engine,...args]=process.argv.slice(2);
const out=args.includes('--out')?args[args.indexOf('--out')+1]:undefined;
if(!['chromium','firefox'].includes(engine)||!out||!process.env.PROBE_PLAYWRIGHT)throw new Error('Name engine, --out and PROBE_PLAYWRIGHT.');
if(existsSync(out))throw new Error('Refusing to overwrite '+out);
const playwright=createRequire(import.meta.url)(process.env.PROBE_PLAYWRIGHT);
const built=await buildProductContent('experimental-v3');
const checks=[],errors=[],requests=[];
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const facts={engine,overlaySha256:hash(readFileSync('content/v3/overlay.json')),mode:'built content, instrumented local speech only; no recognition'};
function check(id,pass,detail=''){checks.push({id,pass:Boolean(pass),detail});console.log(`${pass?'pass':'FAIL'} ${id}`);}
const server=createServer(createPrototypeHandler());await new Promise(done=>server.listen(0,HOST,done));
const origin=`http://${HOST}:${server.address().port}`,url=origin+'/eng-trainer/v3/';
const browser=await playwright[engine].launch();facts.browserVersion=browser.version();
const contexts=[];
async function profile(start='pronunciation'){
  const context=await browser.newContext();contexts.push(context);
  const requested=[];context.on('request',request=>requested.push(request.url()));
  context.on('request',request=>requests.push(request.url()));
  await context.addInitScript(()=>{
    window.__contentSpeech={spoken:[],cancelled:0,microphones:0};
    const local={voiceURI:'local:content-review',name:'Content review',lang:'en-US',localService:true,default:true};
    speechSynthesis.getVoices=()=>[local];
    window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
    speechSynthesis.speak=u=>window.__contentSpeech.spoken.push({text:u.text,local:u.voice?.localService,rate:u.rate});
    speechSynthesis.cancel=()=>window.__contentSpeech.cancelled++;
    navigator.mediaDevices.getUserMedia=async()=>{window.__contentSpeech.microphones++;throw new Error('No microphone capture belongs in this content acceptance.');};
  });
  const page=await context.newPage();page.on('pageerror',error=>errors.push(String(error)));
  await page.goto(url+'#'+start);await page.waitForSelector(start==='pronunciation'?'[data-phase="no-model"]':'.settings-page');
  return{context,page,requested};
}
const snapshot=page=>page.evaluate(async()=>{
  const db=await new Promise((done,reject)=>{const r=indexedDB.open('eng-trainer-v3');r.onsuccess=()=>done(r.result);r.onerror=()=>reject(r.error);});
  const result={};for(const name of [...db.objectStoreNames]){
    const tx=db.transaction(name),store=tx.objectStore(name);
    const read=req=>new Promise((done,reject)=>{req.onsuccess=()=>done(req.result);req.onerror=()=>reject(req.error);});
    const keys=await read(store.getAllKeys());const values=await read(store.getAll());result[name]=Object.fromEntries(keys.map((key,i)=>[key,values[i]]));
  }db.close();return result;
});
async function route(page,hash,selector){await page.evaluate(async value=>{location.hash=value;await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));},hash);await page.waitForSelector(selector);}
async function practice(page,id,kind){
  await route(page,'pronunciation','[data-control="group"]');
  const phrase=built.materials.phrases.find(p=>p.id===id);
  await page.locator('[data-control="group"]').selectOption(phrase?`phrases:${phrase.category}`:'irregular-verbs');
  const found=await page.evaluate(async({id,kind})=>{
    for(let i=0;i<400;i++){
      const reference=document.querySelector('[data-reference]');
      if(reference?.getAttribute('data-target-entry')===id&&(!kind||reference.getAttribute('data-target-kind')===kind))return true;
      document.querySelector('[data-action="next"]').click();await new Promise(done=>setTimeout(done,0));
    }return false;
  },{id,kind});
  if(!found)throw new Error('Bounded navigation exhausted for '+id);
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
try{
  const notices=await profile('settings');
  await notices.page.getByRole('link',{name:'Content sources and licences',exact:true}).click();
  await notices.page.waitForURL(url+'licenses/content/');
  check('rc1-licences-outside-pronunciation',await notices.page.getByRole('heading',{name:'Learning content sources and licences'}).isVisible()&&!notices.requested.some(r=>/PronunciationPage|\.onnx|tokenizer\.json/.test(r)));
  for(const name of ['ATTRIBUTION.md','pronunciation-review.json','CMUDICT-LICENSE.txt','CC-BY-SA-4.0.txt']){
    const href=await notices.page.locator(`a[href="${name}"]`).getAttribute('href');
    const target=new URL(href,notices.page.url()).href;
    const response=await notices.context.request.get(target);
    check('rc1-published-notice-'+name,response.ok()&&target.startsWith(url+'licenses/content/')&&hash(await response.body())===hash(readFileSync('docs/content-quality/'+name)),target);
  }
  await notices.page.screenshot({path:out.replace(/\.json$/,'.licences.png'),fullPage:true});
  await notices.page.getByRole('link',{name:'Return to v3 Settings'}).click();await notices.page.waitForSelector('.settings-page');
  check('rc1-licence-return-without-model',!notices.requested.some(r=>/PronunciationPage|\.onnx|tokenizer\.json/.test(r)));
  const{page}=await profile();
  const pronunciationNotice=page.locator('[data-content-licences]');
  check('rc1-pronunciation-content-licence-link',await pronunciationNotice.isVisible()&&await pronunciationNotice.getAttribute('href')==='/eng-trainer/v3/licenses/content/');
  await pronunciationNotice.click();await page.waitForURL(url+'licenses/content/');
  await page.getByRole('link',{name:'Pronunciation Practice and model/runtime licence notices'}).click();await page.waitForSelector('[data-phase="no-model"]');
  check('rc1-model-runtime-notices-stay-separate',await page.locator('[data-licence]').count()===3);
  const restoredReferences=JSON.parse(readFileSync('docs/content-quality/reference-ambiguities.json','utf8')).rc1RestoredReferences;
  for(const reference of restoredReferences){
    const[id,kind,text]=reference.split('|');
    await practice(page,id,kind.startsWith('verb-')?undefined:kind);
    if(kind.startsWith('verb-'))await page.locator(`[data-variant-kind="${kind}"]`).click();
    const listen=page.locator('[data-action="listen"]');
    check('rc1-restored-'+id+'-'+kind,await listen.isEnabled()&&await page.locator('[data-reference]').getAttribute('data-target-kind')===kind);
    await listen.click();
    check('rc1-played-'+id+'-'+kind,await page.evaluate(expected=>window.__contentSpeech.spoken.at(-1)?.text===expected&&window.__contentSpeech.spoken.at(-1)?.local===true,text));
    await page.locator('[data-action="stop-reference"]').click();
  }
  for(const[id,kind,ipa]of [['iv200-159-overtake','verb-base','/ˌoʊvərˈteɪk/'],['iv200-159-overtake','verb-past-participle','/ˌoʊvərˈteɪkən/'],['iv200-143-befall','verb-past-participle','/bɪˈfɔːlən/']]){
    await practice(page,id);await page.locator(`[data-variant-kind="${kind}"]`).click();
    check('rc1-verified-IPA-'+id+'-'+kind,await page.locator('[data-target-transcription]').innerText()===ipa);
  }
  check('model-independent-content',await page.locator('[data-record-unavailable]').isVisible()&&await page.locator('[data-action="record"]').count()===0);
  await practice(page,'iv200-001-bet');
  check('real-logical-bet-combined-IPA',(await page.locator('[data-target-transcription]').innerText())==='bet /bet/ — bet /bet/ — bet /bet/');
  await page.locator('[data-variant-kind="verb-base"]').click();
  check('real-logical-bet-single-form-IPA',(await page.locator('[data-target-transcription]').innerText())==='/bet/');
  await page.locator('[data-action="listen"]').click();
  check('eligible-local-playback-before-model',await page.evaluate(()=>window.__contentSpeech.spoken.at(-1)?.text==='bet'&&window.__contentSpeech.spoken.at(-1)?.local===true));
  const cancelBefore=await page.evaluate(()=>window.__contentSpeech.cancelled);
  await page.locator('[data-action="next"]').click();
  check('navigation-cancels-and-changes-identity',await page.evaluate(before=>window.__contentSpeech.cancelled>before&&document.querySelector('[data-reference]').dataset.targetEntry==='iv200-002-bid',cancelBefore));
  await page.locator('[data-action="previous"]').click();
  check('previous-restores-entry',await page.locator('[data-reference]').getAttribute('data-target-entry')==='iv200-001-bet');
  await practice(page,'iv-016-read');
  await page.locator('[data-variant-kind="verb-base"]').click();
  check('read-base-preserved',(await page.locator('[data-target-transcription]').innerText())==='/riːd/'&&await page.locator('[data-action="listen"]').isDisabled());
  await page.locator('[data-variant-kind="verb-past-simple"]').click();
  check('read-past-preserved-and-guarded',(await page.locator('[data-target-transcription]').innerText())==='/red/'&&await page.locator('[data-reference-unavailable]').isVisible()&&await page.locator('[data-action="listen"]').isDisabled());
  await practice(page,'phrase-040');
  check('word-target-shared-IPA-and-meaning',(await page.locator('[data-target-transcription]').innerText())==='/ˌstreɪtˈfɔːrwərd/'&&(await page.locator('[data-target-translation]').innerText())==='доволі простий / зрозумілий');
  await page.screenshot({path:out.replace(/\.json$/,'.reference.png'),fullPage:true});
  const presentation=built.materials.phrases.find(p=>p.id==='presentation-phrase-002');
  await practice(page,presentation.id,'example');
  check('new-example-translation-keeps-English-target',await page.locator('[data-target-translation]').innerText()===presentation.examples[0].ua&&(await page.locator('[data-reference]').innerText()).includes(presentation.examples[0].en));
  await route(page,'phrases','input[type="search"]');
  await page.getByRole('searchbox',{name:'Search phrases'}).fill(presentation.phrase);
  const translatedExample=page.locator('.phrase-card').filter({hasText:presentation.phrase}).first();
  await translatedExample.locator('summary').click();
  check('new-example-translation-in-library',(await translatedExample.innerText()).includes(presentation.examples[0].ua));
  // Pack order is stable; locate by pack rather than guessing a translated category label.
  const topic=built.assets.find(a=>a.pack.id==='personal-topics').pack.content.phrases[0];
  await practice(page,topic.id);
  check('phrase-missing-state-and-corrected-translation',await page.locator('[data-no-transcription]').isVisible()&&(await page.locator('[data-target-translation]').innerText())===topic.translation);
  await page.locator('[data-action="listen"]').click();
  const beforeHide=await page.evaluate(()=>window.__contentSpeech.cancelled);
  await page.evaluate(()=>{
    Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.visibilityState;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  check('page-hide-cancels-reference',await page.evaluate(before=>window.__contentSpeech.cancelled>before,beforeHide));

  await route(page,'phrases','input[type="search"]');
  await page.getByRole('searchbox',{name:'Search phrases'}).fill(topic.phrase);
  const phraseCard=page.locator('.phrase-card').filter({hasText:topic.phrase}).first();
  await phraseCard.waitFor();
  check('phrase-library-consistent',(await phraseCard.locator('.entry__translation').innerText())===topic.translation&&await phraseCard.locator('.entry__ipa').count()===0);
  await phraseCard.locator('summary').click();
  check('phrase-example-Ukrainian',(await phraseCard.innerText()).includes(topic.examples[0].ua));
  await route(page,'wordIndex','input[type="search"]');
  await page.getByRole('searchbox',{name:'Search words'}).fill(topic.phrase);
  const wordCard=page.locator('.word-card').first();await wordCard.waitFor();
  check('word-library-mirror-consistent',(await wordCard.locator('.entry__translation').innerText())===topic.translation&&await wordCard.locator('.entry__ipa').count()===0);
  await page.getByRole('searchbox',{name:'Search words'}).fill('straightforward');
  const isolatedWord=page.locator('.word-card').filter({has:page.getByRole('heading',{name:'straightforward',exact:true})});
  await isolatedWord.waitFor();
  check('word-library-new-IPA',(await isolatedWord.locator('.entry__ipa').innerText())==='/ˌstreɪtˈfɔːrwərd/');
  await route(page,'irregularVerbs','input[type="search"]');
  await page.getByRole('combobox',{name:'Verb set',exact:true}).selectOption('logical-200');
  await page.getByRole('searchbox',{name:'Search verbs'}).fill('bet');
  const verbCard=page.locator('.verb-card').filter({hasText:'I bet the train will be late.'});await verbCard.waitFor();
  await verbCard.locator('summary').click();
  const verbText=await verbCard.innerText();
  check('verb-library-IPA-examples-and-label-cleanup',verbText.includes('bet /bet/ — bet /bet/ — bet /bet/')&&verbText.includes('Б’юся об заклад, поїзд запізниться.')&&!verbText.includes('zero-change pattern'));
  await page.getByRole('searchbox',{name:'Search verbs'}).fill('retell');
  check('unverified-verb-explicitly-missing',await page.locator('.verb-card .entry__ipa').count()===0);
  await route(page,'patterns','.reading-card');
  const prep=page.locator('.reading-card').filter({hasText:'PREP — opinion answers'});
  check('pattern-translation-and-incomplete-IPA',(await prep.innerText()).includes('дистанційна робота може бути дуже ефективною')&&await prep.locator('.entry__ipa').count()===0);
  await route(page,'answers','.reading-card');
  check('answer-translation-corrected',(await page.locator('main').innerText()).includes('колеги, які підтримують одне одного'));
  await page.evaluate(()=>{window.__contentRandom=Math.random;Math.random=()=>0;});
  await route(page,'reverse','.reverse-card__prompt');
  await page.evaluate(()=>{Math.random=window.__contentRandom;delete window.__contentRandom;});
  await page.getByRole('button',{name:'Show answer',exact:true}).click();
  check('reverse-practice-shares-corrected-meaning',await page.locator('.reverse-card__prompt').innerText()===built.materials.phrases[0].translation&&await page.locator('.practice-answer__english').innerText()===built.materials.phrases[0].phrase);
  await route(page,'practice','.drill-list');
  check('speaking-prompts-preserved',same(await page.locator('.drill-list li').allTextContents(),built.materials.drills));

  // Existing IDs from the released catalog, plus an ordinary imported collection.
  const seeded=await page.evaluate(async()=>{
    const db=await new Promise((done,reject)=>{const r=indexedDB.open('eng-trainer-v3');r.onsuccess=()=>done(r.result);r.onerror=()=>reject(r.error);});
    const collection='user:33333333-0000-4000-8000-000000000000',entry=collection+':entry:00000001-0000-4000-8000-000000000003';
    const records={
      progress:{learnedPhrases:['phrase-040'],favoritePhrases:['phrase-042'],favoriteIrregular:['iv200-001-bet'],selectedLearnPassId:'content-review-pass'},
      learnPasses:{'content-review-pass':{id:'content-review-pass',name:'Content review pass',description:'Synthetic acceptance',blockIds:['start-answer'],createdAt:'2026-12-06T00:00:00.000Z',updatedAt:'2026-12-06T00:00:00.000Z'}},
      flashcardSessions:{all:{order:['phrase-042','phrase-043'],index:0}},
      settings:{collectionFilter:'',flashcardMode:'all',referenceVoice:JSON.stringify(['local:content-review','Content review','en-US']),referenceRate:0.71},
      userCollections:{[collection]:{id:collection,name:'Content compatibility',description:'Synthetic acceptance',version:1,createdAt:'2026-12-06T00:00:00.000Z',updatedAt:'2026-12-06T00:00:00.000Z',revision:1,lastImport:{fileName:'content-review.json',format:'json',importedAt:'2026-12-06T00:00:00.000Z',added:1,skipped:0}}},
      userEntries:{[entry]:{id:entry,kind:'phrase',english:'My own unchanged phrase',translation:'Моя незмінена фраза',topic:'My vocabulary',examples:[],collectionId:collection,position:0}}
    };
    const tx=db.transaction(Object.keys(records),'readwrite');for(const[name,values]of Object.entries(records))for(const[key,value]of Object.entries(values))tx.objectStore(name).put(value,key);
    await new Promise((done,reject)=>{tx.oncomplete=done;tx.onerror=()=>reject(tx.error);});db.close();return records;
  });
  await page.reload();await page.waitForSelector('main:not(.startup)');
  await route(page,'favorites','.phrase-card');
  check('focus-keeps-ID-and-corrected-content',(await page.locator('.phrase-card').filter({hasText:'ambiguous'}).innerText()).includes('/æmˈbɪɡjuəs/'));
  await route(page,'flashcards','.flashcard');
  check('flashcard-history-and-corrected-IPA',(await page.locator('.flashcard__term').innerText())==='ambiguous'&&(await page.locator('.flashcard__transcription').innerText())==='/æmˈbɪɡjuəs/');
  await page.locator('.flashcard__surface').click();
  const foundation=built.materials.phrases.find(p=>p.id==='phrase-042');
  check('rc1-flashcard-selected-example-and-meaning',await page.locator('.flashcard__translation').innerText()===foundation.translation&&await page.locator('.flashcard__example .example__text').innerText()===foundation.examples[0].en&&await page.locator('.flashcard__example .example__translation').innerText()===foundation.examples[0].ua);
  await page.screenshot({path:out.replace(/\.json$/,'.flashcard.png'),fullPage:true});
  const beforeBackup=await snapshot(page);
  check('progress-and-Learn-Pass-survive-content-load',same(beforeBackup.progress.learnedPhrases,seeded.progress.learnedPhrases)&&same(beforeBackup.learnPasses,seeded.learnPasses)&&same(beforeBackup.userEntries,seeded.userEntries));
  await route(page,'backup','[data-backup-action="make"]');
  const downloadEvent=page.waitForEvent('download');await page.locator('[data-backup-action="make"]').click();const download=await downloadEvent;
  const backupPath=out.replace(/\.json$/,'.backup.json');if(existsSync(backupPath))throw new Error('Refusing to overwrite '+backupPath);await download.saveAs(backupPath);
  const exported=JSON.parse(readFileSync(backupPath,'utf8'));facts.backupSha256=hash(readFileSync(backupPath));
  const saved=exported.sections['experimental-v3'];
  check('backup-preserves-settings-and-keeps-content-out',saved.stores.settings.some(([k,v])=>k==='referenceRate'&&v===0.71)&&!readFileSync(backupPath,'utf8').includes('transcriptionSource'));
  const fresh=await profile();
  await route(fresh.page,'backup','#backup-file');await fresh.page.setInputFiles('#backup-file',backupPath);
  await fresh.page.waitForSelector('[data-restore-phase="preview"]');
  await fresh.page.locator('[data-backup-action="recover"][data-backup-product="experimental-v3"]').click();
  await fresh.page.locator('[data-backup-action="confirm-recover"]').click();await fresh.page.waitForSelector('[data-backup-outcome="success"]');
  const restored=await snapshot(fresh.page);
  for(const name of ['progress','learnPasses','flashcardSessions','userCollections','userEntries'])check('recovery-'+name,same(restored[name],Object.fromEntries(saved.stores[name])));
  check('recovery-reference-preferences',restored.settings.referenceRate===0.71&&restored.settings.referenceVoice===seeded.settings.referenceVoice);
  await route(fresh.page,'phrases','input[type="search"]');await fresh.page.getByRole('searchbox',{name:'Search phrases'}).fill('straightforward');
  check('recovered-learned-ID-resolves',await fresh.page.locator('.phrase-card.learned').count()===1);
  await fresh.page.screenshot({path:out.replace(/\.json$/,'.recovered.png'),fullPage:true});
  check('no-model-runtime-or-microphone-request',!requests.some(request=>/\.onnx(?:$|\?)|tokenizer\.json|ort-wasm|recognitionWorker/.test(request))&&await page.evaluate(()=>window.__contentSpeech.microphones===0));
  check('no-runtime-external-content',requests.every(request=>request.startsWith(origin+'/')));
  check('no-page-errors',errors.length===0,errors);
}catch(error){
  checks.push({id:'exception',pass:false,detail:String(error.stack??error)});console.error(error);
  facts.failurePages=[];
  for(const [i,context]of contexts.entries())for(const [j,page]of context.pages().entries()){
    facts.failurePages.push({context:i,page:j,text:await page.locator('body').textContent().catch(()=>null)});
    await page.screenshot({path:out.replace(/\.json$/,`.failure-${i}-${j}.png`),fullPage:true}).catch(()=>{});
  }
}
finally{
  facts.requests=requests;facts.errors=errors;
  writeFileSync(out,JSON.stringify({facts,checks,pass:checks.every(c=>c.pass)},null,2)+'\n',{flag:'wx'});
  for(const context of contexts)await context.close();await browser.close();await new Promise(done=>server.close(done));
}
if(checks.some(c=>!c.pass))process.exitCode=1;
