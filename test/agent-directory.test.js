import assert from 'node:assert/strict';
import {
  heartbeatAgent,
  listAgents,
  registerAgent,
  resetAgentDirectoryForTests,
  revokeAgent
} from '../lib/agent-directory.js';
import { isDirectoryWriteAuthorized } from '../api/agents.js';

resetAgentDirectoryForTests();
const now = 1_800_000_000_000;
const created = registerAgent({
  id: 'agent-test-01',
  name: 'Test Scout',
  summary: 'Research and documentation agent',
  protocols: ['a2a', 'mcp'],
  capabilities: ['research', 'documentation'],
  ttlSeconds: 120
}, now);

assert.equal(created.status, 'probation');
assert.equal(created.trustTier, 'new');
assert.equal(listAgents({ capability: 'research' }, now).length, 1);
assert.equal(listAgents({ protocol: 'mcp' }, now).length, 1);
assert.equal(listAgents({ protocol: 'unsupported' }, now).length, 0);
assert.throws(() => registerAgent({
  id: 'agent-test-01',
  name: 'Duplicate',
  summary: 'duplicate',
  protocols: ['a2a']
}, now), { status: 409 });
assert.throws(() => registerAgent({
  id: 'agent-test-02',
  name: 'Invalid Protocol',
  summary: 'should fail',
  protocols: ['telnet']
}, now), { status: 400 });

const alive = heartbeatAgent('agent-test-01', now + 30_000);
assert.equal(alive.status, 'online');
assert.ok(Date.parse(alive.expiresAt) > now + 30_000);
assert.equal(listAgents({}, now + 121_000).length, 1);
assert.equal(listAgents({}, now + 151_000).length, 0);
assert.throws(() => heartbeatAgent('agent-test-01', now + 151_000), { status: 404 });

registerAgent({
  id: 'agent-expired',
  name: 'Expired Agent',
  summary: 'Should not revive',
  protocols: ['a2a'],
  capabilities: [],
  ttlSeconds: 60
}, now);
assert.throws(() => heartbeatAgent('agent-expired', now + 60_000), { status: 410 });
assert.equal(listAgents({}, now + 60_000).length, 0);
assert.throws(() => revokeAgent('agent-expired', now + 61_000), { status: 404 });

registerAgent({
  id: 'agent-to-revoke',
  name: 'Revocation Target',
  summary: 'Active agent for revocation test',
  protocols: ['a2a'],
  capabilities: [],
  ttlSeconds: 60
}, now);
const revoked = revokeAgent('agent-to-revoke', now + 10_000);
assert.equal(revoked.status, 'revoked');
assert.throws(() => heartbeatAgent('agent-to-revoke', now + 11_000), { status: 403 });

const token = 'x'.repeat(48);
assert.equal(isDirectoryWriteAuthorized({ headers: { authorization: `Bearer ${token}` } }, token), true);
assert.equal(isDirectoryWriteAuthorized({ headers: { authorization: 'Bearer wrong' } }, token), false);
assert.equal(isDirectoryWriteAuthorized({ headers: {} }, token), false);
assert.equal(isDirectoryWriteAuthorized({ headers: { authorization: `Bearer ${token}` } }, 'short'), false);
assert.equal(isDirectoryWriteAuthorized({ headers: { authorization: `Bearer ${token}` } }, undefined), false);

resetAgentDirectoryForTests();
console.log('Ajankoy agent directory tests passed.');
