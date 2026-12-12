import test from 'node:test';
import assert from 'node:assert/strict';
import handler, { API_ROUTE_PATHS } from '../api/[...path].js';

const expectedRoutes = [
  '/api/a2a',
  '/api/agent',
  '/api/analytics-config',
  '/api/binance',
  '/api/bridge',
  '/api/chat',
  '/api/claude',
  '/api/digital-twin',
  '/api/evolve',
  '/api/gemini',
  '/api/grok',
  '/api/health',
  '/api/ipfs',
  '/api/memory',
  '/api/physical',
  '/api/tasks',
  '/api/yurt-discover',
  '/api/yurt-economy',
  '/api/yurt'
];

test('one catch-all router exposes all 19 API routes exactly once', () => {
  assert.deepEqual([...API_ROUTE_PATHS].sort(), [...expectedRoutes].sort());
  assert.equal(new Set(API_ROUTE_PATHS).size, 19);
});

test('catch-all router returns a bounded 404 for unknown routes', async () => {
  const headers = {};
  const response = {
    statusCode: 200,
    headersSent: false,
    setHeader(name, value) { headers[name] = value; },
    end(body) { this.body = body; this.headersSent = true; }
  };
  await handler({ method: 'GET', url: '/api/not-a-route' }, response);
  assert.equal(response.statusCode, 404);
  assert.equal(JSON.parse(response.body).error, 'API route not found.');
  assert.equal(headers['Cache-Control'], 'no-store');
});

test('local server imports all migrated API modules from lib/api', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../server.js', import.meta.url), 'utf8');
  const localServerRoutes = expectedRoutes.filter((route) => route !== '/api/health' && route !== '/api/tasks');
  for (const route of localServerRoutes) {
    const name = route.slice('/api/'.length);
    assert.ok(source.includes(`./lib/api/${name}.js`), `server import missing migrated route: ${name}`);
  }
});
