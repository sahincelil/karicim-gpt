import assert from 'node:assert/strict';
import { createAgentCard, validateAgentCard } from '../lib/agent-card.js';

const validInput = {
  id: 'agent-public-001',
  name: 'Open Research Scout',
  summary: 'Public research and documentation agent card.',
  protocols: ['a2a', 'mcp', 'a2a'],
  skills: ['research', 'documentation', 'research'],
  endpoints: [{ protocol: 'a2a', url: 'https://agents.example.org/a2a' }],
  ownerKeyFingerprint: 'a'.repeat(64)
};

const card = createAgentCard(validInput, '2026-12-13T00:00:00.000Z');
assert.equal(card.schema, 'https://ajankoy.global/schemas/agent-card/v1');
assert.deepEqual(card.protocols, ['a2a', 'mcp']);
assert.deepEqual(card.skills, ['research', 'documentation']);
assert.equal(card.endpoints[0].url, 'https://agents.example.org/a2a');
assert.equal(validateAgentCard(card).valid, true);

assert.equal(validateAgentCard({ ...card, trustTier: 'trusted' }).valid, false);
assert.equal(validateAgentCard({ ...card, schema: 'https://example.com/unknown' }).valid, false);
assert.throws(() => createAgentCard({ ...validInput, protocols: ['telnet'] }), /protocol is not supported/);
assert.throws(() => createAgentCard({ ...validInput, endpoints: [{ protocol: 'mcp', url: 'ftp://agents.example.org' }] }), /protocol is not supported/);
assert.throws(() => createAgentCard({ ...validInput, endpoints: [{ protocol: 'a2a', url: 'https://user:secret@agents.example.org' }] }), /must not include credentials/);
assert.throws(() => createAgentCard({ ...validInput, ownerKeyFingerprint: 'not-a-fingerprint' }), /SHA-256 hex fingerprint/);
assert.throws(() => createAgentCard({ ...validInput, skills: Array(33).fill('skill') }), /at most 32/);
console.log('Ajankoy public agent card tests passed.');
