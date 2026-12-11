import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { createHelia } from 'helia';
import { unixfs } from '@helia/unixfs';
import { CID } from 'multiformats/cid';
import { announcePinnedCid, discoverCidProviders } from './routing.mjs';
import { FsBlockstore } from 'blockstore-fs';
import { LevelDatastore } from 'datastore-level';
import { sanitizePublicAgentRecord } from './records.mjs';

const port = Number(process.env.PORT || 4317);
const token = process.env.HELIA_NODE_TOKEN || '';
const dataDir = path.resolve(process.env.HELIA_DATA_DIR || './data');
const maxBodyBytes = 512_000;
const rateBuckets = new Map();
const rateWindowMs = 60_000;
const rateMax = 30;

if (token.length < 32) {
  throw new Error('HELIA_NODE_TOKEN en az 32 karakterlik rastgele bir sır olmalı.');
}

await mkdir(dataDir, { recursive: true });
const helia = await createHelia({
  blockstore: new FsBlockstore(path.join(dataDir, 'blocks')),
  datastore: new LevelDatastore(path.join(dataDir, 'datastore'))
});
const files = unixfs(helia);

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.end(JSON.stringify(body));
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ''));
  const b = Buffer.from(String(right || ''));
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

function allowed(req) {
  const match = /^Bearer\s+(.+)$/i.exec(String(req.headers.authorization || ''));
  return Boolean(match && safeEqual(match[1], token));
}

function rateAllowed(req) {
  const now = Date.now();
  const address = String(req.socket.remoteAddress || 'unknown');
  const current = rateBuckets.get(address);
  if (!current || now - current.started >= rateWindowMs) {
    rateBuckets.set(address, { started: now, count: 1 });
    if (rateBuckets.size > 5000) {
      for (const [key, item] of rateBuckets) if (now - item.started >= rateWindowMs) rateBuckets.delete(key);
    }
    return true;
  }
  if (current.count >= rateMax) return false;
  current.count += 1;
  return true;
}

async function readJson(req) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > maxBodyBytes) throw Object.assign(new Error('Payload too large'), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
  catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  if (req.method === 'GET' && url.pathname === '/health') {
    const peers = helia.libp2p.getPeers();
    return send(res, 200, {
      ok: true,
      node: 'ajankoy-helia',
      helia: '7.2.0',
      unixfs: '8.0.9',
      peerId: helia.libp2p.peerId.toString(),
      connectedPeers: Array.isArray(peers) ? peers.length : 0,
      persistentBlockstore: true,
      persistentDatastore: true,
      routing: { provide: typeof helia.routing?.provide === 'function', findProviders: typeof helia.routing?.findProviders === 'function' },
      timestamp: new Date().toISOString()
    });
  }
  const pinRoute = req.method === 'POST' && url.pathname === '/pin';
  const provideRoute = req.method === 'POST' && url.pathname === '/provide';
  const providersRoute = req.method === 'GET' && url.pathname === '/providers';
  if (!pinRoute && !provideRoute && !providersRoute) return send(res, 404, { ok: false, error: 'Not found.' });
  if (!rateAllowed(req)) return send(res, 429, { ok: false, error: 'Rate limit.' });
  if (!allowed(req)) return send(res, 401, { ok: false, error: 'Unauthorized.' });

  if (providersRoute) {
    try {
      const cid = String(url.searchParams.get('cid') || '');
      const rawLimit = Number(url.searchParams.get('limit') || 25);
      const limit = Number.isSafeInteger(rawLimit) ? Math.min(50, Math.max(1, rawLimit)) : 25;
      const result = await discoverCidProviders(helia, cid, { parseCid: CID.parse, limit });
      return send(res, 200, { ok: true, ...result });
    } catch (error) { return send(res, error.status || 400, { ok: false, error: error?.message || 'Provider lookup failed.' }); }
  }

  let input;
  try { input = await readJson(req); }
  catch (error) { return send(res, error.status || 400, { ok: false, error: error.message }); }
  if (provideRoute) {
    try {
      const result = await announcePinnedCid(helia, input.cid, { parseCid: CID.parse });
      return send(res, 200, { ok: true, ...result, note: 'The configured Helia routing layer accepted the provider announcement; public reachability still requires independent peer verification.' });
    } catch (error) { return send(res, error.status || 400, { ok: false, error: error?.message || 'Provider announcement failed.' }); }
  }
  try {
    const record = sanitizePublicAgentRecord(input.record);
    const bytes = new TextEncoder().encode(JSON.stringify(record));
    const cid = await files.addBytes(bytes);
    // Helia pin operations are async iterables: consume the whole stream before reporting success.
    const pinResult = helia.pins.add(cid);
    if (pinResult && typeof pinResult[Symbol.asyncIterator] === 'function') {
      for await (const _event of pinResult) { /* drain pin events */ }
    } else {
      await pinResult;
    }
    const pinnedResult = await helia.pins.isPinned(cid);
    const pinned = typeof pinnedResult === 'boolean' ? pinnedResult : Boolean(pinnedResult?.pinned ?? pinnedResult);
    if (!pinned) throw new Error('CID was stored but pin verification did not return true.');
    return send(res, 201, { ok: true, cid: cid.toString(), pinned, bytes: bytes.byteLength, recordType: record.schema });
  } catch (error) {
    return send(res, 400, { ok: false, error: error?.message || 'Pin failed.' });
  }
});

server.listen(port, process.env.HOST || '0.0.0.0', () => {
  console.log(`Ajankoy Helia node listening on ${port}; peerId=${helia.libp2p.peerId.toString()}`);
});

async function shutdown(signal) {
  console.log(`Received ${signal}; stopping Helia node.`);
  server.close(async () => {
    await helia.stop();
    process.exit(0);
  });
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));