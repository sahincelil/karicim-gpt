# LEGION Cloud Run — Free-Tier Pilot Plan

**Status:** design and deployment-readiness plan only  
**Target:** Google Cloud Run, request-driven worker, scale-to-zero  
**Budget constraint:** no paid infrastructure or model inference without a separate approval  
**Existing systems:** preserve `sahincelil/karicim-gpt`, Supabase `legion-core-memory`, and all current ChatGPT automations

## Executive decision

Use Cloud Run as an authenticated, request-driven worker endpoint. Trigger it with one Cloud Scheduler job (initially every five minutes) and let Cloud Run scale to zero between requests. This provides a continuously available control path and periodic queue processing; it is **not** a continuously running daemon and does not guarantee sub-five-minute task latency.

Do not use a Cloud Run worker pool or a minimum instance for the free pilot. Those are intended for continuous background consumption and can incur idle/always-on compute charges. Do not claim 24/7 continuous execution until a paid always-on budget is explicitly approved.

## Verified existing state (4 Dec 2026)

- GitHub repository: `sahincelil/karicim-gpt`, default branch `main`.
- Existing app runtime: Node.js ESM, Node >=24, `server.js` listens on `PORT` and binds `0.0.0.0`.
- Existing AI provider routes: OpenAI, OpenRouter, xAI, Claude and Gemini are present in source. Source presence does not prove live credentials or provider connectivity.
- Supabase project: `legion-core-memory`, region `eu-central-1` (Frankfurt), status `ACTIVE_HEALTHY`.
- Supabase schema `legion`: `agent_runs`, `agent_tasks`, `agent_memory`, `audit_events`; all four tables currently report zero rows and RLS enabled.
- The four tables have no RLS policies in the inspected schema. No LEGION Edge Functions were listed. Do not expose the service-role key to browsers or create permissive public policies.
- Existing ChatGPT automations remain separate and active. They are not Cloud Run workers.
- No Google Cloud project, billing account, Cloud Run service, Scheduler job, service account, Workload Identity Federation link, or deploy permission was verified through the connected tools. No Google Cloud deployment was attempted.

## Cost model and free-tier constraints

### Cloud Run

Google's published request-based service free tier (reference pricing region: `us-central1`) includes monthly allowances of:
- 180,000 vCPU-seconds;
- 360,000 GiB-seconds of memory;
- 2 million requests.

The published Cloud Run Jobs free tier includes 240,000 vCPU-seconds and 450,000 GiB-seconds. These allowances are shared at the billing-account level and are not a promise that every region or related service is free. Cloud Run compute beyond the applicable allowance is billed. A minimum instance or instance-based billing charges for idle/lifecycle time; avoid both in the free pilot.

### Cloud Scheduler

Google currently lists three Scheduler jobs per billing account as free. Additional jobs are billed at USD $0.10 per job per 31 days. Billing is per configured job, not per execution. One five-minute schedule therefore remains one Scheduler job, but its Cloud Run invocations still consume compute and requests.

### Other Google Cloud costs

Cloud Build, Artifact Registry storage, outbound network egress, logs/monitoring beyond included allowances, and optional networking products can be billed separately. Keep the container small, avoid VPC connectors and GPUs, set log retention deliberately, and monitor usage. A billing budget alert is a notification, not a hard spending cap.

### Supabase

The current project is healthy, but its subscription tier was not verified. Supabase Free currently advertises 500 MB database storage, 5 GB egress and automatic pausing after seven days of low activity. A periodic queue check may count as activity, but it is not a substitute for confirming plan and usage in the dashboard. Preserve the current project and data; do not create a replacement database.

### Model inference

- OpenRouter Free currently advertises 25+ free models and a 50-request/day plan limit (20 requests/minute); individual free model/provider limits also apply.
- OpenAI API usage is billed separately from a ChatGPT subscription and is token-priced by model. The API is not a zero-cost fallback.
- For the free pilot, set OpenRouter free models as the only enabled inference route. Keep the OpenAI adapter present but disabled until an API key, per-run budget, monthly cap and explicit spend approval exist.
- Never silently fall back from a free model to a paid model. If free inference is unavailable or capped, leave the task queued or mark it blocked with a reason.

Official references:
- Cloud Run pricing: https://cloud.google.com/run/pricing
- Cloud Run billing behavior: https://docs.cloud.google.com/run/docs/configuring/billing-settings
- Cloud Scheduler pricing: https://cloud.google.com/scheduler/pricing
- Supabase pricing: https://supabase.com/pricing
- Supabase free-project pausing: https://supabase.com/docs/guides/platform/free-project-pausing
- OpenRouter pricing and limits: https://openrouter.ai/pricing
- OpenAI API pricing: https://developers.openai.com/api/docs/pricing

## Target topology

