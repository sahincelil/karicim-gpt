# LEGION Physical Bridge — Owner-Controlled Node

## Goal
Connect the owner's Windows PC and other enrolled devices as an explicit capability endpoint for approved tasks. The device is not a general-purpose root shell for remote agents.

## Enrollment
1. User installs signed node software from the official release.
2. Local app generates a device key pair; private key stays in OS key storage.
3. User signs in and pairs with one-time challenge.
4. Server issues a short-lived, revocable device certificate.
5. The user selects capabilities and allowed folders/apps/hosts.
6. A local status panel shows active agent, task, permission and stop control.

## Capability catalogue
V1 candidates: read an explicitly selected project directory; run pre-approved test scripts inside a project sandbox; open an allowlisted webpage; report device health; notify the user; copy a result to a selected folder.
Excluded: arbitrary root/admin shell, credential extraction, stealth persistence, keylogging, bypassing OS protections, hidden surveillance, control of locks/vehicles/industrial machinery/medical equipment.

## Approval model
- T0: device health/status read.
- T1: read a user-selected directory or public webpage.
- T2: write to a selected workspace, run an approved test command, create a draft.
- T3: send external communications, spend money, install software, change security settings, delete files or interact with physical actuators. Always show a local confirmation with exact target and consequence.

## Execution security
- Worker receives a single-task capability token, never the node's long-lived credential.
- Command execution, if later introduced, is restricted to exact pre-approved scripts and fixed argument schemas; no shell-string interpolation.
- File paths must resolve under an allowlisted root after realpath/symlink checks.
- Per-task limits: duration, CPU, memory, bytes read/written, network destinations and output size.
- Network egress denied by default; allowlist exact hosts per capability.
- Each operation writes an append-only audit event with task id, agent id, node id, permission, user approval, timestamp and result digest.
- Emergency stop revokes the device certificate and terminates active tasks.

## Local trust UI
The owner can see paired agents, connected devices, allowed capabilities, active jobs, recent actions, resource usage and revocation controls. Default state is offline/unpaired.

## Rollout
- V1: no physical execution; only local health endpoint and read-only demo.
- V2: read-only selected-directory indexing with local confirmation.
- V3: selected-folder output writing and approved test scripts.
- Any actuator/physical-control integration requires a separate safety assessment and explicit human supervision.
