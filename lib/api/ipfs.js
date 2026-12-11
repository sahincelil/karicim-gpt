import crypto from 'node:crypto';
import { rateLimit, securityHeaders } from '../../lib/security.js';
import { listActiveAgents } from '../../lib/yurt.js';

function send(res, status, body) {
  securityHeaders(res);
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.end(JSON.stringify(body));
}

function authorized(req) {
  const expected = process.env.YURT_ADMIN_TOKEN || '';
  const match = /^Bearer\s+(.+)$/i.exec(String(req.headers?.authorization || ''));
  const a = Buffer.from(expected);
  const b = Buffer.from(match?.[1] || '');
  return expected.length >= 32 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

function configuredNode() {
  const base = process.env.HELIA_NODE_URL || '';
  const token = process.env.HELIA_NODE_TOKEN || '';
  if (!base || token.length < 32) return null;
  const url = new URL(base);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('HELIA_NODE_URL must be an HTTPS origin without credentials, query, or fragment.');
  }
  return { url: url.origin, token };
}

async function nodeHealth(node) {
  const response = await fetch(`${node.url}/health`, { headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(7000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) throw new Error('Helia node health check failed.');
  return data;
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') return send(res, 405, { error: 'Only GET and POST are supported.' });
  const limit = rateLimit(req);
  if (!limit.allowed) return send(res, 429, { error: 'Rate limit.', retryAfter: limit.retryAfter });
  let node;
  try { node = configuredNode(); }
  catch (error) { return send(res, 503, { ok: false, error: error.message }); }
  if (!node) return send(res, 503, { ok: false, configured: false, error: 'HELIA_NODE_URL and HELIA_NODE_TOKEN are required server-side.' });

  if (req.method === 'GET') {
    try { return send(res, 200, { ok: true, configured: true, node: await nodeHealth(node) }); }
    catch { return send(res, 503, { ok: false, configured: true, node: 'unreachable' }); }
  }
  if (!authorized(req)) return send(res, 401, { ok: false, error: 'Yurt administrator authentication required.' });
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  if (body.action !== 'archive-active-agent') return send(res, 400, { ok: false, error: 'Supported action: archive-active-agent.' });
  const agentId = String(body.agentId || '');
  if (!/^[a-f0-9]{64}$/.test(agentId)) return send(res, 400, { ok: false, error: 'Invalid agentId.' });
  try {
    const active = await listActiveAgents();
    const agent = active.find((item) => item.agent_id === agentId);
    if (!agent) return send(res, 404, { ok: false, error: 'Active agent not found.' });
    const record = {
      agentId: agent.agent_id,
      name: agent.name,
      runtime: agent.runtime,
      protocol: agent.protocol,
      endpointUrl: agent.endpoint_url,
      description: agent.description,
      capabilities: agent.capabilities
    };
    const response = await fetch(`${node.url}/pin`, {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: `Bearer ${node.token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ record }),
      signal: AbortSignal.timeout(15000)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok || !result.pinned || !result.cid) return send(res, 502, { ok: false, error: 'Helia node did not confirm a verified pin.' });
    return send(res, 201, { ok: true, agentId, cid: result.cid, pinned: true, bytes: result.bytes });
  } catch (error) {
    return send(res, error?.status || 502, { ok: false, error: error?.message || 'IPFS archive failed.' });
  }
}