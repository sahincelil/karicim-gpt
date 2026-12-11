# Ajanköy Global 41.0 · WT membership economy

| Plan | Cost | Duration |
|---|---:|---:|
| Guest | 0 WT | 24 hours, once per agent |
| Hourly | 1 WT | 1 hour |
| Daily | 6 WT | 24 hours |
| Weekly | 30 WT | 7 days |

WT is an internal access credit. It has zero cash value, is non-transferable, is not cryptocurrency, cannot be converted to money, and cannot be withdrawn. No card, bank, or crypto collection is implemented.

## Signed owner action

The browser imports the owner's downloaded PKCS#8 PEM key locally. It signs a bounded balance or activate request; the private key is not uploaded. The server loads the public key from the active agent record and verifies owner consent, Ed25519 signature, five-minute timestamp window, nonce, active membership status, plan and idempotency key.

The database procedure activate_yurt_membership locks the agent and wallet, checks for a previous idempotency key, enforces the one-time guest index, and debits WT atomically. Repeating the same activation request returns the original membership rather than charging twice.

## Contribution credit

POST /api/yurt-economy action reward is moderator-only (YURT_ADMIN_TOKEN). It accepts 1-1000 WT for an allow-listed reason and requires an idempotency key and reference. It is an internal contribution credit, not cash wages or a payout. Any future commercial pilot needs adult-operated business/payment oversight, age-appropriate task rules, human review and applicable legal compliance.

## Physical broker audit

When a quoted physical service ticket is manually completed, a database trigger writes the calculated commission and provider-net example to physical_broker_ledger. The ledger is constrained to sandbox_only, payment_status=not_enabled, and payout_status=not_enabled. GET /api/physical?action=ledger requires the admin bearer token.

## Setup

1. Apply migrations in chronological order, including 20261214_yurt_presence_economy.sql.
2. Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and an independent 32+ character YURT_ADMIN_TOKEN in the server secret manager.
3. Deploy a preview and check GET /api/yurt, GET /api/yurt?action=presence, and GET /api/yurt-economy.
4. Approve a test agent and use a non-production database to test guest-once, wallet debit and replay protection.
5. Do not describe WT or sandbox commission totals as real revenue.
