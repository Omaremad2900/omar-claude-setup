---
description: Context window management and token conservation — always active every session.
alwaysApply: true
---

# Context Rules

## Session Start

- Auto-memory loads automatically. No action needed.
- If the project has a `HANDOFF.md`, read it — it captures the exact state from the previous session.
- If the project has a `MEMORY.md`, skim it for standing conventions — do not treat it as a research task.

## Fast Path (default for small tasks)

Applies to bug fixes, wiring, tweaks, and debug work scoped to ≤3 files. Mandatory when the user says "fast", "quick fix", or "just patch it". Never applies while the agent-flow delivery skill (`/delivery` or `/slice-delivery`) or a project's `.agent-flow/` steps are in use: those steps win, whatever the size.

| Do | Don't |
| --- | --- |
| Max 2 file reads before first edit | git diff / git status unless asked |
| `Edit` with small patches | Full-file `Write` rewrites |
| Implement after one diagnosis | Re-explain the same root cause 2+ times |
| Stop when fixed | `/plan`, full-cycle agents, QA, judge |
| Fix path/permissions if write fails | Spawn subagent to recover from failed Edit/Write |

One task per session. Pivot to unrelated work → `/clear` first.

## Thresholds

- **70% full** → new session for unrelated tasks
- **85% full** → `/compact` immediately
- **90%+ full** → `/clear`
- Always run `/agent-flow:context-handoff` before `/compact` or `/clear` to write `HANDOFF.md`

## Tool Substitution — Never Use Bash for These

Raw Bash output stays in context for the rest of the session and compounds cost on every message.
The `ctx_*` rows apply only when the context-mode tools are listed in the session (they are not in
cloud runs); without them, bound the output (`| tail -40`, `| grep -c`). A long check run with
`run_in_background` writes to a file, not to context, so it stays a plain Bash call.

| Instead of                             | Use                                  | Why                                                         |
| -------------------------------------- | ------------------------------------ | ----------------------------------------------------------- |
| `Bash: npm test`                       | `ctx_execute(language='shell')`      | Output stays sandboxed                                      |
| `Bash: npm run build\|lint\|typecheck` | `ctx_execute(language='shell')`      | Only errors enter context                                   |
| `Bash: grep -r ...`                    | `Grep` tool                          | Results stay sandboxed                                      |
| `Bash: find . ...`                     | `Glob` tool                          | Listings stay sandboxed                                     |
| `Bash: cat <file>`                     | `Read` tool                          | Supports offset+limit                                       |
| `Bash: ls -R`                          | `Glob` tool                          | Keeps trees out of context                                  |
| `Bash: git log` (no limit)             | `ctx_execute(language='shell')`      | Can dump hundreds of commits                                |
| `Bash: curl ... \| jq`                 | `ctx_execute(language='javascript')` | Process without flooding                                    |
| `Read(large_file.ts)` to explore       | `ctx_execute_file` or `Grep`         | Derive structure in sandbox — don't load whole file         |
| `Read` × N files to find a function    | `Grep` with symbol name              | Targeted matches, not full files                            |
| `Read(file)` for one function          | `Read(file, offset=X, limit=N)`      | Surgical slice only                                         |

**Bash only for:** git writes (`add`, `commit`, `push`), `mkdir`, `mv`, `rm`, `cp`, navigation, and commands with ≤5 lines of output.

## Compact Triggers

Run `/compact` **before** these thresholds, not after:

| Signal                                       | Action                 |
| -------------------------------------------- | ---------------------- |
| 15+ messages in session                      | `/compact` now         |
| Finished a debug loop (3+ correction cycles) | `/compact`             |
| Starting an unrelated subtask                | `/clear` instead       |
| About to read 5+ new files                   | `/compact` first       |
| Responses feel heavy or vaguer than usual    | `/compact` immediately |

## Surgical Reads

- Never re-read files seen this session — reference by filename.
- Use offset+limit: `Read(file, offset=45, limit=30)` — not whole files.
- Batch all edits to the same file into one operation.
- One task per session. Pivot = clear first.

## Subagents

- **Research only:** spawn a Task subagent when exploring 5+ files you will not edit directly. It returns a compact summary — not file writes.
- **Never** spawn a subagent to recover from a failed Edit/Write or for fixes touching ≤3 files.
- **Token budget — context size is what spends the usage limit.** Every turn re-sends the whole context, so one agent at 900k costs more than ten at 90k. The expensive failure modes are spawns that silently inherit the lead's top-tier model and one long-lived agent resumed over and over until its context approaches the window limit.
  - Name `model` and `effort` on every spawn (the agent-flow plugin's require-agent-model hook refuses a spawn without them): opus/high for judgment work, sonnet/low for mechanical work. Judgment work goes to a named agent (`agent-flow:*`, or a global agent with `effort:` frontmatter), never `general-purpose` on opus, which the hook refuses.
  - Spawn fresh per task; SendMessage only answers a question an agent asked. Never resume an agent past ~200k context — brief a new one.
  - Screenshots, Figma output and image Reads stay in short-lived checker agents that return text; never in a long-lived agent or the lead.
  - Agents report verdicts (≤ ~30 lines, `file:line`), never pasted logs or files.
  - Long-lived lead or supervising sessions: wake on events (a background watcher), not short `ScheduleWakeup` polls; hand off and `/clear` at each phase exit or past ~300k context.

## On /compact — Preserve

- Files modified this session
- Failing tests or open errors
- Current task + immediate next step (specific enough to execute without re-asking)
- Key decisions made (why X over Y)
- Cross-repo impacts identified
