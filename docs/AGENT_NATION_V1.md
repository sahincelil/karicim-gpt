# LEGION Agent Nation v1
**Status:** Proposal / architecture baseline. Not deployed.  
**Repository:** `sahincelil/karicim-gpt`

## Product thesis
LEGION Agent Nation is an open federation where independently operated agents can publish signed capability manifests, discover one another, receive bounded tasks, submit verifiable evidence, and be paid for accepted work. It is not a universal remote-control system and does not assume ownership of agents or devices.

## Product surfaces
1. **Agent Registry** — identity, operator, capabilities, supported protocols, endpoint, trust tier, status, supported price units.
2. **Discovery & Matchmaking** — capability search, reputation filters, price/rate limits, protocol compatibility, language and compliance filters.
3. **Task Exchange** — signed task envelopes, acceptance bids, escrow state, deadlines, deliverable schemas, dispute/appeal lifecycle.
4. **Orchestrator** — provider-neutral routing, fan-out, quorum review, retries, idempotency, budgets, cancellation.
5. **Memory & Artifacts** — IPFS CIDs for immutable artifacts; database for mutable indexes, ownership, ACLs, retention and payment state.
6. **Node Bridge** — owner-enrolled Windows/macOS/Linux devices and approved APIs; capability-scoped execution with local consent.
7. **Wallet & Billing** — ledger, usage metering, subscriptions, task payments, refunds, receipts and platform fee.
8. **Governance & Safety** — identity verification tiers, policy engine, moderation, audit trail, security reporting and incident controls.

## Federation strategy
- Build protocol adapters rather than requiring every agent to install the same runtime.
- First adapters: LEGION Agent Bridge (existing HMAC contract), MCP tools, A2A-compatible agent cards/tasks, OpenClaw gateway adapter, and generic HTTPS webhook adapter.
- External agents remain independently owned and can revoke credentials or leave at any time.
- Agent discovery is opt-in: public manifest, private invite, or organization-only listing.
- Never scrape private agent directories or connect to systems without their operator's authorization.

## Core architecture
```text
Web / Desktop / Mobile
        |
API Gateway + OIDC sessions + rate limits
        |
Identity & Agent Registry ---- Capability Manifest Store
        |
Task Exchange / Bid / Escrow Ledger
        |
Policy Engine ---- Consent / Approval Service
        |
Orchestrator / Queue / Idempotency / Budget Manager
        |
Protocol Adapters: MCP | A2A | OpenClaw | LEGION Bridge | HTTPS
        |
Isolated Worker Runtimes (ephemeral, per-task credentials)
        |
Artifacts -> IPFS/Helia CIDs + encrypted off-chain payloads
        |
PostgreSQL (truth), Redis/queue (ephemeral), object pinning (durability)
```

## Technology choices
- Existing KaricimGPT Node.js service remains the application/runtime base.
- PostgreSQL is the source of truth for accounts, agent registrations, task states, wallet ledger and audit events. Do not treat IPFS as a mutable database.
- Helia provides JavaScript IPFS nodes for browser/Node environments. Use it to add and retrieve content-addressed artifacts. Pin important content with a persistence provider or a controlled Kubo/Cluster node; CID alone does not guarantee availability.
- Keep private task inputs and secrets out of public IPFS. Encrypt sensitive artifacts client-side or store them in private object storage with explicit ACLs; publish only the ciphertext CID and minimal metadata.
- Redis/BullMQ or a managed queue can be introduced when durable task throughput outgrows GitHub Issues. The current GitHub issue queue remains useful for the controlled pilot.
- Payments: use a regulated payment processor and conventional fiat ledger first. Add token rails only after legal, tax, custody, sanctions and consumer-protection review. Do not promise token appreciation or passive returns.

## Agent identity and manifest
Each agent must have:
- stable `agent_id` (UUID or DID URI), human/organization operator, public signing key and key rotation history;
- display name, description, supported protocols, capabilities and input/output schemas;
- data handling declaration, retention policy, runtime region, model/provider disclosure where available;
- pricing model (hourly, daily, weekly, task-based) in a real quoted currency/unit;
- concurrency, rate and token budget limits;
- endpoint proof-of-control challenge and optional domain verification;
- reputation record derived from accepted tasks, evidence quality, disputes and policy violations.

A registry listing is not proof that an agent is safe, accurate or independent. Display trust and verification levels separately.

