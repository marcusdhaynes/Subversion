import test from 'node:test';
import assert from 'node:assert/strict';
import {keepLocalProjectAtStartup,readPersistedStartupProject,sameStartupTrack} from '../src/utils/startupRestore.ts';
const project=(updatedAt, title='fixture_offline.en',language='en',trackType='Normal',text='A green lantern sits on the desk.')=>({id:'synthetic',title,language,trackType,updatedAt,lines:[{id:'1',lineNumber:1,text,startTime:'00:00:01.200',endTime:'00:00:02.500'}]});
const db=(lastSavedAt,title='Fixture Offline',language='en',trackType='Normal')=>({lastSavedAt,title,language,trackType});
test('edited local cache wins over older imported SRT database and same-track session',()=>{
 let local=project(200);
 assert.equal(sameStartupTrack(local,db(100)),true);
 assert.equal(keepLocalProjectAtStartup(local,local,null,db(100)),true);
 assert.equal(keepLocalProjectAtStartup(local,local,project(101),db(100)),true);
});
test('equal timestamp protects local and genuinely newer exact database is eligible',()=>{
 let local=project(200);
 assert.equal(keepLocalProjectAtStartup(local,local,null,db(200)),true);
 assert.equal(keepLocalProjectAtStartup(local,local,null,db(201)),false);
 assert.equal(keepLocalProjectAtStartup(local,local,project(201),db(100)),false);
});
test('same-track identity is exact after suffix/spacing normalization, not substring, language or type collision',()=>{
 let local=project(200);
 assert.equal(sameStartupTrack(local,db(100,'Fixture Offline - English (Normal)')),true);
 assert.equal(sameStartupTrack(local,db(100,'Fixture Offline Part 2')),false);
 assert.equal(sameStartupTrack(local,db(100,'Fixture Offline','es')),false);
 assert.equal(sameStartupTrack(local,db(100,'Fixture Offline','en','CC')),false);
 assert.equal(keepLocalProjectAtStartup(local,local,project(100,'Different Project'),db(100)),false);
 assert.equal(keepLocalProjectAtStartup(local,local,null,db(900,'Fixture Offline Part 2')),true);
});
test('late startup cannot replace project changed while awaits were in flight',()=>{
 assert.equal(keepLocalProjectAtStartup(project(201,'Newly Imported'),project(200),project(900),db(900)),true);
 assert.equal(keepLocalProjectAtStartup(project(201),project(200),project(900),db(900)),true);
});
test('malformed cache discarded and newer valid duplicate selected',()=>{
 let values={'subflow_last_project_v1':'bad','subflow_project_cache':JSON.stringify(project(200))};
 const storage={getItem:k=>values[k]||null};
 assert.equal(readPersistedStartupProject(storage).updatedAt,200);
 values['subflow_last_project_v1']=JSON.stringify(project(300));assert.equal(readPersistedStartupProject(storage).updatedAt,300);
 values['subflow_last_project_v1']=JSON.stringify({...project(400),lines:[]});assert.equal(readPersistedStartupProject(storage).updatedAt,200);
 assert.equal(keepLocalProjectAtStartup(null,project(200),null,db(100)),false);
 assert.equal(readPersistedStartupProject({getItem(){throw Error('no storage')}}),null);
});
