---
description: Onboard an existing codebase (not built with /new-app) into the locked-stack system. Reads the real codebase, generates architecture-summary.md + prd.json, and puts the project into the state where /full-cycle and /quick-fix work with full stack awareness.
---

# /onboard-existing — Onboard an Existing Codebase

Use this when you have an existing project that was NOT built with `/new-app` and you want to use `/full-cycle` to add features to it correctly — with stack locking, architecture-aware reviews, and proper context for all agents.

**After running this command, `/full-cycle` will enter REVIEW mode (not INIT) and all agents will read the locked stack correctly.**

---

## Step 1 — Discover the Stack (read all in parallel)

Read these files simultaneously to understand what's actually built:

- `package.json` / `requirements.txt` / `go.mod` — installed dependencies reveal the stack
- `tsconfig.json` / `next.config.js` / `nest-cli.json` — framework config
- `prisma/schema.prisma` OR `src/database/` OR `models/` — database schema
- `src/app/` OR `pages/` OR `app/` — frontend routing structure
- `src/modules/` OR `src/routes/` — backend module structure
- `.env.example` OR `.env.local` — environment variables reveal services in use
- `supabase/migrations/` OR `drizzle/` — DB migration history
- `eas.json` / `app.json` — mobile app config if present
- `docker-compose.yml` OR `Dockerfile` — infrastructure setup

Note: never read the entire codebase. Read only the structure files above. Use `glob` for directory trees.

---

## Step 2 — Run Dependency Analyzer

Delegate to the `dependency-analyzer` agent:

```
Analyze the import/export graph of this existing codebase.
Identify: the main architectural layers (controllers/services/repositories or equivalent),
circular dependencies if any, and the primary feature domains (what modules/routes exist).
Produce a compact domain list for use in the feature inventory below.
```

---

## Step 3 — Identify Existing Features

Based on what you read in Step 1 and the dependency analysis in Step 2, produce a feature inventory:

For each distinct user-facing feature area detected (auth, user management, billing, etc.):
- Name it
- Assess its implementation status: `fully implemented`, `partially implemented`, or `stub only`
- Note which DB tables / API routes / UI pages it covers

Show this inventory to the user and ask:
1. Is this feature list accurate? Anything missing or wrongly named?
2. Are there features listed as "partial" that you consider done for now?
3. What's the next feature you want to add? (This becomes the first `/full-cycle` target.)

**Wait for user confirmation before proceeding.**

---

## Step 4 — Write `architecture-summary.md`

Using the confirmed stack and feature inventory, write `architecture-summary.md` in the project root.

Follow the template from the `agent-flow:architect` agent (agent-flow plugin, `plugin/agents/architect.md`) (the `architecture-summary.md` template section).

Key rule: **describe what IS built, not what should be built.** This is a read of reality, not a design doc.

Include:
- Actual stack (detected from package.json, not assumed)
- Actual DB schema (table/collection names from migrations or models)
- Actual auth setup (provider detected from env vars and dependencies)
- Actual API surface (routes/modules found in codebase)
- Feature list in implementation order (inferred from git history or file structure)

---

## Step 5 — Write `prd.json`

Write `prd.json` in the project root using the standard template from the `agent-flow:architect` agent (agent-flow plugin, `plugin/agents/architect.md`).

Rules:
- `stack` object: populated from the real detected stack — this is now LOCKED
- `features` array: each confirmed-done feature gets `"status": "done"`, `"passes": true`
- Partially implemented features: `"status": "pending"`, `"passes": false`
- Use sequential `feat-001`, `feat-002` IDs

---

## Step 6 — Confirm Onboarding Complete

Show the user:

```
╔═══════════════════════════════════════════════════════╗
║  ONBOARDING COMPLETE — {Project Name}                 ║
╠═══════════════════════════════════════════════════════╣
║  Stack locked:                                        ║
║    Frontend:  [detected]                              ║
║    Backend:   [detected]                              ║
║    DB:        [detected]                              ║
║    Auth:      [detected]                              ║
╠═══════════════════════════════════════════════════════╣
║  Features inventoried:                                ║
║    Done:    [n] features                              ║
║    Pending: [n] features                              ║
╠═══════════════════════════════════════════════════════╣
║  Files written:                                       ║
║    ✅ architecture-summary.md                         ║
║    ✅ prd.json                                        ║
╠═══════════════════════════════════════════════════════╣
║  NEXT STEPS                                           ║
║  Run /full-cycle to add your next feature.            ║
║  The architect will enter REVIEW mode automatically.  ║
╚═══════════════════════════════════════════════════════╝
```

---

## What This Does NOT Do

- Does not write or change any application code
- Does not generate `architecture.md` (the full design doc) — only the summary
- Does not validate that existing code is correct or well-tested
- Does not set up git, CI/CD, or any infrastructure

If you want a full audit of the existing codebase's quality, run `/agent-flow:review` after onboarding.
