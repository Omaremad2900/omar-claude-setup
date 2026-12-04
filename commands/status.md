---
description: Print a one-screen state snapshot of the current cycle. Shows branch, phase, PRD story counts, judge score, and next recommended action. Safe to run at any point — read-only, no side effects.
---

Show current workflow status for: $ARGUMENTS

This command is **read-only**. It never modifies any file. Run it any time you want to know where you are in the cycle.

---

## Step 1 — Read Git State

```bash
git branch --show-current
git status --short
git log --oneline -5
git fetch origin --quiet
git rev-list HEAD..origin/main --count
```

Capture:
- `$CURRENT_BRANCH` — current branch name
- `$DIRTY` — whether working tree has uncommitted changes (yes/no)
- `$RECENT_COMMITS` — last 5 commit messages
- `$COMMITS_BEHIND` — how many commits behind origin/main (stale-branch indicator)

---

## Step 2 — Read prd.json

Read `prd.json` if it exists.

Extract:
- `$PROJECT_NAME` — from `project` field
- `$TOTAL_STORIES` — count of all entries in `features` array
- `$DONE_STORIES` — count where `status == "done"` AND `passes == true`
- `$PENDING_STORIES` — count where `status == "pending"`
- `$BLOCKED_STORIES` — count where `status == "blocked"`
- `$PARALLEL_SAFE_COUNT` — count where `parallelSafe == true` and status != "done"
- List the next 3 pending story titles

If prd.json does not exist: `$PRD_STATUS = "NOT FOUND — run /full-cycle to generate"`

---

## Step 3 — Read Artifact Files (check existence only)

Check which workflow artifacts exist. Do NOT read their full content:

```bash
[ -f ux-brief.md ]            && echo "ux-brief.md: EXISTS"       || echo "ux-brief.md: missing"
[ -f product-brief.md ]       && echo "product-brief.md: EXISTS"  || echo "product-brief.md: missing"
[ -f architecture.md ]        && echo "architecture.md: EXISTS"   || echo "architecture.md: missing"
[ -f architecture-summary.md ]&& echo "arch-summary: EXISTS"      || echo "arch-summary: missing"
[ -f stories.md ]             && echo "stories.md: EXISTS"        || echo "stories.md: missing"
[ -f MEMORY.md ]              && echo "MEMORY.md: EXISTS"         || echo "MEMORY.md: missing"
[ -f progress.txt ]           && echo "progress.txt: EXISTS"      || echo "progress.txt: missing"
```

---

## Step 4 — Read Last Progress Entry

If `progress.txt` exists, read the last 5 lines to understand what was last done.

---

## Step 5 — Detect Current Phase

Use the artifact file existence + branch name + recent commits to infer the current phase:

| Condition | Inferred Phase |
|---|---|
| No artifacts, on main | Phase 0 — not started |
| ux-brief.md exists, no product-brief.md | Phase 0 done, waiting Phase 1 |
| product-brief.md exists, no architecture.md | Phase 1 done, waiting Phase 3 |
| architecture.md exists, no stories.md | Phase 3 done, waiting Phase 4 |
| stories.md exists, on main branch | Phase 4 done, branch not created yet (Phase 5.5 pending) |
| On feat/* branch, stories pending | Phase 6 — implementing |
| On feat/* branch, all stories done | Phase 7+ — quality gates |
| PR exists on GitHub | Phase 9.5 — awaiting merge |
| On main, retro-*.md exists | Phase 10 done or retrospective needed |

---

## Step 6 — Print Status Card

```
╔══════════════════════════════════════════════════════════════╗
║  WORKFLOW STATUS SNAPSHOT                                    ║
╠══════════════════════════════════════════════════════════════╣
║  Project  : $PROJECT_NAME                                    ║
║  Branch   : $CURRENT_BRANCH                                  ║
║  Dirty    : $DIRTY                                           ║
║  Behind   : $COMMITS_BEHIND commits behind origin/main       ║
╠══════════════════════════════════════════════════════════════╣
║  INFERRED PHASE: [Phase N — Name]                            ║
╠══════════════════════════════════════════════════════════════╣
║  PRD Stories                                                 ║
║    Total    : $TOTAL_STORIES                                 ║
║    Done     : $DONE_STORIES  ✓                               ║
║    Pending  : $PENDING_STORIES                               ║
║    Blocked  : $BLOCKED_STORIES  ⚠                            ║
║    Parallel-safe pending: $PARALLEL_SAFE_COUNT               ║
╠══════════════════════════════════════════════════════════════╣
║  Artifacts                                                   ║
║    ux-brief.md        : [EXISTS | missing]                   ║
║    product-brief.md   : [EXISTS | missing]                   ║
║    architecture.md    : [EXISTS | missing]                   ║
║    arch-summary.md    : [EXISTS | missing]                   ║
║    stories.md         : [EXISTS | missing]                   ║
║    MEMORY.md          : [EXISTS | missing]                   ║
║    progress.txt       : [EXISTS | missing]                   ║
╠══════════════════════════════════════════════════════════════╣
║  Recent commits                                              ║
║    [last 5 one-liners]                                       ║
╠══════════════════════════════════════════════════════════════╣
║  Last progress entry                                         ║
║    [last 5 lines of progress.txt]                            ║
╠══════════════════════════════════════════════════════════════╣
║  NEXT RECOMMENDED ACTION                                     ║
║    [One clear sentence: what to run or do next]              ║
╚══════════════════════════════════════════════════════════════╝
```

---

## Next Action Logic

Use this table to populate the "NEXT RECOMMENDED ACTION" row:

| State | Recommended action |
|---|---|
| $COMMITS_BEHIND > 0, on feat/* | ⚠️ Branch is stale — rebase before continuing: `git rebase origin/main` |
| $DIRTY == yes | Commit or stash uncommitted changes before continuing |
| Phase 6, stories pending, $PARALLEL_SAFE_COUNT >= 2 | Run `/parallel-ralph` for concurrent wave execution |
| Phase 6, stories pending, $PARALLEL_SAFE_COUNT < 2 | Run `ralph` to continue implementation |
| Phase 6, all stories done | Run `/agent-flow:review` (Phase 7 QA + Judge + Security) |
| Phase 7 done, on feat/* | Run Phase 8 self-improve, then Phase 9 verification |
| All done, on feat/*, no PR yet | Run Phase 9.5 — create PR via GitHub MCP |
| PR exists, awaiting merge | Merge the PR on GitHub, then run `/retrospective` |
| On main, retro not run | Run `/retrospective` to close the cycle |
| No artifacts | Run `/full-cycle "[feature]"` to start |