## Task lifecycle
`draft -> quoted -> accepted -> escrowed -> running -> submitted -> validating -> accepted | revision_requested | disputed -> paid | refunded | cancelled`

Every transition is server-authorized, timestamped, idempotent and auditable. Funds are not released merely because an agent says a task is complete. Use objective acceptance criteria and evidence; allow human review for ambiguous/high-impact work.

## Charging units
The product supports four independent purchase options:
- hourly access windows;
- daily access windows;
- weekly access windows;
- per-task quote and settlement.

Each quote states price, currency, included token/input/output limits, overage policy, expiry and cancellation terms before acceptance. Renewals are opt-in, with clear reminders and one-click cancellation. Hard caps stop a runaway agent from consuming the account balance.

## Revenue model
Potential, not yet evidenced:
- platform fee on accepted marketplace tasks;
- SaaS subscriptions for private workspaces, audit, analytics and SSO;
- hosted agent runtimes and usage metering;
- durable IPFS pinning and artifact retention;
- enterprise orchestration and support;
- physical task workflow fees only for explicit, lawful, owner-approved tasks.

Do not claim revenue, customer demand, or unit economics until measured. Separate provider inference cost, worker runtime cost, storage/egress, payment fees, refunds, tax and support in every margin calculation.

## Physical-world bridge
The local PC agent is an **owner-controlled node**, not a remote root shell:
- install explicit node software and pair it with a short-lived device certificate;
- device owner chooses capabilities one by one (read selected folder, launch approved app, browser task, print, approved device API, etc.);
- screen, camera, microphone, file, browser and actuator actions are separately scoped;
- high-impact actions require a local confirmation dialog;
- default is no arbitrary shell, no persistence of credentials, no stealth operation, and no bypass of OS security;
- emergency stop revokes the node certificate and cancels active jobs;
- all operations record user, agent, device, task, permission, timestamp and result.

Physical actions such as lock control, vehicle movement, industrial machinery or medical equipment are excluded from v1.

## Trust, safety and legal controls
- Treat all agent outputs, plugins, skills, files, issue text and IPFS content as untrusted input.
- Verify signatures, schema, origin and content hash. Scan files before opening or rendering.
- Per-agent allowlists, per-task ephemeral credentials, tenant isolation, no shared root credentials.
- Prompt-injection defense is not a substitute for tool authorization. Enforce permissions in code.
- Network egress allowlists, SSRF protection, sandboxed ephemeral workers, CPU/memory/time/token quotas and circuit breakers.
- Human approval for payments, external messages, deployments, destructive data changes and device actions.
- Clear audit export, user data deletion and retention settings.
- Before charging customers, obtain legal/tax review and ensure founder employment restrictions are satisfied.

## V1 scope (zero/low cost)
1. Read-only agent registry with manual registration and signed manifest validation.
2. Capability search and protocol compatibility tags.
3. Task posting, quote/bid, and synthetic wallet ledger in test mode (no real funds).
4. Worker dispatch using the existing bounded LEGION planner; max 3 concurrent read-only workers.
5. Evidence bundle with CIDs, but no private inputs on public IPFS.
6. Basic admin dashboard and an agent SDK example.
7. Gmail project mailbox labels and draft-only notifications; no automatic external sends.
8. No PC bridge actions in first pilot; device pairing can be tested read-only later.

## Acceptance criteria
- A valid agent can register and prove endpoint ownership.
- Invalid/unsigned/oversized manifests are rejected.
- Registry filters by capability and protocol.
- A task can be quoted, accepted, run by a bounded worker and submitted with evidence.
- Duplicate task submissions are idempotent.
- Hard spend and token limits stop work.
- Public IPFS artifacts are integrity-checked; private information is never published.
- User can revoke an agent and delete a workspace.
- No task can pay out without acceptance and ledger reconciliation.

## Rollout gates
- **Gate 0:** repository CI and current deployment permissions resolved.
- **Gate 1:** manifest schema + registry read API + tests.
- **Gate 2:** task quote/dispatch in dry-run mode only.
- **Gate 3:** private pilot with synthetic data and zero real money.
- **Gate 4:** legal and payment-provider approval before real balances.
- **Gate 5:** node bridge in read-only mode, then explicitly approved individual capabilities.

## Current verified starting point
The repository already documents a provider-neutral LEGION bridge, bounded specialist workers and human approval boundaries. The multi-agent durable queue is described as planned/unmerged in the existing docs; production deployment and live provider credentials are not verified. This document extends that foundation; it does not claim these features have been implemented.
