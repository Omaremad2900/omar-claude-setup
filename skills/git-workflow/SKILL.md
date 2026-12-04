---
name: git-workflow
description: Git branching strategy, commit conventions, PR workflow, and advanced operations. Reference when creating branches, writing commit messages, resolving conflicts, or managing releases.
disable-model-invocation: true
version: 1.0.0
---

# Git Workflow

## Branch Naming

```bash
feature/short-description        # New functionality
fix/bug-description               # Bug fixes
chore/what-is-being-done          # Maintenance, deps, config
refactor/what-is-being-refactored # Refactoring
docs/what-is-documented           # Documentation only
hotfix/critical-issue             # Production emergency fix

# Examples
feature/add-mention-pipeline
fix/prompt-run-timeout
chore/upgrade-typescript-5.5
```

## Conventional Commits

```
type(scope): short description (≤72 chars, imperative, present tense)

Optional longer body explaining WHY (not WHAT — code shows that).

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
```

Types: `feat` | `fix` | `refactor` | `test` | `docs` | `chore` | `perf` | `ci`

Scope = module/service affected: `(auth)` `(prompts)` `(db)` `(ai-proxy)`

```bash
# Examples
feat(mentions): add v2 mention pipeline with entity deduplication
fix(auth): prevent token refresh race condition on concurrent requests
chore(deps): upgrade vitest to 2.0.0
perf(prompts): add company_id index to reduce query time by 80%
```

## Daily Workflow

```bash
# Start work
git checkout main && git pull
git checkout -b feature/your-feature

# During work — commit often, small atomic commits
git add src/specific-file.ts  # stage specific files, not -A
git commit -m "feat(scope): description"

# Before pushing — sync with main
git fetch origin
git rebase origin/main  # prefer rebase over merge for clean history

# Push
git push -u origin feature/your-feature
```

## Pre-Commit Checklist

```bash
git diff --staged    # review exactly what's being committed
git status           # check for unintended files
```

Never commit:
- `.env` files
- `node_modules/`
- `.next/` or `dist/`
- Compiled output
- Debug `console.log` statements

## Conflict Resolution

```bash
# During rebase
git rebase origin/main
# If conflict:
git status              # see conflicted files
# Edit files, resolve conflicts (remove <<<<, ====, >>>> markers)
git add resolved-file.ts
git rebase --continue   # not commit!

# Abort if things go wrong
git rebase --abort
```

## Useful Operations

```bash
# Undo last commit (keep changes staged)
git reset --soft HEAD~1

# Undo last commit (keep changes unstaged)
git reset HEAD~1

# Discard unstaged changes in one file
git checkout -- path/to/file.ts

# Stash work in progress
git stash push -m "WIP: feature description"
git stash pop

# Cherry-pick a specific commit
git cherry-pick <commit-sha>

# Find who changed a line (blame)
git log -L 42,42:src/services/foo.service.ts

# Search commit history
git log --all --oneline --grep="keyword"

# Show changes in a commit
git show <commit-sha>
```

## Amending vs New Commit

```bash
# Amend ONLY if commit hasn't been pushed
git add forgotten-file.ts
git commit --amend --no-edit

# If already pushed — create a new fixup commit instead
git commit -m "fix: forgot to include X in previous commit"
```

## PR Checklist Before Opening

- [ ] Branch is rebased on current `main`
- [ ] All commits are atomic and well-named
- [ ] No debug code, no commented-out blocks
- [ ] Tests pass: `npm run typecheck && npm run lint && npm test`
- [ ] PR description explains WHY (not what — the diff shows that)
- [ ] Breaking changes documented
