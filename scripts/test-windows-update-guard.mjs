// Synthetic platform boundaries only: never reaches GitHub or opens real links.
import test from 'node:test';
import assert from 'node:assert/strict';
import {isNativeApp,isWindowsNativeApp,supportsLegacyReleaseUpdater,fetchLatestRelease,checkForUpdate,applyUpdate} from '../src/updates/updateCheck.ts';
const original={window:Object.getOwnPropertyDescriptor(globalThis,'window'),navigator:Object.getOwnPropertyDescriptor(globalThis,'navigator'),fetch:globalThis.fetch};
const release={version:'9.0.0',tag:'v9.0.0',notes:'Synthetic',htmlUrl:'https://fixture.invalid/held',assetUrl:'https://fixture.invalid/held.apk'};
let fetches=0,opens=[];
function mode(native,ua,platform){Object.defineProperty(globalThis,'window',{configurable:true,writable:true,value:{...(native?{__TAURI_INTERNALS__:{}}:{}),open:(...args)=>opens.push(args)}});Object.defineProperty(globalThis,'navigator',{configurable:true,value:{userAgent:ua,platform}});fetches=0;opens=[];}
globalThis.fetch=async url=>{fetches++;assert.equal(url,'https://api.github.com/repos/marcusdhaynes/Subversion/releases/latest');return new Response(JSON.stringify({tag_name:'v9.0.0',body:'Synthetic',html_url:release.htmlUrl,assets:[{name:'Subversion.apk',browser_download_url:release.assetUrl}]}));};
test('Windows native guard, no network and no APK or release page execution',async()=>{
 mode(true,'Mozilla/5.0 (Windows NT 10.0; Win64; x64)','Win32');assert.equal(isNativeApp(),true);assert.equal(isWindowsNativeApp(),true);assert.equal(supportsLegacyReleaseUpdater(),false);
 assert.equal(await fetchLatestRelease(),null);assert.equal(await checkForUpdate(),null);applyUpdate(release);applyUpdate({...release,assetUrl:null});assert.equal(fetches,0);assert.deepEqual(opens,[]);
 mode(true,'Mozilla/5.0','Win32');assert.equal(isWindowsNativeApp(),true);assert.equal(await fetchLatestRelease(),null);assert.equal(fetches,0);
});
test('ordinary Windows web remains non-native; no remote calls',async()=>{mode(false,'Mozilla/5.0 (Windows NT 10.0)','Win32');assert.equal(isNativeApp(),false);assert.equal(isWindowsNativeApp(),false);assert.equal(await checkForUpdate(),null);applyUpdate(release);assert.equal(fetches,0);assert.deepEqual(opens,[]);});
test('existing Android picker semantics unchanged in synthetic native context',async()=>{mode(true,'Mozilla/5.0 (Linux; Android 14; Pixel)','Linux armv8l');assert.equal(isWindowsNativeApp(),false);assert.equal(supportsLegacyReleaseUpdater(),true);let r=await checkForUpdate();assert.equal(r.assetUrl,release.assetUrl);assert.equal(fetches,1);applyUpdate(r);assert.deepEqual(opens,[[release.assetUrl,'_blank','noopener']]);});
test('other native platforms unchanged by Windows-only scope',async()=>{for(const platform of ['MacIntel','Linux x86_64']){mode(true,'Mozilla/5.0',platform);assert.equal(isWindowsNativeApp(),false);assert.equal(supportsLegacyReleaseUpdater(),true);assert.equal((await fetchLatestRelease()).assetUrl,release.assetUrl);assert.equal(fetches,1);}});
test.after(()=>{for(const k of ['window','navigator']){if(original[k])Object.defineProperty(globalThis,k,original[k]);else delete globalThis[k];}globalThis.fetch=original.fetch;});
