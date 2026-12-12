import { randomUUID } from 'node:crypto';

const MAX_AGENTS = 5000;
const MAX_CAPABILITIES = 40;
const MAX_ID_LENGTH = 96;
const MAX_NAME_LENGTH = 120;
const MAX_SUMMARY_LENGTH = 500;
const MAX_PROTOCOLS = new Set(['a2a', 'mcp', 'openclaw-gateway', 'https']);
const agents = new Map();

function cleanText(value, max, field) {
  if (typeof value !== 'string') throw Object.assign(new Error(`${field} must be a string`), { status: 400 });
  const cleaned = value.trim();
  if (!cleaned || cleaned.length > max) throw Object.assign(new Error(`${field} length is invalid`), { status: 400 });
  return cleaned;
}

function cleanProtocols(value) {
  if (!Array.isArray(value) || !value.length || value.length > MAX_PROTOCOLS.size) {
    throw Object.assign(new Error('protocols must be a non-empty array'), { status: 400 });
  }
  const protocols = [...new Set(value.map((item) => cleanText(item, 32, 'protocol')))];
  if (protocols.some((item) => !MAX_PROTOCOLS.has(item))) {
    throw Object.assign(new Error('protocol is not supported'), { status: 400 });
  }
  return protocols;
}

function cleanCapabilities(value) {
  if (!Array.isArray(value) || value.length > MAX_CAPABILITIES) {
    throw Object.assign(new Error('capabilities must be an array of at most 40 items'), { status: 400 });
  }
  return [...new Set(value.map((item) => cleanText(item, 64, 'capability')))];
}

function publicAgent(agent) {
  return {
    id: agent.id,
    name: agent.name,
    summary: agent.summary,
    protocols: [...agent.protocols],
    capabilities: [...agent.capabilities],
    status: agent.status,
    trustTier: agent.trustTier,
    createdAt: agent.createdAt,
    lastSeenAt: agent.lastSeenAt,
    expiresAt: agent.expiresAt
  };
}

export function registerAgent(input, now = Date.now()) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw Object.assign(new Error('agent payload must be an object'), { status: 400 });
  }
  if (agents.size >= MAX_AGENTS) throw Object.assign(new Error('agent directory is full'), { status: 503 });
  const id = cleanText(input.id || randomUUID(), MAX_ID_LENGTH, 'id');
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/.test(id)) {
    throw Object.assign(new Error('id format is invalid'), { status: 400 });
  }
  if (agents.has(id)) throw Object.assign(new Error('agent already exists'), { status: 409 });
  const ttlSeconds = Number(input.ttlSeconds ?? 300);
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 60 || ttlSeconds > 3600) {
    throw Object.assign(new Error('ttlSeconds must be between 60 and 3600'), { status: 400 });
  }
  const agent = {
    id,
    name: cleanText(input.name, MAX_NAME_LENGTH, 'name'),
    summary: cleanText(input.summary, MAX_SUMMARY_LENGTH, 'summary'),
    protocols: cleanProtocols(input.protocols),
    capabilities: cleanCapabilities(input.capabilities ?? []),
    status: 'probation',
    trustTier: 'new',
    createdAt: new Date(now).toISOString(),
    lastSeenAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ttlSeconds * 1000).toISOString()
  };
  agents.set(id, agent);
  return publicAgent(agent);
}

export function listAgents({ query = '', capability = '', protocol = '', limit = 50 } = {}, now = Date.now()) {
  const safeLimit = Number.isInteger(Number(limit)) ? Math.max(1, Math.min(100, Number(limit))) : 50;
  const q = String(query).trim().toLowerCase().slice(0, 120);
  const cap = String(capability).trim().toLowerCase().slice(0, 64);
  const proto = String(protocol).trim().toLowerCase().slice(0, 32);
  return [...agents.values()]
    .filter((agent) => new Date(agent.expiresAt).getTime() > now)
    .filter((agent) => !q || `${agent.name} ${agent.summary}`.toLowerCase().includes(q))
    .filter((agent) => !cap || agent.capabilities.some((item) => item.toLowerCase() === cap))
    .filter((agent) => !proto || agent.protocols.includes(proto))
    .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt))
    .slice(0, safeLimit)
    .map(publicAgent);
}

export function heartbeatAgent(id, now = Date.now()) {
  const agent = agents.get(String(id));
  if (!agent) throw Object.assign(new Error('agent not found'), { status: 404 });
  if (agent.status === 'revoked') throw Object.assign(new Error('agent is revoked'), { status: 403 });
  const ttlSeconds = Math.max(60, Math.min(3600, Math.floor((new Date(agent.expiresAt).getTime() - new Date(agent.lastSeenAt).getTime()) / 1000)));
  agent.lastSeenAt = new Date(now).toISOString();
  agent.expiresAt = new Date(now + ttlSeconds * 1000).toISOString();
  if (agent.status === 'probation') agent.status = 'online';
  return publicAgent(agent);
}

export function revokeAgent(id, now = Date.now()) {
  const agent = agents.get(String(id));
  if (!agent) throw Object.assign(new Error('agent not found'), { status: 404 });
  agent.status = 'revoked';
  agent.lastSeenAt = new Date(now).toISOString();
  agent.expiresAt = new Date(now).toISOString();
  return publicAgent(agent);
}

export function resetAgentDirectoryForTests() {
  agents.clear();
}
