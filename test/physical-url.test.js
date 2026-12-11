import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('physical handler parses request URL before checking the ledger action', async () => {
  const source = await readFile(new URL('../api/physical.js', import.meta.url), 'utf8');
  const handlerStart = source.indexOf('export default async function handler(req, res) {');
  assert.notEqual(handlerStart, -1, 'default handler must exist');
  const handler = source.slice(handlerStart);
  assert.match(handler, /const requestUrl\s*=\s*new URL\(req\.url/);
  assert.match(handler, /requestUrl\.searchParams\.get\('action'\)\s*===\s*'ledger'/);
  assert.doesNotMatch(handler, /url\.searchParams/);
});

test('physical ledger remains admin-gated and sandbox-only', async () => {
  const source = await readFile(new URL('../api/physical.js', import.meta.url), 'utf8');
  assert.match(source, /timingSafeBearer\(req, process\.env\.YURT_ADMIN_TOKEN\)/);
  assert.match(source, /mode:\s*'sandbox_only'/);
  assert.match(source, /realPayments:\s*false/);
  assert.match(source, /physicalActuation:\s*false/);
});
