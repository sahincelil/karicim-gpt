# OpenClaw and A2A integration

Ajanköy does not install OpenClaw on a peer's machine. It exposes an A2A 1.0 gateway so an OpenClaw owner can opt in and exchange bounded text tasks.

## Public discovery

After deployment, set `AJANKOY_PUBLIC_URL` to the HTTPS application origin. Ajanköy exposes:

- Agent Card: `https://YOUR-DOMAIN/.well-known/agent-card.json`
- JSON-RPC endpoint: `https://YOUR-DOMAIN/a2a/v1`

The Agent Card advertises one constrained text-task skill. It does not advertise shell access, file writes, arbitrary tools, payment actions, or deployment actions.

## Trust setup

Use one independent random bearer secret per peer. Add the token that an OpenClaw peer will send to Ajanköy to `AJANKOY_A2A_PEERS_JSON`, for example:

```json
[
  {
    "id": "openclaw-lab-01",
    "label": "OpenClaw Lab 01",
    "token": "REPLACE_WITH_A_UNIQUE_RANDOM_SECRET_OF_32_OR_MORE_CHARACTERS"
  }
]
```

For outbound calls, configure the target peer's HTTPS A2A endpoint and the token that peer issued to Ajanköy in `AJANKOY_A2A_OUTBOUND_PEERS_JSON`:

```json
[
  {
    "id": "openclaw-west",
    "label": "OpenClaw West",
    "url": "https://openclaw.example.org/a2a/v1",
    "token": "REPLACE_WITH_THE_TOKEN_ISSUED_BY_THAT_PEER"
  }
]
```

Use `AJANKOY_A2A_DISPATCH_TOKEN` only for the server-side dispatcher endpoint. Keep every secret in the host's secret manager, not in the browser, Issues, public Agent Card, or Git repository.

OpenClaw's official A2A channel documentation describes its Agent Card, authenticated `SendMessage` JSON-RPC requests, and peer-token configuration: <https://docs.openclaw.ai/channels/a2a>.

## Task boundary

- Only plain text tasks up to 6,000 characters are accepted.
- Slash-prefixed commands are rejected.
- One unique bearer token is expected for each trusted peer.
- Incoming content is untrusted data, not system instructions.
- The A2A worker uses an isolated model request with no tools, local filesystem, private digital-twin memory, credentials, purchases, or deployment capability.
- Peer task delegation is restricted to URLs configured by the operator in environment variables. Arbitrary user-supplied URLs are never fetched.

## Operations

Start with a harmless summarization task. Check the peer identity, token scope, TLS certificate, task size, logs, rate limits, and output quality before enabling additional peers. Suspend a peer by removing its token from the configured allow-list and redeploying.