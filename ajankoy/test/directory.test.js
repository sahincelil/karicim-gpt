import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { createDirectoryApi } from '../src/directory.js';
import { registrationPayload, verifyOwnerSignature } from '../src/identity.js';
import { stableJson } from '../src/canonical.js';

function response() {
  return {
    writeHead(status) { this.status = status; },
    end(raw) { this.body = JSON.parse(raw); }
  };
}
function registrationFixture() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });
  const manifest = {
    name: 'MaviAgent',
    protocols: ['a2a'],
    capabilities: [{ name: 'summarize', dataClass: 'public' }]
  };
  const payload = registrationPayload(manifest, publicKeyPem);
  const signature = sign(null, Buffer.from(payload, 'utf8'), privateKey);
  return {
    publicKey,
    privateKey,
    publicKeyPem,
    manifest,
    body: {
      manifest,
      publicKey: publicKeyPem,
      ownerSignature: signature.toString('base64')
    }
  };
}

test('Ed25519 signature verifies over the exact registration payload', () => {
  const fixture = registrationFixture();
  assert.equal(
    verifyOwnerSignature(
      fixture.publicKeyPem,
      registrationPayload(fixture.manifest, fixture.publicKeyPem),
      fixture.body.ownerSignature
    ),
    true
  );
});

test('signed registration and replay-protected heartbeat', async () => {
  const fixture = registrationFixture();
  const api = createDirectoryApi({ now: () => 1_000_000 });
  const res = response();

  await api.handle(
    { method: 'POST' },
    res,
    new URL('http://local/api/agents?action=register'),
    fixture.body
  );
  assert.equal(res.status, 201);

  const agent = res.body.agent;
  const heartbeat = {
    agentId: agent.id,
    sequence: 1,
    timestamp: 1_000_000,
    status: 'available'
  };
  const heartbeatSignature = sign(
    null,
    Buffer.from(stableJson(heartbeat), 'utf8'),
    fixture.privateKey
  ).toString('base64');

  const first = response();
  await api.handle(
    { method: 'POST' },
    first,
    new URL('http://local/api/agents?action=heartbeat'),
    { ...heartbeat, signature: heartbeatSignature }
  );
  assert.equal(first.status, 200);

  const replay = response();
  await api.handle(
    { method: 'POST' },
    replay,
    new URL('http://local/api/agents?action=heartbeat'),
    { ...heartbeat, signature: heartbeatSignature }
  );
  assert.equal(replay.status, 409);
});

test('unsigned registrations are rejected with 400', async () => {
  const api = createDirectoryApi();
  const res = response();
  await api.handle(
    { method: 'POST' },
    res,
    new URL('http://local/api/agents?action=register'),
    { manifest: { name: 'x' } }
  );
  assert.equal(res.status, 400);
});
