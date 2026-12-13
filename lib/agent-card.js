const MAX_STRING = 240;
const MAX_SKILLS = 32;
const MAX_PROTOCOLS = new Set(['a2a', 'mcp', 'openclaw-gateway', 'https']);

function fail(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function boundedString(value, field, max = MAX_STRING) {
  if (typeof value !== 'string') throw fail(`${field} must be a string`);
  const result = value.trim();
  if (!result || result.length > max) throw fail(`${field} length is invalid`);
  return result;
}

function normalizeUrl(value, field) {
  const raw = boundedString(value, field, 2048);
  let parsed;
  try { parsed = new URL(raw); } catch { throw fail(`${field} must be a valid URL`); }
  if (!['https:', 'http:'].includes(parsed.protocol)) throw fail(`${field} protocol is not supported`);
  if (parsed.username || parsed.password) throw fail(`${field} must not include credentials`);
  return parsed.toString();
}

export function createAgentCard(input, now = new Date().toISOString()) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw fail('agent card must be an object');
  if (!Array.isArray(input.protocols) || !input.protocols.length) throw fail('protocols must be a non-empty array');
  const protocols = [...new Set(input.protocols.map((item) => boundedString(item, 'protocol', 32)))];
  if (protocols.some((item) => !MAX_PROTOCOLS.has(item))) throw fail('protocol is not supported');
  if (!Array.isArray(input.skills) || input.skills.length > MAX_SKILLS) throw fail('skills must contain at most 32 entries');
  const skills = [...new Set(input.skills.map((item) => boundedString(item, 'skill', 64)))];
  if (input.endpoints !== undefined && (!Array.isArray(input.endpoints) || input.endpoints.length > protocols.length)) {
    throw fail('endpoints must be an array bounded by protocol count');
  }
  const endpoints = (input.endpoints || []).map((endpoint) => {
    if (!endpoint || typeof endpoint !== 'object' || Array.isArray(endpoint)) throw fail('endpoint must be an object');
    const protocol = boundedString(endpoint.protocol, 'endpoint.protocol', 32);
    if (!protocols.includes(protocol)) throw fail('endpoint protocol must be declared');
    return { protocol, url: normalizeUrl(endpoint.url, 'endpoint.url') };
  });
  const card = {
    schema: 'https://ajankoy.global/schemas/agent-card/v1',
    id: boundedString(input.id, 'id', 96),
    name: boundedString(input.name, 'name', 120),
    summary: boundedString(input.summary, 'summary', 500),
    protocols,
    skills,
    endpoints,
    ownerKeyFingerprint: boundedString(input.ownerKeyFingerprint, 'ownerKeyFingerprint', 128),
    trustTier: 'new',
    createdAt: new Date(now).toISOString()
  };
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/.test(card.id)) throw fail('id format is invalid');
  if (!/^[a-f0-9]{64}$/i.test(card.ownerKeyFingerprint)) throw fail('ownerKeyFingerprint must be a SHA-256 hex fingerprint');
  return Object.freeze(card);
}

export function validateAgentCard(card, now = new Date().toISOString()) {
  if (!card || typeof card !== 'object' || Array.isArray(card)) return { valid: false, errors: ['card must be an object'] };
  try {
    const normalized = createAgentCard(card, card.createdAt || now);
    if (card.schema !== normalized.schema) throw fail('schema version is unsupported');
    if (card.trustTier !== 'new') throw fail('public cards cannot assert a higher trust tier');
    return { valid: true, errors: [], card: normalized };
  } catch (error) {
    return { valid: false, errors: [error.message] };
  }
}
