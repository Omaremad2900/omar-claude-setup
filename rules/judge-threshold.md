---
description: Judge pass threshold — read on demand by /full-cycle and merge gates. The agent-flow plugin's judge agent is the source; this file mirrors it.
paths:
  - "NEVER_AUTO_LOAD"
---

# Judge Pass Threshold

Source of truth: the agent-flow plugin's `agents/judge.md`. This file mirrors it for the global
commands (`/full-cycle`, `/quick-fix`, `/hotfix`); on any difference the plugin wins. It is not
auto-loaded (it was an always-on duplicate in every session and subagent).

A task is MERGE READY only when ALL of these are true:

- judge score >= 0.85, and no acceptance criterion is FAIL
- the `agent-flow:qa` agent found zero BLOCKING issues (severity: critical or high)
- the repo's check command passes: `repos[].checkCmd` in flow.config.json, else the command the
  repo's CLAUDE.md / AGENTS.md names (e.g. `npm run check`). It covers typecheck, lint and tests.

## Score Interpretation

| Score     | Verdict           | Action                                                              |
| --------- | ----------------- | ------------------------------------------------------------------- |
| >= 0.85   | MERGE READY       | Proceed to merge after the automated checks pass                    |
| 0.75–0.84 | NEEDS MINOR FIXES | List the fixes; merge waits until they are fixed and a re-judge scores >= 0.85 |
| < 0.75    | NOT READY         | Fix through an implementer (`agent-flow:implementer`), then review again (`/agent-flow:review`) |

## Required Output Format

The judge outputs its score on the last line in this exact format:

```
JUDGE_SCORE: 0.XX | VERDICT: [MERGE READY | NEEDS MINOR FIXES | NOT READY]
```

## QA Blocking Criteria

QA issues that BLOCK merge regardless of judge score:

- SQL injection or XSS vulnerability
- Hardcoded secrets or API keys
- Missing auth check on protected route
- Unhandled promise rejection that crashes the process
- Type assertion that bypasses runtime safety (`as any`, `!` on potentially null)
