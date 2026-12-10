// Read-only preservation of both original worktrees. Writes only this archive's .local/.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const label=process.argv[2];
if(!/^(before|after)$/.test(label||''))throw Error('Usage: node scripts/research-archive/preserve-local.mjs before|after');
const dest=path.join(root,'.local/research-closure');fs.mkdirSync(dest,{recursive:true});
for(const ext of ['json','json.gz'])if(fs.existsSync(path.join(dest,`preservation-${label}.${ext}`)))throw Error('Preservation record already exists; never overwrite it.');
function shaFile(p){const h=crypto.createHash('sha256'),fd=fs.openSync(p,'r'),buffer=Buffer.allocUnsafe(4*1024*1024);try{let n;while((n=fs.readSync(fd,buffer,0,buffer.length,null)))h.update(buffer.subarray(0,n));}finally{fs.closeSync(fd);}return h.digest('hex');}
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const rows=[],summary={label,recordedAt:new Date().toISOString(),scope:'All regular files and symlink targets inside both original worktrees, including ignored artifacts and dependencies; symlinks are not followed.',roots:[]};
for(const name of ['eng-v3-03c-01','eng-v3-03c-02']){
 const dir=path.resolve(root,'..',name),groups={};
 const git=(...a)=>execFileSync('git',['-c',`safe.directory=${dir.replaceAll('\\','/')}`,'-C',dir,...a],{encoding:'utf8'}).trim();
 const record={location:`../${name}`,head:git('rev-parse','HEAD'),status:git('status','--short'),staged:git('diff','--cached','--name-only'),files:0,bytes:0,groups};
 const group=p=>p.includes('node_modules/')||p.includes('/browsers/')||p.includes('/pyref/')||p.includes('/npm-cache/')?'dependencies-and-environments':p.includes('/models/')||p.includes('/model/')?'models-and-source-records':p.includes('/cache/')?'posterior-cache':p.includes('/scores/')?'score-rows':p.includes('/data/')||p.includes('/downloads/')||p.includes('/corpus/')?'datasets-and-fixtures':p.startsWith('docs/evidence/')?'raw-evidence-and-reviews':p.startsWith('docs/handoffs/')||p.startsWith('docs/reviews/')?'handoffs-and-reviews':'other-original-files';
 function walk(at,rel=''){
  for(const e of fs.readdirSync(at,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
   const p=path.join(at,e.name),r=rel?`${rel}/${e.name}`:e.name,st=fs.lstatSync(p);
   if(st.isDirectory()){walk(p,r);continue;}
   const symlink=st.isSymbolicLink(),target=symlink?fs.readlinkSync(p):null;
   const row={root:name,path:r,bytes:st.size,sha256:symlink?hash(target):shaFile(p),...(symlink?{symlink:target}:{})};
   const after=fs.lstatSync(p);if(after.size!==st.size||after.mtimeMs!==st.mtimeMs)throw Error(`Changed while reading: ${name}/${r}`);
   rows.push(row);record.files++;record.bytes+=st.size;const g=groups[group(r)]??={files:0,bytes:0};g.files++;g.bytes+=st.size;
   if(record.files%20000===0)console.log(`${name}: ${record.files} files inventoried`);
  }
 }
 walk(dir);summary.roots.push(record);console.log(`${name}: ${record.files} files, ${record.bytes} bytes`);
}
const bytes=Buffer.from(JSON.stringify(rows)),compressed=gzipSync(bytes);
summary.details={file:`preservation-${label}.json.gz`,files:rows.length,uncompressedSha256:hash(bytes),compressedSha256:hash(compressed)};
if(label==='after'){
 const before=JSON.parse(gunzipSync(fs.readFileSync(path.join(dest,'preservation-before.json.gz')))),now=new Map(rows.map(r=>[r.root+'/'+r.path,r]));
 summary.changedOrMissing=before.filter(r=>{const n=now.get(r.root+'/'+r.path);return !n||n.sha256!==r.sha256||n.bytes!==r.bytes;}).map(r=>r.root+'/'+r.path);
 const old=new Set(before.map(r=>r.root+'/'+r.path));summary.added=rows.filter(r=>!old.has(r.root+'/'+r.path)).map(r=>r.root+'/'+r.path);
 summary.unchanged=summary.changedOrMissing.length===0&&summary.added.length===0;
}
fs.writeFileSync(path.join(dest,`preservation-${label}.json.gz`),compressed,{flag:'wx'});
fs.writeFileSync(path.join(dest,`preservation-${label}.json`),JSON.stringify(summary,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(summary,null,2));if(summary.unchanged===false)process.exitCode=1;
