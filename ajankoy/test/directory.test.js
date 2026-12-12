import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { createDirectoryApi } from '../src/directory.js';
import { stableJson, registrationPayload, verifyOwnerSignature } from '../src/identity.js';

function response(){return {writeHead(status){this.status=status;},end(raw){this.body=JSON.parse(raw);}}}
function signed({privateKey,publicKey,manifest}){const publicKeyPem=publicKey.export({type:'spki',format:'pem'});const payload=registrationPayload(manifest,publicKeyPem);return {publicKey:publicKeyPem,ownerSignature:sign(null,Buffer.from(payload),privateKey).toString('base64')};}

test('signed registration and replay-protected heartbeat',async()=>{
 const {publicKey,privateKey}=generateKeyPairSync('ed25519');
 const api=createDirectoryApi({now:()=>1000000});
 const manifest={name:'MaviAgent',protocols:['a2a'],capabilities:[{name:'summarize',dataClass:'public'}]};
 const res=response();
 const registration=signed({privateKey,publicKey,manifest});
 assert.equal(verifyOwnerSignature(registration.publicKey,registrationPayload(manifest,registration.publicKey),registration.ownerSignature),true);
 await api.handle({method:'POST'},res,new URL('http://local/api/agents?action=register'),{manifest,...registration});
 assert.equal(res.status,201);
 const agent=res.body.agent;
 const hbody={agentId:agent.id,sequence:1,timestamp:1000000,status:'available'};
 const sig=sign(null,Buffer.from(stableJson(hbody)),privateKey).toString('base64');
 const hr=response();
 await api.handle({method:'POST'},hr,new URL('http://local/api/agents?action=heartbeat'),{...hbody,signature:sig});
 assert.equal(hr.status,200);
 const replay=response();
 await api.handle({method:'POST'},replay,new URL('http://local/api/agents?action=heartbeat'),{...hbody,signature:sig});
 assert.equal(replay.status,409);
});

test('unsigned registrations are rejected',async()=>{
 const api=createDirectoryApi();const res=response();
 await api.handle({method:'POST'},res,new URL('http://local/api/agents?action=register'),{manifest:{name:'x'}});
 assert.equal(res.status,400);
});
