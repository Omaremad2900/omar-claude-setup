---
description: Create a structured PRD (prd.json) from a feature request. Delegates to pm agent.
---

Create a PRD for: $ARGUMENTS

**Delegate to the `pm` agent**, which will:

1. Analyze the request and ask clarifying questions if requirements are ambiguous
2. Define user stories with acceptance criteria
3. Break the work into atomic, implementable tasks
4. Identify risks, dependencies, and out-of-scope items

## Output Format

The pm agent must produce a `prd.json` file in the current directory:

```json
{
  "feature": "Feature name",
  "goal": "One sentence — what problem does this solve?",
  "tasks": [
    {
      "id": 1,
      "priority": 1,
      "story": "As a [user], I want [action] so that [benefit]",
      "acceptance": ["criterion 1", "criterion 2"],
      "status": "pending",
      "files": ["path/to/file.ts"]
    }
  ],
  "out_of_scope": ["item 1"],
  "risks": ["risk 1"]
}
```

Tasks must be ordered by `priority` (1 = implement first). Each task must be implementable independently.

After creating `prd.json`, confirm with the user before starting implementation. Use `/full-cycle` or the `ralph` agent to execute.
