
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
const phase=process.argv[2],evidence=process.env.SUBVERSION_EVIDENCE,port=process.env.SUBVERSION_CDP_PORT;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(fn,label,ms=50000){let end=Date.now()+ms,last;do{try{let x=await fn();if(x)return x}catch(e){last=e}await sleep(250)}while(Date.now()<end);throw Error(label+': '+(last?.message||'not observed'))}
const target=await wait(async()=>{let x=await fetch('http://127.0.0.1:'+port+'/json/list').then(r=>r.json());return x.find(t=>t.type==='page'&&/^http:\/\/tauri\.localhost\//.test(t.url))},'local exact target');
const u=new URL(target.webSocketDebuggerUrl);assert.equal(u.hostname,'127.0.0.1');assert.equal(u.port,port);
const ws=new WebSocket(u);let seq=0,pending=new Map();await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
ws.onmessage=e=>{let x=JSON.parse(e.data);let p=pending.get(x.id);if(p){pending.delete(x.id);x.error?p.reject(Error(JSON.stringify(x.error))):p.resolve(x.result)}};
const send=(method,params={})=>new Promise((resolve,reject)=>{let id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));setTimeout(()=>{if(pending.delete(id))reject(Error(method+' timeout'))},60000).unref()});
async function ev(expression){let r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
const snap=async name=>{let r=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(evidence,name+'.png'),Buffer.from(r.data,'base64'))};
async function click(sel){let ok=await ev(`(()=>{let e=document.querySelector(${JSON.stringify(sel)});if(!e||!e.getClientRects().length||e.disabled)return false;e.click();return true})()`);assert.equal(ok,true,sel)}
async function button(txt){let ok=await ev(`(()=>{let e=[...document.querySelectorAll('button')].find(e=>e.textContent.trim().toLowerCase()===${JSON.stringify(txt.toLowerCase())}&&e.getClientRects().length&&!e.disabled);if(!e)return false;e.click();return true})()`);assert.equal(ok,true,txt)}
const rows=()=>ev(`[...document.querySelectorAll('input[placeholder="Enter subtitle text..."]')].map(e=>{let r=e.closest('tr'),t=[...r.querySelectorAll('input[type=text]')];return {text:e.value,start:t[0].value,end:t[1].value}})`);
const cache=()=>ev(`(()=>{let p=JSON.parse(localStorage.getItem('subflow_last_project_v1')||'null');return p?{title:p.title,lines:p.lines.map(l=>({text:l.text,start:l.startTime,end:l.endTime})),updatedAt:p.updatedAt}:null})()`);
const fixture='1\n00:00:01,000 --> 00:00:02,500\nA blue lantern sits on the desk.\n\n2\n00:00:04,250 --> 00:00:05,800\nThe small paper boat floats.\n';
const expected=[{text:'A green lantern sits on the desk.',start:'00:00:01.200',end:'00:00:02.500'},{text:'The small paper boat floats.',start:'00:00:04.250',end:'00:00:05.800'}];
const srtExpected='1\n00:00:01,200 --> 00:00:02,500\nA green lantern sits on the desk.\n\n2\n00:00:04,250 --> 00:00:05,800\nThe small paper boat floats.\n';
const isSynthetic=a=>Array.isArray(a)&&a.length===2&&a.every(x=>/lantern sits on the desk|small paper boat floats/.test(x.text));
async function editFirst(which,text){assert.equal(await ev(`(()=>{let e=document.querySelector('input[placeholder="Enter subtitle text..."]');if(!e)return false;let x=${which==='text'?'e':"e.closest('tr').querySelectorAll('input[type=text]')[0]"};x.focus();x.select();return document.activeElement===x})()`),true);await send('Input.insertText',{text});await ev('document.activeElement.blur()');}
async function fileInput(file){await send('DOM.enable');let {root}=await send('DOM.getDocument');let {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'[role=dialog] input[type=file]'});assert.ok(nodeId);await send('DOM.setFileInputFiles',{nodeId,files:[file]});}
async function exportSrt(name){await click('button[title^="Export Subtitles"]');await wait(()=>ev("!!document.querySelector('[role=dialog] textarea[readonly]')"),'actual export modal');await button('SRT');
 let actual=await ev("document.querySelector('[role=dialog] textarea[readonly]').value");assert.equal(actual,srtExpected,'actual export preview exact text/timecodes');
 let out=path.join(evidence,name);await fs.mkdir(out,{recursive:true});await send('Page.enable');await send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:out});await button('Download .SRT');
 let file=await wait(async()=>{let a=await fs.readdir(out);return a.find(n=>n.endsWith('.srt'))},'actual native download');
 let b=await fs.readFile(path.join(out,file));assert.equal(b.toString('utf8'),srtExpected);console.log('PASS exact real downloaded SRT bytes='+b.length+' SHA256='+createHash('sha256').update(b).digest('hex'));
 await snap(name+'-export');await ev("document.querySelector('[role=dialog] button:has(svg.lucide-x)')?.click()");
}
try{
 await send('Network.enable');await send('Network.setBlockedURLs',{urls:['https://subversion.ai.studio/*','wss://subversion.ai.studio/*','https://*.googleapis.com/*','https://*.gstatic.com/*','https://*.firebaseio.com/*','https://*.supabase.co/*','https://api.github.com/*','https://www.youtube.com/*','https://*.youtube.com/*','https://*.googlevideo.com/*','https://*.gvt1.com/*']});
 await wait(()=>ev("!!document.querySelector('button[title^=\"Import Subtitles\"]')"),'actual native editor controls');
 assert.equal(await ev('location.origin'),'http://tauri.localhost');console.log('PASS actual native local origin');
 assert.equal(await ev("Array.from(document.querySelectorAll('video,audio')).every(m=>m.paused)"),true,'No media playback');
 const files=JSON.parse(await fs.readFile(path.join(evidence,'asset-manifest.json'),'utf8'));
 if(phase==='first'){
 for(let i=0;i<files.length;i+=10){let e=files.slice(i,i+10),a=await ev(`(async()=>Promise.all(${JSON.stringify(e.map(f=>f.name))}.map(async name=>{let r=await fetch('/'+name.split('/').map(encodeURIComponent).join('/'));if(!r.ok)throw Error(name+' '+r.status);let b=await r.arrayBuffer();let h=await crypto.subtle.digest('SHA-256',b);return {name,bytes:b.byteLength,sha:Array.from(new Uint8Array(h)).map(v=>v.toString(16).padStart(2,'0')).join('')}})))()`);assert.deepEqual(a,e)}
 console.log('PASS exact native embedded asset bytes '+files.length);
 // Let default remote restore fail under firewall before introducing this sole synthetic project; no media opened.
 await sleep(4500);
 let input=path.join(evidence,'fixture_offline.en.srt');await fs.writeFile(input,fixture);
 await click('button[title^="Import Subtitles"]');await wait(()=>ev("!!document.querySelector('[role=dialog] input[type=file]')"),'actual file picker');
 await fileInput(input);
 await wait(async()=>isSynthetic(await rows()),'actual SRT file parsed and displayed');
 await wait(()=>ev("!document.querySelector('[role=dialog]')"),'import dialog closed');
 await snap('native-synthetic-import');console.log('PASS original synthetic local SRT file import, two exact rows');
 await editFirst('text',expected[0].text);await editFirst('time',expected[0].start);
 await wait(async()=>JSON.stringify(await rows())===JSON.stringify(expected),'actual editable text and timecodes');
 let p=await wait(async()=>{let q=await cache();return q&&JSON.stringify(q.lines)===JSON.stringify(expected)&&q},'actual saved local project cache');
 console.log('PASS actual local edits saved in current-project cache');await snap('native-synthetic-edited');
 await click('button[title^="Project & Series Settings"]');await wait(()=>ev("!!document.querySelector('section[aria-label=Updates]')&&document.querySelector('section[aria-label=Updates]').textContent.includes('Automatic updates are unavailable for this Windows portable build.')"),'actual Windows updater guard');
 assert.equal(await ev("!!document.querySelector('section[aria-label=Updates] button')"),false);await snap('native-windows-update-disabled');await click('button[title="Close Settings"]');console.log('PASS actual Windows APK release path unavailable in settings');
 await exportSrt('first');
 await fs.writeFile(path.join(evidence,'first-state.json'),JSON.stringify({expected,title:p.title,updatedAt:p.updatedAt},null,2));
 }else{
 let observed=[];
 for(let i=0;i<20;i++){let r=await rows(),p=await cache();if(isSynthetic(r)){observed.push({phase:i,rows:r,cache:p&&isSynthetic(p.lines)?p:null});if(i===0)console.log('Initial synthetic reopen rows '+JSON.stringify(r));}await sleep(500);}
 await fs.writeFile(path.join(evidence,'reopen-observations.json'),JSON.stringify(observed,null,2));
 let r=await rows(),p=await cache();if(isSynthetic(r))await snap('native-synthetic-reopen');
 assert.ok(isSynthetic(r),'Synthetic reopened project missing');
 assert.deepEqual(r,expected,'SRT edits lost after actual reopen/stable hydration');
 assert.deepEqual(p.lines,expected,'Saved local cache differs after stable hydration');
 await exportSrt('reopen');
 console.log('PASS real process close/reopen retained original edit and timestamp after 10-second stable hydration; exact export verified again');
 }
}catch(e){let r=await rows().catch(()=>null);if(isSynthetic(r)){console.log('Synthetic-only diagnostic rows '+JSON.stringify(r));await snap('failure-'+phase).catch(()=>{});}throw e}
finally{ws.close()}
