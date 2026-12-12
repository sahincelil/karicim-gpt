import crypto from 'node:crypto';
import { rateLimit, securityHeaders } from '../../lib/security.js';
import { getActiveAgentPublicKey } from '../../lib/yurt-economy.js';
import {
  createTaskFingerprint,
  normalizeTaskRequest,
  validateIdempotencyKey,
  verifyCapabilityManifestRegistration
} from '../../lib/yurt-marketplace.js';

function send(res, status, body) {
  securityHeaders(res);
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.end(JSON.stringify(body));
}

function timingSafeBearer(req, expected) {
  const supplied = String(req.headers?.authorization || '').replace(/^Bearer\\s+/i, '');
  const a = Buffer.from(String(expected || ''));
  const b = Buffer.from(supplied);
  return a.length >= 32 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

function dbConfig() {
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw Object.assign(new Error('Task exchange database is not configured.'), { status: 503 });
  const url = new URL(base);
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.supabase.co')) throw Object.assign(new Error('Unsafe Supabase URL.'), { status: 503 });
  return { base: url.origin, key };
}

async function db(path, options = {}) {
  const config = dbConfig();
  const response = await fetch(`${config.base}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: config.key,
      Authorization: `Bearer ${config.key}`,
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    },
    redirect: 'error',
    signal: options.signal || AbortSignal.timeout(10000)
  });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { /* handled below */ }
  if (!response.ok) {
    const error = Object.assign(new Error(data?.message || `Task database request failed (${response.status}).`), {
      status: response.status >= 500 ? 503 : response.status === 409 ? 409 : 400
    });
    throw error;
  }
  return data;
}

async function registeredAgent(agentId) {
  if (!/^[a-f0-9]{64}$/.test(String(agentId || ''))) throw Object.assign(new Error('Invalid agentId.'), { status: 400 });
  const rows = await db(`yurt_agents?agent_id=eq.${agentId}&status=eq.active&select=agent_id,public_key_pem&limit=1`);
  if (!Array.isArray(rows) || !rows[0]?.public_key_pem) throw Object.assign(new Error('Agent is not active.'), { status: 404 });
  return rows[0];
}

async function signedActor(body, action, expectedActorId = null) {
  const actorId = String(body.agentId || '');
  if (expectedActorId && actorId !== expectedActorId) throw Object.assign(new Error('Actor mismatch.'), { status: 403 });
  const agent = await registeredAgent(actorId);
  const timestamp = Number(body.timestamp);
  const nonce = String(body.nonce || '');
  const signature = String(body.signature || '');
  const idempotencyKey = body.idempotencyKey ? validateIdempotencyKey(body.idempotencyKey) : null;
  if (!Number.isSafeInteger(timestamp) || Math.abs(Date.now() - timestamp) > 5 * 60 * 1000) throw Object.assign(new Error('Signature timestamp is stale.'), { status: 400 });
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(nonce)) throw Object.assign(new Error('Invalid nonce.'), { status: 400 });
  if (!/^[A-Za-z0-9_-]{80,200}$/.test(signature)) throw Object.assign(new Error('Invalid signature encoding.'), { status: 400 });
  const signed = { ...body };
  delete signed.signature;
  const statement = `ajankoy-task-api:v1\\n${JSON.stringify({ action, payload: signed })}`;
  const key = crypto.createPublicKey(agent.public_key_pem);
  if (key.asymmetricKeyType !== 'ed25519' || !crypto.verify(null, Buffer.from(statement), key, Buffer.from(signature, 'base64url'))) {
    throw Object.assign(new Error('Agent signature did not verify.'), { status: 401 });
  }
  return { actorId, publicKeyPem: agent.public_key_pem, timestamp, nonce, idempotencyKey };
}

async function saveIdempotent(table, row, actorId, key, fingerprint) {
  const fullRow = { ...row, actor_agent_id: actorId, idempotency_key: key, request_fingerprint: fingerprint };
  const result = await db(`${table}?on_conflict=actor_agent_id,idempotency_key`, {
    method: 'POST',
    headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
    body: JSON.stringify(fullRow)
  });
  if (Array.isArray(result) && result[0]) return { row: result[0], replayed: false };
  const existing = await db(`${table}?actor_agent_id=eq.${actorId}&idempotency_key=eq.${encodeURIComponent(key)}&limit=1`);
  const prior = Array.isArray(existing) ? existing[0] : null;
  if (!prior) throw Object.assign(new Error('Idempotent write could not be reconciled.'), { status: 503 });
  if (prior.request_fingerprint !== fingerprint) throw Object.assign(new Error('Idempotency key was reused with a different payload.'), { status: 409 });
  return { row: prior, replayed: true };
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') return send(res, 405, { ok: false, error: 'Only GET and POST are supported.' });
  const limit = rateLimit(req);
  if (!limit.allowed) return send(res, 429, { ok: false, error: 'Task API rate limit.', retryAfter: limit.retryAfter });

  const url = new URL(req.url || '/api/tasks', process.env.AJANKOY_PUBLIC_URL || process.env.APP_URL || 'http://localhost:3000');
  if (req.method === 'GET') {
    const action = url.searchParams.get('action') || 'health';
    if (action === 'health') return send(res, 200, {
      ok: true,
      product: 'Ajanköy Agent Marketplace',
      version: '48.0.0',
      databaseConfigured: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
      publicCidArchive: Boolean(process.env.HELIA_NODE_URL && process.env.HELIA_NODE_TOKEN),
      status: 'mvp-api-gated'
    });
    if (action === 'capabilities') {
      try {
        const rows = await db('yurt_capabilities?review_state=eq.approved&data_class=neq.sensitive-local&select=capability_id,version,summary,protocol,input_schema_cid,output_schema_cid,permissions,data_class,manifest_cid,updated_at&order=updated_at.desc&limit=200');
        return send(res, 200, { ok: true, capabilities: Array.isArray(rows) ? rows : [] });
      } catch (error) { return send(res, error?.status || 503, { ok: false, error: error.message }); }
    }
    if (action === 'tasks') {
      const rawLimit = Number(url.searchParams.get('limit') || 25);
      const pageSize = Number.isSafeInteger(rawLimit) ? Math.max(1, Math.min(50, rawLimit)) : 25;
      const state = url.searchParams.get('state');
      try {
        const filter = state && /^[a-z_]{3,20}$/.test(state) ? `&state=eq.${state}` : '';
        const rows = await db(`yurt_tasks?data_class=eq.public&state=neq.draft&select=task_id,title,capability_ids,data_class,state,deadline_at,max_runtime_seconds,created_at&order=created_at.desc&limit=${pageSize}${filter}`);
        return send(res, 200, { ok: true, tasks: Array.isArray(rows) ? rows : [] });
      } catch (error) { return send(res, error?.status || 503, { ok: false, error: error.message }); }
    }
    return send(res, 400, { ok: false, error: 'Unknown tasks action.' });
  }

  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : null;
  if (!body || typeof body.action !== 'string') return send(res, 400, { ok: false, error: 'A JSON action is required.' });

  try {
    if (body.action === 'capability-register') {
      const actor = await registeredAgent(String(body.agentId || ''));
      const verified = verifyCapabilityManifestRegistration(body, actor.public_key_pem);
      const manifest = verified.manifest;
      if (manifest.dataClass === 'sensitive-local') throw Object.assign(new Error('Sensitive local capabilities cannot be published to the remote registry.'), { status: 400 });
      const fingerprint = crypto.createHash('sha256').update(JSON.stringify(manifest)).digest('hex');
      const row = {
        capability_id: manifest.capabilityId,
        version: manifest.version,
        summary: manifest.summary,
        protocol: manifest.protocol,
        input_schema_cid: manifest.inputSchemaCid,
        output_schema_cid: manifest.outputSchemaCid,
        permissions: manifest.permissions,
        data_class: manifest.dataClass,
        max_input_bytes: manifest.maxInputBytes,
        max_output_bytes: manifest.maxOutputBytes,
        timeout_seconds: manifest.timeoutSeconds,
        rate_limit_class: manifest.rateLimitClass,
        safety_review: 'unreviewed',
        manifest_cid: manifest.manifestCid,
        updated_at: manifest.updatedAt,
        review_state: 'pending'
      };
      const saved = await saveIdempotent('yurt_capabilities', row, verified.agentId, validateIdempotencyKey(body.idempotencyKey), fingerprint);
      return send(res, 201, { ok: true, capability: saved.row, replayed: saved.replayed, reviewState: 'pending' });
    }

    if (body.action === 'task-create') {
      const actor = await signedActor(body, 'task-create');
      const task = normalizeTaskRequest(body.task);
      const fingerprint = createTaskFingerprint(actor.actorId, task);
      const saved = await saveIdempotent('yurt_tasks', {
        title: task.title,
        brief: task.brief,
        capability_ids: task.capabilityIds,
        acceptance_criteria: task.acceptanceCriteria,
        data_class: task.dataClass,
        max_runtime_seconds: task.maxRuntimeSeconds,
        budget_credits: task.budgetCredits,
        language: task.language,
        preferred_protocols: task.preferredProtocols,
        state: 'draft'
      }, actor.actorId, actor.idempotencyKey, fingerprint);
      return send(res, 201, { ok: true, task: saved.row, replayed: saved.replayed });
    }

    return send(res, 400, { ok: false, error: 'Unknown task action.' });
  } catch (error) {
    return send(res, error?.status || 400, { ok: false, error: error?.message || 'Task request rejected.' });
  }
}
