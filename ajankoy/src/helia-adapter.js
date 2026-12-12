/**
 * Helia content adapter contract.
 * Plug a persistent Helia + UnixFS node into this interface in the next release.
 * The MVP only accepts an externally produced CID reference; it does not
 * claim to run a Helia node or guarantee provider discovery.
 */
export function createHeliaAdapter({ add, get, pin, unpin } = {}) {
  if (![add,get,pin,unpin].every(fn=>typeof fn==='function')) {
    return {
      mode:'not_configured',
      async put() { throw Object.assign(new Error('helia_not_configured'),{status:503}); },
      async get() { throw Object.assign(new Error('helia_not_configured'),{status:503}); },
      async pin() { throw Object.assign(new Error('helia_not_configured'),{status:503}); },
      async unpin() { throw Object.assign(new Error('helia_not_configured'),{status:503}); }
    };
  }
  return {
    mode:'configured',
    async put(bytes, options) { return add(bytes,options); },
    async get(cid, options) { return get(cid,options); },
    async pin(cid) { return pin(cid); },
    async unpin(cid) { return unpin(cid); }
  };
}
