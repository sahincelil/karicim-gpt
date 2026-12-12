import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import agentHandler from './lib/api/agent.js';
import chatHandler from './lib/api/chat.js';
import memoryHandler from './lib/api/memory.js';
import digitalTwinHandler from './lib/api/digital-twin.js';
import bridgeHandler from './lib/api/bridge.js';
import evolveHandler from './lib/api/evolve.js';
import grokHandler from './lib/api/grok.js';
import claudeHandler from './lib/api/claude.js';
import geminiHandler from './lib/api/gemini.js';
import binanceHandler from './lib/api/binance.js';
import analyticsConfigHandler from './lib/api/analytics-config.js';
import physicalHandler from './lib/api/physical.js';
import a2aHandler from './lib/api/a2a.js';
import yurtHandler from './lib/api/yurt.js';
import yurtEconomyHandler from './lib/api/yurt-economy.js';
import yurtDiscoverHandler from './lib/api/yurt-discover.js';
import ipfsHandler from './lib/api/ipfs.js';
import tasksHandler from './lib/api/tasks.js';
import { runCouncil } from './lib/council.js';

import { heartbeatStatus, startHeartbeat, stopHeartbeat } from './lib/heartbeat.js';
import { memoryHealth } from './lib/memory.js';
import { healthSnapshot } from './lib/health.js';
import { buildAudit } from './lib/audit.js';
import { buildProposals } from './lib/proposals.js';
import { securityHeaders } from './lib/security.js';
import { buildSelfTest } from './lib/selftest.js';
import { buildMaintenanceReport } from './lib/maintenance.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 3000);
const startedAt = Date.now();
function headers(res) { securityHeaders(res); res.setHeader('Access-Control-Allow-Origin', process.env.CORS_ORIGIN || '*'); res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Authorization, X-Bridge-Timestamp, X-Bridge-Signature'); res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS'); }
function send(res, status, body, type = 'application/json; charset=utf-8') { headers(res); res.statusCode = status; res.setHeader('Content-Type', type); res.end(type.startsWith('application/json') ? JSON.stringify(body) : body); }
async function body(req) { const chunks = []; let size = 0; for await (const chunk of req) { size += chunk.length; if (size > 200_000) throw Object.assign(new Error('Request too large'), { status: 413 }); chunks.push(chunk); } const raw = Buffer.concat(chunks).toString('utf8'); req.rawBody = raw; if (!raw) return {}; try { return JSON.parse(raw); } catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); } }
function adapter(req, res, parsedBody) { return { ...res, method: req.method, headers: req.headers, socket: req.socket, url: req.url, status(code) { res.statusCode = code; return this; }, setHeader(name, value) { res.setHeader(name, value); return this; }, end(data) { res.end(data); }, req, body: parsedBody }; }
async function serveStatic(req, res) {
  const requested = req.url === '/' ? '/index.html' : req.url.split('?')[0];
  const pathname = requested === '/yurt' ? '/yurt.html' : requested;
  if (!/^\/(?:index\.html|app\.js|sw\.js|manifest\.webmanifest|icon-192\.svg|icon-512\.svg|analytics\.js|yurt\.html|yurt\.js)$/.test(pathname)) return false;
  try {
    const file = await readFile(path.join(root, pathname.slice(1)));
    const type = pathname.endsWith('.js') ? 'text/javascript; charset=utf-8'
      : pathname.endsWith('.svg') ? 'image/svg+xml'
      : pathname.endsWith('.webmanifest') ? 'application/manifest+json'
      : 'text/html; charset=utf-8';
    send(res, 200, file, type);
    return true;
  } catch { return false; }
}
const server = http.createServer(async (req, res) => { headers(res); if (req.method === 'OPTIONS') return send(res, 204, ''); const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
if ((req.method === 'GET' || req.method === 'POST') && url.pathname === '/api/physical') {
  try {
    const parsed = req.method === 'POST' ? await body(req) : {};
    const context = adapter(req, res, parsed);
    return await physicalHandler(context, context);
  } catch (error) { return send(res, error?.status || 500, { error: error?.message || 'Physical bridge error' }); }
}

if (req.method === 'GET' && url.pathname === '/.well-known/agent-card.json') {
  const context = adapter(req, res, {});
  return await a2aHandler(context, context);
}
if ((req.method === 'GET' || req.method === 'POST') && (url.pathname === '/a2a/v1' || url.pathname === '/api/a2a')) {
  try {
    const parsed = req.method === 'POST' ? await body(req) : {};
    const context = adapter(req, res, parsed);
    return await a2aHandler(context, context);
  } catch (error) { return send(res, error?.status || 500, { error: error?.message || 'A2A gateway error' }); }
}
if ((req.method === 'GET' || req.method === 'POST') && url.pathname === '/api/tasks') {\n  try {\n    const parsed = req.method === 'POST' ? await body(req) : {};\n    const context = adapter(req, res, parsed);\n    return await tasksHandler(context, context);\n  } catch (error) { return send(res, error?.status || 500, { error: error?.message || 'Task API error' }); }\n}\nif ((req.method === 'GET' || req.method === 'POST') && url.pathname === '/api/yurt-economy') {
  try {
    const parsed = req.method === 'POST' ? await body(req) : {};
    const context = adapter(req, res, parsed);
    return await yurtEconomyHandler(context, context);
  } catch (error) { return send(res, error?.status || 500, { error: error?.message || 'Yurt economy API error' }); }
}
if ((req.method === 'GET' || req.method === 'POST') && url.pathname === '/api/yurt') {
  try {
    const parsed = req.method === 'POST' ? await body(req) : {};
    const context = adapter(req, res, parsed);
    return await yurtHandler(context, context);
  } catch (error) { return send(res, error?.status || 500, { error: error?.message || 'Yurt API error' }); }
}
if (req.method === 'GET' && url.pathname === '/api/yurt-discover') {
  const context = adapter(req, res, {});
  return await yurtDiscoverHandler(context, context);
}
if ((req.method === 'GET' || req.method === 'POST') && url.pathname === '/api/ipfs') {
  try {
    const parsed = req.method === 'POST' ? await body(req) : {};
    const context = adapter(req, res, parsed);
    return await ipfsHandler(context, context);
  } catch (error) { return send(res, error?.status || 500, { error: error?.message || 'IPFS API error' }); }
}
 if (req.method === 'GET' && url.pathname === '/api/analytics-config') { const context = adapter(req, res, {}); return analyticsConfigHandler(context, context); } if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ...(await healthSnapshot()), ok: true, name: 'KaricimGPT Body', uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000), memory: await memoryHealth(), heartbeat: heartbeatStatus(), timestamp: new Date().toISOString() }); if (req.method === 'GET' && url.pathname === '/api/body') return send(res, 200, { name: 'KaricimGPT Body', version: 2, capabilities: ['chat', 'agent', 'grok', 'council', 'web-tools', 'persistent-memory', 'versioned-digital-twin', 'heartbeat', 'self-test', 'audit', 'proposals', 'evolve', 'maintenance', 'a2a-gateway', 'owner-approved-agent-yurt', 'github-agent-discovery', 'helia-ipfs-archive', 'human-approved-pc-bridge', 'sandbox-service-broker'], safety: { externalWrites: false, shellExecution: false, secretDisclosure: false }, uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000) }); if ((req.method === 'GET' || req.method === 'POST') && url.pathname === '/api/memory') { try { const parsed = req.method === 'POST' ? await body(req) : {}; const context = adapter(req, res, parsed); return await memoryHandler(context, context); } catch (error) { return send(res, error?.status || 500, { error: error?.message || 'Memory error' }); } } if ((req.method === 'GET' || req.method === 'POST') && url.pathname === '/api/digital-twin') { try { const parsed = req.method === 'POST' ? await body(req) : {}; const context = adapter(req, res, parsed); return await digitalTwinHandler(context, context); } catch (error) { return send(res, error?.status || 500, { error: error?.message || 'Digital twin error' }); } } if (req.method === 'GET' && url.pathname === '/api/evolve') { const context = adapter(req, res, {}); return await evolveHandler(context, context); }
