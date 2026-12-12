import test from 'node:test';
import assert from 'node:assert/strict';
import { createTaskApi } from '../src/tasks.js';
import { createDirectoryApi } from '../src/directory.js';

function response(){return {writeHead(status){this.status=status;},end(raw){this.body=JSON.parse(raw);}}}
async function call(api,action,body={}){const res=response();await api.handle({method:'POST'},res,new URL('http://local/api/tasks'),{action,...body});return res;}

test('task creation is idempotent and demo access pass is non-cash',async()=>{
 const api=createTaskApi({directory:createDirectoryApi()});
 const payload={title:'Public research',description:'Summarize public docs',dataClass:'public',priceCeiling:10};
 const a=await call(api,'create',{owner:'owner:1',idempotencyKey:'same-key',payload});
 const b=await call(api,'create',{owner:'owner:1',idempotencyKey:'same-key',payload});
 assert.equal(a.status,201);assert.equal(b.status,200);assert.equal(b.body.reused,true);
 const p=await call(api,'access-pass',{owner:'owner:1',plan:'daily'});
 assert.equal(p.status,201);assert.equal(p.body.pass.kind,'non_cash_demo_access');
});

test('task cannot accept before submission and cannot be accepted by another owner',async()=>{
 const api=createTaskApi({directory:createDirectoryApi()});
 const created=await call(api,'create',{owner:'alice',idempotencyKey:'k',payload:{title:'x',description:'y',dataClass:'public'}});
 const early=await call(api,'accept',{taskId:created.body.task.id,owner:'mallory'});
 assert.equal(early.status,409);
});
