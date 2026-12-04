---
name: writing-plans
description: Creates detailed, bite-sized implementation plans before any code is written. Use when given a spec, feature request, or multi-step task. Decomposes work into 2–5 minute atomic steps with exact file paths and verification commands.
version: 1.0.0
---

# Writing Implementation Plans

Do not write any code yet. Create a plan first.

## Step 1 — Assume Zero Context

Treat the codebase as if you've never seen it. Map what you need:

1. Run Glob/Grep to find relevant files
2. Read entry points and existing patterns
3. Identify conventions to follow (don't invent new patterns when one exists)

## Step 2 — Confirm Scope with the User Before Planning

Before writing any steps, explicitly state and confirm:

- **Target files/modules**: list the specific files you intend to modify. If unsure, ask.
- **In scope**: what this plan covers
- **Out of scope**: what it intentionally ignores — especially adjacent code that looks related but won't be touched
- **Assumptions**: things you're assuming are true (flag if unverified)
- **Dependencies**: what must exist before this plan starts

> This step matters because the most common planning failure is modifying files adjacent to the problem without being asked to — docker-compose.yml, config files, or services that "look related". Get explicit confirmation of scope before writing steps. One sentence from the user saves multiple revert cycles.

## Step 3 — Decompose into Atomic Steps

Each step must be:

- **2–5 minutes of work** for a focused developer
- **Independently verifiable** (can be tested/checked on its own)
- **One logical operation** (create one file, add one function, write one test)

Format each step as a checkbox:

```
- [ ] 1. Add type `FooType` to `src/types/foo.types.ts`
- [ ] 2. Add Zod schema `fooSchema` to `src/validation/schemas.ts`
- [ ] 3. Write failing test in `__tests__/services/foo.service.test.ts`
- [ ] 4. Implement `FooService.create()` in `src/services/foo.service.ts`
- [ ] 5. Run `npm run typecheck && npm test` — confirm green
- [ ] 6. Create endpoint `api/foo/index.ts` using `createHandler`
- [ ] 7. Run `npm run lint && npm test` — confirm green
```

**Rule**: Every 3–5 implementation steps must be followed by a verification step.

## Step 4 — Identify Risks

For each risk, rate severity 🔴🟡🟢:

- Breaking changes to existing callers?
- DB schema migration needed?
- Cross-repo impact?
- Security implications?

## Step 5 — Dispatch a Plan Reviewer (optional)

For plans with 10+ steps or 🔴 risks, spawn a subagent to review:

```
Review this plan for: gaps, wrong ordering, missing verifications, unaddressed risks.
```

## Step 6 — Present & Wait

Present the complete plan.
**Do not write any implementation code until the user explicitly approves.**

After approval, execute steps in order. Check off each step as done. Stop if a step fails — do not skip ahead.
