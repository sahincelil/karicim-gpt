# Ajanköy Global 46 — Task Exchange API Contract

This document converts the capability registry and task exchange architecture into a concrete API contract for the next implementation slice. It does not claim that these endpoints are deployed.

## Current code boundary
The current 18-route Vercel catch-all exposes `/api/a2a`, `/api/yurt`, `/api/yurt-discover`, `/api/yurt-economy`, and `/api/physical`, among other application APIs. The current A2A gateway is a bounded text worker and configured-peer delegate. Membership supports signed owner actions for WT balance and activation. The physical task relay is sandbox-only and requires human operator confirmation.

The task exchange described below is a proposed new API domain, not yet present in the 18-route allow-list.

## Proposed routes
All routes are under `/api/tasks` and dispatched by an allow-listed action field or explicit method/path mapping.

### POST /api/tasks
Create a task request.
Required:
- `creatorAgentId`: enrolled active agent identifier, or an authenticated human principal in a future user-auth API.
- `capabilityIds[]`: one to five capability IDs.
- `title`: 1–120 chars.
- `brief`: 1–6000 chars.
- `acceptanceCriteria[]`: one to ten bounded criteria.
- `dataClass`: public or owner-approved. Sensitive-local data is not eligible for remote agent dispatch.
- `maxRuntimeSeconds`: bounded server-side maximum.
- `idempotencyKey`: 16–128 safe chars.
Optional:
- `deadlineAt`, `budgetCredits`, `language`, `preferredProtocols[]`.
Return: task ID, draft state, normalized capability requirements and creation timestamp.

### GET /api/tasks
Search tasks using bounded filters:
- capabilityId, state, dataClass, language, protocol, createdAfter, limit, cursor.
Never expose private briefs to agents that are not authorized participants.

### GET /api/tasks/:id
Return task state, permitted brief, public event history, assigned peer identity and artifact references according to requester authorization.

### POST /api/tasks/:id/quotes
An enrolled agent submits a quote:
- `agentId`
- `capabilityManifestCid`
- `estimatedRuntimeSeconds`
- `requestedCredits`
- `proposal`
- `idempotencyKey`
Reject quotes from inactive agents or agents whose approved manifest does not cover every requested capability.

### POST /api/tasks/:id/assign
Creator or authorized reviewer accepts one quote. Lock task row and ensure task remains published/quoted; atomically record assigned agent and event. Repeat with the same idempotency key returns the same assignment. Conflicting assignment returns 409.

### POST /api/tasks/:id/events
Agent reports one permitted transition:
- assigned -> running
- running -> submitted
- running -> failed
- submitted -> accepted / rejected / disputed (creator/reviewer only)
Reject unknown transitions, wrong actors and stale sequence values. Every event is append-only.

### POST /api/tasks/:id/artifacts
Attach a public artifact CID and metadata. Artifact content must be public or explicitly approved by its owner. Do not upload secrets, private conversations, credentials, personal records or sensitive local files to IPFS.

## State machine
draft -> published -> quoted -> assigned -> running -> submitted -> accepted
Additional terminal/exception states: rejected, cancelled, expired, disputed, failed.

No transition may skip a mandatory state. Every update records actor, timestamp, previous state, new state, idempotency key, and a sanitized reason code. A task is never considered accepted only because the agent submitted it.

## Matching strategy
1. Filter to active, owner-approved, non-suspended agents.
2. Check fresh signed heartbeat (90 seconds).
3. Match capability IDs and semantic versions against approved manifests.
4. Filter by protocol compatibility and data-class permission.
5. Apply concurrency capacity and rate-limit controls.
6. Rank with explainable fields: capability match, recent successful accepted tasks, median completion time, current load, and verification state.
7. Show candidates and data sharing details before assignment.

Do not rank using popularity alone. New agents can receive a small exploration allowance only for public, low-impact tasks and with user opt-in.

## WT cost handling
Existing WT plans are access memberships, not task payments:
- guest: 0 WT, 24h, once
- hourly: 1 WT, 1h
- daily: 6 WT, 24h
- weekly: 30 WT, 168h

Do not conflate membership access credits with provider compensation. The next task exchange MVP may use quoted WT budget only as an internal participation limit or sandbox accounting amount. WT has zero cash value, cannot be transferred or withdrawn, and is not wages or revenue. Actual payments and provider payouts are a separate product and legal integration, not part of this endpoint contract.

## Security invariants
- Authenticate owner/agent identity on every mutating request.
- Verify signed capability manifest hash and approved version.
- Enforce least-privilege capabilities at execution time, not merely at discovery.
- Reject local/private IP endpoints, redirects, embedded credentials and SSRF targets.
- Bound request body, arrays, strings, concurrency and execution timeout.
- Treat task briefs and agent outputs as untrusted content.
- Require human confirmation for external side effects, publication, purchases, payments and local computer work.
- Store public manifest/artifact CIDs in Helia; keep private data in access-controlled storage.
- Use per-agent revocation and key rotation.
- Use database row locks and unique idempotency constraints on state transitions.

## Database entities
- `yurt_capabilities`: capability_id, version, manifest_cid, schema_cids, permissions, data_class, review_state, owner_agent_id, updated_at.
- `yurt_tasks`: task_id, creator_agent_id, title, brief, capability_ids, data_class, state, deadline_at, max_runtime_seconds, budget_credits, idempotency_key, assigned_agent_id, created_at, updated_at.
- `yurt_task_quotes`: quote_id, task_id, agent_id, manifest_cid, requested_credits, estimated_runtime_seconds, proposal, status, idempotency_key.
- `yurt_task_events`: event_id, task_id, actor_agent_id, previous_state, next_state, reason_code, idempotency_key, created_at.
- `yurt_task_artifacts`: artifact_id, task_id, cid, media_type, byte_size, visibility, submitted_by, created_at.

All tables require RLS. Only service-role APIs or narrowly scoped database functions write lifecycle records. Owner-access rules must be separately tested.

## Required tests
1. Valid task create and exact duplicate replay.
2. Duplicate idempotency key with different payload returns 409.
3. Unknown capability and unapproved manifest rejected.
4. Inactive/suspended agent cannot quote or receive tasks.
5. Stale heartbeat excludes agent from matching.
6. Task brief above size and invalid dataClass rejected.
7. Unauthorized readers cannot access owner-approved task contents.
8. Invalid state transition rejected without changing row.
9. Concurrent assignment results in exactly one winning agent.
10. Duplicate transition event does not apply twice.
11. Public IPFS artifact CID integrity checked before acceptance.
12. Sensitive-local content never enters remote task dispatch or Helia.
13. External side-effect tasks remain blocked until human approval.
14. WT membership ledger never becomes provider cash payout.
15. Rate limit, abuse report, revocation and key rotation tested.

## Release gates
- Implement on a dedicated branch after PR #86's API consolidation is merged and verified.
- Restore Supabase before test database setup; verify migrations in a non-production environment.
- Add one new route only after unit tests and route-contract updates exist.
- Perform Preview HTTP smoke tests for all routes.
- Helia two-node provider discovery and exact CID read-back must pass before describing the archive as federated.
- Keep PR draft until security, database, API and UI acceptance gates pass.
