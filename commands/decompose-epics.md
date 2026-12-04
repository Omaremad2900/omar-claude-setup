---
description: Decompose an epic into user stories and write them to stories.md + prd.json. Each story must be context-window-sized (implementable in one session by ralph).
---

Decompose the following into implementable stories: $ARGUMENTS

## Step 1 — Read Context

Read the following files (prefer summary over full file for context efficiency):

- `architecture-summary.md` — preferred for technical context (≤150 lines)
- `architecture.md` — only if `architecture-summary.md` does not exist
- `product-brief.md` — product requirements
- `ux-brief.md` — UX flows and component list
- `prd.json` — check existing stories to avoid duplicates AND detect format (see Step 4)
- `CLAUDE.md` — project conventions

## Step 2 — Decompose into Stories

Break the epic into **context-window-sized stories** — each story must be:

- Implementable in one Claude session (one focused area of the codebase)
- Has a clear DONE condition (verifiable with typecheck + tests)
- Has no unresolved dependencies on other stories in the same batch (or dependency is explicit)

**Story format:**

```
ID: S-[number]
Title: [imperative verb phrase, ≤10 words]
As a: [user type]
I want: [action]
So that: [benefit]

Acceptance Criteria:
- [ ] [Binary, testable criterion]
- [ ] [Binary, testable criterion]

Technical Notes:
- Files affected: [list]
- API changes: [endpoint, method, shape] or "none"
- DB changes: [table/column] or "none"
- Dependencies: [S-X must complete first] or "none"

Priority: [1=highest]
Estimated complexity: [S | M | L]
```

## Step 3 — Write Artifacts

**Write `stories.md`** with all stories in priority order.

**Update `prd.json`** — detect which format exists and write accordingly:

### Case A: prd.json already exists with a `stack` object (created by `/new-app` architect DISTILL)

This is a `/new-app` project. The `stack` and `app` and `decisions` objects are **locked — never overwrite them**.

Append ONLY new entries to the `features` array. Do NOT rewrite the whole file. Do NOT change `status` or `passes` on entries that are already `"status": "done"`. Use the next available `feat-NNN` ID.

```json
// ADD to existing features array only — preserve all other fields:
{
  "id": "feat-NNN",
  "name": "{story title}",
  "priority": "P0 | P1 | P2",
  "dependsOn": ["feat-001"],
  "parallelSafe": false,
  "status": "pending",
  "passes": false
}
```

`parallelSafe: true` = this story modifies entirely different files from its siblings and shares no data schema dependency. Safe for concurrent ralph instances.

### Case B: prd.json does not exist, or exists without a `stack` object (standalone project)

Write a fresh prd.json in the stories format:

```json
{
  "feature": "[epic name]",
  "stories": [
    {
      "id": "S-1",
      "title": "[story title]",
      "passes": false,
      "status": "pending",
      "priority": 1,
      "acceptance_criteria": ["criterion 1", "criterion 2"],
      "files": ["path/to/file.ts"],
      "dependencies": [],
      "parallelSafe": false
    }
  ]
}
```

## Step 4 — Validation

Before finalizing, verify:

- No story depends on another story that isn't already done or in the same batch
- Every story has at least 2 acceptance criteria
- Stories are ordered so ralph can execute them sequentially without conflicts
- Total stories ≤ 20 (if more, split into multiple epics)
- If Case A: confirm the `stack` object in prd.json is unchanged after the write
- **Mark `parallelSafe: true`** for any story that: (a) touches entirely different files from all other stories in this batch, AND (b) has no shared DB schema dependency. These stories are candidates for concurrent execution by parallel ralph instances in future tooling.

## Output

```
✅ Decomposed "[epic]" into [N] stories

Story map:
S-1 → [title] (Priority 1, M)
S-2 → [title] (Priority 2, S) [depends on S-1]
...

Artifacts written:
- stories.md
- prd.json ([appended to existing / created fresh])

Next:
- If 2+ stories are `parallelSafe: true` → run `/parallel-ralph` for concurrent wave execution
- Otherwise → run `ralph` agent or `bash ~/.claude/scripts/ralph-loop.sh prd.json .`
```
