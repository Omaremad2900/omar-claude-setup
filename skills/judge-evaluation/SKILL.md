---
name: judge-evaluation
description: Patterns for writing LLM-as-judge prompts. Use when designing evaluation loops, scoring AI outputs against criteria, or building auto-retry systems. Covers judge anatomy, scoring rubrics, and self-improving prompt loops.
version: 1.0.0
---

# LLM-as-Judge Patterns

## What Is a Judge Prompt?

A judge prompt is a **separate LLM call** that evaluates another LLM's output against explicit criteria. The judge is not the same call that produced the output — isolation is the point.

```
[Generator] → output → [Judge] → score → [Retry logic]
```

Use judges when you need:
- Objective pass/fail on generated code, text, or API responses
- Auto-retry until a quality threshold is met
- Consistent scoring across many outputs (evals)

---

## Anatomy of a Good Judge Prompt

```
[Role]       You are an impartial evaluator. Do not help — only assess.

[Input]      You will receive: [task], [criteria], [output to evaluate]

[Rubric]     For each criterion:
             - PASS (1.0): fully satisfied with evidence
             - PARTIAL (0.5): partially satisfied, gaps present
             - FAIL (0.0): missing or broken

[Output]     Return ONLY JSON:
             { "verdict": "PASS|FAIL", "score": 0.0-1.0, "criteria": [...] }

[Strictness] Score ≥ 0.85 required for PASS. Partial ≠ Pass.
```

### Critical Rules for Judge Prompts

1. **Separate context** — never use the generator's conversation for the judge
2. **Criteria before content** — list what to check before showing what to check against
3. **Force evidence** — require `file:line` or direct quotes, not impressions
4. **No encouragement** — "Do not suggest improvements. Only assess."
5. **Exit conditions** — define exactly what score triggers PASS

---

## Self-Improving Loop Pattern

```
while score < threshold:
  output = generator(task, learnings)
  verdict = judge(task, criteria, output)
  if verdict.passes:
    break
  learnings += verdict.blockers
  task += f"\n\nPrevious attempt failed:\n{verdict.blockers}"
```

### Implementation (TypeScript)

```typescript
async function generateWithJudge<T>(
  task: string,
  criteria: string[],
  generator: (task: string) => Promise<string>,
  judge: (task: string, criteria: string[], output: string) => Promise<Verdict>,
  maxRetries = 3,
  threshold = 0.85,
): Promise<T> {
  let learnings: string[] = [];

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const enrichedTask = learnings.length
      ? `${task}\n\nPrevious attempt blockers:\n${learnings.join('\n')}`
      : task;

    const output = await generator(enrichedTask);
    const verdict = await judge(task, criteria, output);

    if (verdict.score >= threshold && verdict.blockers.length === 0) {
      return JSON.parse(output) as T;
    }

    learnings = verdict.blockers;
    console.warn(`Attempt ${attempt} failed (score: ${verdict.score})`);
  }

  throw new Error(`Failed to meet quality threshold after ${maxRetries} attempts`);
}
```

---

## Rubric Design Patterns

### Binary Criteria (best for code)
```
- Does the endpoint return 401 for unauthenticated requests? PASS/FAIL
- Is the SQL parameterized? PASS/FAIL
- Are all TypeScript types explicit (no `any`)? PASS/FAIL
```

### Graded Criteria (best for prose/UX)
```
- Clarity (0.0-1.0): Is the explanation understandable to a non-technical user?
- Completeness (0.0-1.0): Does it cover all required topics?
- Accuracy (0.0-1.0): Are all claims factually correct?
```

### Weighted Scoring
```typescript
const score =
  (correctness * 0.4) +
  (security * 0.3) +
  (tests * 0.2) +
  (style * 0.1);
```

Weight security and correctness higher — style issues are rarely blockers.

---

## Common Judge Pitfalls

| Pitfall | Fix |
|---------|-----|
| Judge uses generator's context | Always fresh context / separate API call |
| Vague criteria ("good code") | Binary, specific, testable criteria |
| Judge suggests instead of scores | Add: "Do not suggest fixes. Only evaluate." |
| Score inflation | Add: "PARTIAL is not a PASS. Be strict." |
| Hallucinated evidence | Add: "You must cite file:line for every finding." |
| Circular reasoning | Criteria must be measurable without running the code |

---

## Calling the Built-in Judge Agent

```
Use the `agent-flow:judge` subagent for implementation evaluation:

Task agent with subagent_type=agent-flow:judge:
  prompt: |
    Task: [what was built]
    Acceptance criteria:
    - [criterion 1]
    - [criterion 2]
    Files: [file1.ts, file2.ts]
```

The judge returns structured JSON. Parse `verdict.blockers` to feed back
into the next implementation iteration.

---

## Eval Set Pattern (for prompt regression testing)

```typescript
// eval.ts — run against a set of known inputs/outputs
const cases = [
  { input: "...", expectedOutput: "...", criteria: [...] },
];

for (const c of cases) {
  const output = await model(c.input);
  const verdict = await judge(c.input, c.criteria, output);
  assert(verdict.score >= 0.9, `Regression: ${c.input}`);
}
```

Run this before deploying any prompt change.
