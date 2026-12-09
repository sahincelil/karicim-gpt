# LEGION REALWORLD — Cloud Run MVP

## What this deployment creates

A **private** Cloud Run service from the existing KaricimGPT Node.js application. Deployment is manual-only through GitHub Actions and requires the explicit `confirm_deploy=true` input.

Defaults:
- Region: `europe-west1`
- Service: `legion-realworld`
- Request-based billing, scale-to-zero
- 1 vCPU, 512 MiB memory
- Minimum instances: 0; maximum instances: 1
- Private ingress authorization: unauthenticated access is disabled
- Runtime AI provider: automatic fallback; provider credentials are not embedded in source

## Required GitHub configuration

Repository variables:
- `GCP_PROJECT_ID`: an existing Google Cloud project ID
- `GCP_REGION`: optional; defaults to `europe-west1`
- `CLOUD_RUN_SERVICE`: optional; defaults to `legion-realworld`
- `OPENROUTER_SECRET_NAME`: optional Secret Manager secret name

Repository secrets:
- `GCP_WORKLOAD_IDENTITY_PROVIDER`: Workload Identity Provider resource name
- `GCP_SERVICE_ACCOUNT`: deployment service-account email

Use GitHub OIDC / Workload Identity Federation. Do not store a long-lived service-account JSON key in GitHub. The Google Cloud project owner must configure federation and grant only the roles needed for source build and Cloud Run deployment. The Cloud Run runtime identity needs Secret Manager Secret Accessor only if an AI secret is attached.

If `OPENROUTER_SECRET_NAME` is set, the workflow maps that Secret Manager secret to `OPENROUTER_API_KEY`. If it is omitted, the service can start and serve health endpoints, but chat will return a provider-not-configured response until an approved server-side provider secret is added.

## Persistence limitation

The existing memory and digital-twin modules use file-backed storage. Cloud Run instances have an ephemeral writable filesystem; the workflow places these files under `/tmp` to avoid pretending that local files are durable. Data written there can disappear when an instance is replaced or scaled down. Do not store sensitive or important long-lived user data until a durable database is configured and verified.

## Cost and safety

Cloud Run has a monthly free tier, but **this does not guarantee a zero bill**. Cloud Build, Artifact Registry, network egress, other Google Cloud services, and usage beyond free quotas may incur charges. Maximum instances limits concurrency capacity, not total monthly spend. Billing must be monitored by the project owner; budget alerts are alerts, not hard spending caps.

This workflow does not create a Google Cloud project, enable billing, create service accounts, create Secret Manager secrets, or change IAM. Those steps must be completed by an authorized project owner. Do not add credentials to chat, issues, commits, or logs.

The service is private by default. Do not change it to public until authentication, abuse controls, data handling, and cost controls have been reviewed.

## Deployment procedure

1. The authorized project owner configures GitHub OIDC federation and the variables/secrets above.
2. Confirm the Cloud Build, Artifact Registry, and Cloud Run APIs and narrowly scoped IAM permissions are ready.
3. Open **Actions → Deploy LEGION to Cloud Run → Run workflow**.
4. Select `confirm_deploy=true` only after reviewing the project's billing status and permissions.
5. Verify the service using an authenticated request from an authorized operator.
6. Run authenticated smoke tests for `/health`, `/api/body`, and `/api/self-test`.
7. Configure a durable memory backend before relying on persistent memory.

## Current verification state

The repository's CI and maintenance workflows have passed on the existing main commit. This Cloud Run workflow is a deployment scaffold; it has not been executed because no Google Cloud project ID or Workload Identity connection is available in the connected tools. A successful GitHub CI run does not prove a Cloud Run deployment.
