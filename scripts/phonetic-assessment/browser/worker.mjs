import { prepare } from '../core.mjs';
let ort, session, busy = false;
self.onmessage = async ({data}) => {
  const {id,type} = data;
  if(busy) { postMessage({id,type:'error',error:'Worker is busy.'}); return; }
  busy=true;
  try {
    if(type==='initialize') {
      const begin=performance.now();
      ort=await import(data.provider==='webgpu'?'/runtime/ort.webgpu.min.mjs':'/runtime/ort.wasm.min.mjs');
      ort.env.wasm.wasmPaths='/runtime/'; ort.env.wasm.numThreads=data.threads??1; ort.env.wasm.proxy=false;
      const lock=await(await fetch('/model-lock.json')).json();
      const downloadStart=performance.now();
      let bytes=await(await fetch('/model.onnx')).arrayBuffer();
      const transferMs=performance.now()-downloadStart;
      const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
      if(bytes.byteLength!==lock.files[0].bytes || hash!==lock.files[0].sha256) throw new Error('Model failed integrity verification.');
      const loadStart=performance.now();
      session=await ort.InferenceSession.create(bytes,{executionProviders:data.provider==='webgpu'?['webgpu','wasm']:['wasm'],graphOptimizationLevel:'all'});
      bytes=null;
      postMessage({id,type:'ready',initializationMs:performance.now()-begin,transferMs,sessionMs:performance.now()-loadStart,inputs:session.inputNames,outputs:session.outputNames,providerRequested:data.provider,threads:ort.env.wasm.numThreads,resources:performance.getEntriesByType('resource').map(r=>({name:new URL(r.name).pathname,transferSize:r.transferSize,encodedBodySize:r.encodedBodySize,duration:r.duration}))});
    } else if(type==='infer') {
      if(!session) throw new Error('Load the local model first.');
      const samples=new Float32Array(data.pcm), preparation=prepare(samples);
      samples.fill(0);
      if(preparation.status!=='prepared') {postMessage({id,type:'result',preparation}); return;}
      const tensor=new ort.Tensor('float32',preparation.normalized,[1,preparation.normalized.length]);
      let output;
      try {
        postMessage({id,type:'inference-started'});
        const start=performance.now();
        output=await session.run({input_values:tensor});
        const logits=new Float32Array(output.logits.data);
        postMessage({id,type:'result',preparation:{status:'prepared',quality:preparation.quality},inferenceMs:performance.now()-start,logits:logits.buffer,dims:output.logits.dims},[logits.buffer]);
      } finally {
        preparation.normalized.fill(0); tensor.dispose();
        if(output) for(const t of Object.values(output)) t.dispose();
      }
    } else if(type==='dispose') {
      await session?.release();session=null;postMessage({id,type:'disposed'});
    } else throw new Error('Unsupported worker message.');
  } catch(error) { postMessage({id,type:'error',error:String(error?.stack??error)}); }
  finally { busy=false; }
};
