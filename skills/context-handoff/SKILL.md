---
name: context-handoff
description: Writes a HANDOFF.md capturing current state before /clear or /compact. Makes context loss recoverable — the next session reads HANDOFF.md and knows exactly where to resume. Use whenever switching context or ending a session mid-task.
disable-model-invocation: true
version: 1.0.0
---

# Context Handoff

Capture where you are so the next session can resume without starting over.

## When to Use

- Before `/clear` when you're mid-task
- Before `/compact` when you want to preserve decision rationale
- When handing off to a different Claude session or model
- End of day when a task will continue tomorrow

## Step 1 — Capture Current State

Before writing HANDOFF.md, answer these questions from memory (do NOT re-read files):

1. **What is the active task?** One sentence.
2. **What has been completed?** List each story/change that is DONE.
3. **What is the immediate next step?** Specific enough that a fresh session can execute it without asking.
4. **What files were modified?** Paths only (no content).
5. **What decisions were made?** Include the "why" — the context that's not in the code.
6. **What is blocked or unclear?** Things that need resolution.
7. **What commands to run to verify state?** (e.g., `npm run typecheck`, `git status`)

## Step 2 — Write HANDOFF.md

Write to `HANDOFF.md` in the project root:

````markdown
# Handoff — [YYYY-MM-DD HH:MM]

## Active Task

[One sentence: what we're building / fixing]

## Completed This Session

- [x] [story or change]
- [x] [story or change]

## Immediate Next Step

[Exact action: "Implement X in file Y, following pattern Z"]

## Files Modified

- [file path] — [one-line description of change]
- [file path] — [one-line description of change]

## Key Decisions Made

- [decision]: [why — the context that's not obvious from code]
- [decision]: [why]

## Blocked / Open Questions

- [item]: [what needs to happen to unblock it]

## Verification Commands

```bash
[command to check current state]
[command to run tests]
```
````

## Resuming

1. Read this file
2. Read prd.json (if applicable) for story status
3. Run verification commands to confirm current state
4. Execute "Immediate Next Step" above

```

## Step 3 — Before Clearing

After writing HANDOFF.md:
1. Confirm it's committed or staged (`git add HANDOFF.md`)
2. Then run `/clear` or `/compact`

## Resuming from a Handoff

At the start of the next session:
```

Read HANDOFF.md.
Run the verification commands.
Execute the "Immediate Next Step" from the handoff.
Do not re-read files that are listed in "Files Modified" unless needed — trust the handoff summary.

```

## Note on HANDOFF.md Lifecycle

- Overwrite it on each handoff (it reflects current state, not history)
- Delete it once the task it describes is fully complete and merged
- Do not commit it to shared branches — add to `.gitignore` if needed
```
