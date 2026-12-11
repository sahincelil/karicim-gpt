import a2aHandler from '../lib/api/a2a.js';
import ipfsHandler from '../lib/api/ipfs.js';
import physicalHandler from '../lib/api/physical.js';
import yurtDiscoverHandler from '../lib/api/yurt-discover.js';
import yurtEconomyHandler from '../lib/api/yurt-economy.js';
import yurtHandler from '../lib/api/yurt.js';

const routes = new Map([
  ['/api/a2a', a2aHandler],
  ['/api/ipfs', ipfsHandler],
  ['/api/physical', physicalHandler],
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
