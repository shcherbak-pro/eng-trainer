import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { evidence, jsonNew, sha256 } from './paths.mjs';
import { parseWav } from './core.mjs';
const dir = resolve(evidence, 'corpus/synthetic');
const clips = JSON.parse(readFileSync(resolve(dir,'sapi-manifest.json'),'utf8').replace(/^\uFEFF/,''));
for (const clip of clips) {
  const bytes = readFileSync(resolve(dir,clip.file));
  clip.sha256 = sha256(bytes); clip.bytes = bytes.length; clip.seconds = parseWav(bytes).length / 16000;
  clip.kind = 'clean-synthetic';
}
export function wav(samples, sampleRate = 16000) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write('RIFF',0); b.writeUInt32LE(b.length-8,4); b.write('WAVEfmt ',8); b.writeUInt32LE(16,16);
  b.writeUInt16LE(1,20); b.writeUInt16LE(1,22); b.writeUInt32LE(sampleRate,24); b.writeUInt32LE(sampleRate*2,28); b.writeUInt16LE(2,32); b.writeUInt16LE(16,34); b.write('data',36); b.writeUInt32LE(samples.length*2,40);
  samples.forEach((x,i)=>b.writeInt16LE(Math.round(Math.max(-1,Math.min(32767/32768,x))*32768),44+i*2));
  return b;
}
function add(id, samples, fields, sampleRate = 16000) {
  const bytes = wav(samples,sampleRate), file = id + '.wav';
  writeFileSync(resolve(dir,file),bytes,{flag:'wx'});
  clips.push({id,file,bytes:bytes.length,sha256:sha256(bytes),seconds:samples.length/sampleRate,source:'deterministic local signal transform',split:'engineering-evaluation',...fields});
}
let seed = 123456789;
const noise = () => {seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return ((seed>>>0)/4294967296)*2-1;};
const source = clips.find(c=>c.id === 'ship-v0-r0');
const ship = parseWav(readFileSync(resolve(dir,source.file)));
for (const [id,gain] of [['minus20db',.1],['minus40db',.01],['minus60db',.001],['clipped',30]]) add(`ship-${id}`,Float32Array.from(ship,x=>Math.max(-1,Math.min(.99999,x*gain))),{wordId:'ship',variants:source.variants,kind:'level',parentSha256:source.sha256,gain});
for (const amplitude of [.01,.1]) add(`ship-noise-${amplitude}`,Float32Array.from(ship,x=>Math.max(-1,Math.min(.99999,x+noise()*amplitude))),{wordId:'ship',variants:source.variants,kind:'noisy-speech',parentSha256:source.sha256,uniformNoiseAmplitude:amplitude,seed:123456789});
add('silence',new Float32Array(32000),{kind:'negative',expect:'abstain'});
add('white-noise',Float32Array.from({length:32000},()=>noise()*.1),{kind:'negative',expect:'abstain',seed:123456789});
add('hum-50hz',Float32Array.from({length:32000},(_,i)=>Math.sin(i*2*Math.PI*50/16000)*.1),{kind:'negative',expect:'abstain'});
add('dc-offset',new Float32Array(32000).fill(.2),{kind:'negative',expect:'abstain'});
add('too-short',new Float32Array(1280),{kind:'unsupported',expect:'unsupported'});
add('wrong-rate',ship,{kind:'unsupported',expect:'unsupported'},8000);
jsonNew(resolve(dir,'manifest.json'),{description:'Local SAPI clips plus deterministic transforms. Windows voices are proprietary installed software; these local fixtures are not redistributed. Intent labels are engineering fixtures, not certified articulation.',clips});
console.log(`${clips.length} synthetic/signal clips prepared; SHA-256 recorded.`);
