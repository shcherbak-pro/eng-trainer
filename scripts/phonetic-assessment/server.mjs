import { createServer } from 'node:http';
import { createReadStream, readFileSync, statSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root, modelDir, evidence, lock, sha256 } from './paths.mjs';
export async function startServer(port=4176) {
  for(const f of lock.files) {const b=readFileSync(resolve(modelDir,f.name));if(b.length!==f.bytes||sha256(b)!==f.sha256)throw new Error(`Integrity failure: ${f.name}`);}
  const folder=resolve(root,'scripts/phonetic-assessment'), routes=new Map();
  routes.set('/',resolve(folder,'browser/index.html'));routes.set('/core.mjs',resolve(folder,'core.mjs'));
  for(const name of ['worker.mjs','client.mjs','style.css'])routes.set(`/browser/${name}`,resolve(folder,'browser',name));
  routes.set('/model-lock.json',resolve(folder,'model-lock.json'));
  for(const f of lock.files)routes.set('/'+f.name,resolve(modelDir,f.name));
  for(const file of readdirSync(resolve(root,'node_modules/onnxruntime-web/dist'))) if(/\.(mjs|wasm)$/.test(file)) routes.set('/runtime/'+file,resolve(root,'node_modules/onnxruntime-web/dist',file));
  const fixtures=JSON.parse(readFileSync(resolve(evidence,'corpus/synthetic/manifest.json'))).clips;
  for(const clip of fixtures)routes.set('/fixtures/'+clip.file,resolve(evidence,'corpus/synthetic',clip.file));
  const requests=[];
  const server=createServer((req,res)=>{
    const path=new URL(req.url,'http://127.0.0.1').pathname,file=routes.get(path);
    requests.push({method:req.method,path,time:Date.now()});
    const allowedHost = req.headers.host === `127.0.0.1:${server.address().port}`;
    if(!allowedHost || !['GET','HEAD'].includes(req.method) || !file){res.writeHead(404);res.end();return;}
    const type=file.endsWith('.wasm')?'application/wasm':file.endsWith('.mjs')?'text/javascript':file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':file.endsWith('.json')?'application/json':'application/octet-stream';
    res.writeHead(200,{'Content-Type':type,'Content-Length':statSync(file).size,'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",'Permissions-Policy':'microphone=(), camera=()','Cache-Control':path==='/model.onnx'||path.startsWith('/runtime/')?'private,max-age=3600':'no-store'});
    if(req.method==='HEAD')res.end();else createReadStream(file).pipe(res);
  });
  await new Promise((done,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',done);});
  return {server,requests,url:`http://127.0.0.1:${server.address().port}`,close:()=>new Promise(done=>server.close(done))};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){const s=await startServer();console.log(`Local research only: ${s.url}`);}
