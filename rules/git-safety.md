---
description: Git safety rules — atomic commits, no force-push to main, no hard resets without confirmation.
alwaysApply: true
---

# Git Safety Rules

## Commit Hygiene

- One logical change per commit — atomic, reviewable units
- Conventional commit format: `type(scope): description`
  - Types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `perf`
- Present tense, imperative mood: "add feature" not "added feature"
- Never commit: `.env`, secrets, compiled output, `node_modules`, large binaries

## Branch Protection

- Never force-push to `main` or `master` — ever
- Code repos: small fixes may go straight to main; big changes (>200 lines, migrations, CI, infra, auth) go through a PR.
- Use `--force-with-lease` instead of `--force` on personal branches
- Never `git reset --hard` more than 1 commit without explicit user confirmation
- Never `git clean -f` without explicit user confirmation

## Before Every Commit

1. Run `git diff --staged` and review what's actually being committed
2. Confirm no secrets or `.env` content is staged
3. Confirm no unintended files are staged (`git status`)

## Merge Strategy

- **agent-flow projects (any repo with a `flow.config.json`): the flow's merge rules win.**
  Bring a PR branch up to date by merging `origin/main` into it — never rebase a pushed branch — and
  PRs are squash-merged. The plugin's branch-guard enforces it.
- Elsewhere: prefer rebase over merge for a clean history on local, unpushed feature branches;
  squash only when the repo or the user asks for it.
- Always resolve conflicts manually — never blindly accept "theirs" or "ours"
