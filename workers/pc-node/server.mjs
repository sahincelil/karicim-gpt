import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { constantTimeTokenMatch, normalizeCloudTask, validateOperatorDecision } from './core.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const bindHost = '127.0.0.1';
const port = Number(process.env.PC_NODE_PORT || 4317);
const cloudUrl = process.env.AJANKOY_PHYSICAL_API_URL || '';
const nodeToken = process.env.AJANKOY_PC_NODE_TOKEN || '';
const operatorToken = process.env.PC_NODE_OPERATOR_TOKEN || '';
const workerId = process.env.AJANKOY_PC_NODE_ID || 'pc-human-bridge-01';
const pollIntervalMs = Math.max(30_000, Number(process.env.PC_NODE_POLL_MS || 45_000));
const dataDir = path.resolve(process.env.PC_NODE_DATA_DIR || path.join(root, 'data'));
const jobsFile = path.join(dataDir, 'jobs.json');
const maxBody = 16_000;
const jobs = new Map();

if (nodeToken.length < 32 || operatorToken.length < 32 || nodeToken === operatorToken) {
  throw new Error('AJANKOY_PC_NODE_TOKEN ve PC_NODE_OPERATOR_TOKEN ayrı, en az 32 karakterli secret olmalı.');
}
if (cloudUrl) {
  const parsed = new URL(cloudUrl);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.hash) throw new Error('AJANKOY_PHYSICAL_API_URL HTTPS olmalı.');
}

function tokenFrom(req) {
  return String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
}
function authorized(req, expected) {
  return constantTimeTokenMatch(tokenFrom(req), expected);
}
function allowedOrigin(req) {
  const origin = req.headers.origin;
  return !origin || origin === `http://${bindHost}:${port}` || origin === `http://localhost:${port}`;
}
function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.statusCode = status;
  res.setHeader('Content-Type', type);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'");
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}
async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBody) throw Object.assign(new Error('İstek çok büyük.'), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
  catch { throw Object.assign(new Error('JSON gövdesi geçersiz.'), { status: 400 }); }
}
async function persist() {
  const temp = `${jobsFile}.${crypto.randomUUID()}.tmp`;
  const payload = JSON.stringify([...jobs.values()].slice(-500), null, 2);
  await writeFile(temp, payload, { encoding: 'utf8', mode: 0o600 });
  await rename(temp, jobsFile);
}
async function restore() {
  await mkdir(dataDir, { recursive: true });
  try {
    const parsed = JSON.parse(await readFile(jobsFile, 'utf8'));
    if (Array.isArray(parsed)) for (const item of parsed.slice(-500)) jobs.set(item.id, item);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
async function cloudCall(payload) {
  if (!cloudUrl) throw new Error('AJANKOY_PHYSICAL_API_URL yapılandırılmamış.');
  const response = await fetch(cloudUrl, {
    method: 'POST',
    redirect: 'error',
    headers: { Authorization: `Bearer ${nodeToken}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) throw new Error(data.error || `Cloud API ${response.status}`);
  return data;
}
async function pollOnce() {
  if (!cloudUrl) return;
  // Retry an acknowledgement if the previous HTTPS report failed after the local copy was saved.
  for (const job of jobs.values()) {
    if (job.status === 'awaiting_operator' && job.cloudStatus === 'claimed') {
      try {
        await cloudCall({ action: 'report', taskId: job.id, workerId, status: 'received' });
        job.cloudStatus = 'awaiting_operator';
        await persist();
      } catch (error) {
        console.warn('Physical task acknowledgement will retry:', error.message);
      }
    }
  }
  try {
    const claimed = await cloudCall({ action: 'claim', workerId });
    if (!claimed.task?.id || jobs.has(claimed.task.id)) return;
    const job = normalizeCloudTask(claimed.task, workerId);
    job.cloudStatus = 'claimed';
    jobs.set(job.id, job);
    await persist();
    await cloudCall({ action: 'report', taskId: job.id, workerId, status: 'received' });
    job.cloudStatus = 'awaiting_operator';
    await persist();
    console.log(`Queued human-review ticket ${job.id}`);
  } catch (error) {
    console.warn('Physical task poll skipped:', error.message);
  }
}
async function reportDecision(job, decision, note) {
  const cloudStatus = decision === 'approve' ? 'approved' : decision === 'reject' ? 'rejected' : 'completed';
  if (cloudUrl) await cloudCall({ action: 'report', taskId: job.id, workerId, status: cloudStatus, note });
  job.cloudStatus = cloudStatus === 'approved' ? 'approved_for_human_dispatch' : cloudStatus === 'rejected' ? 'rejected' : 'completed';
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${bindHost}:${port}`);
  if (req.method === 'GET' && url.pathname === '/health') {
    return send(res, 200, { ok: true, node: workerId, mode: 'human_approval_only', boundTo: bindHost, cloudConfigured: Boolean(cloudUrl), physicalActuation: false, shellExecution: false, realPayments: false });
  }
  if (req.method === 'GET' && url.pathname === '/') {
    try { return send(res, 200, await readFile(path.join(root, 'operator.html'), 'utf8'), 'text/html; charset=utf-8'); }
    catch { return send(res, 503, { error: 'Operatör arayüzü bulunamadı.' }); }
  }
  if (req.method === 'GET' && url.pathname === '/v1/jobs') {
    if (!authorized(req, operatorToken)) return send(res, 401, { error: 'Operatör girişi gerekli.' });
    return send(res, 200, { jobs: [...jobs.values()].slice(-100).reverse() });
  }
  const decisionMatch = /^\/v1\/jobs\/([0-9a-f-]{36})\/decision$/i.exec(url.pathname);
  if (req.method === 'POST' && decisionMatch) {
    if (!allowedOrigin(req)) return send(res, 403, { error: 'Cross-origin istek reddedildi.' });
    if (!authorized(req, operatorToken)) return send(res, 401, { error: 'Operatör girişi gerekli.' });
    try {
      const body = await readBody(req);
      const id = decisionMatch[1];
      const job = jobs.get(id);
      if (!job) return send(res, 404, { error: 'Görev bulunamadı.' });
      const decision = validateOperatorDecision(body, job.status);
      await reportDecision(job, decision.decision, decision.note);
      job.status = decision.decision === 'approve' ? 'approved_for_human_dispatch' : decision.decision === 'reject' ? 'rejected' : 'completed';
      job.operatorNote = decision.note;
      job.updatedAt = new Date().toISOString();
      await persist();
      return send(res, 200, { ok: true, job, note: 'Bu işlem fiziksel cihazı çalıştırmaz; yalnızca insan görev kaydını günceller.' });
    } catch (error) { return send(res, error.status || 400, { error: error.message || 'Karar kaydedilemedi.' }); }
  }
  return send(res, 404, { error: 'Not found' });
});

await restore();
server.listen(port, bindHost, () => {
  console.log(`Ajankoy PC Human Bridge listening at http://${bindHost}:${port}`);
  void pollOnce();
  setInterval(() => void pollOnce(), pollIntervalMs).unref();
});
process.on('SIGINT', () => server.close(() => process.exit(0)));
process.on('SIGTERM', () => server.close(() => process.exit(0)));