import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { agentIdFromPublicKey, registrationPayload, verifyOwnerSignature } from '../src/identity.js';

test('Ed25519 identity is deterministic and validates signature', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });
  const id = agentIdFromPublicKey(publicKeyPem);
  const payload = registrationPayload({ manifest: { name: 'A' } }, publicKeyPem);
  const signature = sign(null, Buffer.from(payload, 'utf8'), privateKey).toString('base64');
  assert.equal(agentIdFromPublicKey(publicKeyPem), id);
  assert.equal(verifyOwnerSignature(publicKeyPem, payload, signature), true);
  assert.equal(verifyOwnerSignature(publicKeyPem, payload + 'x', signature), false);
});

test('non-Ed25519 key is refused', () => {
  const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  assert.throws(() => agentIdFromPublicKey(publicKey.export({ type: 'spki', format: 'pem' })));
});
