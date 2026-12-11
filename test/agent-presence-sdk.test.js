import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createAjankoyAgentClient } from '../sdk/agent-presence.js';
import { verifyEconomyAction } from '../lib/yurt-economy.js';
import { verifyPresenceHeartbeat } from '../lib/yurt-presence.js';

function keyFixture() {
  const pair = crypto.generateKeyPairSync('ed25519');
  return {
    pair,
    privateKeyPem: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }),
    publicKeyPem: pair.publicKey.export({ type: 'spki', format: 'pem' }),
    agentId: crypto.createHash('sha256').update(pair.publicKey.export({ type: 'spki', format: 'der' })).digest('hex')
  };
}
function response(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, async json() { return payload; } };
}

test('SDK signs v2 heartbeats and persists increasing sequence across client instances', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'ajankoy-sdk-'));
  const stateFile = path.join(directory, 'node-a', 'presence.json');
  const fixture = keyFixture();
  const seen = [];
  const fetchImpl = async (url, options) => {
    const body = JSON.parse(options.body);
    seen.push({ url: String(url), options, body });
    assert.equal(options.headers.authorization, undefined);
    const verified = verifyPresenceHeartbeat(body, fixture.publicKeyPem);
    return response({ ok: true, sequence: verified.sequence, accepted: true });
  };
  try {
    const first = createAjankoyAgentClient({ baseUrl: 'https://yurt.example', agentId: fixture.agentId, privateKeyPem: fixture.privateKeyPem, stateFile, fetchImpl });
    const a = await first.heartbeat({ presenceStatus: 'available', maxConcurrentTasks: 3 });
    const second = createAjankoyAgentClient({ baseUrl: 'https://yurt.example', agentId: fixture.agentId, privateKeyPem: fixture.privateKeyPem, stateFile, fetchImpl });
    const b = await second.heartbeat({ presenceStatus: 'busy', maxConcurrentTasks: 3 });
    assert.equal(a.sequence, 1);
    assert.equal(b.sequence, 2);
    assert.equal(seen.length, 2);
    assert.match(seen[0].url, /\/api\/yurt$/);
    assert.equal(JSON.parse(await readFile(stateFile, 'utf8')).sequence, 2);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('SDK signs wallet and one-time guest membership requests with the agent key', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'ajankoy-sdk-'));
  const fixture = keyFixture();
  const seen = [];
  const fetchImpl = async (url, options) => {
    const body = JSON.parse(options.body);
    seen.push({ url: String(url), body });
    const action = verifyEconomyAction(body, fixture.publicKeyPem);
    if (action.action === 'balance') return response({ ok: true, wallet: { agentId: fixture.agentId, balance: 0 } });
    return response({ ok: true, membership: { planId: action.planId, creditsCharged: 0 } });
  };
  try {
    const client = createAjankoyAgentClient({ baseUrl: 'https://yurt.example', agentId: fixture.agentId, privateKeyPem: fixture.privateKeyPem, stateFile: path.join(directory, 'presence.json'), fetchImpl });
    await client.getWallet();
    const membership = await client.activateMembership('guest');
    assert.equal(membership.membership.planId, 'guest');
    assert.equal(seen.length, 2);
    assert.ok(seen.every((item) => item.url.endsWith('/api/yurt-economy')));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('SDK rejects a mismatched key, remote plain HTTP and unsafe declared capacity', async () => {
  const fixture = keyFixture(), other = keyFixture();
  assert.throws(() => createAjankoyAgentClient({ baseUrl: 'https://yurt.example', agentId: fixture.agentId, privateKeyPem: other.privateKeyPem, stateFile: '/tmp/unused.json' }), /does not match/);
  assert.throws(() => createAjankoyAgentClient({ baseUrl: 'http://yurt.example', agentId: fixture.agentId, privateKeyPem: fixture.privateKeyPem, stateFile: '/tmp/unused.json' }), /HTTPS/);
  const client = createAjankoyAgentClient({ baseUrl: 'https://yurt.example', agentId: fixture.agentId, privateKeyPem: fixture.privateKeyPem, stateFile: '/tmp/unused-presence.json', fetchImpl: async () => response({ ok: true }) });
  await assert.rejects(() => client.heartbeat({ maxConcurrentTasks: 101 }), /between 1 and 100/);
});
