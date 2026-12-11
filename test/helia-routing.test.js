import test from 'node:test';
import assert from 'node:assert/strict';
import { announcePinnedCid, discoverCidProviders } from '../workers/helia-node/routing.mjs';
const parseCid = (value) => {
  if (!/^bafy[a-z0-9]{20,}$/.test(value)) throw new Error('Invalid CID');
  return { toString: () => value };
};
test('announces only locally pinned CIDs through the configured Helia router', async () => {
  const calls = [];
  const helia = {
    pins: { async isPinned(cid) { calls.push(['pinned', cid.toString()]); return { pinned: true }; } },
    routing: { async provide(cid) { calls.push(['provide', cid.toString()]); } }
  };
  const result = await announcePinnedCid(helia, 'bafybeigdyrzt5sfp7udm7hu76uhgjovg2q3q4p3s6f4e5r2p7a2b3c4d5e', { parseCid });
  assert.equal(result.provided, true);
  assert.deepEqual(calls.map(([name]) => name), ['pinned', 'provide']);
});
test('refuses provider announcements when local pin verification fails', async () => {
  const helia = { pins: { async isPinned() { return false; } }, routing: { async provide() { assert.fail('must not announce'); } } };
  await assert.rejects(() => announcePinnedCid(helia, 'bafybeigdyrzt5sfp7udm7hu76uhgjovg2q3q4p3s6f4e5r2p7a2b3c4d5e', { parseCid }), error => error.status === 409);
});
test('collects only bounded provider metadata from Helia findProviders iterator', async () => {
  const helia = { routing: { async *findProviders() {
    for (let i = 0; i < 3; i++) yield { id: { toString: () => 'peer-' + i }, multiaddrs: ['/ip4/127.0.0.1/tcp/' + (1000 + i)], protocols: ['transport-bitswap'], router: 'test-router', fallback: false };
  } } };
  const result = await discoverCidProviders(helia, 'bafybeigdyrzt5sfp7udm7hu76uhgjovg2q3q4p3s6f4e5r2p7a2b3c4d5e', { parseCid, limit: 2 });
  assert.equal(result.providerCount, 2);
  assert.equal(result.providers[0].id, 'peer-0');
  assert.equal(result.complete, false);
});
