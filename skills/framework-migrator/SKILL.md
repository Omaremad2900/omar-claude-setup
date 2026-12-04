---
name: framework-migrator
description: >
  Full-project framework migration skill. Use this skill whenever a user wants to migrate,
  port, convert, or move a project from one framework to another. Trigger on phrases like
  "migrate my project", "convert to Next.js", "move from Vite to Next.js", "port to Nuxt",
  "convert CRA to Vite", "migrate to Bun", "move to Expo", or any mention of switching
  frameworks on an existing codebase. Always use this skill when the user has an existing
  project and wants to run it on a different framework — even if they phrase it casually
  like "I want to switch to Next.js" or "can we move this to Bun?". This skill produces a
  migration plan first, waits for approval, then executes the full migration automatically
  with no manual rewrites required. It also registers a `migrate` CLI command for direct use.
---

# Framework Migrator Skill

Migrates existing projects to a new framework following industry best practices.
Always forces the best-practice directory structure of the target framework regardless
of source layout. Never asks the user to rewrite anything manually.

## Supported Migration Paths

| From | To |
|---|---|
| React + Vite | Next.js (App Router) |
| Create React App (CRA) | Vite + React |
| Vue 2 / Vue 3 + Vite | Nuxt 3 |
| React Native (bare) | Expo (managed workflow) |
| Node.js (npm/yarn) | Bun |
| Express (Node.js) | Elysia (Bun) |

For unlisted paths, follow the same workflow and apply best-practice conventions
for the target framework. Read the relevant reference file from `references/` if one exists.

---

## Workflow Overview

```
1. SCAN    → Understand the source project
2. PLAN    → Produce a detailed migration plan
3. CONFIRM → Wait for user approval
4. EXECUTE → Perform full migration automatically
5. REPORT  → Summarise what changed, what to verify
```

---

## Step 1: Scan the Source Project

Before writing any plan, scan the source project thoroughly:

- Read `package.json` (dependencies, scripts, name)
- List top-level directory structure
- Identify entry points, routing strategy, and state management
- Detect env variable usage (`.env*` files)
- Detect config files: `vite.config`, `tsconfig`, `eslint`, `prettier`, `tailwind`, etc.
- Detect test setup (Jest, Vitest, Playwright, etc.)
- Detect any CI/CD config (`.github/workflows`, `Dockerfile`, etc.)
- Note all third-party integrations (auth, analytics, i18n, etc.)

Use `bash_tool` to run:
```bash
find <src> -maxdepth 3 -not -path "*/node_modules/*" -not -path "*/.git/*" | head -100
cat <src>/package.json
```

---

## Step 2: Produce the Migration Plan

Present the plan as a structured document with these sections:

### Plan Structure

```
## Migration Plan: <Source> → <Target>

### Project Summary
- Source framework, detected router, state mgmt, styling, test runner
- Total files to migrate (approx)

### Target Structure
Show the exact directory tree that will be created.

### Dependency Changes
- Packages to remove
- Packages to add
- Packages to keep (with any version bumps needed)

### File Migration Map
Table: source path → target path, with transformation note
(e.g., src/pages/Home.tsx → app/page.tsx [converted to Server Component])

### Config Changes
List each config file that will be created/modified/removed.

### Breaking Changes & Gotchas
Anything that needs special attention (e.g., client-only APIs, router differences).

### What Will NOT Be Migrated Automatically
Honest list of anything requiring manual follow-up after migration.

---
Shall I proceed with this migration? (yes / no / modify)
```

**Do not proceed until the user explicitly approves.**

---

## Step 3: Execute the Migration

Once approved, perform the full migration using `bash_tool` and `create_file`. Follow the
target framework's reference file precisely.

### Execution Order

1. **Scaffold target project structure** — create all directories
2. **Generate config files** — tsconfig, eslint, prettier, framework config, env examples
3. **Migrate source files** — rewrite imports, API calls, routing, component APIs
4. **Update package.json** — correct all deps and scripts
5. **Migrate tests** — adapt to target test runner if changed
6. **Migrate CI/CD** — update workflow files if present
7. **Run install** — `bun install` or `npm install` depending on target
8. **Verify build** — attempt `build` script and report result

For each file migration, apply transformations automatically:
- Rewrite import paths to match new structure
- Convert component patterns (e.g., `useRouter` from react-router → `useRouter` from next/navigation)
- Wrap client-side only components in appropriate boundaries
- Apply framework-specific file naming conventions

### Never Do
- Ask the user to manually edit files
- Leave `// TODO: migrate this` comments without resolving them
- Leave broken imports

---

## Step 4: Post-Migration Report

After execution, produce a concise report:

```
## Migration Complete ✓

### What changed
- X files migrated
- Y dependencies updated
- New structure: <tree>

### Build status
✓ Build passed  /  ✗ Build failed — see errors below

### Manual follow-up required
(Only if genuinely unavoidable — e.g., secrets, OAuth callback URLs)

### Recommended next steps
```

---

## CLI Command: `migrate`

When the user asks to set up the `migrate` command or says "create the command",
generate the script at `scripts/migrate.sh` and instruct the user to install it.

Read `references/cli.md` for the full CLI specification and argument handling.

---

## Reference Files

Load the relevant reference file when executing a migration:

- `references/react-vite-to-nextjs.md` — React/Vite → Next.js App Router
- `references/cra-to-vite.md` — CRA → Vite
- `references/vue-to-nuxt.md` — Vue 3 → Nuxt 3
- `references/rn-to-expo.md` — React Native → Expo
- `references/node-to-bun.md` — Node.js → Bun / Elysia
- `references/cli.md` — `migrate` CLI command spec

Always read the relevant reference file before executing migrations for that path.
If no reference file exists for the requested path, proceed using official docs knowledge
and best practices for the target framework.
