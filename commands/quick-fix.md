---
description: Lightweight fix flow for bugs, typos, small changes, and single-function refactors. Steps: identify → implement → verify → targeted QA → commit. Use instead of /full-cycle when no design decisions are needed.
---

# /quick-fix — Lightweight Fix Flow

Use for: bug fixes, typo corrections, small UI tweaks, config changes, dependency updates, single-function refactors, test additions, copy changes, performance fixes to existing functions.

**Do NOT use for**: new features, schema changes, new API endpoints, auth changes, new third-party integrations, or anything requiring an architectural decision. Use `/full-cycle` for those.

---

## Step 1 — Understand the Change

<investigate_before_answering>
Read the actual file before describing or touching it. Cite the exact file and line. Never speculate about what code does before opening it.
</investigate_before_answering>

- Read the relevant file(s) directly
- Identify the exact lines that need to change
- Confirm the fix is truly scoped (if it's touching more than 3 files, consider whether `/full-cycle` is more appropriate)

## Step 2 — Implement

Make the change surgically. Touch only what's needed.

- No refactoring beyond the scope of the fix
- No adding features, comments, or improvements not requested
- No "while I'm here" changes — one logical fix per invocation

## Step 3 — Verify

Run the relevant subset of the quality suite — not the full suite:

| What changed | Command |
|---|---|
| TypeScript/JS file | `npm run typecheck && npm run lint` |
| Specific test file | `npm test -- --testPathPattern=[file]` |
| Logic/business change | `npm run typecheck && npm test` |
| Config or build change | `npm run build` |
| Python file | `mypy [file] && ruff check [file]` |

Fix any errors the change introduced before proceeding.

## Step 4 — QA (targeted, not full audit)

Delegate to the `agent-flow:qa` agent with explicit narrow scope:

```
Review ONLY the diff for this specific fix.
Do NOT audit the whole codebase.
Focus: correctness of the fix, regression risk to direct callers, edge cases for the changed function/component only.
```

Fix any 🔴 CRITICAL findings. Use judgment on 🟡 warnings — a typo fix does not need extensive security review.

## Step 5 — Commit

Run `/commit`. One commit, one fix.

Commit message format: `fix: [what was broken and what fixed it]`

Example: `fix: auth token not refreshed on 401 — retry with refresh before redirect`

---

## /quick-fix vs /full-cycle decision table

| Scenario | Command |
|---|---|
| Button shows wrong label | `/quick-fix` |
| Auth token not refreshing | `/quick-fix` |
| SQL query returns wrong rows | `/quick-fix` |
| Update dependency version | `/quick-fix` |
| Fix typo in error message | `/quick-fix` |
| Performance fix in existing function | `/quick-fix` |
| Add missing null check | `/quick-fix` |
| New user dashboard feature | `/full-cycle` |
| Add payments integration | `/full-cycle` |
| New API endpoint | `/full-cycle` |
| New DB table or schema change | `/full-cycle` |
| Change auth provider | `/full-cycle` |
| Fix touches 5+ files across domains | `/full-cycle` |