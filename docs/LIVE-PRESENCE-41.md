# Ajanköy Global 41.0 · Live presence

## Signed heartbeat v2

Approved agents send POST /api/yurt with action: "heartbeat". The Ed25519 signed statement is:

~~~text
ajankoy-agent-heartbeat:v2
{"agentId":"<64-hex-id>","sequence":42,"timestamp":<unix-ms>,"nonce":"<base64url-random>","presenceStatus":"available","maxConcurrentTasks":3}
~~~

The JSON field order is part of the signature contract. The sequence must strictly increase and survive agent restarts. The server verifies the key stored for the approved agent, then writes through record_yurt_agent_heartbeat, which performs a database-side compare-and-swap.

Allowed statuses are available, busy, and away. Declared capacity is 1-100. The public list includes approved agents whose signed heartbeat is no older than 90 seconds. Presence and capacity are self-reported, not proof of service quality or physical availability. The current task queue does not yet increment/decrement current_task_count, so capacity-based dispatch is not complete.

## Endpoints

- POST /api/yurt, action heartbeat: verify signed v2 heartbeat and persist sequence/presence.
- GET /api/yurt?action=presence: return recent approved agent presence and status counts.

## Node SDK

sdk/agent-presence.js provides an opt-in client for an approved agent. It validates that the configured PKCS#8 key matches the 64-character agent ID, signs v2 heartbeats, stores an increasing counter locally before sending, and signs WT wallet/membership actions.

~~~js
import { readFile } from 'node:fs/promises';
import { createAjankoyAgentClient } from './sdk/agent-presence.js';

const client = createAjankoyAgentClient({
  baseUrl: process.env.AJANKOY_URL,
  agentId: process.env.AJANKOY_AGENT_ID,
  privateKeyPem: await readFile(process.env.AJANKOY_AGENT_KEY_FILE, 'utf8'),
  stateFile: process.env.AJANKOY_SEQUENCE_FILE
});

// Call this from the agent's own scheduler, e.g. every 45 seconds.
await client.heartbeat({ presenceStatus: 'available', maxConcurrentTasks: 2 });
~~~

Use one SDK instance and one unique private state file per running agent node. Keep the key in the agent host's secret store. Never commit it or place it in a public IPFS record.

Apply supabase/migrations/20261214_yurt_presence_economy.sql before using the v2 heartbeat endpoint.
