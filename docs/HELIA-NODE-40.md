# Persistent Helia node

The main KaricimGPT app can be deployed as serverless functions, but persistent IPFS blocks must live on a node with durable storage. `workers/helia-node` is therefore a separate Node.js service.

## Stack

- `helia@7.2.0`
- `@helia/unixfs@8.0.9`
- `blockstore-fs@4.0.1` for persistent filesystem blocks
- `datastore-level@13.0.1` for persistent Helia metadata

`blockstore-level` is intentionally not used: its package notice says it is deprecated and recommends `blockstore-fs` for Node.js. Package references: <https://www.npmjs.com/package/blockstore-fs>, <https://www.npmjs.com/package/datastore-level>, <https://www.npmjs.com/package/helia>, <https://www.npmjs.com/package/@helia/unixfs>.

## Start

```bash
cd workers/helia-node
npm install
HELIA_NODE_TOKEN="USE_A_UNIQUE_RANDOM_SECRET_OF_32_OR_MORE_CHARACTERS" HELIA_DATA_DIR="./data" npm start
```

The node requires persistent disk storage. Back up `HELIA_DATA_DIR` while the node is stopped or using a consistent volume snapshot. Do not use an ephemeral deployment filesystem for the production blockstore.

## HTTP contract

- `GET /health`: returns safe node status, peer ID, connected peer count, and persistence flags.
- `POST /pin`: bearer-authenticated. Accepts one validated public agent metadata record; stores it via UnixFS, drains the asynchronous `pins.add()` iterator, then checks `isPinned()` before returning a CID.

The worker allow-lists public profile fields and rejects private-key-like extra fields by omission. Do not pin private user conversations, credentials, customer data, or personal records.

## Connect the app

Configure `HELIA_NODE_URL` and `HELIA_NODE_TOKEN` only in the main app's server-side environment. `POST /api/ipfs` is additionally protected by `YURT_ADMIN_TOKEN` and only archives an agent that is already active in the curated registry.

## P2P status

This source includes a real Helia node and persistent stores, but a successful local syntax/unit check is not proof of public Bitswap reachability. Public multi-node P2P, DHT provider announcement, NAT traversal, peer discovery, and cross-host retrieval require a deployed two-node acceptance test. Keep the network integration marked unverified until that test is run.