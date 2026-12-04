---
description: Parallel PRD executor. Reads prd.json, groups parallelSafe:true stories into concurrent waves dispatched via Task tool, runs parallelSafe:false stories sequentially between waves. Maximises throughput on large PRDs with independent stories. Use instead of ralph when prd.json contains parallelSafe:true entries.
---

Run parallel implementation for: $ARGUMENTS

---

## Startup — Load Context (parallel reads)

Read simultaneously: `prd.json`, `architecture-summary.md`, `MEMORY.md` (if exists), project `CLAUDE.md`.

Detect prd.json format:
- **Case A** (`features` array with `feat-NNN` IDs): uses `dependsOn` and `parallelSafe` fields
- **Case B** (`stories` array with `S-N` IDs): uses `dependencies` and `parallelSafe` fields

Store the architecture-summary.md content — you will pass it to every Task invocation as context.

---

## Wave Execution Loop

Repeat until no pending stories remain:

### Step 1 — Identify Current Wave

From prd.json, find all stories where:
- `status` is `"pending"` (not `"done"` or `"blocked"`)
- All entries in `dependsOn` / `dependencies` have `status: "done"`

These are the **current wave** — ready to implement right now.

If current wave is empty but pending stories remain: those stories have unmet dependencies that are also blocked. **STOP** — show the user a dependency deadlock report.

### Step 2 — Split the Wave

```
parallel_batch  = current wave stories where parallelSafe == true  (AND count >= 2)
sequential_queue = current wave stories where parallelSafe == false (OR parallel_batch has only 1 story)
```

If `parallel_batch` has only 1 story: move it to `sequential_queue` — no point spawning a subagent for one story.

### Step 3 — Execute Parallel Batch (if 2+ stories)

Announce:
```
⚡ Parallel wave: [N] stories dispatching concurrently
   [S-1]: [title]
   [S-2]: [title]
   ...
```

For each story in `parallel_batch`, invoke the Task tool **simultaneously** with this prompt:

```
You are implementing ONE specific story. Read project CLAUDE.md and MEMORY.md (if exists) first.
Do NOT read prd.json for other stories. Do NOT implement anything beyond this story. Stop after step 5.

=== YOUR ASSIGNED STORY ===
ID: [story id]
Title: [story title]
Acceptance Criteria:
[paste each criterion]
Files expected to change: [list from story.files or Technical Notes]
Dependencies: already done — proceed

=== ARCHITECTURE CONTEXT ===
[paste full architecture-summary.md content here]

=== IMPLEMENTATION STEPS ===
1. Implement the story following all CLAUDE.md rules
2. Verify: run typecheck + lint + relevant tests
3. If verification fails: fix, re-verify (max 2 attempts). If still failing: write "BLOCKED: [reason]" to progress.txt and stop
4. Commit: git commit -m "feat: [story title]" (stage specific files only, not -A)
5. Update prd.json: set this story's status to "done" and passes to true
6. Append to progress.txt:
   === Task [id] ([timestamp]) ===
   Task: [title]
   Status: DONE
   Learnings: [what you learned]
7. STOP. Do not read prd.json for other stories. Do not implement anything else.
```

Wait for ALL Task invocations to complete before proceeding.

### Step 4 — Execute Sequential Queue (in priority order)

For each story in `sequential_queue` (ordered by priority ascending):

Invoke a Task with the same single-story prompt format as Step 3, but **one at a time** — wait for each to complete before starting the next.

This preserves correctness for stories that share files or have implicit ordering.

### Step 5 — Sync State

After the wave completes:
1. Re-read `prd.json` — parallel Tasks have been writing to it concurrently. Verify all dispatched stories now show `status: "done"`. If any still show `"pending"` (Task failed silently): mark them `"blocked"` with reason `"parallel task did not complete"`.
2. Run `prd-archive check`: if done entries > 15, move oldest 10 to `prd-archive.json`.
3. Log wave summary to `progress.txt`:
   ```
   === Wave Complete ([timestamp]) ===
   Parallel: [N] stories done
   Sequential: [N] stories done
   Blocked: [N]
   ```

### Step 6 — Next Wave

Go back to Step 1. Find the next wave (previously blocked by dependencies that are now done).

---

## Completion

When no pending stories remain:

```
╔══════════════════════════════════════════════════════╗
║  PARALLEL EXECUTION COMPLETE                         ║
╠══════════════════════════════════════════════════════╣
║  Waves executed:    [N]                              ║
║  Stories done:      [N] / [total]                    ║
║  Stories blocked:   [N]                              ║
║  Peak concurrency:  [max parallel in one wave]       ║
╠══════════════════════════════════════════════════════╣
║  Blocked stories (if any):                           ║
║  [id]: [blocker reason]                              ║
╚══════════════════════════════════════════════════════╝
```

Then run `/agent-flow:review` on the full changeset.

---

## Conflict Resolution

If two parallel Task instances modify the same file (this should not happen if `parallelSafe` is set correctly, but can occur due to incorrect tagging):

1. After the wave, run `git diff HEAD~[N] --name-only` to find overlapping files
2. If conflicts detected: flag the affected stories as requiring re-verification
3. Re-run QA on the conflicting files only
4. Log: `⚠️ Parallel conflict detected in [file] — re-verified post-merge`

---

## When to Use vs ralph

| Scenario | Use |
|---|---|
| All stories are `parallelSafe: false` | `ralph` (sequential is correct) |
| Mixed — some parallel, some sequential | `parallel-ralph` (handles both) |
| 2+ independent stories with no shared files | `parallel-ralph` (significant speedup) |
| Single story or small PRD (≤ 3 stories) | `ralph` (overhead not worth it) |
| First time on a codebase | `ralph` (learn the codebase sequentially first) |

---

<branch_safety>
Before dispatching any Tasks, verify the current branch: run `git branch --show-current`. If it returns `main` or `master`, stop immediately and warn: `⚠️ You are on main — switch to a feature branch (feat/[name]) before implementing. Run Phase 5.5 first.` Only proceed when confirmed on a feature branch.
</branch_safety>

<investigate_before_answering>
Read prd.json completely before dispatching any Tasks. Verify dependency resolution is correct — a story dispatched with unmet dependencies will produce broken code. Double-check parallelSafe flags are accurate before concurrent dispatch.
</investigate_before_answering>

<use_parallel_tool_calls>
Dispatch all stories in the parallel_batch simultaneously using multiple Task tool calls in a single message. Do not dispatch one, wait, then dispatch the next — that defeats the purpose.
</use_parallel_tool_calls>
