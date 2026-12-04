---
name: subagent-driven-development
description: Orchestrates parallel subagents for complex tasks — specification review, parallel implementation, and multi-pass code review. Use when a task is too large for one context window, or when you want parallel quality checks.
disable-model-invocation: true
version: 1.0.0
argument-hint: "[task or PR to review]"
allowed-tools: Read, Grep, Glob
---

# Subagent-Driven Development

Use parallel subagents to protect the main context window and get independent perspectives.

## Pattern 1 — Specification Compliance Check (Pre-Implementation)

Before writing code, spawn a spec-review subagent:

```
Task: Review the implementation plan against the requirements.

Requirements: [paste requirements / acceptance criteria]
Plan: [paste the plan from /writing-plans]

Check:
1. Does the plan cover ALL acceptance criteria?
2. Are there gaps or ambiguities in the plan?
3. Are there hidden dependencies not accounted for?
4. What edge cases are missing?

Return: list of gaps and questions that must be resolved before implementation.
```

Resolve all gaps before coding.

## Pattern 2 — Parallel Implementation (Fan-Out)

For tasks with multiple independent modules, implement in parallel:

```
Subagent A: Implement the data layer (types, schema, migration)
Subagent B: Implement the service layer (business logic, tests)
Subagent C: Implement the API layer (endpoint, validation, docs)
```

Each subagent gets:
- The full spec
- Its specific scope
- Reference to existing patterns in the codebase
- A list of interfaces it must conform to

Main agent integrates the outputs and runs the full test suite.

## Pattern 3 — Two-Pass Code Review (Post-Implementation)

After implementing, spawn two independent reviewers in parallel:

**Subagent A — Specification Compliance:**
```
Task: Verify the implementation matches the spec.

Spec: [acceptance criteria]
Changed files: [list of files]

Read each file and check:
1. Does every acceptance criterion have corresponding code?
2. Are error cases handled as specified?
3. Are German user-facing messages used (if applicable)?
4. Does the response shape match the API contract?

Report: ✅ criteria met | 🔴 criteria missing | 🟡 partial implementation
```

**Subagent B — Code Quality Review:**
```
Task: Review for bugs, security issues, and code quality.

Changed files: [list of files]
Local standards: [paste CLAUDE.md rules]

Check:
- Logic errors, race conditions, off-by-one
- Input validation gaps
- Error handling (catch unknown, no exposed error.message)
- TypeScript correctness (no any, proper null checks)
- Security (auth bypass, data exposure, injection)
- Performance (N+1, unbounded queries)

Report: 🔴 CRITICAL | 🟡 WARNING | 🟢 OK
```

Fix ALL 🔴 issues before merging. Address 🟡 warnings when practical.

## Pattern 4 — Large Codebase Investigation

For research tasks that would fill the main context:

```
Task: Find all places where [X] is used and document the pattern.

Search: [specific query]
Report back:
- File paths and line numbers
- Pattern summary (what's consistent vs inconsistent)
- Any places where the pattern is broken or missing
- Recommendation for the new implementation
```

Use subagent results as input to the main implementation — do not re-read the same files.

## Context Preservation Rules

When using subagents:
1. Give them a focused, scoped task — not "look at everything"
2. Tell them exactly what to return — not open-ended exploration
3. Have them report **summaries with file:line references**, not full file contents
4. Use their output directly — do not re-investigate what they already found

## Pattern 5 — Pre-Implementation Dependency Map

Before architect designs anything, run `dependency-analyzer` to get ground truth:

```
Task: Map the dependency graph for [feature area].
Focus on: [relevant files/modules]

Return:
- Import graph (direct + 1 level transitive)
- Circular dependencies (blocking)
- Orphaned files (dead code risk)
- Interface contracts for files that will change
- Constraint recommendation for the architect
```

Use the output as input to architect. Skip this if the change is isolated to a single new file.

## Pattern 6 — Security Deep Audit

Run `agent-flow:security-auditor` when any auth, RLS, API key handling, or new endpoint was changed:

```
Task: Security audit of recent changes.
Changed files: [list]
Context: [what the changes do]
```

Deeper than QA security checks — looks for exploitable vulnerabilities specifically.

## Pattern 7 — Continuous Test Generation

Run `agent-flow:test-automator` after implementing any new function or module:

**Mode A — generate tests:**
```
Task: Generate tests for [file].
Framework: [vitest | jest | pytest]
```

**Mode B — diagnose failures:**
```
Task: Analyze failing tests.
Test output: [paste failing test output]
```
