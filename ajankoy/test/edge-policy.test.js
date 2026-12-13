import test from 'node:test';
import assert from 'node:assert/strict';
import { authorizeEdgeAction } from '../src/edge-policy.js';

test('edge bridge defaults to deny',()=>{
 assert.equal(authorizeEdgeAction({action:'shell.exec',granted:['shell.exec'],ownerApproved:true}).allowed,false);
 assert.equal(authorizeEdgeAction({action:'workspace.file.read',granted:['workspace.file.read'],ownerApproved:false}).allowed,false);
 assert.equal(authorizeEdgeAction({action:'health.read',granted:['health.read']}).allowed,true);
});
