import { rateLimit, securityHeaders } from '../lib/security.js';
import { claimPhysicalTask, createPhysicalTask, getSandboxBrokerSummary, reportPhysicalTask, timingSafeBearer } from '../lib/physical.js';

function send(res, status, body) {
  securityHeaders(res);
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.end(JSON.stringify(body));
}

function bodyOf(req) {
  const body = req.body;
  return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
}

export default async function handler(req, res) {
  const requestUrl = new URL(req.url || '/api/physical', process.env.AJANKOY_PUBLIC_URL || process.env.APP_URL || 'http://localhost:3000');

  if (req.method === 'GET' && requestUrl.searchParams.get('action') === 'ledger') {
    if (!timingSafeBearer(req, process.env.YURT_ADMIN_TOKEN)) return send(res, 401, { ok: false, error: 'Sandbox komisyon defteri için yönetici yetkisi gerekli.' });
    try { return send(res, 200, { ok: true, ledger: await getSandboxBrokerSummary() }); }
    catch (error) { return send(res, error?.status || 503, { ok: false, error: error?.message || 'Sandbox komisyon defteri okunamadı.' }); }
  }

  if (req.method === 'GET') {
    return send(res, 200, {
      ok: true,
      service: 'Ajankoy human-approved physical task relay',
      mode: 'sandbox_only',
      enabled: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.AJANKOY_PHYSICAL_CREATE_TOKEN && process.env.AJANKOY_PC_NODE_TOKEN),
      physicalActuation: false,
      remoteShell: false,
      realPayments: false,
      humanApprovalRequired: true,
      allowedCategories: ['delivery', 'document_support', 'translation', 'creative', 'appointment_coordination', 'general_assistance']
    });
  }
  if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'Yalnızca GET ve POST destekleniyor.' });
  const limit = rateLimit(req);
  if (!limit.allowed) return send(res, 429, { ok: false, error: 'Fiziksel görev API limiti doldu.', retryAfter: limit.retryAfter });
  const body = bodyOf(req);
  if (!body) return send(res, 400, { ok: false, error: 'Geçerli JSON gövdesi gerekli.' });

  try {
    if (body.action === 'create') {
      if (!timingSafeBearer(req, process.env.AJANKOY_PHYSICAL_CREATE_TOKEN)) return send(res, 401, { ok: false, error: 'Görev oluşturma kimlik doğrulaması başarısız.' });
      const result = await createPhysicalTask(body, req.headers?.['idempotency-key']);
      return send(res, 201, {
        ok: true,
        task: result.task,
        quote: result.quote,
        mode: 'sandbox_only',
        message: 'İstek kuyruğa alındı. PC düğümü teslim alsa bile yalnızca insan onayıyla operatör görevine dönüşür; donanım kontrolü veya ödeme yapılmaz.'
      });
    }
    if (body.action === 'claim') {
      if (!timingSafeBearer(req, process.env.AJANKOY_PC_NODE_TOKEN)) return send(res, 401, { ok: false, error: 'PC düğüm kimlik doğrulaması başarısız.' });
      const result = await claimPhysicalTask(process.env.AJANKOY_PC_NODE_ID);
      return send(res, 200, { ok: true, ...result });
    }
    if (body.action === 'report') {
      if (!timingSafeBearer(req, process.env.AJANKOY_PC_NODE_TOKEN)) return send(res, 401, { ok: false, error: 'PC düğüm kimlik doğrulaması başarısız.' });
      const result = await reportPhysicalTask({
        taskId: body.taskId,
        workerId: process.env.AJANKOY_PC_NODE_ID,
        action: body.status,
        note: body.note
      });
      return send(res, 200, { ok: true, task: result.task, mode: 'sandbox_only' });
    }
    return send(res, 400, { ok: false, error: 'Desteklenen işlemler: create, claim, report.' });
  } catch (error) {
    return send(res, error?.status || 400, { ok: false, error: error?.message || 'Fiziksel görev işlemi başarısız.' });
  }
}
