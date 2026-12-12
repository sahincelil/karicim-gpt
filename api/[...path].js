import a2aHandler from '../lib/api/a2a.js';
import agentHandler from '../lib/api/agent.js';
import analyticsConfigHandler from '../lib/api/analytics-config.js';
import binanceHandler from '../lib/api/binance.js';
import bridgeHandler from '../lib/api/bridge.js';
import chatHandler from '../lib/api/chat.js';
import claudeHandler from '../lib/api/claude.js';
import digitalTwinHandler from '../lib/api/digital-twin.js';
import evolveHandler from '../lib/api/evolve.js';
import geminiHandler from '../lib/api/gemini.js';
import grokHandler from '../lib/api/grok.js';
import healthHandler from '../lib/api/health.js';
import ipfsHandler from '../lib/api/ipfs.js';
import memoryHandler from '../lib/api/memory.js';
import physicalHandler from '../lib/api/physical.js';
import yurtDiscoverHandler from '../lib/api/yurt-discover.js';
import yurtEconomyHandler from '../lib/api/yurt-economy.js';
import yurtHandler from '../lib/api/yurt.js';
import tasksHandler from '../lib/api/tasks.js';

const routes = new Map([
  ['/api/a2a', a2aHandler],
  ['/api/agent', agentHandler],
  ['/api/analytics-config', analyticsConfigHandler],
  ['/api/binance', binanceHandler],
  ['/api/bridge', bridgeHandler],
  ['/api/chat', chatHandler],
  ['/api/claude', claudeHandler],
  ['/api/digital-twin', digitalTwinHandler],
  ['/api/evolve', evolveHandler],
  ['/api/gemini', geminiHandler],
  ['/api/grok', grokHandler],
  ['/api/health', healthHandler],
  ['/api/ipfs', ipfsHandler],
  ['/api/memory', memoryHandler],
  ['/api/physical', physicalHandler],
  ['/api/tasks', tasksHandler],
  ['/api/yurt-discover', yurtDiscoverHandler],
  ['/api/yurt-economy', yurtEconomyHandler],
  ['/api/yurt', yurtHandler]
]);

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export const API_ROUTE_PATHS = Object.freeze([...routes.keys()]);

export default async function handler(req, res) {
  const path = new URL(req.url || '/', 'http://localhost').pathname;
  const target = routes.get(path);
  if (!target) return json(res, 404, { ok: false, error: 'API route not found.' });
  try {
    return await target(req, res);
  } catch (error) {
    if (!res.headersSent) return json(res, Number(error?.status) || 500, { ok: false, error: error?.message || 'Ajankoy API error.' });
    res.end();
  }
}
