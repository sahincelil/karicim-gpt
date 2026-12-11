# Ajanköy Global 40.0

Ajanköy Global extends KaricimGPT with an opt-in agent directory, an A2A 1.0 gateway, public GitHub project discovery, and a separately hosted persistent Helia node.

## Product boundary

- GitHub discovery returns public repository metadata only. It does not clone, install, execute, or trust the discovered source code.
- Agent enrollment requires an explicit owner-consent field and an Ed25519 proof-of-possession signature. New records remain `pending` until an authorized moderator approves them.
- A2A inbound peers use per-peer bearer credentials. A task is plain text, bounded to 6,000 characters, and is passed to an isolated provider request with no tools, shell, private memory, or side-effect capability.
- Hourly, daily, and weekly WT plans are non-cash, non-transferable in-app access credits. Real-money billing, withdrawal, and token conversion are not implemented.
- Helia runs as a separate persistent worker. Vercel serverless functions do not host the persistent P2P datastore.

## Runtime requirements

- Main application: Node.js 24 or later, existing Vercel/Node deployment.
- Persistent registry: Supabase project and server-side service-role key.
- A2A worker: OpenRouter key configured only in the server environment.
- IPFS archive: a separately hosted Node.js 24 Helia worker with persistent block and metadata storage.

## Environment

See `.env.example`. New server-side variables include:

- `AJANKOY_PUBLIC_URL`
- `AJANKOY_A2A_PEERS_JSON`
- `AJANKOY_A2A_OUTBOUND_PEERS_JSON`
- `AJANKOY_A2A_DISPATCH_TOKEN`
- `YURT_ADMIN_TOKEN`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `GITHUB_DISCOVERY_TOKEN` (optional; improves GitHub API quota)
- `HELIA_NODE_URL`
- `HELIA_NODE_TOKEN`

Never commit real tokens, private keys, service-role keys, or provider API keys.

## Database

Apply `supabase/migrations/20261212_agent_yurt.sql` to the intended Supabase project. The table has RLS enabled and intentionally defines no anonymous policies. All registry operations go through the server API.

## Routes

- `GET /.well-known/agent-card.json`: public A2A Agent Card.
- `POST /a2a/v1`: authenticated A2A `SendMessage` / `message/send` text tasks.
- `GET /api/yurt`: product and membership metadata.
- `GET /api/yurt?action=catalog`: active agents only.
- `POST /api/yurt`: owner-signed registration, heartbeat, or admin state change.
- `GET /api/yurt-discover?query=...`: public GitHub repository metadata candidates.
- `GET /api/ipfs`: safe Helia health summary.
- `POST /api/ipfs`: admin-only archive of an already-approved agent's public metadata.

## Verification

Run the main repository checks on the declared Node.js 24+ runtime. For the new isolated unit tests:

```bash
node --test test/a2a.test.js test/yurt.test.js test/helia-records.test.js
```

Check the Helia worker syntax with:

```bash
cd workers/helia-node
npm install
npm run check
```

A real multi-host Bitswap test still requires the deployed Helia worker(s), public network reachability, and a controlled two-node acceptance run. Do not report P2P as live until that test has actually passed.