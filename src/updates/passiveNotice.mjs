// Passive app-owned display notice proposal ONLY. Unwired and disabled by default.
// Never executes scripts, changes CSS/API/worker/auth/data settings or reads subtitles.
export const SUBVERSION_PASSIVE_PIN='';
export const SUBVERSION_PASSIVE_KEY='subversion-sur-2026-1';
const LEGACY='MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEA0fCB3qZud+CflzAu+VH17+TOp1UrrFOyNGmkoZ/ItM9VtG+VlQ0r2mcIgtsjUJslwfSAM+UXjkCVZmDCjR/wA==';
const METABOLIC='MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEXV8TJ1SgOPkgouYQIo69wVa5W88suuSOtl/JAbCqVMMJ3yrAzGnSF+K/ZuZAk4fWzHRdHD63zQ/jhatnwZpb+Q==';
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
function check(x,label){if(!x)throw Error(label);}
export function canonical(x){
 if(x===null||typeof x==='boolean')return JSON.stringify(x);
 if(typeof x==='number'){check(Number.isSafeInteger(x),'integer');return String(x)}
 if(typeof x==='string'){check(x.isWellFormed?.()!==false,'invalid unicode');return JSON.stringify(x)}
 if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';
 check(x&&typeof x==='object','invalid field');return '{'+Object.keys(x).sort().map(k=>canonical(k)+':'+canonical(x[k])).join(',')+'}';
}
function base64(s){
 check(typeof s==='string'&&s.length<=4096&&/^[A-Za-z0-9+/]+={0,2}$/.test(s),'base64');
 const b=Uint8Array.from(atob(s),c=>c.charCodeAt(0));check(btoa(String.fromCharCode(...b))===s,'noncanonical base64');return b;
}
function derToRaw(b){
 check(b.length>=8&&b.length<=72&&b[0]===0x30&&b[1]===b.length-2,'DER');
 let offset=2;const raw=new Uint8Array(64);
 for(let i=0;i<2;i++){
  check(b[offset++]===2,'DER integer');const n=b[offset++];check(n>0&&n<=33&&offset+n<=b.length&&!(b[offset]&128),'DER length');
  let v=b.subarray(offset,offset+n);offset+=n;
  if(v.length>1&&v[0]===0){check((v[1]&128)!==0,'DER leading zero');v=v.subarray(1)}
  check(v.length<=32&&v.some(x=>x!==0),'DER range');raw.set(v,i*32+32-v.length);
 }
 check(offset===b.length,'DER trailer');return raw;
}
function plain(s,max,newlines){
 check(typeof s==='string'&&s.length>0&&s.length<=max,'plain size');
 check(!/[<>]/.test(s)&&!/(?:https?:\/\/|javascript:|data:|file:|content:)/i.test(s),'plain text only');
 check(!(newlines?/[^\P{Cc}\n]/u:/\p{Cc}/u).test(s),'control chars');
}
export async function verifyPassiveNotice(raw,pin=SUBVERSION_PASSIVE_PIN,floor=0,webcrypto=globalThis.crypto){
 check(pin&&pin!==LEGACY&&pin!==METABOLIC,'passive content disabled or cross-app pin');
 check(raw instanceof Uint8Array&&raw.length>0&&raw.length<=16384,'input size');
 const source=decoder.decode(raw),m=JSON.parse(source);
 check(canonical(m)===source,'canonical JSON required');
 check(Object.keys(m).sort().join('|')==='appId|body|buildNumber|keyId|kind|schemaVersion|signature|title','notice fields');
 check(m.schemaVersion===1&&m.appId==='subversion'&&m.keyId===SUBVERSION_PASSIVE_KEY&&m.kind==='plain-help'&&Number.isSafeInteger(m.buildNumber)&&m.buildNumber>floor,'scope/monotonic gate');
 plain(m.title,80,false);plain(m.body,4096,true);
 const {signature,...payload}=m;
 const rawsig=derToRaw(base64(signature));
 const key=await webcrypto.subtle.importKey('spki',base64(pin),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
 check(await webcrypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,rawsig,encoder.encode(canonical(payload))),'untrusted signature');
 return Object.freeze({title:m.title,body:m.body,buildNumber:m.buildNumber});
}
