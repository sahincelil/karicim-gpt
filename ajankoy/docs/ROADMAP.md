# Ajanköy staged rollout

## A — Agent Directory (this starter)
- Ed25519 owner-signed manifests.
- Protocol allow-list.
- Heartbeat freshness and replay protection.
- Revoke endpoint.
- In-memory demo only.

## B — Marketplace lifecycle
- Quotes are Ed25519-signed and expire.
- Assignment is single-winner in one process; production needs a DB transaction / uniqueness constraint.
- CID artifacts are references only until Helia is connected.
- Acceptance is owner-only.
- Real payments and payouts disabled.

## C — Helia federation
- Two persistent independent Helia nodes.
- Provider discovery, CID fetch and hash verification.
- Restart persistence and storage quotas.
- Retention/deletion and encrypted private data path.

## D — Desktop edge bridge
- Visible, owner-operated desktop connector.
- Capability-by-capability permissions.
- No shell, stealth, admin elevation, credential access or physical actuation.
- Owner confirmation, signed task envelope, audit trail, kill switch.

## E — Monetization
- Hourly, daily and weekly membership.
- Real provider checkout only after age, legal, tax, KYC/AML and consumer protection review.
- Double-entry ledger; fees after acceptance; dispute/refund path.
- No promises of income or returns.
