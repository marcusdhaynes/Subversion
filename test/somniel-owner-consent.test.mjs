import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { createRequire } from 'node:module';
const ts = createRequire(import.meta.url)(process.env.OWNER_TYPESCRIPT || 'typescript');
const source=readFileSync(new URL('../src/somniel/SomnielLogin.tsx',import.meta.url),'utf8');
const callback='https://marcusdhaynes.github.io/Subversion/',appId='subversion-pages',relay='subversion_oauth',provider='custom:telegram';
const output=ts.transpileModule(source+'\nexport const __begin = beginOAuth; export const __wait = () => initPromise;', {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React},reportDiagnostics:true});
assert.deepEqual(output.diagnostics.filter(x=>x.category===ts.DiagnosticCategory.Error),[]);
function st(){const m=new Map();return{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k),m}}
function fixture({href=callback,session=st(),local=st(),verified=true,supported=true,ownerKind='approval-pending',native=false}={}){
 const calls=[],exports={},nav=[],loc=new URL(href);loc.assign=v=>nav.push(v);
 const win={};win.top=native?{}:win;win.dispatchEvent=()=>{};
 const account={signedIn:false,async exchangeCode(code,verifier){calls.push(['exchange',code,verifier]);if(!verified)throw Error('synthetic exchange denied');this.signedIn=true;},async restore(){calls.push(['restore']);this.signedIn=true},async getUser(){calls.push(['user']);return{id:'synthetic-owner'}}};
 const adapter={capture(v){calls.push(['capture',v]);return v.requested&&v.provider===provider;},async afterPkce(v){calls.push(['afterPkce',v,account.signedIn]);assert.equal(account.signedIn,true);return{kind:ownerKind};},async completeOwnerReturn(url){calls.push(['return',url,account.signedIn]);assert.equal(account.signedIn,true);return{kind:'connected'};},clear(){calls.push(['clear'])}};
 const require=(id)=>{
  if(id==='react')return {default:{},useEffect(){},useRef(){},useState(){}};
  if(id.includes('/panel.mjs'))return {mountSomnielLogin(){}};
  if(id.includes('/identity.mjs'))return {SomnielIdentity:class {constructor(){return account}}};
  if(id.includes('/shellagram-owner-consent-config.mjs'))return {qualifiedShellagramOwnerConsent:(id,cb)=>{calls.push(['config',id,cb]);return supported&&id===appId&&cb===callback?{callback,approvalURL:'https://shellagram.somniel.com/sso/owner-from-app/start',officialOwnerApprovalReady:true}:null;}};
  if(id.includes('/direct-owner-consent-client.mjs'))return {createDirectOwnerConsentAdapter:o=>{assert.equal(o.callback,callback);assert.equal(o.appId,appId);assert.equal(o.storage,session);calls.push(['adapter']);return adapter;}};
  throw Error('unexpected module '+id);
 };
 const context={exports,require,window:win,location:loc,sessionStorage:session,localStorage:local,
  history:{replaceState(_a,_b,url){calls.push(['history',url]);}},crypto:webcrypto,URL,URLSearchParams,Uint8Array,TextEncoder,Date,
  btoa:s=>Buffer.from(s,'binary').toString('base64'),Promise,Event:class{},setTimeout:(fn,ms)=>{const t=setTimeout(fn,ms);t.unref();return t;}};
 vm.createContext(context);vm.runInContext(output.outputText,context);
 return {exports,calls,nav,session,local};
}
function find(f,k){return f.calls.find(x=>x[0]===k)}
async function begin(f,p=provider,checked=true){await f.exports.__begin(p,checked);return JSON.parse(f.session.getItem('subversion.oauth.pending.v1'))}
async function boot(f){f.exports.initSomnielLogin();await f.exports.__wait();}
test('hosted opt-in records existing PKCE challenge, provider, exact callback and only an opted-in Telegram scope flag',async()=>{
 const f=fixture();const p=await begin(f);
 const target=new URL(f.nav[0]),params=new URLSearchParams(target.hash.slice(1));
 assert.equal(params.get('owner_consent'),'1');assert.equal(params.get(relay),'1');
 assert.equal(find(f,'config')[1],appId);assert.equal(find(f,'config')[2],callback);
 assert.equal(find(f,'capture')[1].challenge,params.get('challenge'));
 assert.equal(p.provider,provider);assert.equal(p.ownerCaptured,true);
 const regular=fixture();await begin(regular,'google',false);
 assert.equal(new URLSearchParams(new URL(regular.nav[0]).hash.slice(1)).has('owner_consent'),false);
 const unchecked=fixture();await begin(unchecked,provider,false);
 assert.equal(new URLSearchParams(new URL(unchecked.nav[0]).hash.slice(1)).has('owner_consent'),false);
 const native=fixture({href:'http://localhost/',native:true});await begin(native,provider,true);
 assert.equal(new URLSearchParams(new URL(native.nav[0]).hash.slice(1)).has('owner_consent'),false);
 const unavailable=fixture({supported:false});await begin(unavailable);
 assert.equal(new URLSearchParams(new URL(unavailable.nav[0]).hash.slice(1)).has('owner_consent'),false);
});
test('real app callback verifies nonce and exchanges its own PKCE before the optional handoff; bad or ordinary login does not authorize',async()=>{
 const original=fixture(),p=await begin(original);const returnURL=callback+'?'+relay+'='+p.nonce+'&code=synthetic';
 const returned=fixture({href:returnURL,session:original.session,local:original.local});await boot(returned);
 assert.ok(returned.calls.findIndex(x=>x[0]==='exchange')<returned.calls.findIndex(x=>x[0]==='afterPkce'));
 const a=find(returned,'afterPkce');assert.equal(a[1].verifier,p.verifier);assert.equal(a[1].provider,provider);assert.equal(a[1].verifiedSignIn,true);assert.equal(a[2],true);
 const denied=fixture(),p2=await begin(denied);
 const bad=fixture({href:callback+'?'+relay+'=wrong&code=synthetic',session:denied.session,local:denied.local});await boot(bad);
 assert.equal(find(bad,'exchange'),undefined);assert.equal(find(bad,'afterPkce'),undefined);assert.ok(find(bad,'clear'));
 const regular=fixture(),p3=await begin(regular,provider,false);
 const ordinary=fixture({href:callback+'?'+relay+'='+p3.nonce+'&code=synthetic',session:regular.session,local:regular.local});await boot(ordinary);
 assert.ok(find(ordinary,'exchange'));assert.equal(find(ordinary,'afterPkce'),undefined);assert.equal(ordinary.exports.getSomnielUser().id,'synthetic-owner');
});
test('exact owner return restores the original app identity before handing the result back to the canonical adapter',async()=>{
 const url=callback+'?shellagram_result='+'r'.repeat(43)+'&shellagram_state='+'s'.repeat(43);
 const f=fixture({href:url});await boot(f);
 assert.ok(f.calls.findIndex(x=>x[0]==='restore')<f.calls.findIndex(x=>x[0]==='return'));
 assert.equal(find(f,'return')[1],url);assert.equal(f.exports.getSomnielUser().id,'synthetic-owner');
 assert.ok(source.includes('mounted?.shellagramConsent?.takeIntent(provider, event) === true'));
 assert.ok(source.includes('shellagramConsent: ownerAdapter ? { officialOwnerApprovalReady: true'));
});
