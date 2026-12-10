import { parseWav, analyze } from '../core.mjs';
export class ResearchClient {
  constructor() {this.next=0;this.pending=new Map();this.worker=null;this.vocab=null;this.lastStarted=null;this.unexpectedMessages=0;this.generation=0;}
  async initialize(provider='wasm',threads=1) {
    this.cancel();
    const generation=this.generation;
    this.vocab=await(await fetch('/vocab.json')).json();
    if(generation!==this.generation)throw new Error('Initialization cancelled.');
    this.worker=new Worker('/browser/worker.mjs',{type:'module'});
    this.worker.onmessage=({data})=>{
      if(data.type==='inference-started') {this.lastStarted=data.id;return;}
      const waiting=this.pending.get(data.id);
      if(!waiting){this.unexpectedMessages++;return;}
      clearTimeout(waiting.timeout);this.pending.delete(data.id);
      if(data.type==='error')waiting.reject(new Error(data.error));else waiting.resolve(data);
    };
    this.worker.onerror=e=>this.cancel(`Worker error: ${e.message}`);
    return this.request('initialize',{provider,threads});
  }
  request(type,fields={},transfer=[]) {
    if(!this.worker)return Promise.reject(new Error('Worker not ready.'));
    const id=++this.next;
    return new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>this.cancel('Worker timeout.'),120000);
      this.pending.set(id,{resolve,reject,timeout});
      this.worker.postMessage({id,type,...fields},transfer);
    });
  }
  async infer(samples) {
    const pcm=new Float32Array(samples);
    return this.request('infer',{pcm:pcm.buffer},[pcm.buffer]);
  }
  assess(forward,variants) {
    if(!forward.logits)return {recognition:{status:forward.preparation.status,reason:forward.preparation.reason},comparison:{status:'abstained'},quality:forward.preparation.quality};
    return {inferenceMs:forward.inferenceMs,quality:forward.preparation.quality,...analyze(new Float32Array(forward.logits),forward.dims,this.vocab,variants)};
  }
  cancel(reason='Cancelled; worker terminated.') {
    this.generation++;
    this.worker?.terminate();this.worker=null;
    for(const p of this.pending.values()){clearTimeout(p.timeout);p.reject(new Error(reason));}
    this.pending.clear();
  }
  async dispose(){if(this.worker){try{await this.request('dispose');}finally{this.cancel('Released.');}}}
}
const client=new ResearchClient();
globalThis.research={client,parseWav}; // Exposed only in this separate localhost research harness.
const $=id=>document.getElementById(id);
const show=value=>{$('result').textContent=typeof value==='string'?value:JSON.stringify(value,null,2);};
$('load').onclick=async()=>{try{show('Loading local model…');show(await client.initialize());}catch(e){show(e.message);}};
$('run').onclick=async()=>{
  let samples,forward;
  try{
    const file=$('audio').files[0];if(!file)throw new Error('Choose a consented 16 kHz mono PCM16 WAV.');
    if(file.size>700000)throw new Error('Maximum WAV size is 700 KB (20 seconds of PCM16 plus headers).');
    samples=parseWav(await file.arrayBuffer());
    const variants=JSON.parse($('reference').value);
    forward=await client.infer(samples);
    const result=client.assess(forward,variants);
    $('phones').textContent=result.recognition.phones?.join(' ')??result.recognition.reason;
    show(result);
  }catch(e){show(e.message);}finally{samples?.fill(0);if(forward?.logits)new Float32Array(forward.logits).fill(0);}
};
$('cancel').onclick=()=>{client.cancel();show('Cancelled. Load the model again to continue.');};
$('release').onclick=async()=>{await client.dispose();show('Session released and worker terminated.');};
addEventListener('pagehide',()=>client.cancel('Page closed.'));
