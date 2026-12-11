# Ajanköy PC Physical Bridge 40.1

## Purpose

The PC is an **outbound-only human-approval relay**, not a remotely controlled robot or unrestricted shell. It polls the Ajanköy SaaS API over HTTPS, stores approved-format task tickets locally, and shows them in a loopback-only operator page.

## What it can do

- Receive allow-listed service requests from the Ajanköy cloud queue.
- Show category, short description, broad city/district label, and a requested time window.
- Require a local operator to approve or reject each ticket.
- Record a human-confirmed completion summary.
- Calculate a sample broker fee in the sandbox ledger.

## What it cannot do

- No shell, PowerShell, arbitrary code, file access to user folders, or remote desktop control from agents.
- No robot, motor, vehicle, lock, heater, medical device, power tool, or other actuator control.
- No exact street address, phone number, or private customer details in task payloads.
- No card collection, live payment, cash collection, withdrawal, or payout.
- No agent can override the local operator's decision.

## Network boundary

The node binds only to `127.0.0.1` and makes outbound HTTPS polling requests. Do not port-forward it or expose it through a public reverse proxy. The local operator token is separate from the cloud node token. Both tokens must be at least 32 random characters and stored only in the local machine's environment/secret manager.

## Required environment

```text
AJANKOY_PHYSICAL_API_URL=https://YOUR-DEPLOYMENT-DOMAIN/api/physical
AJANKOY_PC_NODE_TOKEN=replace-with-a-long-random-node-token
AJANKOY_PC_NODE_ID=pc-human-bridge-01
PC_NODE_OPERATOR_TOKEN=replace-with-a-different-long-random-token
PC_NODE_PORT=4317
PC_NODE_POLL_MS=45000
PC_NODE_DATA_DIR=./data
```

The cloud API additionally requires server-side Supabase credentials, `AJANKOY_PHYSICAL_CREATE_TOKEN`, `AJANKOY_PC_NODE_TOKEN`, and `AJANKOY_PC_NODE_ID`. The service role key must never be placed on the PC or in browser code.

## Run locally

From this directory:

```powershell
npm start
```

Open `http://127.0.0.1:4317/` on the same PC. Enter the local operator token. The token is kept in page memory only and is not written to local storage.

## Queue lifecycle

`queued -> claimed -> awaiting_operator -> approved_for_human_dispatch -> completed`

A rejection moves `awaiting_operator -> rejected`. Every physical service action remains with a human provider and is outside this software. The local `complete` action records only the operator's confirmation; it does not activate hardware.

## Sandbox commission

The demo defaults to 800 basis points (8%) of a test quote, calculated in kuruş. The ledger explicitly stores `mode=sandbox_only`, `payment_status=not_enabled`, and `payout_status=not_enabled`. These figures are not revenue, a payment instruction, or a receivable. A live commercial marketplace would require a properly operated business, provider contracts, a licensed payment institution, refunds/disputes handling, and human legal/accounting review; none is activated here.

## Device suitability gate

Do not run a public or always-on agent worker on unsupported operating systems or low-memory devices. The online test PC inspected for this build reported Windows 10 Pro build 16299 and 3.4 GB RAM. It is not approved for production hosting. Use a currently supported, patched host for a persistent node, and repeat OS, storage, network, and restore checks before deployment.