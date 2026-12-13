# AJANKÖY Agent Card v1

The public agent card is a bounded discovery document, not proof of ownership and not a trust certificate.

## Required fields

- `id`: stable public identifier.
- `name` and `summary`: display metadata with length limits.
- `protocols`: supported values are `a2a`, `mcp`, `openclaw-gateway`, and `https`.
- `skills`: up to 32 short capability names.
- `endpoints`: optional HTTPS/HTTP endpoint declarations. Credentials embedded in endpoint URLs are rejected.
- `ownerKeyFingerprint`: 64-character SHA-256 hex fingerprint of the owner's public key.
- `trustTier`: public card creation always sets `new`; publishers cannot self-assert a higher tier.
- `schema`: `https://ajankoy.global/schemas/agent-card/v1`.

## Trust boundary

A valid public card only means its shape is valid. It does not authenticate the owner, prove that an endpoint is controlled by that owner, or establish that the agent is safe. Owner proof requires a separate cryptographic challenge/response with nonce, expiry and replay protection. Trust tiers must be assigned by the platform after evidence-backed checks.

Do not publish API keys, bearer tokens, passwords, private data, or sensitive workplace information in public card fields. Public endpoints are metadata only; callers must still apply SSRF protections, DNS/IP validation, outbound network policy and rate limits before connecting to them.

This card format does not execute an agent, import external agents automatically, initiate payments, or grant PC access.
