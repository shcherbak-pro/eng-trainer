import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { assembleContent, buildContent, jsonText, sha256 } from './content-build.mjs';
import { buildProductContent, validateContentNoticeLinks } from './product-content.mjs';
import { validateContentMirrors } from './content-mirrors.mjs';
import { topicExampleInventory } from './content-examples.mjs';
import { applyContentCorrections } from './content-corrections.mjs';
import { auditContent, transcriptionState, valueHash } from './content-quality.mjs';
import { repoRoot } from './site-config.mjs';
import { phraseTargets, wordTargets, verbTargets, verbFormTargets, targetRevision } from '../src/features/pronunciation/spokenTarget.js';

const read = async name => JSON.parse(await readFile(join(repoRoot, name), 'utf8'));
const baseline = await buildContent(join(repoRoot, 'content'));
const corrected = await buildProductContent('experimental-v3');
const overlay = await read('content/v3/overlay.json');
const assessments = (await read('docs/content-quality/assessments.json')).entries;
const review = await read('docs/content-quality/pronunciation-review.json');
const before = auditContent(baseline, { assessments });
const after = auditContent(corrected, { assessments });
const packs = baseline.assets.map(a => a.pack);

test('the shared parser still rejects broken schemas, duplicate identities and dangling content references', () => {
  for(const change of [
    rows=>{delete rows[0].content.phrases[0].id;},
    rows=>{rows[0].content.phrases[1].id=rows[0].content.phrases[0].id;},
    rows=>{rows[0].content.wordIndex[0].sourcePhraseId='missing-phrase';},
    rows=>{rows[0].schemaVersion=77;},
    rows=>{rows[0].content.phrases[0].translation=7;}
  ]){const rows=structuredClone(packs);change(rows);assert.throws(()=>assembleContent(baseline.manifest,rows),/Invalid built-in content/);}
});

test('known placeholders require exact authored provenance, never spelling equality alone', () => {
  for (const term of ['pen', 'test', 'ten', 'bed', 'set']) {
    const row = { id:'import-'+term, term, transcription:`/${term}/` };
    assert.equal(transcriptionState('import', 'wordIndex', row).state, 'format-admissible');
  }
  const old = baseline.materials.irregularVerbs.find(v=>v.id==='iv200-001-bet');
  const next = corrected.materials.irregularVerbs.find(v=>v.id===old.id);
  assert.equal(old.transcription, next.transcription);
  assert.equal(transcriptionState('logical-200','irregularVerbs',old).state, 'placeholder');
  assert.equal(transcriptionState('logical-200','irregularVerbs',next).state, 'format-admissible');
  assert.equal(transcriptionState('logical-200','irregularVerbs',{...old,id:'import-bet'}).state, 'format-admissible');
  for (const pack of ['personal-topics','workplace-topics']) {
    const placeholders=before.entries.filter(e=>e.pack===pack&&e.transcription?.state==='placeholder');
    assert.equal(placeholders.length,2, 'one phrase and its linked vocabulary record');
  }
});

test('missing, malformed, alternative forms, dialect symbols and manual mixed-notation findings are distinguished', () => {
  for(const text of [undefined,null,''])assert.equal(transcriptionState('import','phrases',{id:'x',transcription:text}).state,'missing');
  for(const text of ['test','/test','test/','//','/pen/ /test/'])assert.equal(transcriptionState('import','phrases',{id:'x',transcription:text}).state,'invalid-format');
  const be=baseline.materials.irregularVerbs.find(v=>v.id==='iv-001-be');
  assert.equal(transcriptionState('essential-100','irregularVerbs',be).state,'format-admissible');
  for(const transcription of [be.transcription.replace('wəz, wɜːr','wəz'),be.transcription.replace('been /','being /')])assert.equal(transcriptionState('essential-100','irregularVerbs',{...be,transcription}).state,'form-mismatch');
  const fixture=structuredClone(baseline);
  const row=fixture.assets[0].pack.content.phrases[0];row.transcription='/pɛn ɻ/';
  const result=auditContent(fixture);
  assert.equal(result.issues.find(i=>i.id===row.id&&i.category==='transcription-invalid-symbols').severity,'warning');
  const key=`${fixture.assets[0].pack.id}/phrases/${row.id}`;
  const assessment={key,findings:[{field:'transcription',valueHash:valueHash(row.transcription),severity:'error',category:'editorial-test',reason:'Fixture'}]};
  assert.ok(auditContent(fixture,{assessments:[assessment]}).issues.some(i=>i.category==='editorial-test'));
  row.transcription='/pen/';
  assert.ok(!auditContent(fixture,{assessments:[assessment]}).issues.some(i=>i.category==='editorial-test'));
  delete row.transcription;
  assert.ok(!auditContent(fixture,{assessments:[assessment]}).issues.some(i=>i.category==='editorial-test'));
});

