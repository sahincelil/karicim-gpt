# Ajanköy checks

Run from the repository root:

```bash
node --test ajankoy/test/*.test.js
```

These checks cover Ed25519 identity/signatures, signed enrollment, heartbeat replay denial, idempotent task creation, non-cash demo access passes, owner-only acceptance, and default-deny desktop edge policy.
