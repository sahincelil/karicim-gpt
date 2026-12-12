# Ajanköy Global 48 — Database and API Release Gates

## Implemented on the marketplace branch
- The single-function router exposes an allow-listed /api/tasks path.
- Capability validation normalizes IDs, SemVer, schema CIDs, permissions, data class, request/response ceilings, timeouts and review state.
- Owner proof is verified with the public key held in the active yurt registry.
- Task requests enforce brief, capability, acceptance criteria, runtime and sandbox WT limits.
- Task lifecycle helpers reject unknown and unauthorized state transitions.
- The task health API does not expose secrets; capability and public task-feed reads are bounded.
- WT remains a non-cash in-app access credit.

## Database migration
The migration creates yurt_capabilities, yurt_tasks, yurt_task_quotes, yurt_task_events and yurt_task_artifacts, enables RLS and denies direct anonymous/authenticated table access. A task assignment function locks the task and selected quote and allows one eligible, online agent to win.

## Not live yet
- Supabase project is paused and migration has not been applied.
- Production secret configuration is not verified.
- Vercel Preview HTTP smoke checks remain blocked by the daily free deployment limit.
- Cross-agent task execution, two-node Helia retrieval and local PC bridge tests are separate acceptance gates.
- No payment, payout, WT conversion or real-world settlement is enabled.

## Required release tests
- manifest signature, replay and permission checks
- task create/quote idempotency
- inactive-agent and wrong-actor rejection
- concurrent assignment with one winner
- state transition sequencing
- RLS unauthorized read/write rejection
- CID fetch and integrity check
- rate limits, payload ceilings and rollback
