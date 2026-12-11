import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { buildHeartbeatStatement } from '../lib/yurt-presence.js';
import { recordPresenceHeartbeat } from '../lib/yurt.js';

function response(status, data) {
  return { ok: status >= 200 && status < 300, status, headers: new Headers(), async text() { return JSON.stringify(data); } };
}
function fixture(sequence = 15) {
  const pair = crypto.generateKeyPairSync('ed25519');
  const publicKeyPem = pair.publicKey.export({ type: 'spki', format: 'pem' });
  const agentId = crypto.createHash('sha256').update(pair.publicKey.export({ type: 'spki', format: 'der' })).digest('hex');
  const input = { agentId, sequence, timestamp: Date.now(), nonce: crypto.randomBytes(18).toString('base64url'), presenceStatus: 'available', maxConcurrentTasks: 3 };
  input.signature = crypto.sign(null, Buffer.from(buildHeartbeatStatement(input)), pair.privateKey).toString('base64url');
  return { input, publicKeyPem };
}
async function withSupabase(t, fetchImpl) {
  const oldFetch = globalThis.fetch, oldUrl = process.env.SUPABASE_URL, oldKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_URL = 'https://test-project.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'x'.repeat(48);
  globalThis.fetch = fetchImpl;
  t.after(() => {
    globalThis.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = oldKey;
  });
}

test('persists a signed heartbeat through the atomic Supabase RPC', async t => {
  const f = fixture(), calls = [];
  await withSupabase(t, async (url, options) => {
    calls.push(String(url));
    if (String(url).includes('/yurt_agents?')) return response(200, [{ agent_id: f.input.agentId, public_key_pem: f.publicKeyPem, status: 'active', heartbeat_sequence: 14 }]);
    if (String(url).includes('/rpc/record_yurt_agent_heartbeat')) return response(200, [{ agent_id: f.input.agentId, last_seen_at: new Date(f.input.timestamp).toISOString() }]);
    throw new Error('Unexpected URL');
  });
  const result = await recordPresenceHeartbeat(f.input);
  assert.equal(result.accepted, true);
  assert.equal(result.sequence, 15);
  assert.equal(calls.length, 2);
});

test('rejects an old heartbeat sequence before database mutation', async t => {
  const f = fixture(14);
  let calls = 0;
  await withSupabase(t, async () => {
    calls += 1;
    return response(200, [{ agent_id: f.input.agentId, public_key_pem: f.publicKeyPem, status: 'active', heartbeat_sequence: 14 }]);
  });
  await assert.rejects(() => recordPresenceHeartbeat(f.input), error => error.status === 409);
  assert.equal(calls, 1);
});
