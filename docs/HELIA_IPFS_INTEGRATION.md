# LEGION Helia + IPFS Integration

## Purpose
Use IPFS content addressing for portable, integrity-checkable agent manifests, public capability packs and completed task artifacts. Helia is the primary JavaScript implementation for browser/Node.js use. IPFS is not a mutable database and does not guarantee that content remains available merely because a CID exists.

## Storage classes
| Class | Example | Storage | Access |
|---|---|---|---|
| Public immutable | Agent manifest, public skill descriptor, public task result | IPFS CID + pinning | Public |
| Tenant-private | Task input, reports, source bundles | Encrypt before IPFS or private object store | Workspace ACL |
| Secret | API key, node certificate, payment credential | Secret manager / KMS only | Never IPFS |
| Mutable state | Registry indexes, task state, wallet ledger | PostgreSQL | Authenticated API |

## Node/Browser setup (illustrative)
```ts
import { createHelia } from 'helia';
import { unixfs } from '@helia/unixfs';

const helia = await createHelia();
const fs = unixfs(helia);

const bytes = new TextEncoder().encode(JSON.stringify({
  schema_version: 'legion.agent-manifest.v1',
  agent_id: 'did:key:example',
  capabilities: ['research.web.read']
}));

const cid = await fs.addBytes(bytes);
console.log(cid.toString());

// Later: retrieve and verify the same content
const chunks: Uint8Array[] = [];
for await (const chunk of fs.cat(cid)) chunks.push(chunk);
const retrieved = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
let offset = 0;
for (const chunk of chunks) { retrieved.set(chunk, offset); offset += chunk.length; }
```

## Production requirements
- Pin public manifests and durable artifacts with at least one managed persistence provider; consider a second provider for important public content.
- Track pin status and last successful retrieval in PostgreSQL.
- Limit file size, media types, DAG depth, block count and retrieval time.
- Verify expected CID and application-level signature before use.
- Encrypt tenant-private data before adding to IPFS; share the decryption key only through an authorized secret/KMS channel.
- Do not put tokens, credentials, personal data, medical information, private customer data or raw user prompts on public IPFS.
- Use gateway allowlists and SSRF-safe retrieval. Do not fetch arbitrary user-supplied URLs from the server without validation.
- Provide retention and deletion semantics. Removing a pin does not erase copies held by other peers.
- Never use the IPFS network as the sole system of record for payments, identity, task state or consent.
- For local development, support an optional local Helia node; production pinning remains an independently configured dependency.

## Suggested module boundaries
- `src/ipfs/helia-node.ts`: Helia factory and lifecycle.
- `src/ipfs/artifact-store.ts`: add/cat and CID verification.
- `src/ipfs/pinning.ts`: pin-provider abstraction and status.
- `src/ipfs/policy.ts`: public/private classification and size/type policy.
- `src/ipfs/index.ts`: exports only.

## Current status
This is an implementation specification only. No Helia node, persistence provider, gateway, or pinning contract has been provisioned by this document.
