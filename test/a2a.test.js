import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { authenticateInboundPeer, buildAgentCard, buildTaskResult, extractA2AText, parseInboundPeers, parseOutboundPeers } from '../lib/a2a.js';

const token = crypto.randomBytes(32).toString('hex');

test('loads unique, bounded inbound peer credentials', () => {
  const peers = parseInboundPeers(JSON.stringify([{ id: 'openclaw-primary', token }]));
  assert.equal(peers.length, 1);
  assert.equal(peers[0].id, 'openclaw-primary');
  assert.throws(() => parseInboundPeers(JSON.stringify([{ id: 'bad', token: 'short' }])), /32 karakter/);
  assert.throws(() => parseInboundPeers(JSON.stringify([{ id: 'same', token }, { id: 'same', token }])), /benzersiz/);
});

test('authenticates a peer with constant-time bearer comparison', () => {
  const peers = parseInboundPeers(JSON.stringify([{ id: 'openclaw-primary', token }]));
  assert.equal(authenticateInboundPeer({ headers: { authorization: `Bearer ${token}` } }, peers).id, 'openclaw-primary');
  assert.equal(authenticateInboundPeer({ headers: { authorization: 'Bearer wrong' } }, peers), null);
});

test('extracts only plain text user tasks and rejects slash commands', () => {
  const body = { jsonrpc: '2.0', id: '1', method: 'SendMessage', params: { message: { role: 'ROLE_USER', contextId: 'ctx-1', parts: [{ text: 'Summarize this public page.' }] } } };
  assert.deepEqual(extractA2AText(body), { text: 'Summarize this public page.', contextId: 'ctx-1', messageId: '1' });
  assert.throws(() => extractA2AText({ ...body, params: { message: { role: 'ROLE_USER', parts: [{ text: '/config' }] } } }), /Komutlar/);
  assert.throws(() => extractA2AText({ ...body, method: 'tools/call' }), /Desteklenen/);
});

test('publishes a minimal A2A 1.0 Agent Card without secrets', () => {
  const card = buildAgentCard('https://yurt.example.org');
  assert.equal(card.supportedInterfaces[0].url, 'https://yurt.example.org/a2a/v1');
  assert.equal(card.supportedInterfaces[0].protocolVersion, '1.0');
  assert.equal(card.skills.length, 1);
  assert.equal(JSON.stringify(card).includes(token), false);
});

test('creates a completed task response', () => {
  const task = buildTaskResult({ id: 'task-1', contextId: 'ctx-1', output: 'Done' });
  assert.equal(task.id, 'task-1');
  assert.equal(task.status.state, 'TASK_STATE_COMPLETED');
  assert.equal(task.artifacts[0].parts[0].text, 'Done');
});

test('validates configured outbound peers and disallows local HTTP targets', () => {
  const peers = parseOutboundPeers(JSON.stringify([{ id: 'claw', token, url: 'https://claw.example.org/a2a/v1' }]));
  assert.equal(peers[0].id, 'claw');
  assert.throws(() => parseOutboundPeers(JSON.stringify([{ id: 'local', token, url: 'http://127.0.0.1:18789/a2a/v1' }])), /HTTPS/);
  assert.throws(() => parseOutboundPeers(JSON.stringify([{ id: 'private', token, url: 'https://192.168.1.4/a2a/v1' }])), /HTTPS/);
});

test('SendMessage response is wrapped in the A2A SendMessageResponse task field', () => {
  const task = buildTaskResult({ id: 'task-2', output: 'A2A response' });
  const response = { jsonrpc: '2.0', id: 'request-2', result: { task } };
  assert.equal(response.result.task.status.state, 'TASK_STATE_COMPLETED');
  assert.equal(response.result.message, undefined);
});