---
description: Run a structured retrospective after completing a feature or sprint. Captures learnings into progress.txt and writes retro-[date].md. Use at the end of /full-cycle or after ralph completes a PRD.
---

Run a retrospective for: $ARGUMENTS

## Step 1 — Gather Evidence

Read the following without re-reading files already in context:

- `prd.json` — what was planned vs what is done/blocked
- `progress.txt` — implementation notes and learnings (last 100 lines)
- `git log --oneline -20` — what was actually committed
- Any `retro-*.md` files — to avoid repeating previous retros

## Step 2 — PRD Drift Audit

Check for drift between what prd.json says and what the codebase/tests actually show. Run this after reading prd.json in Step 1.

**For every feature entry in prd.json, check:**

| Condition                                                                        | Flag                |
| -------------------------------------------------------------------------------- | ------------------- |
| `status: "done"` but its acceptance-criteria tests are failing or missing        | 🔴 Regressed        |
| `status: "pending"` and last appeared in a previous retro-*.md with no progress  | 🟡 Stale (N cycles) |
| Story ID in stories.md has no matching entry in prd.json                         | 🟠 Orphaned story   |
| `status: "done"` but the feature was never committed (no matching git log entry) | 🔴 Ghost done       |

**Output a drift table before Step 3:**

```
## PRD Drift Report
| Feature | Status in prd.json | Actual State | Flag |
|---|---|---|---|
| [feature] | done | tests missing | 🔴 Regressed |
| [feature] | pending | stale 2 cycles | 🟡 Stale |
| [story-id] | — | no prd.json entry | 🟠 Orphaned |
```

If drift table is empty: write `✅ No drift detected — prd.json matches codebase state.`

If 🔴 items exist: **do not mark retrospective complete** until user confirms whether to re-open the feature or accept the regression.

## Step 3 — Session Analytics

Read `~/.claude/session-log.txt` and filter entries where `cwd` contains the current project directory path.

Parse each JSON entry and calculate:

- **Total sessions** on this project
- **Average session duration** (sum of `duration_minutes` / count)
- **Most common exit reason** — are you `/compact`-ing or force-clearing?
- **Session trend** — duration of last 5 sessions (spot burnout or rushed sessions)

Flag this warning if applicable:

> ⚠️ If `errors_encountered > tasks_completed` in last 3 sessions: "You may be fighting more than shipping — consider breaking stories smaller or unblocking tech debt first."

(Note: `tasks_completed` and `errors_encountered` are `null` until a commit counter is wired. Fallback: count "Status: DONE" lines in progress.txt as proxy for tasks_completed.)

## Step 4 — Analyze

Answer each question with specific evidence (file:line or commit):

**What was delivered?**

- Stories completed vs planned
- Acceptance criteria met vs partial

**What went well?**

- Patterns that worked and should be reused
- Decisions that saved time

**What was harder than expected?**

- Stories that took longer or needed rework
- Technical surprises (unexpected dependencies, schema issues, etc.)

**What was blocked or left incomplete?**

- Stories with `status: "blocked"` — root cause
- Stories not started — prioritization decision?

**What should change in the next cycle?**

- PRD improvements needed (better criteria? more technical notes?)
- Architecture decisions to revisit
- New patterns to standardize

## Step 5 — Write Artifacts

**Write `retro-[YYYY-MM-DD].md`:**

```markdown
# Retrospective: [Feature/Sprint Name]

Date: [date]
PRD: [prd.json or feature name]

## Delivered

- [N]/[total] stories completed
- [list of completed story titles]

## Blocked / Incomplete

- [S-X]: [reason blocked]

## What Worked

- [specific pattern or decision]

## What Was Hard

- [specific challenge with root cause]

## Learnings — Add to CLAUDE.md or patterns

- [actionable pattern: "When X, do Y instead of Z"]

## Session Analytics

- Total sessions on this project: [N]
- Average session duration: [N] minutes
- Most common exit reason: [reason] ([%])
- Last 5 sessions (minutes): [list]
- [⚠️ WARNING if errors > completions in last 3 sessions]

## Next Cycle Changes

- [ ] [specific improvement to PRD process]
- [ ] [specific technical debt to address]
```

**Append to `progress.txt`:**

```
=== RETRO ([date]) ===
Feature: [name]
Completed: [N]/[total]
Key learning: [most important insight]
Pattern to reuse: [if any]
```

## Step 6 — Promote Patterns to MEMORY.md

Before listing recommendations, mechanically promote learnings:

For each pattern or insight from Step 4 flagged as worth reusing (marked "reuse" or identified as a repeated pattern):

1. Read `MEMORY.md` in the project root — create it if absent with `# Project Memory\n`
2. Append under a `## Patterns` section:
   ```
   - [YYYY-MM-DD] "When X, do Y instead of Z" — source: retro-[date].md
   ```
3. Confirm in the output: `✅ [N] pattern(s) promoted to MEMORY.md`

If no reusable patterns found: `✅ No new patterns to promote — MEMORY.md unchanged`

This step ensures future sessions (ralph, pm, architect) can read these learnings at startup.

---

## Step 7 — Recommendations

List 2-3 concrete action items:

1. If patterns were discovered → they have already been added to `MEMORY.md` above
2. If PRD had gaps → note improvements for next /create-prd
3. If architecture needs revisiting → flag for next planning session (native plan mode or `writing-plans` skill)

```
✅ Retrospective complete
   Written: retro-[date].md
   Updated: progress.txt
   Promoted to MEMORY.md: [N] pattern(s)
   Action items: [N]
```
