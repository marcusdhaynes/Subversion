import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';
import {canonical,verifyPassiveNotice,SUBVERSION_PASSIVE_KEY} from '../src/updates/passiveNotice.mjs';
const fixture=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'}),other=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const pin=fixture.publicKey.export({format:'der',type:'spki'}).toString('base64'),wrong=other.publicKey.export({format:'der',type:'spki'}).toString('base64');
const enc=new TextEncoder();
const m={schemaVersion:1,appId:'subversion',keyId:SUBVERSION_PASSIVE_KEY,kind:'plain-help',buildNumber:1021,title:'Subtitle help',body:'Import local subtitles.\nNo account required for local editing.'};
function signed(v,key=fixture.privateKey){return enc.encode(canonical({...v,signature:crypto.sign('sha256',Buffer.from(canonical(v)),{key,dsaEncoding:'der'}).toString('base64')}))}
test('disabled production, app-scoped signature, inert plain text, monotonic and tamper gates',async()=>{
 const raw=signed(m);await assert.rejects(()=>verifyPassiveNotice(raw),/disabled/);
 assert.deepEqual(await verifyPassiveNotice(raw,pin,1020),{title:m.title,body:m.body,buildNumber:1021});
 await assert.rejects(()=>verifyPassiveNotice(raw,wrong,0),/untrusted/);
 for(const p of [
 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEA0fCB3qZud+CflzAu+VH17+TOp1UrrFOyNGmkoZ/ItM9VtG+VlQ0r2mcIgtsjUJslwfSAM+UXjkCVZmDCjR/wA==',
 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEXV8TJ1SgOPkgouYQIo69wVa5W88suuSOtl/JAbCqVMMJ3yrAzGnSF+K/ZuZAk4fWzHRdHD63zQ/jhatnwZpb+Q=='
 ])await assert.rejects(()=>verifyPassiveNotice(raw,p,0),/cross-app/);
 await assert.rejects(()=>verifyPassiveNotice(raw,pin,1021),/monotonic/);
 await assert.rejects(()=>verifyPassiveNotice(signed({...m,appId:'axiom'}),pin,0),/scope/);
 await assert.rejects(()=>verifyPassiveNotice(signed({...m,body:'<script>bad</script>'}),pin,0),/plain text/);
 await assert.rejects(()=>verifyPassiveNotice(signed({...m,body:'https://example.invalid'}),pin,0),/plain text/);
 await assert.rejects(()=>verifyPassiveNotice(signed({...m,body:'bad\u0000'}),pin,0),/control/);
 await assert.rejects(()=>verifyPassiveNotice(signed({...m,apiUrl:'https://example.invalid'}),pin,0),/fields/);
 const tampered=JSON.parse(new TextDecoder().decode(raw));tampered.title='Changed';await assert.rejects(()=>verifyPassiveNotice(enc.encode(canonical(tampered)),pin,0),/untrusted/);
 await assert.rejects(()=>verifyPassiveNotice(enc.encode(' '+new TextDecoder().decode(raw)),pin,0),/canonical/);
 await assert.rejects(()=>verifyPassiveNotice(new Uint8Array(16385),pin,0),/input size/);
 console.log('PASS disabled Subversion app-scoped passive plain-help only, exact signature/monotonic, wrong app/pin/tamper and active-content rejection');
});
