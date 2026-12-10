// Copy only existing local fixtures needed by the original unit tests. No network or inference.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),source=path.resolve(process.argv[2]||path.join(root,'../eng-v3-03c-02'));
if(source===root)throw Error('Source must be the preserved original worktree.');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex'),receipt=[];
function copy(rel,expected){
 if(!rel.startsWith('.local/phonetic-contrast/')||path.isAbsolute(rel)||rel.split(/[\\/]/).includes('..'))throw Error('Only declared relative test artifacts may be copied.');
 const from=path.join(source,rel),to=path.join(root,rel),bytes=fs.readFileSync(from),sha256=hash(bytes);
 if(expected&&sha256!==expected)throw Error(`Source integrity mismatch: ${rel}`);
 if(fs.existsSync(to)){if(hash(fs.readFileSync(to))!==sha256)throw Error(`Destination differs: ${rel}`);}else{fs.mkdirSync(path.dirname(to),{recursive:true});fs.writeFileSync(to,bytes,{flag:'wx'});}
 receipt.push({path:rel,bytes:bytes.length,sha256});
}
const lock=JSON.parse(fs.readFileSync(path.join(root,'scripts/phonetic-contrast/model-lock.json'),'utf8'));
for(const [arm,name]of [['A','vocab.json'],['B','tokens.txt']])copy(`.local/phonetic-contrast/models/${lock[arm].id}/${name}`,lock[arm].files.find(f=>f.name===name).sha256);
const inputs='.local/phonetic-contrast/fbank-reference/inputs.txt';copy(inputs);
for(const rel of fs.readFileSync(path.join(source,inputs),'utf8').trim().split(/\r?\n/)){
 copy(rel);copy(`.local/phonetic-contrast/fbank-reference/${path.basename(rel).replace(/\.wav$/i,'')}.fbank.f32`);
}
const dest=path.join(root,'.local/research-closure/test-inputs.json');fs.mkdirSync(path.dirname(dest),{recursive:true});
if(!fs.existsSync(dest))fs.writeFileSync(dest,JSON.stringify({source:path.relative(root,source).replaceAll('\\','/'),scope:'Local-only copies, no model weights or source snapshots',files:receipt},null,2)+'\n',{flag:'wx'});
console.log(`${receipt.length} existing local test files verified; no download or acoustic inference.`);
