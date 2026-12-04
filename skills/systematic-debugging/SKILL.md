---
name: systematic-debugging
description: Applies a 4-phase root cause analysis process when debugging. Use when a bug, error, or unexpected behavior needs to be investigated — including production errors, wrong API responses, timeout issues, and broken endpoints. Always trigger this skill before touching any code to debug; it prevents fixing symptoms in the wrong layer or the wrong file, which wastes multiple correction cycles.
version: 1.0.0
---

# Systematic Debugging

Stop. Do not guess, do not read random files, do not write a fix yet. Follow these 4 phases in order.

## Phase 0 — Anchor to the Right Layer First

Before anything else, ask (or confirm from context):

1. **Which specific file or service is the likely origin?** e.g. `lib/klaviyo/makeKlaviyoRequest.ts`, not "the Klaviyo integration"
2. **Which abstraction layer does it live in?** (API route → service → external SDK call → DB)
3. If the user hasn't specified: state your assumption explicitly and ask for confirmation before proceeding.

> This step exists because the most common debugging failure is applying a fix in the right area but the wrong layer — spending cycles fixing `adSpaceService` when the bug is in `makeKlaviyoRequest`. Anchor first, explore second.

## Phase 1 — Reproduce & Confirm

Before touching any code:

1. State the exact symptom: what is the observed behavior vs expected behavior?
2. Identify the minimal conditions that trigger it
3. Confirm you can reproduce it consistently
4. Check if this was ever working — when did it break? (`git log --oneline -20`)

**If you cannot reproduce it, do not write a fix.** Investigate why it's intermittent first.

## Phase 2 — Trace the Data Flow

Follow data from entry to failure — read only the files in the confirmed call chain:

1. Where does the triggering event enter the system? (API call, DB event, user action)
2. What is the exact call chain? Trace each hop.
3. At which point does actual diverge from expected?
4. What state exists at that point? (variables, DB records, network responses)

**Do not expand scope beyond the call chain.** If you find an unrelated issue, note it but do not fix it now.

## Phase 3 — Root Cause Hypothesis

State your hypothesis explicitly before writing code:

> "The bug is caused by **[X]** because **[Y]**. Evidence: **[Z]**."

Check:

- Is this a logic error, a timing issue, or a data assumption violation?
- Is the same pattern broken elsewhere? Search for it.
- Has this broken before? Check `.claude/skills/known-bugs/` if it exists.

Do not proceed to Phase 4 until you can state a specific, falsifiable hypothesis.

## Phase 4 — Fix & Verify

Apply the **minimum change** that addresses the root cause:

- Do not refactor surrounding code
- Do not fix other things you notice — create separate tasks for those
- Add a comment if the fix is non-obvious: `// Fix: [root cause in one sentence]`

Verify:

1. Run tests: confirm they pass
2. Confirm the original symptom is gone
3. Check for regression: does this fix break any callers?
4. If the bug could recur: add a test that would catch it

## Report Format

```
Root cause: [one sentence]
Evidence:   [specific line/log/state that proved it]
Fix:        [what changed]
Regression: [🔴/🟡/🟢 risk level + why]
Test added: [yes/no — if no, why not]
```
