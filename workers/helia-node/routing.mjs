function isPinnedResult(value) {
  return typeof value === 'boolean' ? value : Boolean(value?.pinned ?? value);
}
export async function announcePinnedCid(helia, cidText, { parseCid, timeoutMs = 30_000 } = {}) {
  if (typeof parseCid !== 'function') throw new TypeError('parseCid must be provided');
  if (typeof helia?.pins?.isPinned !== 'function') throw new Error('Helia pin verification API is unavailable.');
  if (typeof helia?.routing?.provide !== 'function') throw Object.assign(new Error('Configured Helia routers do not support provide().'), { status: 503 });
  const cid = parseCid(String(cidText || ''));
  if (!isPinnedResult(await helia.pins.isPinned(cid))) throw Object.assign(new Error('CID must be pinned locally before provider announcement.'), { status: 409 });
  await helia.routing.provide(cid, { signal: AbortSignal.timeout(timeoutMs) });
  return { cid: cid.toString(), provided: true, router: 'helia.routing.provide' };
}
export async function discoverCidProviders(helia, cidText, { parseCid, limit = 25, timeoutMs = 12_000 } = {}) {
  if (typeof parseCid !== 'function') throw new TypeError('parseCid must be provided');
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) throw new RangeError('limit must be between 1 and 50');
  if (typeof helia?.routing?.findProviders !== 'function') throw Object.assign(new Error('Configured Helia routers do not support findProviders().'), { status: 503 });
  const cid = parseCid(String(cidText || ''));
  const providers = [];
  for await (const provider of helia.routing.findProviders(cid, { signal: AbortSignal.timeout(timeoutMs) })) {
    providers.push({
      id: provider.id?.toString?.() || String(provider.id || ''),
      multiaddrs: Array.isArray(provider.multiaddrs) ? provider.multiaddrs.map((value) => value?.toString?.() || String(value)).slice(0, 10) : [],
      protocols: Array.isArray(provider.protocols) ? provider.protocols.slice(0, 10) : [],
      router: String(provider.router || ''),
      fallback: Boolean(provider.fallback)
    });
    if (providers.length >= limit) break;
  }
  return { cid: cid.toString(), providers, providerCount: providers.length, complete: providers.length < limit };
}
