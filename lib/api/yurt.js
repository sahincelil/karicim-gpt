import crypto from 'node:crypto';
import { rateLimit, securityHeaders } from '../../lib/security.js';
import { listActiveAgents, listPresentAgents, recordPresenceHeartbeat, registryConfigured, savePendingAgent, updateAgentStatus, verifyAgentRegistration } from '../../lib/yurt.js';
import { MEMBERSHIP_PLANS } from '../../lib/yurt-economy.js';

function send(res, status, body) {
  securityHeaders(res);
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.end(JSON.stringify(body));
}

function authorizedAdmin(req) {
  const expected = process.env.YURT_ADMIN_TOKEN || '';
  const supplied = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '');
  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  return expected.length >= 32 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  const url = new URL(req.url || '/api/yurt', process.env.AJANKOY_PUBLIC_URL || process.env.APP_URL || 'http://localhost:3000');
  const action = url.searchParams.get('action') || req.body?.action || '';
  if (req.method === 'GET' && action === 'catalog') {
    try { return send(res, 200, { ok: true, agents: await listActiveAgents() }); }
    catch (error) { return send(res, error?.status || 503, { ok: false, error: error?.message || 'Yurt kataloğu kullanılamıyor.' }); }
  }
  if (req.method === 'GET' && action === 'presence') {
    try {
      const agents = await listPresentAgents();
      return send(res, 200, {
        ok: true,
        ttlSeconds: 90,
        agents,
        available: agents.filter((agent) => agent.presence_status === 'available').length,
        busy: agents.filter((agent) => agent.presence_status === 'busy').length,
        away: agents.filter((agent) => agent.presence_status === 'away').length
      });
    } catch (error) { return send(res, error?.status || 503, { ok: false, error: error?.message || 'Canlı ajan varlığı alınamadı.' }); }
  }
  if (req.method === 'GET') {
    return send(res, 200, {
      ok: true,
      product: 'Ajanköy Global',
      version: '41.0.0',
      registry: registryConfigured() ? 'configured' : 'setup_required',
      protocols: ['A2A 1.0', 'MCP Streamable HTTP (catalog metadata)', 'OpenClaw A2A Gateway'],
      discovery: 'GitHub public repository metadata; owner-approved enrollment only',
      memberships: Object.values(MEMBERSHIP_PLANS).map((plan) => ({ ...plan, currency: 'WT' })),
      presence: { heartbeat: 'Ed25519 signed v2 with persistent monotonic sequence', onlineTtlSeconds: 90, statuses: ['available', 'busy', 'away'] },
      notes: ['WT is a non-transferable in-app access credit, not cryptocurrency or cash.', 'No agent is installed or trusted automatically.']
    });
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'Yalnızca GET ve POST destekleniyor.' });
  const limit = rateLimit(req);
  if (!limit.allowed) return send(res, 429, { error: 'Yurt API istek limiti doldu.', retryAfter: limit.retryAfter });
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};

  if (body.action === 'register') {
    try {
      const registration = verifyAgentRegistration(body);
      const result = await savePendingAgent(registration);
      return send(res, 201, { ok: true, agentId: result.agentId, status: 'pending', message: 'Kayıt alındı. Yönetici onayı olmadan katalogda görünmez veya görev alamaz.' });
    } catch (error) { return send(res, error?.status || 400, { ok: false, error: error?.message || 'Ajan kaydı başarısız.' }); }
  }
  if (body.action === 'heartbeat') {
    try { return send(res, 200, { ok: true, ...(await recordPresenceHeartbeat(body)) }); }
    catch (error) { return send(res, error?.status || 400, { ok: false, error: error?.message || 'Heartbeat reddedildi.' }); }
  }
  if (body.action === 'approve' || body.action === 'suspend') {
    if (!authorizedAdmin(req)) return send(res, 401, { error: 'Yurt yönetici kimlik doğrulaması başarısız.' });
    try {
      const status = body.action === 'approve' ? 'active' : 'suspended';
      return send(res, 200, { ok: true, ...(await updateAgentStatus(String(body.agentId || ''), status)) });
    } catch (error) { return send(res, error?.status || 400, { ok: false, error: error?.message || 'Yurt ajan durumu güncellenemedi.' }); }
  }
  return send(res, 400, { error: 'Desteklenmeyen yurt işlemi.' });
}