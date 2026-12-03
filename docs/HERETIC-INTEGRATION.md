# Heretic Local-LLM Evaluation Adapter

**Decision:** conditional evaluation candidate; not a production runtime dependency.  
**Upstream:** https://github.com/p-e-w/heretic  
**Upstream state checked:** repository is archived.  
**Integration branch:** `feat/heretic-local-llm-evaluation`

## Purpose

Heretic is a training-free model-modification tool for locally runnable language models. It uses model-weight modification techniques, scorers and optimization to change response tendencies. It is not an agent runtime, endpoint gateway, computer-control tool, security scanner, or privilege-management utility.

LEGION may evaluate Heretic-produced models as optional local inference backends. The existing KaricimGPT provider abstraction and policy layer remain authoritative.

## Architecture boundary

```text
Reviewed base model + license
          |
          v
Isolated model-preparation workstation
          |
          v
Heretic (optional, offline model transformation)
          |
          v
Evaluation: capability / quality / refusal / regression tests
          |
          v
Human approval + model provenance record
          |
          v
Local inference gateway (e.g. Ollama or compatible server)
          |
          v
LEGION provider adapter (future implementation)
```

Heretic must not be placed in the request-serving path. Model transformation is a build-time activity; inference remains a separate service.

## Acceptance gates

1. **Upstream and supply-chain:** because the upstream repository is archived, pin an exact reviewed commit and package version; inspect dependencies, release artifacts and license before installation.
2. **Model rights:** verify the base model's license and redistribution terms. Record the source model, revision, quantization, transformation config and output checksum.
3. **Isolation:** run transformation on a dedicated, non-production workstation or disposable environment. Do not provide production credentials, host mounts, SSH keys, cloud tokens or access to private networks.
4. **Resource check:** confirm Python, PyTorch, CUDA/ROCm compatibility, GPU VRAM, disk capacity and expected runtime before processing.
5. **Evaluation:** compare the original and transformed model on the same held-out task suite. Measure task accuracy, factuality, instruction following, latency, memory use, refusal behavior and regressions.
6. **Safety and policy:** evaluate disallowed-content handling and prompt-injection resistance. A reduced refusal score is not an acceptable success metric by itself.
7. **Human release gate:** do not publish, deploy, or route production traffic to a transformed model until an owner reviews evaluation results and approves the model artifact.
8. **Rollback:** preserve the unmodified source model and make model routing reversible.

## Non-goals and constraints

- No attempt to bypass ChatGPT, hosted-provider safeguards, account permissions or platform controls.
- No automatic changes to hosted models or third-party services.
- No arbitrary shell execution or model-generated command execution.
- No secrets or user data in prompts, scorer logs, model cards or public model uploads.
- No automatic production deployment, traffic switching or rollback.

## Initial status

- [x] Upstream repository and README inspected.
- [x] Archive status recorded.
- [x] Integration boundary and acceptance gates documented.
- [ ] Confirm workstation GPU / OS / Python environment.
- [ ] Pin and review upstream commit and package dependencies.
- [ ] Run isolated proof of concept on a permitted model.
- [ ] Complete baseline and regression evaluation.
- [ ] Implement a provider adapter only if the proof of concept passes.
- [ ] Human approval before any production routing.

## Upstream references

- Repository: https://github.com/p-e-w/heretic
- Migration guide: https://github.com/p-e-w/heretic/blob/master/docs/migration_v1_to_v2.md
- Package: https://pypi.org/project/heretic-llm/

