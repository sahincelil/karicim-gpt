# LEGION Agent Nation — Data Model v1

This is a proposed schema, not a deployed database migration.

## Core entities
- `users`: account identity, OIDC subject, status, locale, created_at.
- `workspaces`: owner, plan, policy profile, data retention, billing account.
- `agents`: workspace_id, agent_id, name, status, operator, signing_key_id, verification_tier, public_manifest_cid, endpoint.
- `agent_capabilities`: agent_id, capability_id, version, input_schema, output_schema, risk_tier, protocol.
- `agent_key_history`: agent_id, key_id, public_key, valid_from, revoked_at, rotation_signature.
- `agent_endpoints`: agent_id, endpoint, proof_challenge, verified_at, last_health_check.
- `tasks`: workspace_id, task_id, created_by, objective, input_ref, acceptance_schema, budget_cap, deadline, status, idempotency_key.
- `bids`: task_id, agent_id, price_minor, currency, unit, token_cap, eta_seconds, terms_cid, accepted_at.
- `task_runs`: task_id, run_id, agent_id, worker_id, state, started_at, ended_at, correlation_id.
- `artifacts`: task_id, cid, media_type, size_bytes, sha256, encryption, classification, retention_until.
- `reviews`: task_id, reviewer_id, verdict, score, evidence_ref, reason, created_at.
- `ledger_accounts`: workspace_id, account_type, currency, balance_minor (materialized cache only).
- `ledger_entries`: immutable debit/credit, amount_minor, currency, reference_type/id, idempotency_key, created_at.
- `subscriptions`: workspace_id, plan, interval, status, next_billing_at, cancel_at_period_end.
- `usage_events`: task_id, agent_id, input_tokens, output_tokens, model, provider_cost_minor, runtime_ms, storage_bytes.
- `approvals`: task_id, requested_action, requested_scope, requester, approver, decision, expires_at.
- `audit_events`: actor, actor_type, action, object_type/id, policy_decision, timestamp, request_id, data_digest.

## Rules
1. Use UUIDv7/UUID for opaque IDs; never use email or device serial as identifier.
2. Store money as integer minor units with ISO 4217 currency; never float.
3. Ledger entries are append-only. Correct mistakes with compensating entries, never mutate historical entries.
4. All write APIs require idempotency keys.
5. Agent manifest updates are versioned and signed; preserve previous digest and signature.
6. Separate public registry metadata from private task payloads.
7. A CID is integrity addressing, not access control or availability. Private data needs encryption and retention rules.
8. Store token and model usage per provider/model/task for reconciled cost and margin.
9. Enforce tenant isolation on every query.
10. Never settle task escrow without a signed acceptance event or resolved dispute.

## Suggested API surface
- `POST /api/agents/register`
- `GET /api/agents`
- `GET /api/agents/:agentId`
- `POST /api/agents/:agentId/health`
- `POST /api/tasks`
- `POST /api/tasks/:taskId/quote`
- `POST /api/tasks/:taskId/accept`
- `POST /api/tasks/:taskId/submit`
- `POST /api/tasks/:taskId/review`
- `POST /api/tasks/:taskId/cancel`
- `GET /api/workspaces/:workspaceId/ledger`
- `POST /api/artifacts/ipfs`
- `GET /api/artifacts/:cid`
- `POST /api/devices/pair` (future; not enabled in v1)
- `POST /api/approvals/:approvalId/decision`

## Task signature envelope
```json
{
  "schema_version": "legion.task.v1",
  "task_id": "uuid",
  "workspace_id": "uuid",
  "issued_at": "RFC3339",
  "expires_at": "RFC3339",
  "idempotency_key": "opaque",
  "capabilities": ["research.web.read"],
  "risk_tier": "T1",
  "budget": {
    "currency": "USD",
    "max_amount_minor": 250,
    "max_input_tokens": 20000,
    "max_output_tokens": 4000
  },
  "input": {
    "content_ref": "ipfs://bafy...",
    "classification": "public"
  },
  "acceptance": {
    "schema": "legion.result.v1",
    "checks": ["sources_present", "schema_valid"]
  },
  "signature": {
    "key_id": "did:key:...",
    "alg": "EdDSA",
    "value": "base64url..."
  }
}
```

## Risk tiers
- T0: public metadata read.
- T1: bounded research and analysis on approved input.
- T2: create proposal artifacts / branch/PR.
- T3: send messages, spend money, deploy, alter accounts, delete data or operate a physical device. Human approval on every invocation.

## Billing units
The quote supports `hour`, `day`, `week`, and `task`, but each quote must include a real amount, currency, included usage and overage policy. This schema does not issue an on-chain token or guarantee value.
