---
description: Emergency fix lane. Creates a hotfix branch from main, implements the fix via ralph, runs judge-only quality gate, then creates a PR. Bypasses the full PM/Architect ceremony intentionally. Use when production is broken and time matters.
---

Apply hotfix for: $ARGUMENTS

This is the **emergency lane**. It skips PM, architect, UX, and decompose phases.
Use it only for:
- Critical production bugs
- Security patches
- Data integrity fixes
- Broken deploys

> For new features, changes to existing behaviour, or anything that touches architecture — use `/full-cycle` instead.

---

## Step 1 — Hotfix Preflight

```bash
git status
git branch --show-current
```

- Confirm working tree is clean. If dirty: stash with `git stash push -m "hotfix-stash"` before continuing.
- Confirm you have the latest main:

```bash
git fetch origin
git checkout main
git pull origin main
```

> NEVER start a hotfix from a stale main. Always pull first.

---

## Step 2 — Create Hotfix Branch

```bash
git checkout -b hotfix/[short-description]
```

Branch naming: `hotfix/[kebab-case-description]` e.g. `hotfix/null-pointer-auth`, `hotfix/rls-bypass-fix`

> All commits will land on this branch. Nothing touches main until you approve the PR.

---

## Step 3 — Define the Fix (inline, no PM agent)

Write a concise fix spec directly here. Answer:

1. **What is broken?** (observable symptom)
2. **Root cause** (if known, or "unknown — investigate first")
3. **Files likely affected** (list any known files)
4. **Acceptance criteria** (how do you know it is fixed? Binary, testable)
5. **Scope limit** (what must NOT change — prevent scope creep)

Present this to the user and ask: "Does this correctly describe the fix? Confirm or edit."
Wait for confirmation before implementing.

---

## Step 4 — Implement via Ralph

Delegate to the `ralph` agent with the following briefing:

```
HOTFIX MODE — minimal scope, maximum precision.

Fix: [paste the fix spec from Step 3]

Constraints:
- Touch ONLY the files necessary to fix this issue
- Do NOT refactor surrounding code
- Do NOT change behaviour outside the fix scope
- Write or update the specific test that would have caught this bug
- Commit with: git commit -m "hotfix: [short description]"
- Do NOT update prd.json (hotfixes bypass the PRD cycle)

Branch: hotfix/[name] — already checked out.
```

Ralph implements and commits the fix on the hotfix branch.

---

## Step 5 — Judge Quality Gate (targeted)

Delegate to the `agent-flow:judge` agent with the acceptance criteria from Step 3:

```
Score this hotfix against these acceptance criteria only:
[paste criteria from Step 3]

Files changed: [list files ralph touched]

Score on:
1. Does the fix address the root cause? (not just the symptom)
2. Is the specific regression test present and passing?
3. Is scope contained — no unintended changes?
4. No new security issues introduced?

Return: PASS | FAIL with blockers list.
```

**If FAIL**: ralph fixes blockers only, judge re-scores. Max 1 retry.
**If PASS after 2 fails**: STOP. Show user the blockers. Ask how to proceed.

---

## Step 6 — Run Targeted Tests

Run only the tests relevant to the changed files:

| Stack | Command |
|---|---|
| Node/TypeScript | `npm test -- --testPathPattern=[affected-module]` |
| Python | `pytest tests/[affected_module]/` |
| Go | `go test ./[affected_package]/...` |

If the full suite is fast (< 60s): run `npm test` / `pytest` / `go test ./...` instead.

**Do not proceed if tests fail.**

---

## Step 7 — Security Spot-Check (conditional)

**Skip if**: fix is purely a logic bug with no auth/data/API changes.

**Run if**: fix touches authentication, authorization, RLS, API input handling, or secrets.

Delegate to the `agent-flow:security-auditor` agent:
```
Spot-check this hotfix for security regressions:
[paste changed files + diff summary]
Focus on: auth bypass, injection, RLS gaps, exposed secrets.
```

---

## Step 8 — Create Hotfix PR

Using the GitHub MCP, create a PR:

- **Title**: `hotfix: [short description]`
- **Base**: `main` | **Head**: `hotfix/[name]`
- **Labels**: `hotfix`, `priority:critical` (add if labels exist)
- **Body**:

```
## Hotfix Summary
**Symptom**: [what was broken]
**Root cause**: [cause]
**Fix**: [what was changed]

## Files Changed
[list]

## Verification
- [ ] Judge: PASS
- [ ] Regression test: added/passing
- [ ] Targeted test suite: passing
- [ ] Security spot-check: [N/A | PASS]

## Rollback Plan
If this PR causes issues: revert via `git revert [commit-sha]` or use GitHub "Revert" button on this PR.
```

**STOP. Do not merge.**

Present the PR URL to the user. Say:

> ⚠️ Hotfix PR created. Review the diff carefully — hotfixes skip the full quality ceremony. Merge only when you are confident. After merging, run `/retrospective` to capture the learnings and update MEMORY.md.

---

## Hotfix vs Full-Cycle Decision Table

| Situation | Use |
|---|---|
| Production down, minimal scope | `/hotfix` ← here |
| Bug that requires design changes | `/full-cycle` |
| Security patch, self-contained | `/hotfix` |
| Feature that happens to fix a bug | `/full-cycle` |
| Data migration fix | `/hotfix` (with extra care on Step 7) |
| Anything touching >5 files | `/full-cycle` — too risky for hotfix lane |