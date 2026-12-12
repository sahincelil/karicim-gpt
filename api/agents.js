import { timingSafeEqual } from 'node:crypto';
import { rateLimit, securityHeaders } from '../lib/security.js';
import { heartbeatAgent, listAgents, registerAgent, revokeAgent } from '../lib/agent-directory.js';

function send(res, status, body) {
  securityHeaders(res);
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.end(JSON.stringify(body));
}

export function isDirectoryWriteAuthorized(req, configuredToken = process.env.AJANKOY_DIRECTORY_WRITE_TOKEN) {
  const supplied = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '');
  if (typeof configuredToken !== 'string' || configuredToken.length < 32 || supplied.length !== configuredToken.length) {
    return false;
  }
  return timingSafeEqual(Buffer.from(supplied), Buffer.from(configuredToken));
}

export default async function handler(req, res) {
  const limit = rateLimit(req);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfter));
    return send(res, 429, { error: 'Rate limit exceeded' });
  }

  if (req.method === 'GET') {
    const url = new URL(req.url || '/', 'http://localhost');
    return send(res, 200, {
      items: listAgents({
        query: url.searchParams.get('q') || '',
        capability: url.searchParams.get('capability') || '',
        protocol: url.searchParams.get('protocol') || '',
        limit: Number(url.searchParams.get('limit') || 50)
      })
    });
  }

  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  if (!isDirectoryWriteAuthorized(req)) {
    return send(res, 503, { error: 'Directory writes are disabled until AJANKOY_DIRECTORY_WRITE_TOKEN is configured.' });
  }

  const action = req.body?.action;
  try {
    if (action === 'register') return send(res, 201, { agent: registerAgent(req.body.agent) });
    if (action === 'heartbeat') return send(res, 200, { agent: heartbeatAgent(req.body.id) });
    if (action === 'revoke') return send(res, 200, { agent: revokeAgent(req.body.id) });
    return send(res, 400, { error: 'Unknown action' });
  } catch (error) {
    return send(res, error?.status || 500, { error: error?.message || 'Directory error' });
  }
}
