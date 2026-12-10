import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { evidence, jsonNew } from './paths.mjs';
import { editAlignment } from './core.mjs';
const directory=resolve(evidence,process.argv[2]??'evaluation-v1');
const run=JSON.parse(readFileSync(resolve(directory,'results.json'))),rows=run.rows;
const fraction=(n,d)=>d?n/d:null;
function wilson(n,d){if(!d)return null;const z=1.96,p=n/d,a=1+z*z/d,b=(p+z*z/(2*d))/a,c=z*Math.sqrt(p*(1-p)/d+z*z/(4*d*d))/a;return[Math.max(0,b-c),Math.min(1,b+c)];}
function metric(n,d){return{numerator:n,denominator:d,rate:fraction(n,d),wilson95:wilson(n,d)};}
function counts(items,key){return Object.fromEntries(Object.entries(Object.groupBy(items,key)).map(([k,v])=>[k,v.length]));}
function distribution(values){const a=values.filter(Number.isFinite).sort((a,b)=>a-b);return{n:a.length,min:a[0],median:a[Math.floor(a.length*.5)],p95:a[Math.min(a.length-1,Math.ceil(a.length*.95)-1)],max:a.at(-1)};}
function pearson(x,y){const n=x.length,mx=x.reduce((a,b)=>a+b,0)/n,my=y.reduce((a,b)=>a+b,0)/n;let xy=0,xx=0,yy=0;for(let i=0;i<n;i++){xy+=(x[i]-mx)*(y[i]-my);xx+=(x[i]-mx)**2;yy+=(y[i]-my)**2;}return xx&&yy?xy/Math.sqrt(xx*yy):null;}
function ranks(a){const sorted=a.map((v,i)=>({v,i})).sort((a,b)=>a.v-b.v),r=[];for(let i=0;i<sorted.length;){let j=i+1;while(j<sorted.length&&sorted[j].v===sorted[i].v)j++;for(let k=i;k<j;k++)r[sorted[k].i]=(i+j-1)/2;i=j;}return r;}
function agreement(x,y){return{n:x.length,pearson:pearson(x,y),spearman:pearson(ranks(x),ranks(y))};}
const clean=rows.filter(r=>r.kind==='clean-synthetic'),human=rows.filter(r=>r.group==='human');
const synthetic={clips:clean.length,statuses:counts(clean,r=>r.recognition.status),errors:0,referencePhones:0,exactSequences:0,operations:{substitution:0,omission:0,insertion:0}};
for(const r of clean){
  const aligned=r.variants.map(v=>editAlignment(v,r.recognition.phones??[])).sort((a,b)=>a.distance-b.distance)[0];
  synthetic.errors+=aligned.distance;synthetic.referencePhones+=aligned.referenceLength;synthetic.exactSequences+=aligned.distance===0?1:0;
  for(const op of aligned.operations)if(op.type!=='match')synthetic.operations[op.type]++;
}
synthetic.intendedPhoneErrorRate=fraction(synthetic.errors,synthetic.referencePhones);
synthetic.warning='This is PER against intended synthetic reference phones, not PER against a human acoustic transcription. Unmapped labels count as errors; abstention is not a free correct answer.';
const surfaced=clean.filter(r=>r.comparison.operations),provisional=clean.filter(r=>r.comparison.status==='provisional');
synthetic.possibleFalseFlagsOnIntendedCorrect=metric(surfaced.filter(r=>r.comparison.distance>0).length,surfaced.length);
synthetic.provisionalFalseFlagsOnIntendedCorrect=metric(provisional.filter(r=>r.comparison.distance>0).length,provisional.length);
synthetic.byVoiceRate=Object.entries(Object.groupBy(clean,r=>`${r.voice}, rate ${r.rate}`)).map(([key,rs])=>({key,n:rs.length,exact:rs.filter(r=>r.comparison.distance===0).length,abstained:rs.filter(r=>!r.comparison.operations).length}));
const contrasts=clean.flatMap(r=>r.contrasts??[]);
const opKey=o=>`${o.type}:${o.referenceIndex}:${o.observed??''}`;
function eventMetrics(rs){
  let tp=0,fp=0,fn=0,abstained=0;const byType={};
  for(const c of rs){
    const gold=c.expected.operations.filter(o=>o.type!=='match'),pred=c.comparison.operations?.filter(o=>o.type!=='match')??[];
    if(!c.comparison.operations)abstained++;
    const used=new Set();
    for(const p of pred){const type=byType[p.type]??={tp:0,fp:0,fn:0};const index=gold.findIndex((g,i)=>!used.has(i)&&opKey(g)===opKey(p));if(index>=0){tp++;type.tp++;used.add(index);}else{fp++;type.fp++;}}
    gold.forEach((g,i)=>{if(!used.has(i)){fn++;(byType[g.type]??={tp:0,fp:0,fn:0}).fn++;}});
  }
  return{clips:rs.length,abstained,tp,fp,fn,precision:metric(tp,tp+fp),recallIncludingAbstentions:metric(tp,tp+fn),byType};
}
synthetic.contrasts=eventMetrics(contrasts);
synthetic.contrasts.byKind=Object.fromEntries(Object.entries(Object.groupBy(contrasts,c=>c.kind)).map(([k,rs])=>[k,eventMetrics(rs)]));
function humanMetrics(mode){
  const m={mode,clips:human.length,assessedClips:0,abstainedClips:0,tp:0,fp:0,tn:0,fn:0,abstainedErrorPhones:0,abstainedAcceptablePhones:0,ambiguousPhones:0,allErrorPhones:0,allAcceptablePhones:0,unscoredInsertions:0};
  for(const row of human){
    const ops=mode==='raw-diagnostic'?editAlignment(row.variants[0],row.recognition.phones??[]).operations:mode==='provisional-only'?(row.comparison.status==='provisional'?row.comparison.operations:null):row.comparison.operations;
    if(ops){m.assessedClips++;m.unscoredInsertions+=ops.filter(o=>o.type==='insertion').length;}else m.abstainedClips++;
    for(const label of row.labels){
      const bad=label.accuracy<=.5,ok=label.accuracy>=1;
      if(!bad&&!ok){m.ambiguousPhones++;continue;}
      if(bad)m.allErrorPhones++;else m.allAcceptablePhones++;
      if(!ops){if(bad)m.abstainedErrorPhones++;else m.abstainedAcceptablePhones++;continue;}
      const flagged=ops.some(o=>['substitution','omission'].includes(o.type)&&o.referenceIndex>=label.ipaStart&&o.referenceIndex<label.ipaEnd);
      m[flagged?(bad?'tp':'fp'):(bad?'fn':'tn')]++;
    }
  }
  return{...m,precision:metric(m.tp,m.tp+m.fp),conditionalRecall:metric(m.tp,m.tp+m.fn),endToEndRecall:metric(m.tp,m.allErrorPhones),conditionalFalsePositiveRate:metric(m.fp,m.fp+m.tn)};
}
const margins=[],ratings=[],canonicalErrors=[],utteranceRatings=[];
for(const row of human){
  canonicalErrors.push(editAlignment(row.variants[0],row.recognition.phones??[]).distance/row.variants[0].length);utteranceRatings.push(row.humanAccuracy);
  if(row.alignment?.phones)for(const l of row.labels){const spans=row.alignment.phones.slice(l.ipaStart,l.ipaEnd);if(spans.length!==l.ipaEnd-l.ipaStart)continue;const v=spans.reduce((a,b)=>a+b.meanLogMargin,0)/spans.length;if(Number.isFinite(v)){margins.push(v);ratings.push(l.accuracy);}}
}
const ARPA={AA:'ɑː',AH:'ʌ',AO:'ɔː',OW:'oʊ',EH:'e',IH:'ɪ',IY:'iː',DH:'ð',TH:'θ',ZH:'ʒ',S:'s',Z:'z',D:'d',N:'n',L:'l',R:'r',T:'t'};
const diagnosis={total:0,exactSinglePhoneSubstitutions:0,omissions:0,excludedApproximateUnknownOrMultiple:0,correctRawSubstitutions:0,correctRawOmissions:0,correctSurfacedSubstitutions:0,correctSurfacedOmissions:0,cases:[]};
for(const row of human){const raw=editAlignment(row.variants[0],row.recognition.phones??[]).operations;for(const l of row.labels)for(const label of l.diagnosis){
  diagnosis.total++;
  const phone=label['pronounced-phone'];
  const type=phone==='<DEL>'?'omission':ARPA[phone]&&l.ipaEnd-l.ipaStart===1?'substitution':null;
  if(!type){diagnosis.excludedApproximateUnknownOrMultiple++;continue;}
  diagnosis[type==='omission'?'omissions':'exactSinglePhoneSubstitutions']++;
  const correct=ops=>type==='omission'?Array.from({length:l.ipaEnd-l.ipaStart},(_,i)=>l.ipaStart+i).every(i=>ops?.some(o=>o.type==='omission'&&o.referenceIndex===i)):!!ops?.some(o=>o.type==='substitution'&&o.referenceIndex===l.ipaStart&&o.observed===ARPA[phone]);
  const rawCorrect=correct(raw),surfacedCorrect=correct(row.comparison.operations);
  if(rawCorrect)diagnosis[type==='omission'?'correctRawOmissions':'correctRawSubstitutions']++;
  if(surfacedCorrect)diagnosis[type==='omission'?'correctSurfacedOmissions':'correctSurfacedSubstitutions']++;
  diagnosis.cases.push({id:row.id,label,rawCorrect,surfacedCorrect,status:row.recognition.status});
}}
const summary={
  scope:'One pinned INT8 model, no tuning. Human sample is 64 fixed test utterances/64 speakers. Synthetic intent labels do not establish real-world assessment accuracy.',
  native:{initialization:run.initialization,peakSampledRssBytes:run.peakSampledRssBytes,processMaxRssKiB:run.processMaxRssKiB,wordLatencyMs:distribution(clean.filter(r=>!r.wordId.startsWith('phrase')).map(r=>r.inferenceMs)),phraseLatencyMs:distribution(clean.filter(r=>r.wordId.startsWith('phrase')).map(r=>r.inferenceMs)),humanLatencyMs:distribution(human.map(r=>r.inferenceMs)),humanSeconds:distribution(human.map(r=>r.seconds))},
  synthetic,
  human:{clips:human.length,speakers:new Set(human.map(r=>r.speaker)).size,age:distribution(human.map(r=>r.speakerInfo.age)),childrenUnder18:human.filter(r=>r.speakerInfo.age<18).length,statuses:counts(human,r=>r.recognition.status),phonemeErrorRate:null,phonemeErrorRateReason:'Canonical phones with ordinal goodness ratings are not a complete transcription of produced phones. Limited severe-error diagnoses do not repair this for all phones.',metrics:[humanMetrics('provisional-only'),humanMetrics('include-uncertain'),humanMetrics('raw-diagnostic')],ctcMarginVsHumanPhoneAccuracy:agreement(margins,ratings),canonicalDistanceVsHumanUtteranceAccuracy:agreement(canonicalErrors,utteranceRatings),diagnosis,insertionDetection:null,insertionReason:'No exhaustive human insertion annotation; no human insertion precision/recall claimed.'},
  controls:rows.filter(r=>r.kind&&r.kind!=='clean-synthetic').map(r=>({id:r.id,kind:r.kind,status:r.recognition?.status??r.status,reason:r.recognition?.reason??r.reason,phones:r.recognition?.phones,comparison:r.comparison?.distance})),
  representativeFailures:clean.filter(r=>r.rate===0&&r.voice==='Microsoft David Desktop'&&r.comparison.distance!==0).map(r=>({id:r.id,expected:r.variants,raw:r.recognition.rawPhones,status:r.recognition.status})),
  humanUnmappedLabels:counts(human.flatMap(r=>r.recognition.unsupported??[]),p=>p)
};
jsonNew(resolve(directory,'summary.json'),summary);
console.log(JSON.stringify({native:summary.native,synthetic:{per:synthetic.intendedPhoneErrorRate,exact:synthetic.exactSequences,statuses:synthetic.statuses,contrasts:synthetic.contrasts},human:summary.human},null,2));
