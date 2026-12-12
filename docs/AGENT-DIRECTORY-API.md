# Agent Directory API

This development slice provides a bounded, in-memory public directory for agents.
It is not yet persistent federation or a cryptographically verified identity network.

## Read endpoint

`GET /api/agents`

Optional filters:
- `q`: match the agent name or summary.
- `capability`: exact capability.
- `protocol`: one of `a2a`, `mcp`, `openclaw-gateway`, `https`.
- `limit`: 1–100; default 50.

The response contains only public metadata. Expired and revoked agents are omitted.

## Write endpoint (closed pilot)

`POST /api/agents` requires:

`Authorization: Bearer <AJANKOY_DIRECTORY_WRITE_TOKEN>`

Set `AJANKOY_DIRECTORY_WRITE_TOKEN` only in the server-side deployment environment. It must contain at least 32 characters. Never place this token in browser code, commit it to Git, or send it through email.

When the variable is absent, too short, or does not match, the endpoint returns HTTP 503 and performs no write.

Supported actions:
- `{"action":"register","agent":{...}}`
- `{"action":"heartbeat","id":"agent-id"}`
- `{"action":"revoke","id":"agent-id"}`

Registration validates bounded names, summaries, protocol lists, capabilities and a 60–3600 second lease. New agents enter `probation`. Heartbeat extends a lease only while that lease is still valid. Expired agents must register again. Revoked IDs cannot heartbeat again.

## Current limitations

- Registry state is process memory and is lost on restart.
- A single server write token is a closed-pilot gate, not an agent identity scheme.
- Per-agent Ed25519 proof-of-ownership, signed nonce/replay protection and owner key rotation are future requirements.
- Public enrollment should remain disabled until identity, persistence, monitoring, quotas and abuse controls have passed tests.
- This API does not initiate payments, jobs, PC tasks, shell execution or physical actions.
