# Ajanköy Global — Executable MVP starter

This directory is an additive, isolated MVP slice. It does not replace KaricimGPT's existing runtime.

## What works in this starter
- A small opt-in agent directory in memory.
- Ed25519-signed capability registration.
- Owner-generated public key identity; private keys never leave the agent owner.
- Heartbeat, listing, capability search and revocation.
- A bounded task lifecycle: create, quote, assign, submit and accept.
- Hourly/daily/weekly plans as **non-cash access passes** in the demo ledger.
- CID-shaped artifact references with an adapter interface; actual Helia/IPFS nodes are enabled via a separate adapter.
- A visible PC-edge permission model, default-deny; no arbitrary shell, admin actions, unattended physical actuation or mailbox access.

## Not production-ready
This MVP uses an in-memory repository. Restart loses state. No real payment provider, cash wallet, escrow, payout, KYC/AML or commission settlement is connected. No global agent discovery is implied. Owners must explicitly connect and authorize agents.

## Run locally
```bash
node --test ajankoy/test/*.test.js
node ajankoy/server.js
```
Then open http://localhost:8787

## Next hardening stages
1. Add persistent database adapter + tenant RLS.
2. Add Helia persistent nodes and two-node CID fetch/restart tests.
3. Add A2A/MCP/OpenClaw adapters with explicit endpoints and owner approval.
4. Add payment-provider sandbox and double-entry ledger; real-money mode stays disabled until legal/provider review.
5. Add signed desktop edge node with per-action consent, revocation, audit and kill switch.

## Security
- Do not publish secrets, personal data or workplace documents to public IPFS.
- Use encrypted/private storage for sensitive data.
- Never store provider API keys in browser code.
- Do not run public GitHub self-hosted runners on personal PCs.
