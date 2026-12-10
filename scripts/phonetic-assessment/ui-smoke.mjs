import { resolve } from 'node:path';
import { local,evidence,jsonNew } from './paths.mjs';
import { startServer } from './server.mjs';
process.env.PLAYWRIGHT_BROWSERS_PATH??=resolve(local,'browsers');
const {chromium}=await import('playwright'),host=await startServer(0);
const browser=await chromium.launch({headless:true}),report={checks:[],errors:[]};
try{
  const page=await browser.newPage({viewport:{width:1100,height:900}});
  page.on('pageerror',e=>report.errors.push(e.message));
  await page.goto(host.url);
  await page.getByRole('button',{name:'Load local model (355 MB)',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('result').textContent.includes('"type": "ready"'));
  await page.locator('#audio').setInputFiles(resolve(evidence,'corpus/synthetic/ship-v0-r0.wav'));
  await page.getByRole('button',{name:'Analyze recording',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('phones').textContent==='ʃ ɪ p');
  report.checks.push('File chooser and Analyze produced acoustic ship phones.');
  await page.screenshot({path:resolve(evidence,`ui-chromium-${Date.now()}.png`)});
  await page.locator('#reference').fill('[["ʃ","iː","p"]]');
  await page.getByRole('button',{name:'Analyze recording',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('result').textContent.includes('"type": "substitution"'));
  report.checks.push('Same audio compared against sheep reports a possible substitution.');
  await page.getByRole('button',{name:'Release model memory',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('result').textContent==='Session released and worker terminated.');
  report.checks.push('Release button completed.');
  report.ok=report.errors.length===0;
}finally{await browser.close();await host.close();jsonNew(resolve(evidence,`ui-smoke-${Date.now()}.json`),report);}
console.log(report);if(!report.ok)process.exitCode=1;
