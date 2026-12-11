# Helia provider routing 41.0

The separate workers/helia-node service uses Helia 7.2.0 and UnixFS 8.0.9 with a durable filesystem blockstore and Level datastore.

## Endpoints

- POST /pin: validate and store an allow-listed public agent metadata record, drain the entire pins.add() async iterator, then verify pins.isPinned(cid).
- POST /provide: accept a CID only if pins.isPinned(cid) returns true, then call helia.routing.provide(cid).
- GET /providers?cid=<CID>&limit=25: query helia.routing.findProviders(cid) and return at most 50 bounded provider records.
- GET /health: report peer ID, connected peers, durable storage and whether the configured Helia router exposes provide and findProviders.

Every mutating/read routing route requires the Helia bearer token and is rate limited. Only public allow-listed metadata is accepted for pinning. Do not send owner keys, private prompts, conversations, customer details, or credentials to IPFS.

## Important verification boundary

The methods are Helia routing interfaces, but provider discovery/advertisement depends on which routers and libp2p services are configured. A successful provide() call means the configured routing layer accepted the request, not that another independent peer downloaded the content. Acceptance requires two separately deployed nodes, a successful provider lookup on the second node, and a CID integrity/read-back test. This repository branch has not yet passed that public two-node test.

Official interface reference: https://ipfs.github.io/helia/interfaces/helia.Router.html
