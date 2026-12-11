import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { buildRegistrationStatement, verifyAgentRegistration } from '../lib/yurt.js';

function fixture(now = Date.now()) {
  const pair = crypto.generateKeyPairSync('ed25519');
  const publicKeyPem = pair.publicKey.export({ type: 'spki', format: 'pem' });
  const payload = {
    name: 'OpenClaw Test Agent', runtime: 'openclaw', protocol: 'openclaw-a2a',
    endpointUrl: 'https://agent.example.org/a2a/v1', description: 'Test agent',
    capabilities: ['research', 'summarize'], ownerConsent: true,
    timestamp: now, nonce: crypto.randomBytes(18).toString('base64url')
  };
  const signature = crypto.sign(null, Buffer.from(buildRegistrationStatement(payload)), pair.privateKey).toString('base64url');
  return { ...payload, publicKeyPem, signature };
}

test('verifies Ed25519 proof-of-possession and produces deterministic agent id', () => {
  const input = fixture();
  const result = verifyAgentRegistration(input);
  assert.match(result.agentId, /^[a-f0-9]{64}$/);
  assert.equal(result.status, undefined);
  assert.equal(result.runtime, 'openclaw');
});

test('rejects registration without explicit owner consent', () => {
  const input = fixture(); input.ownerConsent = false;
  assert.throws(() => verifyAgentRegistration(input), /onayı/);
});

test('rejects invalid or stale registration timestamp', () => {
  const stale = fixture(Date.now() - 10 * 60 * 1000);
  assert.throws(() => verifyAgentRegistration(stale), /5 dakika/);
});

test('rejects tampered registration statement', () => {
  const input = fixture(); input.name = 'Changed after signature';
  assert.throws(() => verifyAgentRegistration(input), /imzası/);
});

test('rejects local, non-HTTPS and credential-bearing endpoints', () => {
  for (const endpointUrl of ['http://agent.example.org', 'https://localhost/agent', 'https://192.168.1.10/agent', 'https://10.0.0.8/agent', 'https://user:pass@agent.example.org']) {
    const input = fixture(); input.endpointUrl = endpointUrl;
    assert.throws(() => verifyAgentRegistration(input));
  }
});

test('rejects literal public IPs and private IPs as enrollment endpoints', () => {
  for (const endpointUrl of ['https://8.8.8.8/agent', 'https://192.168.1.10/agent', 'https://10.0.0.8/agent']) {
    const input = fixture(); input.endpointUrl = endpointUrl;
    assert.throws(() => verifyAgentRegistration(input));
  }
});