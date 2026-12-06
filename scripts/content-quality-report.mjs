// Reproducible comparison. Writes reports only, never rewrites content or existing evidence.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { buildProductContent } from './product-content.mjs';
import { auditContent } from './content-quality.mjs';
import { topicExampleInventory } from './content-examples.mjs';
import { validateContentMirrors } from './content-mirrors.mjs';
import { jsonText, sha256 } from './content-build.mjs';
import { repoRoot } from './site-config.mjs';
import { phraseTargets, wordTargets, verbTargets, verbFormTargets, targetRevision } from '../src/features/pronunciation/spokenTarget.js';
const read=async name=>JSON.parse(await readFile(join(repoRoot,name),'utf8'));
const assessments=(await read('docs/content-quality/assessments.json')).entries;
const review=await read('docs/content-quality/pronunciation-review.json');
const overlay=await read('content/v3/overlay.json');
const summary=built=>{
  const {scope,byType,byPack,defectsByType,transcriptionByType,transcriptionCoverage,categories,definiteErrors,warnings}=auditContent(built,{assessments});
  return{manifestSha256:sha256(jsonText(built.manifest)),scope,byType,byPack,defectsByType,transcriptionByType,transcriptionCoverage,categories,definiteErrors,warnings};
};
const baseline=await buildProductContent('stable-v2'),candidate=await buildProductContent('experimental-v3');
// Pass only each entry: Array.flatMap's numeric second argument is not a spoken hint.
const exactTargets=material=>[...material.phrases.flatMap(p=>phraseTargets(p)),...material.wordIndex.flatMap(w=>wordTargets(w,id=>material.phrases.find(p=>p.id===id))),...material.irregularVerbs.flatMap(v=>[...verbTargets(v),...verbFormTargets(v)])];
const beforeTargets=exactTargets(baseline.materials),afterTargets=exactTargets(candidate.materials);
const rows=collection=>overlay.changes.filter(c=>c.collection===collection);
const countField=field=>overlay.changes.filter(c=>c.field===field).length;
const replacedExampleSlots=overlay.changes.filter(c=>c.field==='examples').reduce((n,c)=>n+c.value.filter((v,i)=>!isDeepStrictEqual(v,c.old.value?.[i])).length,0);
const grammaticalFormTextChanges=baseline.materials.irregularVerbs.reduce((n,row)=>{
  const next=candidate.materials.irregularVerbs.find(v=>v.id===row.id);
  return n+['base','pastSimple','pastParticiple'].filter(field=>row[field]!==next?.[field]).length;
},0);
const retainedLegacyVerbRecords=baseline.assets.find(a=>a.pack.id==='essential-100').pack.content.irregularVerbs.filter(row=>candidate.materials.irregularVerbs.find(v=>v.id===row.id)?.transcription===row.transcription).length;
const isolatedWordDisplayRecords=[...candidate.materials.phrases,...candidate.materials.wordIndex].filter(row=>review.isolatedWords.some(word=>(row.phrase??row.term)===word.text&&row.transcription===word.ipa)).length;
const topics=topicExampleInventory(candidate.assets.map(a=>a.pack));
const {entries:topicEntries,...topicSummary}=topics;
const report={
  schemaVersion:1,baselineCommit:'8f1184c4d3620e5ca95c0efad9a4d9f9d32c9ae5',overlaySha256:sha256(jsonText(overlay)),
  before:summary(baseline),after:summary(candidate),
  corrections:{fieldChanges:overlay.changes.length,affectedRecords:new Set(overlay.changes.map(c=>`${c.pack}/${c.collection}/${c.id}`)).size,byCollection:Object.fromEntries(['phrases','wordIndex','irregularVerbs','patterns','answers'].map(c=>[c,rows(c).length])),translationFields:countField('translation')+countField('meaning'),exampleArrays:countField('examples'),replacedOrAssociatedExampleSlots:replacedExampleSlots,removedMisfiledAlternatives:countField('commonAlternatives'),grammaticalFormTextChanges},
  provenance:{sourceCheckedVerbRecords:review.entries.filter(e=>e.status==='source-checked').length,sourceCheckedIsolatedWords:review.isolatedWords.length,isolatedWordDisplayRecords,retainedLegacyVerbRecords,withheld:review.entries.filter(e=>e.status==='withheld-unverified').map(e=>({id:e.id,base:e.base,reason:e.reason})),independentLinguisticCertification:false},
  retainedTopicTemplates:topicSummary,
  mirrors:validateContentMirrors(candidate.assets.map(a=>a.pack),await read('docs/content-quality/mirror-exceptions.json')),
  compatibility:{entryCountsIdentical:isDeepStrictEqual(summary(baseline).byType,summary(candidate).byType),blockAndTopicReferencesIdentical:isDeepStrictEqual(baseline.materials.blocks,candidate.materials.blocks)&&isDeepStrictEqual(baseline.materials.topics,candidate.materials.topics),spokenTargetOccurrences:beforeTargets.length,spokenTargetsIdentical:isDeepStrictEqual(beforeTargets,afterTargets),spokenTargetRevisionsIdentical:isDeepStrictEqual(await Promise.all(beforeTargets.map(targetRevision)),await Promise.all(afterTargets.map(targetRevision)))},
  interpretation:['Counts include linked phrase and word records separately; they are not counts of unique English strings.','Defect categories overlap. Findings count field occurrences; entries count distinct affected records.','Format-admissible coverage is a syntactic measure, not proof of linguistically correct or connected-speech IPA. Source-checked is reported separately.','Grammatical-form text changes and retained essential-100 IPA are measured against the released catalog, not hard-coded.','untranslated-example counts copied whole English examples longer than 15 characters or whole opening targets longer than 20 characters within Ukrainian; it does not count every English loanword or guarantee fully Ukrainian text.','Missing optional example translations, when present, and unverified IPA are reported as warnings. No generated candidate is promoted solely to raise coverage.']
};
const at=process.argv.indexOf('--out');
if(at>=0)await writeFile(process.argv[at+1],jsonText(report),{flag:'wx'});
const topicsAt=process.argv.indexOf('--topics-out');
if(topicsAt>=0)await writeFile(process.argv[topicsAt+1],jsonText(topics),{flag:'wx'});
console.log(jsonText({corrections:report.corrections,provenance:report.provenance,compatibility:report.compatibility}));
