import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizePublicAgentRecord } from '../workers/helia-node/records.mjs';

const agentId = 'a'.repeat(64);

test('creates a public IPFS record with an allow-list of metadata fields', () => {
  const record = sanitizePublicAgentRecord({
    agentId, name: 'Research Agent', runtime: 'openclaw', protocol: 'openclaw-a2a',
    endpointUrl: 'https://agent.example.org/a2a/v1', description: 'Public profile',
    capabilities: ['research'], publicKeyPem: 'MUST_NOT_BE_INCLUDED', privateKey: 'MUST_NOT_BE_INCLUDED'
  }, '2026-12-12T10:00:00.000Z');
  assert.equal(record.agentId, agentId);
  assert.equal(record.archivedAt, '2026-12-12T10:00:00.000Z');
  assert.equal('publicKeyPem' in record, false);
  assert.equal('privateKey' in record, false);
  assert.equal(JSON.stringify(record).includes('MUST_NOT_BE_INCLUDED'), false);
});

test('rejects records without a valid identifier or HTTPS endpoint', () => {
  assert.throws(() => sanitizePublicAgentRecord({ agentId: 'bad', name: 'A', endpointUrl: 'https://a.example' }));
  assert.throws(() => sanitizePublicAgentRecord({ agentId, name: 'A', endpointUrl: 'http://a.example' }));
});