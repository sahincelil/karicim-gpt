import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../lib/api/tasks.js';

function response() {
  const headers = {};
  return {
    headers,
    statusCode: 200,
    headersSent: false,
    setHeader(name, value) { headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    end(body) { this.body = body; this.headersSent = true; }
  };
}

test('GET health reports marketplace service readiness without exposing secrets', async () => {
  const res = response();
  await handler({ method: 'GET', url: '/api/tasks?action=health', headers: {} }, res);
  assert.equal(res.statusCode, 200);
  const payload = JSON.parse(res.body);
  assert.equal(payload.product, 'Ajanköy Agent Marketplace');
  assert.equal(payload.databaseConfigured, false);
  assert.equal('SUPABASE_SERVICE_ROLE_KEY' in payload, false);
});

test('GET capabilities reports setup required when the database is unavailable', async () => {
  const oldUrl = process.env.SUPABASE_URL;
  const oldKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    const res = response();
    await handler({ method: 'GET', url: '/api/tasks?action=capabilities', headers: {} }, res);
    assert.equal(res.statusCode, 503);
    assert.equal(JSON.parse(res.body).ok, false);
  } finally {
    if (oldUrl === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = oldKey;
  }
});

test('rejects unsupported task methods', async () => {
  const res = response();
  await handler({ method: 'DELETE', url: '/api/tasks', headers: {} }, res);
  assert.equal(res.statusCode, 405);
});

test('rejects mutating actions without a JSON body', async () => {
  const res = response();
  await handler({ method: 'POST', url: '/api/tasks', headers: {}, body: null }, res);
  assert.equal(res.statusCode, 400);
});

test('task database configuration is not reported as live when Supabase env is absent', async () => {
  const oldUrl = process.env.SUPABASE_URL;
  const oldKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    const res = response();
    await handler({ method: 'GET', url: '/api/tasks?action=health', headers: {} }, res);
    const payload = JSON.parse(res.body);
    assert.equal(payload.databaseConfigured, false);
    assert.equal(payload.status, 'mvp-api-gated');
  } finally {
    if (oldUrl === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = oldKey;
  }
});
