---
description: Full product development cycle � UX ? PM ? Validate ? Architect ? Readiness ? Decompose ? Implement ? QA + Judge ? Self-Improve ? Verify ? Retrospective. Each phase writes an artifact file. Fully resumable.
---

Run the complete development cycle for: $ARGUMENTS

**Execute ALL phases IN ORDER. Do not skip unless explicitly stated. Do not write code until Phase 5 is approved.**

**Resuming**: If artifact files exist (ux-brief.md, product-brief.md, architecture.md, stories.md), read them instead of re-running that phase. Ask the user which phase to resume from.

---

## PRE-FLIGHT � Load Project Context (always run before Phase 0)

Check if this project was created with `/new-app` by looking for these files in the project root:
- `prd.json` � machine-readable stack decisions
- `architecture-summary.md` � compact architecture reference

**If `prd.json` exists:**
1. Read it silently (do not show the user)
2. Extract the `stack` object � these are **locked decisions**. Do NOT contradict them.
   Every phase must respect: DB choice, auth provider, API layer, job runner, email service, etc.
3. Extract the `features` array � check which are already `"status": "done"` to avoid re-implementing
4. Store a summary of locked decisions to pass to the architect in Phase 3 (see below)
5. When you implement a new feature in Phase 6, update `prd.json`: set `status: "done"` and `passes: true`

**If `architecture-summary.md` exists:**
- Use it as the quick reference in Phase 3 and Phase 6 (brief ralph from this, not full `architecture.md`)
- Only load `architecture.md` for the specific section relevant to the feature being designed

**If neither exists:**
- This is a new or pre-existing project not built with `/new-app` � proceed normally through all phases
- The architect in Phase 3 will design from scratch (no REVIEW mode; treat as a fresh architecture)

> This pre-flight check prevents `/full-cycle` from accidentally choosing a different database,
> auth provider, or API pattern than the one the architect already designed for this project.

---

## Phase 0 � UX Designer (conditional)

**Skip if**: pure backend feature, no UI changes, or user explicitly skips.

**Delegate to the `ux-designer` agent.**

The ux-designer will:
- Map the user flow step by step
- Define required components and their states (loading, error, empty, success)
- Identify friction points and accessibility requirements
- Define all user-facing copy

**? ARTIFACT: Write `ux-brief.md`**

**STOP. Present ux-brief.md to the user. Wait for approval before continuing.**

---

## Phase 1 � PM (Requirements)

**Delegate to the `pm` agent.**

The pm agent reads `ux-brief.md` (if it exists) and will:
- Define the user story and acceptance criteria
- Identify what is in scope and out of scope
- Reference the UX brief for copy and flow requirements
- List open questions (resolve them before proceeding)
- Produce a complete task breakdown

**? ARTIFACT: Write `product-brief.md`**

**STOP. Present product-brief.md to the user. Wait for explicit approval before continuing.**

---

## Phase 2 � Validate PRD

**Delegate to the `validate-prd` agent.**

The validate-prd agent reads `product-brief.md` and checks:
- Every acceptance criterion is binary (testable)
- Error cases are defined
- API contracts are specified or referenced
- No ambiguous requirements

**Verdict: READY | NOT_READY | CONDITIONALLY_READY**

- If NOT_READY: **STOP. PM must revise product-brief.md. Re-run Phase 2.**
- If CONDITIONALLY_READY: resolve open questions, then continue.
- If READY: continue to Phase 3.

---

## Phase 3 � Architect (Design)

**Delegate to the `agent-flow:architect` agent.** (plan-mode only, no code)

### Pre-step: Run dependency-analyzer (REVIEW mode only)

Before invoking the architect in REVIEW mode, run the dependency-analyzer agent:

`
Analyze the import/export graph for files likely affected by this new feature.
Identify: circular dependency risks, orphaned modules, and which existing modules the new feature will touch.
Output a compact dependency report for the architect to use when designing the delta.
`

Pass the dependency report to the architect invocation below as additional context.
### If `prd.json` exists (project built with `/new-app`):

Invoke the architect with `[MODE: REVIEW]`:

```
[MODE: REVIEW]
This project already has a locked architecture. Do NOT rewrite it.

Locked stack from prd.json:
  primaryDb: {value}
  backend: {value}
  auth: {value}
  apiLayer: {value}
  jobs: {value}
  email: {value}
  storage: {value}
  [include full stack object]

Existing features (already done � do not redesign):
  {list from prd.json features where status = "done"}

Feature request: read product-brief.md and ux-brief.md (if exists).

Produce an Architecture Delta:
  - Design only what this new feature needs
  - Respect the locked stack � suggest additions only, never replacements
  - Append the delta to the end of architecture.md
  - Add new feature entries to prd.json features array (pending, passes: false)
  - Show the Delta Card for human approval
```

