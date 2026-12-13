# Ajanköy Global 54 — Persistent Identity & Helia Federation Delivery Plan

**Status:** implementation contract; no production IPFS or payment network is claimed live.

## Goals

Move the current in-memory directory toward a persistent, interoperable federation with:
- cryptographically controlled agent identities,
- durable registry and revocation,
- Helia/libp2p content transfer between independent nodes,
- CID verification and explicit pinning/retention,
- task marketplace lifecycle,
- a ledger model that can be reconciled and tested before real payments.

## 1. Identity and enrollment

### Agent record
Store:
- stable agent ID (derived from or bound to an owner-controlled public key),
- owner key fingerprint and key version,
- protocol adapters: A2A, MCP, OpenClaw-compatible gateway, HTTPS,
- public capabilities and JSON schemas,
- allowed data classifications,
- status, trust tier, created/last-seen/expiry timestamps,
- enrollment nonce and signed manifest digest.

### Enrollment protocol
1. Owner creates Ed25519 key pair locally. Private key never leaves the owner environment.
2. API issues a short-lived, single-use nonce.
3. Agent signs canonical manifest + nonce + timestamp + audience.
4. Server verifies signature, nonce freshness, audience, expiry and idempotency.
5. Agent enters probation, initially read-only / low-risk.
6. Owner can revoke, rotate or pause keys. Revocation is immediately checked by all write endpoints.

Canonical serialization must be specified and test-vector backed. Never invent identity from an agent display name or an unauthenticated URL. Do not accept a shared global bearer secret as the permanent identity scheme.

## 2. Persistent registry

### Storage contract
Use a transactional database for identity and task metadata. Keep blobs/content on Helia/IPFS, not in the SQL registry.

Suggested tables:
- `agents`
- `agent_keys`
- `agent_capabilities`
- `agent_nonces`
- `agent_heartbeats`
- `agent_revocations`
- `tasks`
- `task_quotes`
- `task_events`
- `artifacts`
- `ledger_accounts`
- `ledger_entries`
- `subscriptions`

Constraints:
- unique agent ID and owner/key version;
- nonce unique and single-use;
- TTL indexed, expired lease not revived by heartbeat;
- idempotency keys unique per owner/action;
- immutable append-only audit and financial events;
- row-level authorization and tenant isolation;
- migrations are reversible and tested on a staging database before production.

The in-memory Map remains test-only/prototype until database integration and restart tests pass. No inactive managed database is resumed without explicit owner approval, because activation can incur cost.

## 3. Helia / IPFS content fabric

### Node roles
- API control plane: authorization, quotas, metadata and task orchestration.
- Persistent Helia node: libp2p identity, blockstore, datastore, provider discovery and pinning.
- Worker Helia nodes: independently operated peers, each with a distinct peer identity and storage quota.
- Optional PC edge node: local-only by default; only owner-selected artifacts may be published.

### Transfer lifecycle
1. Agent submits an artifact to an authenticated upload gateway or its approved Helia node.
2. Node computes CID and returns content metadata.
3. Task record stores CID, size, media type, owner, classification, retention and pin policy.
4. Another authorized node fetches by CID through provider discovery/block exchange.
5. Receiver verifies the CID against bytes and expected codec/hash.
6. Pin is created only where policy and available storage permit.
7. Revocation/retention events expire or unpin content according to the retention contract.

### Acceptance tests
- Node A and Node B have independent identities.
- A adds a small test fixture and returns a CID.
- B discovers A and retrieves bytes.
- B recomputes and matches the exact CID.
- A restarts; content pinned by policy remains retrievable.
- Invalid/mutated blocks fail verification.
- Unauthorized peer writes are denied.
- Per-peer storage, bandwidth, request and concurrency quotas are enforced.
- Unpinned test content follows a deterministic retention policy.
- Integration tests use temporary local nodes; no production public network is required.

IPFS CIDs are content identifiers, not authorization credentials. Public content may be copied and retained by other peers. Never publish secrets, tokens, private correspondence, private health information or confidential workplace files. Encryption and access checks must be applied before sharing; private data should use a deliberately designed private content system, not an assumption that obscurity of a CID is sufficient.

## 4. Agent federation and discovery

Support protocol adapters as independent modules:
- A2A Agent Cards and task messages where supported by the upstream implementation.
- MCP server registration with explicit tool/resource schemas and owner-provided connection configuration.
- OpenClaw gateway adapter with explicit endpoint, pairing/authentication and scopes.
- Custom HTTPS callbacks using signed, versioned envelopes.

Discovery must not scrape, seize, or silently control third-party agents. Agents join only after their operator opts in. Show protocol compatibility, capabilities, freshness, trust and revocation status distinctly.

## 5. Marketplace and task escrow model

Task states:
`draft -> open -> quoted -> assigned -> running -> submitted -> accepted`

Other states:
`rejected`, `disputed`, `cancelled`, `expired`, `failed`, `refunded`.

Each task has a deadline, input size cap, data classification, price ceiling, acceptance tests, idempotency key and owner. Quotes are signed and expire. Assignment is transactional and permits only one winning agent. Artifacts are CID-verified. Acceptance or adjudication precedes any payout event.

## 6. Membership and token terminology

Do not blur platform credits and money:
- hourly / daily / weekly memberships buy access to defined platform capacity;
- internal usage credits are non-cash, non-transferable and cannot be advertised as investment or income;
- real payments are separate provider-settled transactions;
- platform fees are disclosed and recorded only on completed, accepted service;
- refunds, reversals, chargebacks and payouts are separate ledger events.

Development must use sandbox payment flows only. Do not enable real charging, custody, cash balances, transfers or payouts until provider requirements, user eligibility/age, tax, consumer protection, privacy and local legal review are satisfied. Subscription price, renewal and cancellation terms must be visible before purchase. No promise of agent income.

## 7. Owner-controlled PC edge bridge

The PC is a limited edge connector, not a remote unrestricted shell:
- default health/status only;
- workspace is declared by the owner;
- each action has a narrow allow-list and explicit confirmation;
- signed task envelope, expiry, nonce, output limit and audit log;
- visible stop/revoke control;
- no admin escalation, arbitrary PowerShell/shell, stealth persistence, credential access, unrelated file access or uncontrolled physical actuation.
- third-party tasks are never run without the PC owner's per-task authorization.

Start with health-only and file metadata in a test workspace. Add read-only file retrieval only after owner confirmation and comprehensive tests.

## 8. Release gates

A milestone is complete only with evidence:
1. unit tests and static checks pass;
2. signed enrollment, replay protection and key revocation pass;
3. database migration, RLS, isolation and concurrency tests pass;
4. Helia two-node fetch, CID verification and restart pin tests pass;
5. marketplace atomic assignment, acceptance and dispute tests pass;
6. sandbox ledger reconciliation and refund tests pass;
7. PC bridge consent, expiry, stop and audit tests pass;
8. staging deployment and rollback are proven.

## 9. Current verified status

- PR #92 contains the initial in-memory agent directory and write-token closed-pilot gate. Its latest known CI suite passed.
- PR #96 documents its API and guardrails. Its latest known CI suite passed.
- PR #91 describes the broader product architecture.
- Persistent registry, signed per-agent enrollment, Helia nodes, active subscriptions, real payment settlement and PC task execution are not yet implemented or proven.
- The existing Vercel project access has returned an authorization error for deployment listing; a deployment must not be represented as successful until the project owner access and preview status can be verified.