test('all 14 packs are audited; corrections remove known errors without hiding missing material or duplicates', () => {
  assert.equal(before.scope.entries,1580);assert.equal(before.scope.navigationBlocks,42);
  assert.deepEqual(before.scope,after.scope);assert.deepEqual(before.byType,after.byType);
  assert.equal(before.categories['transcription-placeholder'].entries,204);
  assert.equal(before.categories['mixed-notation-transcription'].entries,340);
  assert.equal(after.definiteErrors,0);
  assert.ok(after.warnings>0);
  assert.equal(after.transcriptionByType.irregularVerbs.missing,6);
  assert.equal(after.transcriptionByType.irregularVerbs['format-admissible'],333);
  assert.equal(after.transcriptionByType.phrases.missing,459);
  assert.equal(after.categories['missing-example-translation'],undefined);
  assert.equal(after.categories['nonillustrative-example'].entries,48);
  assert.equal(before.transcriptionCoverage.phrases.formatAdmissibleUnflagged,173);
  assert.equal(before.transcriptionCoverage.phrases.knownInvalid,170);
  assert.equal(after.transcriptionCoverage.phrases.formatAdmissibleUnflagged,179);
  assert.equal(after.transcriptionCoverage.phrases.knownInvalid,0);
  assert.equal(after.repeatedTargets.length,before.repeatedTargets.length);
  assert.ok(after.repeatedTargets.some(g=>g.conflictingValues));
  assert.equal(after.issues.some(i=>i.category==='transcription-placeholder'),false);
});

test('every field correction is reviewable, source-anchored and restricted to the allowed nonidentity fields', () => {
  assert.deepEqual(applyContentCorrections(packs,overlay.changes),corrected.assets.map(a=>a.pack));
  assert.deepEqual(packs,baseline.assets.map(a=>a.pack), 'application does not mutate the released source');
  const sample=overlay.changes.find(c=>c.collection==='phrases'&&c.field==='translation');
  for(const [mutate,pattern]of[
    [c=>{c.field='phrase';},/not a permitted correction field/],
    [c=>{c.field='id';},/not a permitted correction field/],
    [c=>{c.pack='unknown';},/exactly one existing record/],
    [c=>{c.id='missing';},/exactly one existing record/],
    [c=>{c.old.value='stale';},/old value does not match/],
    [c=>{c.old={present:false};},/old value does not match/],
    [c=>{c.provenance.status='auto-approved';},/unsupported provenance status/],
    [c=>{delete c.reason;},/expected pack/],
    [c=>{c.value=c.old.value;},/changes nothing/]
  ]){const change=structuredClone(sample);mutate(change);assert.throws(()=>applyContentCorrections(packs,[change]),pattern);}
  assert.throws(()=>applyContentCorrections(packs,[sample,sample]),/duplicate correction/);
  const example=structuredClone(overlay.changes.find(c=>c.collection==='phrases'&&c.field==='examples'));
  example.value[0].en+=' changed';assert.throws(()=>applyContentCorrections(packs,[example]),/spoken target/);
  assert.ok(overlay.changes.some(c=>c.collection==='patterns'&&c.id==='@1'));
  assert.ok(overlay.changes.some(c=>c.collection==='phrases'&&c.field==='examples'&&!c.old.present));
});