The architect will:
- Read `prd.json` to understand locked stack decisions
- Design ONLY the delta for this specific feature
- **NEVER rewrite the base architecture**
- **NEVER change the `stack` object in `prd.json`**
- Append a new "## Architecture Delta � {feature}" section to `architecture.md`
- Add new entries to `prd.json` features array
- Show the Delta Card for approval

### If `prd.json` does NOT exist (greenfield or pre-existing project):

Invoke the architect with `[MODE: INIT]`:

```
[MODE: INIT]
Read product-brief.md and ux-brief.md (if exists).
Produce architecture.md covering the full system design.
Show the Summary Card when done. Wait for human approval.
```

Then after approval, invoke with `[MODE: DISTILL]`:

```
[MODE: DISTILL]
The user has approved architecture.md.
Produce architecture-summary.md and prd.json now.
```

**? ARTIFACT: Architect appends to or creates `architecture.md` + updates `prd.json`**

**STOP. Show the architect's card to the user. Wait for explicit approval before continuing.**

---

## Phase 3b � Validate Architecture

**Delegate to the `agent-flow:validate-architecture` agent.** (read-only � no code written)

The agent-flow:validate-architecture agent reads the relevant section of `architecture.md` (the new delta if
REVIEW mode, or the full file if fresh design) and scans the codebase to find blockers:

- Files listed that don't exist yet (flags as "needs creation" � expected)
- Proposed changes that conflict with existing file structure or interfaces
- Missing packages not in package.json / requirements.txt
- Conflicting API contracts or breaking changes to existing callers
- Database migration conflicts or wrong migration number
- Circular dependency risks

**Verdict: PROCEED | FIX BLOCKERS FIRST**

- If FIX BLOCKERS FIRST: **STOP. Architect must revise. Re-run Phase 3.**
- If PROCEED: continue to Phase 4.

---

## Phase 4 � Decompose into Stories

**Run `/decompose-epics`** � reads `product-brief.md` and `architecture-summary.md`
(or `architecture.md` if no summary exists), produces implementable stories.

**? ARTIFACT: Write `stories.md` + update `prd.json`**
If `prd.json` already exists (from `/new-app`), append new features to the existing `features` array.
Do not overwrite existing entries that are already `"status": "done"`.

Review the story map with the user. Confirm order and priorities before proceeding.

---

## Phase 5 � Prompt Engineer (conditional)

**Skip if**: no AI prompts, system instructions, or LLM calls are involved.

**Delegate to the `prompt-engineer` agent.**

The prompt-engineer reads `architecture.md` and any affected prompt files and will:
- Review new or modified prompts for ambiguity and hallucination risk
- Check output format reliability
- Confirm prompt alignment with acceptance criteria

**STOP if prompts were revised. Present changes. Wait for approval.**

---

## Phase 5.5 -- Create Feature Branch

Before writing any code, create an isolated feature branch:

```bash
git checkout -b feat/[feature-name-kebab-case]
```

