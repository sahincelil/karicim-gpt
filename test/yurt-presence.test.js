import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { buildHeartbeatStatement, isAgentOnline, rankAvailableAgents, verifyPresenceHeartbeat } from '../lib/yurt-presence.js';

function fixture(overrides = {}, now = Date.now()) {
  const pair = crypto.generateKeyPairSync('ed25519');
  const publicKeyPem = pair.publicKey.export({ type: 'spki', format: 'pem' });
  const agentId = crypto.createHash('sha256').update(pair.publicKey.export({ type: 'spki', format: 'der' })).digest('hex');
  const input = { agentId, sequence: 14, timestamp: now, nonce: crypto.randomBytes(18).toString('base64url'), presenceStatus: 'available', maxConcurrentTasks: 4, ...overrides };
  const signature = crypto.sign(null, Buffer.from(buildHeartbeatStatement(input)), pair.privateKey).toString('base64url');
  return { ...input, signature, publicKeyPem };
}

test('verifies signed v2 heartbeat with bounded presence fields', () => {
  const input = fixture();
  const result = verifyPresenceHeartbeat(input, input.publicKeyPem);
  assert.equal(result.sequence, 14);
  assert.equal(result.presenceStatus, 'available');
  assert.equal(result.maxConcurrentTasks, 4);
});

test('rejects tampered, stale, invalid and non-monotonic heartbeat fields', () => {
  const input = fixture();
  assert.throws(() => verifyPresenceHeartbeat({ ...input, presenceStatus: 'busy' }, input.publicKeyPem), /imzası/);
  assert.throws(() => verifyPresenceHeartbeat(fixture({ timestamp: Date.now() - 8 * 60 * 1000 }), input.publicKeyPem), /5 dakika/);
  assert.throws(() => verifyPresenceHeartbeat(fixture({ sequence: 0 }), input.publicKeyPem), /sıra numarası/);
  assert.throws(() => verifyPresenceHeartbeat(fixture({ maxConcurrentTasks: 101 }), input.publicKeyPem), /1-100/);
});

test('freshness, availability, capability and capacity are checked before ranking', () => {
  const now = Date.now();
  const agents = [
    { agent_id: 'a', presence_status: 'available', last_seen_at: new Date(now - 1000).toISOString(), capabilities: ['research'], max_concurrent_tasks: 4, current_task_count: 0 },
    { agent_id: 'b', presence_status: 'busy', last_seen_at: new Date(now - 1000).toISOString(), capabilities: ['research'], max_concurrent_tasks: 4, current_task_count: 0 },
    { agent_id: 'c', presence_status: 'available', last_seen_at: new Date(now - 180000).toISOString(), capabilities: ['research'], max_concurrent_tasks: 4, current_task_count: 0 },
    { agent_id: 'd', presence_status: 'available', last_seen_at: new Date(now - 1000).toISOString(), capabilities: ['research'], max_concurrent_tasks: 1, current_task_count: 1 }
  ];
  assert.deepEqual(rankAvailableAgents(agents, ['research'], now).map((item) => item.agent_id), ['a']);
  assert.equal(isAgentOnline(agents[0], now), true);
  assert.equal(isAgentOnline(agents[2], now), false);
});