test('entry identities, associations, order and every spoken target revision survive the corrected catalog', async () => {
  assert.deepEqual(corrected.materials.meta,baseline.materials.meta);
  assert.deepEqual(corrected.materials.blocks,baseline.materials.blocks);
  const allowed=new Set(overlay.changes.map(c=>`${c.pack}/${c.collection}/${c.id}/${c.field}`));
  for(let p=0;p<packs.length;p++){
    const old=packs[p],next=corrected.assets[p].pack;
    assert.equal(next.id,old.id);assert.equal(next.order,old.order);assert.equal(next.title,old.title);
    for(const[kind,rows]of Object.entries(old.content)){
      assert.equal(next.content[kind].length,rows.length);
      rows.forEach((row,i)=>{
        const updated=next.content[kind][i];
        if(typeof row==='string')return assert.equal(updated,row);
        assert.equal(updated.id,row.id);
        for(const field of new Set([...Object.keys(row),...Object.keys(updated)]))if(!isDeepStrictEqual(updated[field],row[field]))assert.ok(allowed.has(`${old.id}/${kind}/${row.id??'@'+i}/${field}`));
      });
    }
  }
  const targets=materials=>[
    ...materials.phrases.flatMap(p=>phraseTargets(p)),
    ...materials.wordIndex.flatMap(w=>wordTargets(w,id=>materials.phrases.find(p=>p.id===id))),
    ...materials.irregularVerbs.flatMap(v=>[...verbTargets(v),...verbFormTargets(v)])
  ];
  const oldTargets=targets(baseline.materials),newTargets=targets(corrected.materials);
  assert.deepEqual(newTargets,oldTargets);
  assert.ok(newTargets.length>2500);
  assert.deepEqual(await Promise.all(newTargets.map(targetRevision)),await Promise.all(oldTargets.map(targetRevision)));
  assert.equal(sha256(jsonText((await buildProductContent('stable-v2')).manifest)),overlay.baseline.manifestSha256);
});

test('the displayed corrected IPA exactly matches the per-form reviewed source inventory', () => {
  assert.equal(review.entries.length,239);assert.equal(review.isolatedWords.length,6);
  for(const r of review.entries){
    const row=corrected.materials.irregularVerbs.find(v=>v.id===r.id);
    assert.equal(row.transcription,r.transcription);
    if(r.status==='withheld-unverified'){assert.equal(row.transcription,'');assert.ok(r.reason);continue;}
    assert.equal(row.transcriptionSource,'eng-content-quality-01');
    for(const form of r.forms.flat()){
      assert.ok(form.ipa&&form.source);
      if(form.source.type==='cmudict'){
        assert.equal(form.source.revision,'74790861f652b15e4ac49015a90074ad62a27690');
        assert.ok(form.source.phones);assert.ok(form.source.key);
      }else if(form.source.type==='verification-reference'){
        assert.equal(r.id,'iv200-159-overtake');
        assert.ok(['overtake','overtaken'].includes(form.text));
        assert.equal(form.source.url,'https://www.merriam-webster.com/dictionary/overtake');
        assert.ok(form.source.attestedPronunciation&&form.source.licence&&form.editorialAdaptation);
      }else{assert.match(form.source.url,/en\.wiktionary\.org\/w\/index\.php\?.*oldid=\d+/);assert.match(form.source.htmlSha256,/^[a-f0-9]{64}$/);assert.ok(form.source.attestations.length);}
    }
  }
  for(const r of review.isolatedWords){
    const row=corrected.materials.phrases.find(p=>p.phrase===r.text);
    assert.equal(row.transcription,r.ipa);
    const mirror=corrected.materials.wordIndex.find(w=>w.sourcePhraseId===row.id);
    assert.equal(mirror.transcription,r.ipa);assert.equal(mirror.pronunciation,r.ipa);
  }
  const read=corrected.materials.irregularVerbs.find(v=>v.id==='iv200-014-read');
  assert.equal(read.transcription,'read /riːd/ — read /red/ — read /red/');
});

