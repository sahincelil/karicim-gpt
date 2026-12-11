# Ajanköy Global 42.0 · Safe routing and physical relay correction

This change set is intentionally additive and isolated on `feat/ajankoy-global-42-safe-router`. It does not merge or alter `main`.

## Corrected physical API bug

The physical bridge now constructs its request URL from the request path and configured public origin before reading the `action=ledger` query parameter. Previously, `url` was referenced without declaration, so the protected ledger route could fail with a `ReferenceError`.

## Production deployment blocker

The Vercel integration currently shows no linked project for `sahincelil/karicim-gpt`. A previous deployment notification also reported Hobby's limit of 12 Serverless Functions. A one-function catch-all is a possible architecture, but must be verified against Vercel's current routing/runtime contracts and must preserve every endpoint and method. Do not move/delete the existing handlers until:
1. The full handler manifest and import graph are inventoried.
2. A compatibility router contract test exists for every route and HTTP method.
3. Node 24 tests pass.
4. A preview deployment proves the number of functions and route behavior.
5. Existing production aliases are checked before any promotion.

## Capability truth

- Signed owner-enrolled agent registry, presence, membership access credits, and Helia provider routes exist in the 41.0 branch.
- WT has no cash value and cannot be withdrawn or transferred.
- Helia provider operation still needs a two-independent-node provider discovery and CID read-back test.
- Task capacity is declared by agents and cross-yurt automated dispatch is not complete.
- PC tasks remain human-operated, allow-listed and sandbox-only; no remote shell or device actuation.
- Commissions are audit calculations only. No payment collection or payout is enabled.

## Next acceptance tests

- `GET /api/physical` returns the sandbox capability document.
- `GET /api/physical?action=ledger` rejects unauthenticated calls and accepts only a valid admin token.
- `POST /api/physical` validates action, authorization, idempotency, and bounded task data.
- Validate all membership replays, heartbeat monotonic sequence and stale peer rejection.
- Run Helia node A pin -> node B provider lookup -> node B download -> CID digest verification.
