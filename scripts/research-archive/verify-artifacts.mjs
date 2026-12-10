// Inspect already-built artifacts. Never builds, edits a source, assembles or deploys.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');process.chdir(root);
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),hash=b=>crypto.createHash('sha256').update(b).digest('hex'),lock=read('scripts/locks/released-site.files.json');
const stable=lock.files.map(f=>{const p=f.path.startsWith('v1/')?'v1/dist/'+f.path.slice(3):'dist/'+f.path;const b=fs.readFileSync(p);return {path:f.path,bytes:b.length,sha256:hash(b),match:b.length===f.bytes&&hash(b)===f.sha256};});
const sources=['index.html','public/favicon.svg','public/fonts/FONTLOG-EngTrainerSans.txt','public/fonts/OFL-EngTrainerSans.txt','public/fonts/OFL-Literata.txt','v1/index.html','v1/public/favicon.svg','v1/public/data/materials.json'].map(p=>{const canonical=execFileSync('git',['-c',`safe.directory=${root.replaceAll('\\','/')}`,'show',`HEAD:${p}`],{maxBuffer:16*1024*1024});return {path:p,canonical:hash(canonical)===hash(fs.readFileSync(p))};});
function walk(d){return fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);}
const output=[];for(const dir of ['dist','v1/dist','dist-v3','site-dist'])if(fs.existsSync(dir)){
 const files=walk(dir),unexpected=files.filter(p=>/phonetic-assessment|phonetic-contrast|research-archive|zipa|wav2vec2|sonari|\.lp$|\.jsonl$/.test(p));
 for(const p of files.filter(p=>/\.(js|html|css|json)$/.test(p)))if(/ENG-V3-03C|eng-trainer-phonetic|zipa-small-crctc|sonari-wav2vec2|scripts\/phonetic-(assessment|contrast)/.test(fs.readFileSync(p,'utf8')))unexpected.push(p);
 output.push({directory:dir,files:files.length,researchLeaks:[...new Set(unexpected)]});
}
const result={stable,canonicalInputs:sources,artifacts:output,pass:stable.every(x=>x.match)&&sources.every(x=>x.canonical)&&output.every(x=>x.researchLeaks.length===0)};
console.log(JSON.stringify(result,null,2));if(!result.pass)process.exitCode=1;