test('RC1 linked mirrors reject meaning, IPA and example drift with narrowly pinned exceptions', async () => {
  const exceptions=await read('docs/content-quality/mirror-exceptions.json');
  const rows=corrected.assets.map(a=>a.pack);
  assert.deepEqual(validateContentMirrors(rows,exceptions),{checked:566,intentionalExampleDifferences:89});
  for(const [field,edit]of[
    ['meaning',w=>{w.meaning+=' drift';}],
    ['transcription',w=>{w.transcription='/test/';}],
    ['examples',w=>{w.examples[0].ua+=' drift';}],
    ['examples',w=>{w.examples[1].en+=' changed';}]
  ]){
    const copy=structuredClone(rows);edit(copy.find(p=>p.id==='speaking-foundations').content.wordIndex[0]);
    assert.throws(()=>validateContentMirrors(copy,exceptions),new RegExp(`Invalid content mirror: .*: ${field} differs`));
  }
  assert.throws(()=>validateContentMirrors(rows,[...exceptions,exceptions[0]]),/unused or duplicate/);
});

test('RC1 notice navigation names existing local attribution, inventory and licence targets', async () => {
  assert.deepEqual(await validateContentNoticeLinks(join(repoRoot,'docs/content-quality')),['ATTRIBUTION.md','CC-BY-SA-4.0.txt','CMUDICT-LICENSE.txt','pronunciation-review.json']);
});

test('RC1 reports all retained stock topic examples and their exact affected entries', () => {
  const inventory=topicExampleInventory(corrected.assets.map(a=>a.pack));
  assert.equal(inventory.phraseExamples,330);assert.equal(inventory.phraseRecords,165);
  assert.equal(inventory.distinctContinuations,22);assert.equal(inventory.vocabularyMirrorExamples,330);
  assert.ok(inventory.entries.some(e=>e.reviewCategories.includes('circular-explanation')));
  assert.equal(inventory.continuations.reduce((n,c)=>n+c.occurrences,0),inventory.entries.length);
});

test('RC1 linguistic corrections retain original English, selected variants and explicit gaps', () => {
  const verbs=corrected.materials.irregularVerbs;
  const get=id=>verbs.find(v=>v.id===id);
  assert.equal(get('iv200-159-overtake').transcription,'overtake /ˌoʊvərˈteɪk/ — overtook /ˌoʊvərˈtʊk/ — overtaken /ˌoʊvərˈteɪkən/');
  assert.match(get('iv200-143-befall').transcription,/befallen \/bɪˈfɔːlən\//);
  assert.equal(get('iv200-143-befall').examples[1].ua,'Село спіткала дивна доля.');
  for(const row of verbs)assert.doesNotMatch(JSON.stringify(row.examples),/доставивши|успішної доставки|контроль обсяг робіт|зміни обсяг робіт/);
  for(const base of ['generate','summarize']){
    const row=review.entries.find(e=>e.base===base);
    assert.ok(row.forms.flat().every(f=>f.ipa.includes('əˌr')&&!f.ipa.includes('ərˌ')));
  }
  assert.equal(get('iv-001-be').transcription,baseline.materials.irregularVerbs.find(v=>v.id==='iv-001-be').transcription);
  assert.equal(review.entries.filter(e=>e.status==='withheld-unverified').length,6);
  for(const id of ['phrase-077','phrase-078'])assert.match(corrected.materials.phrases.find(p=>p.id===id).translation,id==='phrase-078'?/можливість, яка не здійснилася/:/припущення про невідомий результат/);
  assert.ok(review.rc1NotationPolicy.retained.some(e=>e.sets.includes('withdraw')));
});