if (req.method === 'POST' && url.pathname === '/api/council') { try { const parsed = await body(req); const context = adapter(req, res, parsed); return await runCouncil(context, context); } catch (error) { return send(res, error?.status || 500, { error: error?.message || 'Council error' }); } } if (req.method === 'POST' && url.pathname === '/api/grok') { try { const parsed = await body(req); const context = adapter(req, res, parsed); return await grokHandler(context, context); } catch (error) { return send(res, error?.status || 500, { error: error?.message || 'Grok bridge error' }); } } if (req.method === 'POST' && url.pathname === '/api/claude') { try { const parsed = await body(req); const context = adapter(req, res, parsed); return await claudeHandler(context, context); } catch (error) { return send(res, error?.status || 500, { error: error?.message || 'Claude bridge error' }); } } if (req.method === 'POST' && url.pathname === '/api/gemini') { try { const parsed = await body(req); const context = adapter(req, res, parsed); return await geminiHandler(context, context); } catch (error) { return send(res, error?.status || 500, { error: error?.message || 'Gemini bridge error' }); } } if ((req.method === 'GET') && url.pathname.startsWith('/api/binance')) { const context = adapter(req, res, {}); return await binanceHandler(context, context); } if (req.method === 'GET' && url.pathname === '/api/self-test') return send(res, 200, await buildSelfTest()); if (req.method === 'GET' && url.pathname === '/api/audit') return send(res, 200, await buildAudit());
if (req.method === 'GET' && url.pathname === '/api/proposals') return send(res, 200, await buildProposals()); if (req.method === 'GET' && url.pathname === '/api/maintenance') return send(res, 200, await buildMaintenanceReport()); if (req.method === 'POST' && url.pathname === '/api/bridge') { try { const parsed = await body(req); const context = adapter(req, res, parsed); return await bridgeHandler(context, context); } catch (error) { return send(res, error?.status || 500, { error: error?.message || 'Bridge error' }); } } if (req.method === 'POST' && (url.pathname === '/api/chat' || url.pathname === '/api/agent')) { try { const parsed = await body(req); const target = url.pathname === '/api/agent' ? agentHandler : chatHandler; const context = adapter(req, res, parsed); return await target(context, context); } catch (error) { return send(res, error?.status || 500, { error: error?.message || 'Runtime error' }); } } if (req.method === 'GET' && await serveStatic(req, res)) return; return send(res, 404, { error: 'Not found' }); });
startHeartbeat({ health: async () => { await memoryHealth(); }, memoryMaintenance: async () => { await memoryHealth(); } });
server.listen(port, '0.0.0.0', () => console.log(`KaricimGPT Body listening on ${port}`));
process.on('SIGTERM', () => { stopHeartbeat(); server.close(() => process.exit(0)); });
process.on('SIGINT', () => { stopHeartbeat(); server.close(() => process.exit(0)); });