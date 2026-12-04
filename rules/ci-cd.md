---
description: On-demand rule - loads only for matching files. See CLAUDE.md rule index.
paths:
  - ".github/workflows/**"
  - "**/*.yml"
  - "**/*.yaml"
  - "**/Jenkinsfile"
---

# CI/CD Pipeline Standards

## Philosophy

- CI is the safety net — every push must run the full check suite automatically.
- CD is a one-button (or zero-button) operation — humans approve deploys, machines execute them.
- Fail fast: lint and type-check run before tests, tests run before build, build runs before deploy.
- Every environment (dev, staging, prod) is deployed from the same artifact — no environment-specific builds.

## GitHub Actions Structure

- One workflow per concern: `ci.yml` (check + test), `deploy.yml` (deploy), `release.yml` (tag + changelog).
- Never put deployment logic in `ci.yml` — keep check and deploy pipelines separate.
- Use `workflow_call` to share reusable logic between workflows — not copy-pasted YAML.
- Pin all third-party actions to a full SHA, not a tag (`uses: actions/checkout@abc1234`). Tags are mutable.
- Cache aggressively: `node_modules`, pip packages, Gradle cache. Cache key must include the lockfile hash.

## CI Pipeline — Required Stages (in order)

```yaml
# Every PR must pass all of these before merge
1. Install dependencies
2. Type-check       (tsc --noEmit / mypy / cargo check)
3. Lint             (eslint / ruff / clippy)
4. Unit tests       (jest / pytest / cargo test)
5. Integration tests (if applicable)
6. Build            (next build / docker build)
7. Security scan    (npm audit --audit-level=high / trivy)
```

- Never skip any stage to save time — fix the underlying issue.
- Parallelise independent stages (lint + type-check can run concurrently).
- Test reports must be published as job summaries — not buried in logs.

## Secrets Management

- Never hardcode secrets in workflow files — use GitHub Actions Secrets (`${{ secrets.KEY }}`).
- Environment-specific secrets go in environment-scoped secrets (Settings → Environments), not repo-level.
- Rotate secrets on every team member departure.
- Audit secret usage quarterly — remove secrets no longer referenced in any workflow.
- Never print secrets in logs — mask them with `::add-mask::${{ secrets.KEY }}` if you must echo.

## Environments & Deployment Gates

- Three environments minimum: `development`, `staging`, `production`.
- Staging must be a mirror of production (same infra size, same DB schema, same env vars except endpoints).
- Production deployments require: CI pass + manual approval from a designated reviewer.
- Use GitHub Environments with required reviewers for prod — never auto-deploy to prod on push.
- Deployment must be atomic: blue-green or rolling, never in-place replacement that causes downtime.

## Docker in CI

- Build images in CI, push to registry, deploy the image tag — never rebuild on the server.
- Tag images with both the Git SHA and the branch/tag: `app:main-abc1234` and `app:latest`.
- Use multi-stage builds to produce lean production images (see `rules/docker.md`).
- Scan every built image with `trivy` or `grype` before pushing to registry.
- Never push images with HIGH or CRITICAL CVEs to production registry without documented exception.

## Release Workflow

- Use semantic versioning: `MAJOR.MINOR.PATCH`.
- Automate changelogs from conventional commits (`release-please`, `semantic-release`).
- Tag releases in Git — the tag is the source of truth, not a manual version bump.
- Release artifacts (binaries, Docker images) must be attached to the GitHub Release.
- Production deploys pull the release tag, not `main` — `main` is always deployable but not always deployed.

## Branch Strategy

- `main` — always deployable, protected, requires PR + CI pass.
- `feat/`, `fix/`, `chore/` — feature branches, short-lived (days, not weeks).
- `release/` — release branches for stabilization if using GitFlow.
- No direct commits to `main` — ever.
- Branch protection rules: require status checks, require reviews, no force-push, no deletion.

## Rollback

- Every deployment must have a documented rollback procedure before it goes out.
- Container deploys: rollback = deploy previous image tag (< 2 min).
- Database migrations: write a rollback migration before the forward migration.
- Feature flags: use them to decouple deploy from release — turn off without a redeploy.
- Keep the last 3 production images in the registry at all times.

## Monitoring After Deploy

- Every deploy must trigger an automated smoke test hitting the production health endpoint.
- Alert on: error rate spike within 10 min of deploy, p99 latency increase >20%, failed health checks.
- If any alert fires within 30 min of deploy — roll back first, investigate second.

## CI Lessons (each one cost a failed or wasted run)

Kept from a retired local PR-gate skill (the agent-flow plugin now owns the PR, CI-wait and
after-merge steps).

- A step passed only if you read its log. Report step → result → evidence and the tree SHA it ran on; say what was skipped and why.
- A failing `&&` chain skips every step after it: after the fix, rerun the whole step and never report the skipped parts as passed.
- Never write the literal `[skip ci]` marker in a commit message, not even to quote another commit: GitHub skips the PR's workflows when the head commit carries it anywhere. Check with `git log -1 --format=%B | grep -c '\[skip ci\]'` (must print 0).
- After a push, confirm a run exists for the head SHA (`actions/runs?head_sha=<sha>` with `total_count > 0`); a watcher that prints nothing while "no run yet" hides a skipped CI.
- `set -o pipefail` with `… | grep -q` is a race: `grep -q` exits on the first match, the writer dies of SIGPIPE and the pipeline fails. Use `grep -c` or a here-string.
- Jest list options swallow what follows (`--reporters=x "${files[@]}"` reads the files as reporters): selection first, flags after. When CI builds a command line, run that exact shape locally once.
- A test stub must answer every call the script makes, with the shape the real API returns (empty, not `"0"`).
- A failure in a file the PR does not touch is usually main's: check main's recent commits pushed with CI skipped before blaming the PR.
