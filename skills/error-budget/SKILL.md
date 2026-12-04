---
name: error-budget
description: Calculates time spent on bugs vs features using session-log.txt and git log. Shows whether technical debt is growing or shrinking. Use at the end of a sprint or when something feels off about velocity.
disable-model-invocation: true
version: 1.0.0
---

# Error Budget

Analyze whether you're shipping features or fighting fires.

## Step 0 — Preflight: Verify Data Quality

Before calculating anything, run this check:

```bash
cat ~/.claude/session-log.txt 2>/dev/null | grep "$(pwd)" | wc -l
```

Then inspect a few entries:

```bash
cat ~/.claude/session-log.txt 2>/dev/null | grep "$(pwd)" | tail -5
```

**Stop and warn if:**

- File doesn't exist → session-end hook not firing. Check `settings.json` has `SessionEnd` hook pointing to `~/.claude/hooks/session-end.sh`.
- Zero entries for current project `cwd` → no sessions logged yet for this project.
- All `duration_minutes` are `0` → `.session-start-time` file not being written. Check `session-start-global.sh` runs `echo $(date +%s) > ~/.claude/.session-start-time`. Session time data is unreliable.
- All `exit_reason` are `"other"` → `$CLAUDE_SESSION_END_REASON` not set by this Claude Code version. Exit breakdown will be unavailable.

Report data quality at the top of the output:

```
⚠️ DATA QUALITY: [N] sessions found | durations [reliable/zero — unreliable] | exit reasons [available/unavailable]
```

Proceed with whatever data is present, but caveat the report if quality is degraded.

## Step 1 — Collect Raw Data

**From `~/.claude/session-log.txt`:**
Read all JSON entries matching the current project's `cwd` path.
Extract: `duration_minutes`, `exit_reason` per session.

**From `git log`:**

```bash
git log --oneline --since="30 days ago" --format="%s"
```

Classify each commit by prefix:

- `feat:` or `add:` → feature work
- `fix:` or `hotfix:` → bug fix
- `refactor:` or `chore:` or `test:` or `docs:` → maintenance
- `revert:` → rollback (indicator of instability)

**From `progress.txt` (if it exists):**
Count lines matching:

- `Status: DONE` → completed stories
- `Status: BLOCKED` or `STUCK` → friction events

## Step 2 — Calculate Error Budget

```
Total session time   = sum of duration_minutes for this project
Feature commit %     = feat commits / total commits × 100
Bug commit %         = fix commits / total commits × 100
Rollback count       = revert commits (high = instability)
Blocked stories      = count of status:blocked in progress.txt

Error Budget Used    = bug commit % + (rollback count × 5%)
Error Budget Remaining = 100% - Error Budget Used
```

Healthy thresholds:

- Error budget remaining > 70% → healthy
- 40–70% → moderate debt accumulation, monitor
- < 40% → **critical** — tech debt is slowing you down

## Step 3 — Report

```
ERROR BUDGET REPORT — [project] — last 30 days
═══════════════════════════════════════════════

📊 Session Time
   Total: [N] sessions, [N] hours
   Most common exit: [reason] ([%])
   Avg session length: [N] min

📊 Commit Breakdown
   Features:     [N] commits ([%])
   Bug fixes:    [N] commits ([%])
   Maintenance:  [N] commits ([%])
   Rollbacks:    [N] commits (⚠️ if > 2)

📊 Error Budget
   Budget used:      [%]
   Budget remaining: [%]
   Status: [🟢 HEALTHY | 🟡 MONITOR | 🔴 CRITICAL]

📊 Story Velocity
   Completed: [N]
   Blocked:   [N] ([root causes if available])

⚡ Recommendation:
   [One of:
    - "Velocity is healthy — continue current approach"
    - "Consider 1 tech debt sprint before next feature cycle"
    - "Stop adding features — address [specific blockers] first"
   ]
```

## When to Act

- Error budget < 40%: Schedule a dedicated debt sprint before next feature cycle
- Rollbacks > 3 in 30 days: Investigate test coverage and deployment pipeline
- Blocked stories > 20% of total: Root causes need architectural attention, not just fixes
