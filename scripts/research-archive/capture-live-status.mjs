// Explicit read-only network check. Downloads no models/datasets and stores only status/hashes.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');process.chdir(root);
const output='.local/research-closure/live-status.json';if(fs.existsSync(output))throw Error('Live receipt exists; preserve it rather than overwrite.');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex'),lock=JSON.parse(fs.readFileSync('scripts/locks/released-site.files.json'));
async function get(url,json=false){const r=await fetch(url,{headers:{'User-Agent':'eng-trainer-research-closure','Accept':json?'application/vnd.github+json':'*/*'},signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error(`HTTP ${r.status}: ${url}`);return json?r.json():Buffer.from(await r.arrayBuffer());}
const api='https://api.github.com/repos/shcherbak-pro/eng-trainer';
const result={checkedAt:new Date().toISOString(),repository:'shcherbak-pro/eng-trainer',scope:'33 stable HTTP bodies plus v3 entry and GitHub deployment metadata; no model or full-v3 live integrity claim',stable:[],metadataErrors:[]};
try{const branch=await get(api+'/branches/main',true);result.remoteMain=branch.commit.sha;}catch(e){result.metadataErrors.push(e.message);}
try{const d=await get(api+'/deployments?per_page=5',true);result.deployments=[];for(const x of d.slice(0,3)){const states=await get(api+`/deployments/${x.id}/statuses`,true);result.deployments.push({id:x.id,sha:x.sha,ref:x.ref,environment:x.environment,createdAt:x.created_at,latestStatus:states[0]?{state:states[0].state,createdAt:states[0].created_at,environmentUrl:states[0].environment_url,logUrl:states[0].log_url}:null});}}catch(e){result.metadataErrors.push(e.message);}
for(const f of lock.files){try{const b=await get('https://shcherbak-pro.github.io/eng-trainer/'+f.path);result.stable.push({path:f.path,bytes:b.length,sha256:hash(b),match:b.length===f.bytes&&hash(b)===f.sha256});}catch(e){result.stable.push({path:f.path,match:false,error:e.message});}}
try{const b=await get('https://shcherbak-pro.github.io/eng-trainer/v3/');result.v3Entry={bytes:b.length,sha256:hash(b),matchesLocalBuild:hash(b)===hash(fs.readFileSync('dist-v3/index.html'))};}catch(e){result.v3Entry={error:e.message};}
fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({...result,stable:{checked:result.stable.length,matching:result.stable.filter(f=>f.match).length,exceptions:result.stable.filter(f=>!f.match)}},null,2));
