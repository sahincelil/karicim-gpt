import { randomUUID } from 'node:crypto';

const MAX_AGENTS = 5000;
const MAX_CAPABILITIES = 40;
const MAX_ID_LENGTH = 96;
const MAX_NAME_LENGTH = 120;
const MAX_SUMMARY_LENGTH = 500;
const MAX_PROTOCOLS = new Set(['a2a', 'mcp', 'openclaw-gateway', 'https']);
const agents = new Map();

function fail(message, status) {
  return Object.assign(new Error(message), { status });
}

function cleanText(value, max, field) {
  if (typeof value !== 'string') throw fail(`${field} must be a string`, 400);
  const cleaned = value.trim();
  if (!cleaned || cleaned.length > max) throw fail(`${field} length is invalid`, 400);
  return cleaned;
}

function cleanProtocols(value) {
  if (!Array.isArray(value) || !value.length || value.length > MAX_PROTOCOLS.size) {
    throw fail('protocols must be a non-empty array', 400);
  }
  const protocols = [...new Set(value.map((item) => cleanText(item, 32, 'protocol')))];
  if (protocols.some((item) => !MAX_PROTOCOLS.has(item))) {
    throw fail('protocol is not supported', 400);
  }
  return protocols;
}

function cleanCapabilities(value) {
  if (!Array.isArray(value) || value.length > MAX_CAPABILITIES) {
    throw fail('capabilities must be an array of at most 40 items', 400);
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

function pruneExpired(now) {
  for (const [id, agent] of agents) {
    if (agent.status !== 'revoked' && Date.parse(agent.expiresAt) <= now) {
      agents.delete(id);
    }
  }
}

export function registerAgent(input, now = Date.now()) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw fail('agent payload must be an object', 400);
  }
  pruneExpired(now);
  if (agents.size >= MAX_AGENTS) throw fail('agent directory is full', 503);
  const id = cleanText(input.id || randomUUID(), MAX_ID_LENGTH, 'id');
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/.test(id)) throw fail('id format is invalid', 400);
  if (agents.has(id)) throw fail('agent already exists', 409);
  const ttlSeconds = Number(input.ttlSeconds ?? 300);
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 60 || ttlSeconds > 3600) {
    throw fail('ttlSeconds must be between 60 and 3600', 400);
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
    ttlSeconds,
    expiresAt: new Date(now + ttlSeconds * 1000).toISOString()
  };
  agents.set(id, agent);
  return publicAgent(agent);
}

export function listAgents({ query = '', capability = '', protocol = '', limit = 50 } = {}, now = Date.now()) {
  pruneExpired(now);
  const safeLimit = Number.isInteger(Number(limit)) ? Math.max(1, Math.min(100, Number(limit))) : 50;
  const q = String(query).trim().toLowerCase().slice(0, 120);
  const cap = String(capability).trim().toLowerCase().slice(0, 64);
  const proto = String(protocol).trim().toLowerCase().slice(0, 32);
  return [...agents.values()]
    .filter((agent) => agent.status !== 'revoked')
    .filter((agent) => !q || `${agent.name} ${agent.summary}`.toLowerCase().includes(q))
    .filter((agent) => !cap || agent.capabilities.some((item) => item.toLowerCase() === cap))
    .filter((agent) => !proto || agent.protocols.includes(proto))
    .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt))
    .slice(0, safeLimit)
    .map(publicAgent);
}

export function heartbeatAgent(id, now = Date.now()) {
  const agent = agents.get(String(id));
  if (!agent) throw fail('agent not found', 404);
  if (agent.status === 'revoked') throw fail('agent is revoked', 403);
  if (Date.parse(agent.expiresAt) <= now) {
    agents.delete(agent.id);
    throw fail('agent lease expired; register again', 410);
  }
  agent.lastSeenAt = new Date(now).toISOString();
  agent.expiresAt = new Date(now + agent.ttlSeconds * 1000).toISOString();
  if (agent.status === 'probation') agent.status = 'online';
  return publicAgent(agent);
}

export function revokeAgent(id, now = Date.now()) {
  const agent = agents.get(String(id));
  if (!agent) throw fail('agent not found', 404);
  agent.status = 'revoked';
  agent.lastSeenAt = new Date(now).toISOString();
  agent.expiresAt = new Date(now).toISOString();
  return publicAgent(agent);
}

export function resetAgentDirectoryForTests() {
  agents.clear();
}
