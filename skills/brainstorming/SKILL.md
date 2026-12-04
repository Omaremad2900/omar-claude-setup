---
name: brainstorming
description: Conducts Socratic design refinement through targeted questions before any code is written. Use when a user describes a new feature, system, or architectural change. Surfaces requirements gaps and design tradeoffs before implementation begins.
version: 1.0.0
---

# Brainstorming — Design Before Code

Do not write code. Ask questions first.

## When This Skill Applies

Trigger this skill when the user:
- Describes a new feature ("I want to add X")
- Asks how to build something ("How should I implement Y?")
- Proposes an architectural change
- Has a vague requirement that needs clarification

## The Question Framework

Ask **only the most important unanswered questions** — not everything at once. Group into 3–5 targeted questions per round.

### Round 1 — Core Requirements
- What problem does this solve for the end user?
- What is the expected input and output?
- What defines success? (acceptance criteria)
- What does a user do today when this feature doesn't exist?

### Round 2 — Constraints & Edge Cases
- What happens when [edge case]? (empty input, failed external call, concurrent access)
- What are the volume/scale expectations?
- Are there security or permission constraints?
- What must NOT change as a result of this?

### Round 3 — Design Tradeoffs
- Should this be synchronous or async/event-driven?
- Should this be a new service or extend an existing one?
- What's the simplest version that delivers value? (MVP scope)
- What would you cut if time-constrained?

## After Brainstorming

Produce a one-page design brief:
```markdown
## Feature: [name]
**Problem**: [one sentence]
**Solution**: [one paragraph]
**In scope**: [bullet list]
**Out of scope**: [bullet list]
**Key decisions**: [what you chose and why]
**Risks**: 🔴/🟡/🟢 [list]
**Next step**: [/writing-plans or /plan]
```

Present the brief. Do not begin implementation until approved.
