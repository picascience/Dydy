// Pilote Edge sans fenêtre : node outils/photo.mjs page.html script.js
// Le script reçoit { js, photo, attendre, taille } et s'exécute dans Node.
import {spawn} from 'node:child_process';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {pathToFileURL} from 'node:url';
const [,,page,scr]=process.argv,prof=fs.mkdtempSync(path.join(os.tmpdir(),'arc-')),port=9300+Math.floor(Math.random()*500);
const p=spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless=new','--remote-debugging-port='+port,'--user-data-dir='+prof,'--no-first-run','--mute-audio','--use-angle=d3d11','--ignore-gpu-blocklist','--allow-file-access-from-files','--window-size=1600,900','about:blank'],{stdio:'ignore'});
const attendre=ms=>new Promise(r=>setTimeout(r,ms));let ws,id=0;const att=new Map();
try{let l;for(let i=0;i<60;i++){try{l=await(await fetch(`http://127.0.0.1:${port}/json`)).json();if(l.find(t=>t.type==='page'))break}catch{}await attendre(200)}
 ws=new WebSocket(l.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
 const cdp=(method,params={})=>new Promise((ok,ko)=>{const i=++id;att.set(i,[ok,ko]);ws.send(JSON.stringify({id:i,method,params}))});
 ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id){const [ok,ko]=att.get(d.id);att.delete(d.id);d.error?ko(new Error(d.error.message)):ok(d.result)}
  else if(d.method==='Runtime.exceptionThrown'){const e=d.params.exceptionDetails;console.log('!! ERREUR',e.exception?.description||e.text)}
  else if(d.method==='Runtime.consoleAPICalled')console.log('['+d.params.type+']',d.params.args.map(a=>a.value??a.description).join(' ').slice(0,1500))};
 await cdp('Runtime.enable');await cdp('Page.enable');
 const taille=(w,h,mobile=false)=>cdp('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile});
 await taille(1600,900);await cdp('Page.navigate',{url:/^http/.test(page)?page:pathToFileURL(path.resolve(page)).href});
 const js=async e=>{const r=await cdp('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
 const photo=async f=>{const r=await cdp('Page.captureScreenshot',{format:'jpeg',quality:88});fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,Buffer.from(r.data,'base64'));console.log('photo',f)};
 await attendre(1500);
 await new (Object.getPrototypeOf(async()=>{}).constructor)('js','photo','attendre','taille','cdp','fs',fs.readFileSync(scr,'utf8'))(js,photo,attendre,taille,cdp,fs);
}catch(e){console.log('ECHEC',e.message)}finally{p.kill();await attendre(400);try{fs.rmSync(prof,{recursive:true,force:true,maxRetries:4})}catch{}process.exit()}