**Rules:**
- Never implement on `main` or `master` -- all Phase 6 commits are isolated dev history
- Branch name: `feat/[short-description]` e.g. `feat/user-auth`, `feat/payment-flow`
- Resuming a cycle: `git checkout feat/[name]` (don't create a second branch)

> Per-story commits are safe *because* they land on a feature branch. Phase 7 reviews the full diff vs main. Nothing reaches main until you approve the PR in Phase 9.5.

### Stale-Branch Check (run every time before Phase 6)

```bash
git fetch origin
git rev-list HEAD..origin/main --count
```

Interpret the result:

| Count | Action |
|---|---|
| 0 | ✓ Branch is up to date — proceed to Phase 6 |
| 1–5 | ⚠️ Branch is slightly behind. Rebase before implementing: `git rebase origin/main` |
| 6+ | 🛑 Branch is significantly stale. Rebase is mandatory. Warn the user: "Your feature branch is N commits behind main. Rebasing now to prevent merge conflicts." |

After rebase, re-run the count check. Do not proceed to Phase 6 until count == 0.

> **Why this matters**: Starting implementation on a stale branch means Phase 9.5 PR will have merge conflicts. Rebasing now costs 30 seconds; resolving conflicts after a 3-hour implementation session costs much more.

---

## Phase 6 � Implement

Now write the code:

- Follow all `CLAUDE.md` rules and `.claude/rules/` for the current project
- Implement in the order defined in `architecture.md` (or the delta section for REVIEW mode)
- Brief the executor using `architecture-summary.md` + the specific feature section from `architecture.md`
- Write tests alongside implementation, not after
- Read `progress.txt` if it exists � learnings from previous iterations
- After each story is done, mark it `"passes": true` and `"status": "done"` in `prd.json`

**Executor selection â€” choose before implementing:**
- If prd.json has 2+ stories with parallelSafe: true: run /parallel-ralph (concurrent wave execution, maximum throughput)
- If all stories are parallelSafe: false OR PRD has 3 or fewer stories: run alph (sequential is correct and simpler)

---

## Phase 7 � QA + Judge + Security Review

**Run `/agent-flow:review`** � delegates to `agent-flow:qa`, `agent-flow:judge`, and `agent-flow:security-auditor` agents **in parallel**.

- **QA**: correctness, edge cases, error handling, standards, stack-specific checks (reads architecture-summary.md first)
- **Judge**: does implementation satisfy every acceptance criterion in product-brief.md?
- **Security-auditor**: deep auth/RLS/injection audit � Opus model, more thorough than QA's security pass. Checks JWT guards, RLS policies, input validation, CORS, secrets exposure, IDOR risks.

All three run in parallel. Combined verdict with MERGE READY: yes/no.

Fix all ?? CRITICAL issues before proceeding. Address ?? warnings where practical.

---

## Phase 8 � Self-Improve + Judge Retry Loop

**Parse the judge verdict from Phase 7 first:**

- **MERGE READY** (score = 0.85, no ??): proceed to self-improver for polish, then continue to Phase 9.
- **NEEDS MINOR FIXES** (score 0.75�0.84, no ?? blockers): self-improver addresses warnings, then continue.
- **NOT READY** (score < 0.75 OR any ?? blocker): trigger the retry loop below.

### Judge Retry Loop (max 2 cycles)

**Cost awareness**: Each retry cycle invokes Opus (judge + security-auditor) and Sonnet (self-improver). Log before starting: `Retry loop starting - cycle 1/2.` Always proceed.

If NOT READY:

1. **Feed blockers to self-improver**: Pass the judge's lockers array explicitly:
   `
   The judge returned NOT READY. Fix ONLY these failing criteria:
   [paste judge blockers list]
   Do not change anything outside the scope of these blockers.
   `
2. **Self-improver implements fixes** targeting the failing criteria only.
3. **Re-run Phase 7** (QA + Judge + Security-Auditor) on the changed files.
4. If still NOT READY after 2 retry cycles: **STOP. Show the user the remaining blockers and ask how to proceed.**

### After passing verdict (any path):

**Delegate to the self-improver agent** for final polish:
- Auto-fixes remaining style issues and architecture violations
- Verifies implementation matches PM's acceptance criteria from Phase 1
- Checks all stories in prd.json are marked complete

---

## Phase 9 � Final Verification

Run the project's full quality suite:

| Stack           | Command                                                                 |
| --------------- | ----------------------------------------------------------------------- |
| Node/TypeScript | `npm run typecheck && npm run lint && npm run format:check && npm test` |
| Python          | `mypy . && ruff check . && pytest`                                      |
| Go              | `go vet ./... && go test ./...`                                         |

---

## Phase 9.5 -- Pull Request (Human Approval Gate)

**This is the final gate. Nothing merges to main without your explicit approval.**

Using the GitHub MCP, create a PR:

- **Title**: [feature name from product-brief.md]
- **Base**: `main` (or `master`) | **Head**: `feat/[name]`
- **Body**: include summary bullets, story IDs completed, judge score, QA verdict, test pass status

`STOP. Do not merge. Do not push anything else.`  
Wait for your review. If you request changes, push additional commits to the feature branch -- the PR updates automatically. Merge only when you are satisfied.

---

## Phase 10 � Retrospective

**Run `/retrospective`** � reads prd.json, progress.txt, git log.

**? ARTIFACT: Write `retro-[YYYY-MM-DD].md`**
**? Append to `progress.txt`**

---

## Summary Report

| Phase                  | Artifact                | Status | Notes                   |
| ---------------------- | ----------------------- | ------ | ----------------------- |
| 0 � UX Designer        | ux-brief.md             | ?/??  | skipped if backend-only |
| 1 � PM                 | product-brief.md        | ?/?  | �                       |
| 2 � Validate PRD       | (verdict)               | ?/?  | �                       |
| 3 � Architect          | architecture.md delta   | ?/?  | REVIEW or INIT mode     |
| 3b � Validate Arch     | (verdict)               | ?/?  | blockers resolved       |
| 4 � Decompose          | stories.md + prd.json   | ?/?  | N stories               |
| 5 � Prompt Engineer    | (inline)                | ?/??  | skipped if no prompts   |
| 6 � Implement          | prd.json (stories done) | ?/?  | N/N stories done        |
| 7 � QA + Judge + Sec   | (verdict)               | ?/?  | score: X.X              |
| 8 � Self-Improve       | (inline)                | ?/?  | �                       |
| 9 � Final Verification | (pass/fail)             | ?/?  | typecheck/lint/tests    |
| 9.5 -- PR Gate          | GitHub PR               | STOP       | awaiting your merge     |
| 10 � Retrospective     | retro-[date].md         | ?/?  | N action items          |

List any cross-repo changes that require coordinated deployment.
