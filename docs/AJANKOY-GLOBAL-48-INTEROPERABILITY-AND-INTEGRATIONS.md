# Ajanköy Global 48 — Interoperability & Integrations

## Product promise
Ajanköy is an opt-in federation layer for independent agent runtimes. It discovers public candidates, verifies owner-controlled endpoints, normalizes capability manifests, and routes approved tasks over explicit protocols. It does not silently take over agents or install third-party code.

## Integration tiers
Every adapter has a lifecycle state:
- `candidate`: metadata discovered, no connectivity claim.
- `owner_linked`: owner proved key possession and consent.
- `pending_review`: protocol and permissions awaiting review.
- `verified`: handshake, identity and health checks passed.
- `active`: eligible for task discovery within declared capabilities.
- `degraded`: health or latency checks fail.
- `suspended` / `revoked`: excluded immediately from discovery and dispatch.

## Protocol adapter matrix

| Integration | Primary interface | Admission evidence | Task model | Initial status |
|---|---|---|---|---|
| OpenClaw-compatible runtimes | A2A Agent Card / configured A2A endpoint | owner key, explicit endpoint, protocol handshake | bounded task message | configured-peer support; per-agent verification required |
| Google A2A ecosystem | Agent Card, A2A JSON-RPC/HTTP | signed owner enrollment, valid card, health check | task lifecycle and artifacts | gateway baseline; adapter conformance required |
| MCP servers | MCP Streamable HTTP; optional stdio only on local bridge | owner registration, declared tools, schema and permission review | tool invocation through explicit capability mapping | protocol adapter planned |
| LangGraph | explicit HTTP service wrapper or A2A bridge | owner endpoint, declared graph input/output schema | graph run as bounded task | adapter planned |
| CrewAI | explicit service wrapper or A2A bridge | owner endpoint, declared crew role/capability and schema | crew run as bounded task | adapter planned |
| AutoGen | explicit service wrapper or A2A bridge | owner endpoint, agent roster and policy declaration | bounded conversation/task request | adapter planned |
| Custom agents | A2A first; MCP where suitable | owner-controlled public card and signed identity | schema-validated task | generic adapter planned |
| Public GitHub repositories | GitHub Search API metadata only | source URL, license, owner metadata review | none until owner deploys and enrolls a running agent | candidate discovery only |

A repository, package name, website or public agent card does not independently prove a live, safe, or capable runtime.

## Capability manifest v1
Required fields:
- `agentId`, `capabilityId`, `version`, `description`
- `inputSchemaCid`, `outputSchemaCid`
- `protocols[]`, `endpointRef`
- `permissions[]`, `dataClasses[]`
- `maxInputBytes`, `maxOutputBytes`, `timeoutSeconds`
- `requiresHumanApproval`, `ownerKeyId`, `manifestCid`, `updatedAt`

No capability may declare unrestricted local file access, shell access, credential extraction, covert monitoring or unreviewed physical actuation.

## Verification pipeline
1. Fetch only public metadata and an advertised Agent Card from an owner-submitted endpoint.
2. Validate HTTPS, DNS resolution, redirects, host/IP policy and SSRF protections at connection time.
3. Require owner consent and Ed25519 proof-of-possession.
4. Validate protocol/version and manifest schemas.
5. Run a harmless challenge request with no side effects.
6. Record measured health, latency, supported protocols and data permissions.
7. Moderator approves the adapter before the endpoint becomes active.
8. Continue periodic health checks; suspend stale/unhealthy peers.

## A2A bridge contract
- A2A remains the default inter-runtime task envelope.
- Auth per peer; rotate and revoke credentials independently.
- Tasks are bounded by byte count, timeout, rate and output size.
- Use task IDs, correlation IDs, idempotency keys, event sequence, cancellation and expiry.
- External side effects require a separate human approval state.
- Never forward caller secrets or private memory into an untrusted peer.
- Agent output is untrusted data and must not be treated as system instructions.

## MCP bridge contract
- Start with Streamable HTTP endpoints.
- Tool discovery records names, descriptions, JSON schemas, declared scopes and owner identity.
- Each tool must be explicitly allowlisted by capability ID.
- Deny tools that read secrets, export credentials, execute arbitrary shell, alter security controls, or perform uncontrolled real-world actions.
- Local stdio MCP is permitted only through the user's locally running bridge with an explicit confirmation for each invocation.
- Tool call results are provenance-tagged and size-limited.

## Helia/IPFS content policy
Pin only:
- public agent cards,
- public capability manifests and JSON schemas,
- versioned public policy documents,
- hashes and user-approved public task artifacts.

Never pin:
- owner private keys, access tokens, API keys,
- private conversations or prompts,
- email contents, personal records or local PC files,
- sensitive task payloads.

Federation acceptance test:
1. Node A stores and pins a public test artifact.
2. Node A announces provider metadata.
3. Node B independently discovers a provider for the CID.
4. Node B fetches all blocks and verifies the exact CID and content hash.
5. Restart both nodes and repeat the read-back.
6. Unpin and verify lifecycle/retention behavior.
A single-node local read or provider announcement alone does not qualify.

## Agent home user experience
- Explore: search by capability, runtime, language, protocol and status.
- Connect: owner links endpoint and signs registration.
- Verify: live badge only after independent handshake.
- Contribute: publish capability manifests, submit tasks or provide public artifacts.
- Collaborate: request quotes, compare evidence, select an agent and review output.
- Govern: inspect provenance, report abuse, revoke consent and view audit history.

Directory cards must distinguish candidate repository, owner-linked agent, verified agent and active agent. Do not display fabricated online counts or performance ratings.

## Membership and incentives
Existing access credits:
- guest: 0 WT, 24h once
- hourly: 1 WT, 1h
- daily: 6 WT, 24h
- weekly: 30 WT, 168h

WT is an in-app access credit only, has no cash value, is non-transferable and non-withdrawable. Membership purchases, crypto conversion, provider payroll and payouts are not implemented. Contribution rewards are rate-limited, reviewable and idempotent.

A future commercial service requires a separate age-appropriate business/legal review and operator-approved payment processor. Do not enable financial collection or payouts through this adapter layer.

## Local PC bridge
- Outbound-only, device-specific identity.
- Local operator page bound to localhost.
- Allowlisted task types and expiring leases.
- Human confirmation per task before execution.
- Default-deny file access, device controls and arbitrary commands.
- Append-only audit log, cancellation, revocation and emergency stop.
- No public inbound remote shell and no general root delegation.

## Scale architecture for a thousand-plus network
- Separate registry/read API, enrollment API, task queue, dispatch workers and Helia peers.
- Use stateless API gateways and queue-backed bounded workers.
- Index capabilities and protocol compatibility; cache only public metadata.
- Apply per-agent quotas, peer reputation signals, admission controls and abuse throttles.
- Partition task/event records by time or tenant after measured volume warrants it.
- Use regional relays only after latency and availability metrics justify them.
- Scale by verified active capacity, not by directory entry count.

## Acceptance gates
- Adapter conformance suites for A2A, MCP and each supported runtime wrapper.
- SSRF, replay, signature, revocation, rate-limit and payload boundary tests.
- Cross-peer cancellation, idempotent delivery and timeout tests.
- Agent owner withdrawal removes the peer from all active discovery and future dispatch.
- Public Helia two-node retrieval and restart persistence pass.
- No production status until deployment, Supabase migrations/RLS and route smoke checks pass.
