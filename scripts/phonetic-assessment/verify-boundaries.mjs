import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { root,evidence,sha256,jsonNew } from './paths.mjs';
const git=(...args)=>execFileSync('git',args,{cwd:root,maxBuffer:16*1024*1024});
if(process.argv.includes('--prepare-lf')){
  // Only undo automatic Windows checkout line endings for files copied verbatim by Vite.
  // Refuse if any file contains a real edit. This affects this new worktree only.
  const paths=['index.html','public/favicon.svg','public/fonts/FONTLOG-EngTrainerSans.txt','public/fonts/OFL-EngTrainerSans.txt','public/fonts/OFL-Literata.txt','v1/index.html','v1/public/favicon.svg','v1/public/data/materials.json'];
  const prepared=paths.map(path=>{const before=readFileSync(resolve(root,path)),canonical=git('show',`HEAD:${path}`);if(before.toString().replaceAll('\r\n','\n')!==canonical.toString())throw new Error(`Refusing to overwrite edited file: ${path}`);return{path,before,canonical};});
  const receipts=prepared.map(({path,before,canonical})=>{writeFileSync(resolve(root,path),canonical);return{path,before:sha256(before),after:sha256(canonical),onlyCheckoutLineEndings:true};});
  jsonNew(resolve(evidence,`lf-build-preparation-${Date.now()}.json`),receipts);
  console.log('8 copied text inputs materialized with the committed LF bytes.');
}else{
  const changes=git('diff','--name-only','HEAD').toString().trim().split(/\r?\n/).filter(Boolean);
  if(changes.some(p=>p!=='.gitignore'))throw new Error(`Unexpected tracked edits: ${changes}`);
  if(git('diff','--cached','--name-only').toString().trim())throw new Error('The index must remain unstaged.');
  const lock=JSON.parse(readFileSync(resolve(root,'scripts/locks/released-site.files.json')));
  const files=lock.files.map(f=>{const path=resolve(root,f.path.startsWith('v1/')?'v1/dist/'+f.path.slice(3):'dist/'+f.path);const bytes=readFileSync(path);return{path:f.path,bytes:bytes.length,sha256:sha256(bytes),match:bytes.length===f.bytes&&sha256(bytes)===f.sha256};});
  const old=JSON.parse(readFileSync(resolve(evidence,'existing-release-evidence.json'))),main=resolve(root,'../..');
  const oldEvidence=old.map(f=>({path:f.path,match:existsSync(resolve(main,f.path))&&sha256(readFileSync(resolve(main,f.path)))===f.sha256}));
  const untracked=git('ls-files','--others','--exclude-standard').toString().trim().split(/\r?\n/).filter(Boolean);
  const forbidden=untracked.filter(p=>/\.(onnx|wav|flac|mp3|safetensors|bin|f32)$/i.test(p)||p.startsWith('docs/evidence/eng-v3-03c-01/'));
  const report={head:git('rev-parse','HEAD').toString().trim(),branch:git('branch','--show-current').toString().trim(),trackedChanges:changes,staged:[],stableFiles:files,oldReleaseEvidence:oldEvidence,untrackedReviewFiles:untracked,forbiddenUnignoredArtifacts:forbidden,unchangedApplicationAndContracts:changes.every(p=>p==='.gitignore')};
  jsonNew(resolve(evidence,`boundaries-${Date.now()}.json`),report);
  if(files.some(f=>!f.match)||oldEvidence.some(f=>!f.match)||forbidden.length)throw new Error('Preservation check failed; inspect evidence.');
  console.log(`${files.length}/${files.length} stable build files exact; ${oldEvidence.length} existing release evidence files intact; no staged changes or unignored audio/weights.`);
}
