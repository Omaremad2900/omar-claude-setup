---
description: Pre-deployment verification — runs automated checks and a manual review checklist.
---

Run pre-deployment verification for: $ARGUMENTS

## Automated Checks

Run the project's full quality suite in sequence:

| Stack | Commands |
|-------|----------|
| Node/TypeScript | `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build` |
| Python | `ruff check . && mypy . && pytest` |
| Go | `go fmt ./... && go vet ./... && go test ./...` |

Report each result as ✅ passed or 🔴 failed with the error output.

## Manual Review Checklist

After automated checks pass, verify:

- [ ] **Environment variables** — all new env vars documented and set in all environments?
- [ ] **Migrations** — DB schema changes have a migration file? Rollback plan exists?
- [ ] **Breaking changes** — any API contract changes communicated to consumers?
- [ ] **Secrets** — no hardcoded credentials, tokens, or keys in the diff?
- [ ] **Logging** — no sensitive data in log statements?
- [ ] **Dependencies** — any new packages? Are they necessary and well-maintained?
- [ ] **Cross-repo impact** — changes affect other services or clients?
- [ ] **Feature flags** — does this need a flag for safe rollout?

## Deployment Readiness Report

```
Automated: ✅ all passed / 🔴 [N] failed
Manual:    ✅ all clear / 🟡 [N] warnings / 🔴 [N] blockers

Verdict: READY TO DEPLOY / NOT READY — [reason]
```
