import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { local, evidence, jsonNew } from './paths.mjs';
import { startServer } from './server.mjs';
process.env.PLAYWRIGHT_BROWSERS_PATH ??= resolve(local,'browsers');
const {chromium,firefox}=await import('playwright');
const engineName=process.argv[2]??'chromium',provider=process.argv[3]??'wasm';
if(!['chromium','firefox'].includes(engineName)||!['wasm','webgpu'].includes(provider))throw new Error('Use chromium|firefox wasm|webgpu.');
const server=await startServer(0), report={engine:engineName,providerRequested:provider,started:new Date().toISOString(),messages:[],errors:[],externalRequests:[],cases:[]};
let browser,memoryTimer,memoryBusy=false;
try{
  browser=await({chromium,firefox}[engineName]).launch({headless:true});
  report.version=browser.version();
  const context=await browser.newContext();
  // Routing interceptors disable the browser HTTP cache. Observe requests instead;
  // the server CSP and fixed harness URLs restrict connections to this origin.
  report.cacheMethod='Fresh context for cold initialization, same context/new Worker for warm. No routing interceptor; actual transfer sizes retained.';
  context.on('request',request=>{if(new URL(request.url()).origin!==server.url)report.externalRequests.push(request.url());});
  const page=await context.newPage();
  page.on('console',msg=>{if(['error','warning'].includes(msg.type()))report.messages.push({type:msg.type(),text:msg.text()});});
  page.on('pageerror',error=>report.errors.push(error.message));
  await page.goto(server.url);await page.waitForFunction(()=>!!globalThis.research);
  if(engineName==='chromium'&&process.platform==='win32'){
    const cdp=await browser.newBrowserCDPSession();
    report.processMemory={method:'2-second samples of sum of Chromium process WorkingSet64 via CDP process IDs; shared pages can be counted more than once; sampled maximum is not exact peak.',samples:[],errors:[]};
    memoryTimer=setInterval(async()=>{
      if(memoryBusy)return;memoryBusy=true;
      try{
        const {processInfo}=await cdp.send('SystemInfo.getProcessInfo');
        const ids=processInfo.map(p=>p.id).filter(Number.isInteger);
        if(ids.length){const {stdout}=await promisify(execFile)('powershell.exe',['-NoProfile','-Command',`(Get-Process -Id ${ids.join(',')} -ErrorAction SilentlyContinue | Measure-Object -Property WorkingSet64 -Sum).Sum`],{windowsHide:true,timeout:5000});const bytes=Number(stdout.trim());if(bytes>0)report.processMemory.samples.push({time:Date.now(),bytes});}
      }catch(e){report.processMemory.errors.push(e.message);}finally{memoryBusy=false;}
    },2000);
  }
  report.capabilities=await page.evaluate(async()=>{
    const adapter=await navigator.gpu?.requestAdapter();
    return{crossOriginIsolated,hardwareConcurrency:navigator.hardwareConcurrency,webgpu:!!navigator.gpu,adapter:adapter?{info:adapter.info?{vendor:adapter.info.vendor,architecture:adapter.info.architecture,device:adapter.info.device,description:adapter.info.description}:null,features:[...adapter.features]}:null};
  });
  report.cold=await page.evaluate(provider=>research.client.initialize(provider),provider);
  const plan=JSON.parse(readFileSync(new URL('./corpus-plan.json',import.meta.url)));
  const fixtures=['ship','sheep','thin','sin','bad','bed','phrase-ship'];
  for(const word of fixtures){
    const fixture=word+'-v0-r0',variants=plan.words.find(w=>w.id===word).variants;
    const repeats=await page.evaluate(async({fixture,variants})=>{
      const samples=research.parseWav(await(await fetch('/fixtures/'+fixture+'.wav')).arrayBuffer());
      const results=[];
      for(let i=0;i<3;i++){
        const forward=await research.client.infer(samples),result=research.client.assess(forward,variants);
        results.push({iteration:i,seconds:samples.length/16000,inferenceMs:result.inferenceMs,recognition:result.recognition,comparison:result.comparison});
        new Float32Array(forward.logits).fill(0);
      }
      samples.fill(0);return results;
    },{fixture,variants});
    report.cases.push({fixture,repeats});
  }
  // Contrast the same recording against ship and sheep without any new inference.
  report.targetIndependence=await page.evaluate(async()=>{
    const samples=research.parseWav(await(await fetch('/fixtures/ship-v0-r0.wav')).arrayBuffer());
    const forward=await research.client.infer(samples);
    const a=research.client.assess(forward,[['ʃ','ɪ','p']]),b=research.client.assess(forward,[['ʃ','iː','p']]);
    samples.fill(0);new Float32Array(forward.logits).fill(0);
    return{sameRecognition:JSON.stringify(a.recognition)===JSON.stringify(b.recognition),correctReference:a.comparison,contrastingReference:b.comparison,forcedContrastingReference:b.alignment};
  });
  report.memory=await page.evaluate(()=>({jsHeap:performance.memory?{usedBytes:performance.memory.usedJSHeapSize,totalBytes:performance.memory.totalJSHeapSize,limit:performance.memory.jsHeapSizeLimit}:null,note:'JS heap snapshot only; excludes most native/WASM/GPU allocations and is not peak process memory.'}));
  const disposeStart=performance.now();await page.evaluate(()=>research.client.dispose());report.disposeMs=performance.now()-disposeStart;
  report.warm=await page.evaluate(provider=>research.client.initialize(provider),provider);
  // Cancel once inference has actually begun; no stale response may reach a replacement worker.
  report.cancellation=await page.evaluate(async()=>{
    const clip=research.parseWav(await(await fetch('/fixtures/phrase-ship-v0-r0.wav')).arrayBuffer());
    const audio=new Float32Array(16000*12);for(let i=0;i<audio.length;i++)audio[i]=clip[i%clip.length];
    const client=research.client;client.lastStarted=null;
    const result=client.infer(audio).then(()=>({resolved:true}),e=>({rejected:true,message:e.message}));
    const deadline=performance.now()+5000;
    while(client.lastStarted===null&&performance.now()<deadline)await new Promise(r=>setTimeout(r,5));
    if(client.lastStarted===null)throw new Error('Inference never began before cancellation.');
    const start=performance.now();client.cancel();const outcome=await result;
    audio.fill(0);clip.fill(0);
    return{...outcome,elapsedMs:performance.now()-start,pending:client.pending.size,workerStopped:client.worker===null};
  });
  report.reloadAfterCancel=await page.evaluate(provider=>research.client.initialize(provider),provider);
  report.afterCancel=await page.evaluate(async()=>{
    const clip=research.parseWav(await(await fetch('/fixtures/ship-v0-r0.wav')).arrayBuffer()),forward=await research.client.infer(clip),result=research.client.assess(forward,[['ʃ','ɪ','p']]);
    clip.fill(0);new Float32Array(forward.logits).fill(0);
    return{phones:result.recognition.phones,unexpectedMessages:research.client.unexpectedMessages};
  });
  await page.evaluate(()=>research.client.dispose());
  report.cancelDuringInitialize=await page.evaluate(async(provider)=>{
    const p=research.client.initialize(provider).then(()=>({resolved:true}),e=>({rejected:true,error:e.message}));
    research.client.cancel();const result=await p;return{...result,workerStopped:research.client.worker===null,pending:research.client.pending.size};
  },provider);
  report.storage=await page.evaluate(async()=>({localStorage:localStorage.length,sessionStorage:sessionStorage.length,caches:await caches.keys(),databases:typeof indexedDB.databases==='function'?await indexedDB.databases():null}));
  report.ok=report.targetIndependence.sameRecognition&&report.cancellation.rejected&&report.afterCancel.unexpectedMessages===0&&report.cancelDuringInitialize.rejected&&report.externalRequests.length===0;
}catch(error){report.ok=false;report.failure=String(error.stack??error);console.error(report.failure);}
finally{clearInterval(memoryTimer);while(memoryBusy)await new Promise(r=>setTimeout(r,25));if(report.processMemory)report.processMemory.peakSampledBytes=Math.max(0,...report.processMemory.samples.map(s=>s.bytes));report.providerOutcome=provider==='wasm'?'CPU/WASM':!report.capabilities?.adapter||report.messages.some(m=>m.text.includes('removing requested execution provider'))?'WASM fallback; GPU acceleration not demonstrated':'WebGPU requested; kernel placement not profiled';await browser?.close();report.requests=server.requests;await server.close();jsonNew(resolve(evidence,`browser-${engineName}-${provider}-${Date.now()}.json`),report);}
console.log(JSON.stringify({engine:engineName,provider,providerOutcome:report.providerOutcome,ok:report.ok,cold:report.cold?.initializationMs,warm:report.warm?.initializationMs,failure:report.failure}));
if(!report.ok)process.exitCode=1;
