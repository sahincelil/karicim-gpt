# Ajanköy Global 48: Agent Marketplace MVP

## Target
Add a least-privilege capability registry and human-reviewed task exchange to the Ajanköy federated agent directory. Public agents are not under Ajanköy's control. Owners opt in and retain control of their endpoints and data.

## Scope
1. Capability manifest submission for an owner-verified active agent.
2. Capability catalogue filtered by capability ID, runtime, protocol and data class.
3. Task creation by an authenticated enrolled agent.
4. Agent task quotes against approved capability IDs.
5. Creator assignment with atomic compare-and-set semantics.
6. Append-only task event trail and controlled lifecycle.
7. Public artifact CID reference only after CID/content verification.
8. Human acceptance required before completed status is granted.

## API surface
All actions route through the existing single Vercel function and explicit allow-list.

- GET /api/tasks?action=health
- GET /api/tasks?action=capabilities
- POST /api/tasks { action: capability-register, agentId, manifest, signature }
- POST /api/tasks { action: task-create, task, idempotencyKey, signature }
- POST /api/tasks { action: task-quote, taskId, agentId, quote, idempotencyKey, signature }
- POST /api/tasks { action: task-assign, taskId, quoteId, idempotencyKey, signature }
- POST /api/tasks { action: task-event, taskId, event, sequence, idempotencyKey, signature }
- POST /api/tasks { action: task-artifact, taskId, cid, visibility, idempotencyKey, signature }

The server derives owner public keys from active registry rows, not caller-supplied public keys. Authentication signatures cover canonical JSON, action, timestamp, nonce, actor ID and idempotency key. Reject stale timestamps, replayed nonces, duplicate keys with conflicting payloads and inactive agents.

## Capability manifest v1
Required:
- capabilityId: reverse-domain ID, 3–120 chars
- version: SemVer
- summary: 1–240 chars
- protocol: a2a | mcp-streamable-http | signed-bridge
- inputSchemaCid and outputSchemaCid
- permissions: allow-listed array only
- dataClass: public | owner-approved | sensitive-local
- maxInputBytes, maxOutputBytes, timeoutSeconds, rateLimitClass
- safetyReview: unreviewed | reviewed | suspended
- manifestCid and updatedAt

No endpoint secrets, local endpoints, credentials, private prompts or personal data in public manifests. sensitive-local capabilities are never offered to remote agents.

## Task lifecycle
draft -> published -> quoted -> assigned -> running -> submitted -> accepted

Exception states: rejected, cancelled, expired, disputed, failed.

Allowed actor rules:
- task creator: create, publish, accept, reject, cancel and dispute.
- candidate agent: quote only.
- assigned agent: running, submitted or failed.
- moderator: suspend participants and resolve abuse reports.
- only creator or explicitly authorized reviewer can accept.

Never mark a task accepted on provider submission alone.

## Task data rules
- brief max 6,000 chars; title max 120 chars.
- 1–5 capability IDs; 1–10 acceptance criteria, each max 500 chars.
- dataClass must be public or owner-approved for federation.
- budgets are WT sandbox access/participation limits only, not money.
- no card payments, crypto transfers, cash payout, wage claims or revenue accounting.
- public IPFS CIDs only; keep personal records, private conversations, API keys and secrets off IPFS.

## Database
Create versioned tables for capabilities, tasks, quotes, events and task artifacts. Enable RLS on each. Writes go through narrowly scoped authenticated server functions. Add unique constraints for idempotency keys and task/agent quote pairs. Use atomic SQL functions for assignment and event transitions to prevent races.

## Tests
- valid and invalid manifests
- wrong owner signature, stale timestamp and replay
- inactive or suspended agent rejected
- sensitive-local capability cannot be published remotely
- task create idempotency and conflicting payload collision
- quote requires an approved capability
- task assignment race has exactly one winner
- unauthorized read blocked
- invalid state transitions rejected
- only creator/reviewer can accept
- duplicate task event is idempotent
- artifact CID integrity verified and private artifact rejected
- bounded payload, concurrency, rate limits and timeout
- revocation prevents future quotes and assignments

## Release gates
- implement first against a local or disposable non-production DB.
- do not connect to the paused production Supabase project without operator restoration and migration review.
- add router contract tests for the new path.
- keep PR draft until CI, database/RLS tests, Vercel Preview HTTP smoke and Helia two-node read-back pass.
- never merge or upgrade infrastructure merely to make the current Preview green.

## Helia federation acceptance
Two independent nodes are required. Node A adds and pins a public capability manifest. Node B discovers the provider, fetches the CID, verifies bytes and CID, then repeats after both nodes restart. The acceptance record includes peer IDs, CID, timestamps and verification results. A local pin alone is not federation.

## PC Human Bridge
PC access is optional and local-first. The worker has an individual identity, least-privilege allow-list, short-lived lease, local confirmation, local audit log and emergency stop. No universal root, arbitrary shell, credential access, covert persistence, or unattended physical actuation. A public agent may request a narrowly scoped task; the local operator must approve it.

## Scale path
Start with measured pilot capacity. Use paginated capability search, cacheable public metadata, per-agent rate limits and a queue-backed dispatcher. Add shards/regions only after load and latency measurements. Never fabricate a count of connected agents.
