import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createEngine } from './native.mjs';
import { evidence, jsonNew, sha256 } from './paths.mjs';
import { parseWav, editAlignment, POLICY } from './core.mjs';
const plan = JSON.parse(readFileSync(new URL('./corpus-plan.json',import.meta.url)));
const output = resolve(evidence,process.argv[2] ?? `evaluation-${Date.now()}`);
mkdirSync(output,{recursive:false});
jsonNew(resolve(output,'frozen-policy.json'),{plan,policy:POLICY,coreSha256:sha256(readFileSync(new URL('./core.mjs',import.meta.url))),evaluationStarted:new Date().toISOString(),note:'No thresholds, mappings, or sample selection tuned using these evaluation outputs.'});
const engine = await createEngine();
let peakRssBytes = process.memoryUsage().rss;
const sampler = setInterval(()=>peakRssBytes=Math.max(peakRssBytes,process.memoryUsage().rss),20);
const rows = [];
const ARPA = {AA:'ɑː',AE:'æ',AH:'ʌ',AO:'ɔː',AW:'aʊ',AY:'aɪ',B:'b',CH:'tʃ',D:'d',DH:'ð',EH:'e',ER:'ɜː r',EY:'eɪ',F:'f',G:'g',HH:'h',IH:'ɪ',IY:'iː',JH:'dʒ',K:'k',L:'l',M:'m',N:'n',NG:'ŋ',OW:'oʊ',OY:'ɔɪ',P:'p',R:'r',S:'s',SH:'ʃ',T:'t',TH:'θ',UH:'ʊ',UW:'uː',V:'v',W:'w',Y:'j',Z:'z',ZH:'ʒ'};
function humanReference(clip) {
  const phones=[], labels=[];
  for(const [wi,word] of clip.words.entries()) for(const [pi,phone] of word.phones.entries()) {
    const symbol = phone === 'AH0' ? 'ə' : phone === 'ER0' ? 'ə r' : ARPA[phone.replace(/[0-2]$/,'')];
    if(!symbol) throw new Error(`Unmapped reference ARPAbet ${phone}`);
    const begin=phones.length; phones.push(...symbol.split(' '));
    labels.push({wordIndex:wi,phoneIndex:pi,arpa:phone,ipaStart:begin,ipaEnd:phones.length,accuracy:word['phones-accuracy'][pi],diagnosis:word.mispronunciations?.filter(m=>m.index===pi)??[]});
  }
  return {phones,labels};
}
try {
  for (const group of ['synthetic','human']) {
    const dir=resolve(evidence,'corpus',group), manifest=JSON.parse(readFileSync(resolve(dir,'manifest.json')));
    for(const clip of manifest.clips) {
      const bytes=readFileSync(resolve(dir,clip.file));
      if(sha256(bytes)!==clip.sha256) throw new Error(`Fixture integrity failure: ${clip.id}`);
      let samples;
      try { samples=parseWav(bytes); } catch(error) {
        rows.push({group,id:clip.id,kind:clip.kind,status:'unsupported',reason:error.message}); continue;
      }
      const ref=group==='human'?humanReference(clip):null;
      const forward=await engine.infer(samples);
      const variants=ref?[ref.phones]:clip.variants;
      const result=engine.assess(forward,variants);
      const row={group,id:clip.id,kind:clip.kind,wordId:clip.wordId,voice:clip.voice,rate:clip.rate,seconds:samples.length/16000,sha256:clip.sha256,variants,labels:ref?.labels,speaker:clip.speaker,speakerInfo:clip.speakerInfo,humanAccuracy:clip.accuracy,...result};
      if(group==='synthetic') {
        row.contrasts=plan.contrasts.filter(c=>c.actual===clip.wordId).map(c=> {
          const target=plan.words.find(w=>w.id===c.target);
          return {...c,expected:editAlignment(target.variants[0],clip.variants[0]),...engine.assess(forward,target.variants)};
        });
      }
      // Only these reproducible public/synthetic evaluation diagnostics are saved.
      jsonNew(resolve(output,`${group}-${clip.id}.json`),row);
      if(group==='synthetic' && ['ship-v0-r0','phrase-ship-v0-r0'].includes(clip.id) && forward.logits) {
        writeFileSync(resolve(output,`${clip.id}.logits.f32`),Buffer.from(forward.logits.buffer),{flag:'wx'});
        jsonNew(resolve(output,`${clip.id}.dims.json`),forward.dims);
      }
      rows.push(row); samples.fill(0); forward.logits?.fill(0);
      if(rows.length%25===0) console.log(`${rows.length} evaluated`);
    }
  }
} finally { clearInterval(sampler); await engine.dispose(); }
jsonNew(resolve(output,'results.json'),{initialization:engine.initialization,peakSampledRssBytes:peakRssBytes,processMaxRssKiB:process.resourceUsage().maxRSS,rows});
console.log(`Saved ${rows.length} results to ${output}`);
