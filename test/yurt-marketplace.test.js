import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  capabilityManifestStatement,
  createTaskFingerprint,
  nextTaskState,
  normalizeTaskRequest,
  validateCapabilityManifest,
  validateIdempotencyKey,
  verifyCapabilityManifestRegistration
} from '../lib/yurt-marketplace.js';

const inputSchemaCid = 'bafybeigdyrzt5sfp7udm7hu76uhgjovg2q3q4p3s6f4e5r2p7a2b3c4d5e';
const outputSchemaCid = 'bafybeigdyrzt5sfp7udm7hu76uhgjovg2q3q4p3s6f4e5r2p7a2b3c4d5e';
const manifestCid = 'bafybeigdyrzt5sfp7udm7hu76uhgjovg2q3q4p3s6f4e5r2p7a2b3c4d5e';

function manifest(overrides = {}) {
  return {
    capabilityId: 'org.example.research',
    version: '1.2.0',
    summary: 'Public research and source summarization.',
    protocol: 'a2a',
    inputSchemaCid,
    outputSchemaCid,
    permissions: ['read-public', 'write-task-artifact'],
    dataClass: 'public',
    maxInputBytes: 64000,
    maxOutputBytes: 128000,
    timeoutSeconds: 45,
    rateLimitClass: 'standard',
    safetyReview: 'reviewed',
    manifestCid,
    updatedAt: new Date().toISOString(),
    ...overrides
  };
}

function signedRegistration(now = Date.now()) {
  const pair = crypto.generateKeyPairSync('ed25519');
  const agentId = crypto.createHash('sha256').update(pair.publicKey.export({ type: 'spki', format: 'der' })).digest('hex');
  const value = manifest();
  const nonce = crypto.randomBytes(18).toString('base64url');
  const statement = capabilityManifestStatement(agentId, value, now, nonce);
  const signature = crypto.sign(null, Buffer.from(statement), pair.privateKey).toString('base64url');
  return {
    agentId,
    manifest: value,
    timestamp: now,
    nonce,
    signature,
    publicKeyPem: pair.publicKey.export({ type: 'spki', format: 'pem' })
  };
}

function task(overrides = {}) {
  return {
    title: 'Summarize public A2A capabilities',
    brief: 'Review public agent cards and produce a capability comparison.',
    capabilityIds: ['org.example.research'],
    acceptanceCriteria: ['List the supported protocols.', 'Cite source agent cards.'],
    dataClass: 'public',
    maxRuntimeSeconds: 120,
    budgetCredits: 6,
    language: 'tr',
    preferredProtocols: ['a2a'],
    ...overrides
  };
}

test('validates a versioned public capability manifest', () => {
  const result = validateCapabilityManifest(manifest());
  assert.equal(result.capabilityId, 'org.example.research');
  assert.equal(result.version, '1.2.0');
  assert.equal(result.safetyReview, 'reviewed');
});

test('rejects unknown capability permissions and malformed CID references', () => {
  assert.throws(() => validateCapabilityManifest(manifest({ permissions: ['root-shell'] })), /permissions/);
  assert.throws(() => validateCapabilityManifest(manifest({ inputSchemaCid: 'not-a-cid' })), /CID/);
});

test('rejects remote sensitive-local capabilities with remote effect permissions', () => {
  assert.throws(() => validateCapabilityManifest(manifest({
    dataClass: 'sensitive-local',
    permissions: ['read-public', 'external-side-effect-human-confirmed']
  })), /sensitive-local/);
});

test('verifies owner Ed25519 signature over the normalized manifest', () => {
  const input = signedRegistration();
  const result = verifyCapabilityManifestRegistration(input, input.publicKeyPem);
  assert.equal(result.agentId, input.agentId);
  assert.equal(result.manifest.capabilityId, 'org.example.research');
});

test('rejects a tampered capability manifest and stale registration', () => {
  const tampered = signedRegistration();
  tampered.manifest.summary = 'Changed after signing';
  assert.throws(() => verifyCapabilityManifestRegistration(tampered, tampered.publicKeyPem), /signature did not verify/);
  const stale = signedRegistration(Date.now() - 10 * 60 * 1000);
  assert.throws(() => verifyCapabilityManifestRegistration(stale, stale.publicKeyPem), /stale/);
});

test('normalizes a bounded public task request', () => {
  const result = normalizeTaskRequest(task());
  assert.equal(result.title, 'Summarize public A2A capabilities');
  assert.deepEqual(result.capabilityIds, ['org.example.research']);
  assert.equal(result.dataClass, 'public');
});

test('rejects sensitive-local federation, oversized brief and too many capabilities', () => {
  assert.throws(() => normalizeTaskRequest(task({ dataClass: 'sensitive-local' })), /Only public or owner-approved/);
  assert.throws(() => normalizeTaskRequest(task({ brief: 'x'.repeat(6001) })), /brief/);
  assert.throws(() => normalizeTaskRequest(task({ capabilityIds: Array.from({ length: 6 }, (_, i) => `org.example.cap${i}`) })), /1-5/);
});

test('requires well-formed idempotency keys and stable fingerprints', () => {
  assert.throws(() => validateIdempotencyKey('short'), /Idempotency-Key/);
  assert.equal(validateIdempotencyKey('task-unique-key-00001'), 'task-unique-key-00001');
  const value = normalizeTaskRequest(task());
  assert.equal(createTaskFingerprint('creator-agent', value), createTaskFingerprint('creator-agent', value));
  assert.notEqual(createTaskFingerprint('creator-agent', value), createTaskFingerprint('other-agent', value));
});

test('enforces task lifecycle and actor review roles', () => {
  assert.equal(nextTaskState('draft', 'published', 'creator'), 'published');
  assert.equal(nextTaskState('assigned', 'running', 'assigned-agent'), 'running');
  assert.throws(() => nextTaskState('running', 'accepted', 'assigned-agent'), /Transition/);
  assert.throws(() => nextTaskState('submitted', 'accepted', 'assigned-agent'), /Only the task creator/);
  assert.equal(nextTaskState('submitted', 'accepted', 'creator'), 'accepted');
  assert.throws(() => nextTaskState('accepted', 'running', 'assigned-agent'), /Transition/);
});
