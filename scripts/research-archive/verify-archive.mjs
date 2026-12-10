// Verify the archival payload without installing packages, downloading or running inference.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');process.chdir(root);
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),fail=[];
const inventory=read('docs/research/phonetic-assessment/source-inventory.json');
for(const f of inventory.files)if(!fs.existsSync(f.path)||fs.statSync(f.path).size!==f.bytes||sha(f.path)!==f.sha256)fail.push(`Changed archival source: ${f.path}`);
const one=read('docs/research/phonetic-assessment/protocols/ENG-V3-03C-01-FROZEN.json'),two=read('docs/research/phonetic-assessment/protocols/ENG-V3-03C-02-FROZEN.json');
const coreMatches=sha('scripts/phonetic-assessment/core.mjs')===one.coreSha256;
if(!coreMatches)fail.push('03C-01 frozen core differs');
for(const f of two.code)if(sha('scripts/phonetic-contrast/'+f.path)!==f.sha256)fail.push('03C-02 freeze differs: '+f.path);
const git=(...a)=>execFileSync('git',['-c',`safe.directory=${root.replaceAll('\\','/')}`,...a],{encoding:'utf8'}).trim();
const changed=git('diff','--name-only',inventory.base).split(/\r?\n/).filter(Boolean);
for(const p of changed)if(!['.gitignore','.gitattributes'].includes(p))fail.push('Unexpected existing-file modification: '+p);
const untracked=git('ls-files','--others','--exclude-standard').split(/\r?\n/).filter(Boolean);
const allowed=p=>['scripts/phonetic-assessment/','scripts/phonetic-contrast/','scripts/research-archive/','docs/research/'].some(s=>p.startsWith(s))||['docs/architecture/PHONETIC-ASSESSMENT.md','docs/architecture/PHONETIC-CONTRAST-ASSESSMENT.md'].includes(p);
for(const p of untracked){if(!allowed(p))fail.push('Unexpected untracked candidate file: '+p);if(/\.(onnx|wav|flac|mp3|f32|bin|safetensors|zip|gz|dll|exe)$/i.test(p))fail.push('Local artifact exposed: '+p);}
if(git('diff','--cached','--name-only'))fail.push('Index is not empty');
// All application, dependency, route, workflow and lock files are unchanged from the verified base.
const protectedPaths=['src','content','public','v1','package.json','package-lock.json','site.config.json','vite.config.ts','.github','scripts/locks','scripts/check-products.mjs','scripts/check-site.mjs','scripts/assemble-site.mjs','scripts/model-assets.mjs'];
const protection=git('diff',inventory.base,'--',...protectedPaths);if(protection)fail.push('Production boundary changed');
const roots=['src','public','.github'];
function walk(d){return fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);}
const importLeaks=[];for(const p of roots.flatMap(walk).concat(['package.json','vite.config.ts','site.config.json']))if(/phonetic-assessment|phonetic-contrast|research-archive|zipa-small|sonari-wav2vec2/.test(fs.readFileSync(p,'utf8')))importLeaks.push(p);
if(importLeaks.length)fail.push('Research referenced by production entry/config: '+importLeaks.join(', '));
const result={base:inventory.base,head:git('rev-parse','HEAD'),sourceFiles:inventory.files.length,frozenCore03c01:coreMatches,frozenFiles03c02:two.code.length,changedExistingFiles:changed,productionDiffEmpty:!protection,productionResearchReferences:importLeaks,failures:fail};
console.log(JSON.stringify(result,null,2));if(fail.length)process.exitCode=1;