```text
GitHub main / reviewed release
          |
          v
Cloud Build -> Artifact Registry
          |
          v
Cloud Run authenticated worker (min instances = 0)
          ^
          | OIDC-authenticated request
Cloud Scheduler (one job, every 5 minutes)
          |
          v
Supabase legion schema
  - claim queued task atomically
  - write run/task status and audit event
  - persist result and idempotency key
          |
          v
Provider adapter
  - OpenRouter free model enabled
  - OpenAI adapter disabled until budget approval
```

Use Cloud Run region `europe-west3` (Frankfurt) as the initial candidate to keep the worker near the existing Supabase `eu-central-1` database. Confirm service availability and compare regional prices before deployment.

## Connectivity and identity requirements

1. A Google Cloud project owned by the user, with an attached billing account. Billing activation is required even when targeting free quotas.
2. Enable Cloud Run, Cloud Build, Artifact Registry, Cloud Scheduler and the required IAM APIs only after confirming the selected project.
3. Create a dedicated runtime service account with only the permissions needed to read/claim tasks and write task results. Create a separate Scheduler caller service account with permission to invoke only this Cloud Run service.
4. Prefer GitHub Actions Workload Identity Federation for deployment. Do not create or store a long-lived Google service-account JSON key in GitHub.
5. Store Supabase URL and service-role key in Google Secret Manager and expose them only to the worker at runtime. Never put secrets in Git, issue text, artifacts, browser code or logs.
6. Add a database migration that creates an atomic task-claim operation and narrowly grants execution to the service role. Keep RLS enabled; do not add anonymous/public table policies.
7. Configure the worker to claim a small bounded batch, use idempotency keys, apply lease/timeout recovery, cap concurrency, and write an audit event for every transition.
8. Configure provider routing with a hard disabled-by-default OpenAI switch and explicit token/request limits. Free-model exhaustion must not trigger paid fallback.
9. Add a billing budget alert and inspect Cloud Billing reports. Remember that alerts do not cap spending.

## Phased rollout

### Phase 0 — prerequisites (no changes made yet)
- Confirm the Google Cloud project ID and billing account.
- Confirm the project is intended for LEGION and is in the user's control.
- Confirm the Supabase subscription tier and current usage.
- Confirm whether the user accepts the requirement to attach billing even while targeting free quotas.

### Phase 1 — isolated deployment scaffold
- Add a separate Cloud Run worker entrypoint and container build definition; do not replace or modify the existing application runtime.
- Add unit tests for authentication, task validation, idempotency, queue claim limits and provider budget gates.
- Add a reviewed GitHub Actions deployment workflow using Workload Identity Federation.
- Build and test a container without deploying to production.

### Phase 2 — database integration
- Review and apply a new additive migration only after checking current schema and policies.
- Use a dedicated service-role secret in the worker; never return it to a client.
- Verify atomic claims, leases, retry limits and audit events with synthetic non-sensitive tasks.

### Phase 3 — private Cloud Run preview
- Deploy with authentication required, minimum instances zero, bounded CPU/memory, maximum instances one, request timeout and concurrency limits.
- Add one OIDC-authenticated Scheduler job only after preview tests pass.
- Verify health, queue claim, failure recovery, idempotency and logs. Do not connect production integrations yet.

### Phase 4 — free inference pilot
- Enable only an OpenRouter free model, with strict daily request limits and no paid fallback.
- Run a small set of synthetic planning/analysis tasks.
- Verify actual token/request usage and provider responses before increasing volume.

### Phase 5 — controlled expansion
- Connect selected LEGION modules one at a time using explicit data contracts.
- Keep publishing, external communications, financial actions, production deployments and permission changes approval-gated.
- Consider always-on worker pools or minimum instances only after the user approves a non-zero recurring budget.

## Acceptance criteria

The pilot is not “live” until all of the following are evidenced:
- Cloud Run preview is deployed in the selected user-owned project.
- Scheduler invokes it using OIDC and cannot invoke unrelated services.
- Worker can claim and finish a synthetic task exactly once in effect, even if delivery is at-least-once.
- Supabase writes are limited to the intended schema and audited.
- OpenRouter free-model calls work; paid fallback is demonstrably disabled.
- Cloud Billing usage and Supabase usage are reviewed after a 24-hour test.
- Existing GitHub main branch, Supabase data, and ChatGPT automations remain intact.

## Current blockers / next user action

The connected tool inventory does not include a Google Cloud deployment connector, and no Cloud Run project or credentials were discovered. The next step is for the user to provide the Google Cloud **project ID** and confirm that billing can be attached while the pilot remains configured for free-tier usage. Do not ask the user to paste service-account keys, API keys or passwords into chat. No cloud resources, secrets, database policies, production deployments or existing automations were changed by this plan.
