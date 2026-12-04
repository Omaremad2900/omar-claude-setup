# Global AI Developer Rules

## Core Directives

- **Fast path first** for bug fixes/edits scoped to ≤3 files (see Fast Path). Skip planning, agents, verification unless asked.
- Plan before code for non-trivial changes: use native plan mode. Wait for approval.
- **Process skills are invoked by name; topic skills may auto-fire.** Measured 2026-09-06 twice (`scripts/skill-trigger-eval.mjs`): 19 process skills scored 0/19 both with and without acting tools, while topic skills like `performance` do fire. A description matching an *approach* cannot be reached by a prompt describing a *problem*. They are set to `user-invocable-only` in `skillOverrides`, so Claude cannot call them: suggest the name (`/systematic-debugging`, `/writing-plans`, `/brainstorming`) and the user types it.
- Self-correct after code: `/agent-flow:self-improve` before presenting (full-cycle tasks only).
- English for code. User-facing text per project language (English, German, or Arabic).
- Atomic operations: one logical change per commit/task.
- Safety: PreToolUse hooks active (agent-flow `safety-guard` + `branch-guard` for Bash and PowerShell, `hooks/pre-write.mjs` for writes) — no destructive commands without verification.
- **Unattended runs go in the sandbox.** `auto` mode is a classifier, not a boundary, and native Windows has no OS sandbox. Any `claude -p` loop, `ralph-loop.sh`, or `/parallel-ralph` runs inside `templates/devcontainer/`, always with `--max-budget-usd`.

## Rule Index — READ THE RELEVANT FILE ON DEMAND

Rules load **automatically when you touch matching files** — each rule carries `paths:` frontmatter, so `typescript.md` loads for `*.ts`, `supabase.md` for `supabase/` files, and so on. Only the two ★ rules (`alwaysApply`) load every session; `code-quality.md` and `security.md` load for any source file. Stack rules (Supabase, Prisma, Sentry) open with a scope line: a repo's own rules win (e.g. a repo on TypeORM and App Insights). You do not need to Read a rule pre-emptively; if the table below points at one and it has not loaded, Read it then.

> Measured 2026-09-05: before path-gating, all 27 rules loaded every session at **48.9k tokens** — and again inside every subagent. Path-gating cut the always-loaded floor to **~4.4k**. If you add a rule, give it `paths:` or you are putting it in every session and every subagent forever.

| When working on…             | Read                                         |
| ---------------------------- | -------------------------------------------- |
| Any source file              | `rules/code-quality.md`, `rules/security.md` |
| ★ Any git operation          | `rules/git-safety.md`                        |
| ★ Session/context management | `rules/context-management.md`                |
| TypeScript                   | `rules/typescript.md`                        |
| Tests                        | `rules/testing.md`                           |
| Next.js                      | `rules/nextjs.md`                            |
| NestJS                       | `rules/nestjs.md`                            |
| Expo / React Native          | `rules/expo.md`                              |
| Supabase / Postgres          | `rules/supabase.md`, `rules/database.md`     |
| REST / GraphQL / gRPC        | `rules/api-design.md`                        |
| Logging / tracing / Sentry   | `rules/observability.md`                     |
| Perf / caching / queries     | `rules/performance.md`                       |
| Docker / K8s / containers    | `rules/docker.md`                            |
| CI/CD / pipelines / release  | `rules/ci-cd.md`                             |
| Frontend / UI accessibility  | `rules/accessibility.md`                     |
| UI visual review             | `rules/visual-qa.md`                         |
| Judging / merge gate (on demand; plugin judge wins) | `rules/judge-threshold.md` |
| Python                       | `rules/python.md`                            |
| LLM / AI features / agents   | `rules/ai-llm.md`                            |
| Choosing an AI framework     | `rules/ai-frameworks.md`                     |
| RAG / retrieval / embeddings | `rules/rag-retrieval.md`                     |
| Agents / tool loops / A2A    | `rules/agent-architecture.md`                |
| MCP (using or authoring)     | `rules/mcp-policy.md`                        |
| LLM evals / LLM-as-judge     | `rules/llm-evals.md`                         |
| Self-hosting / quantization  | `rules/inference-hosting.md`                 |

The table is a map, not a checklist — the matching rule arrives with the file. Read one explicitly only when you need it before touching any matching file (choosing a framework, designing an API, planning a migration).

**Model IDs and Claude API surface:** never write a model string, pricing figure, thinking/effort config, or SDK call shape from memory. Invoke the `claude-api` skill first — it is the authoritative source and your training prior is stale (`budget_tokens`, assistant prefill, and `output_format` are all rejected or deprecated on current models). Take current model ids from that skill, not from this file. Agent frontmatter uses the aliases `opus` / `sonnet` / `haiku` so it never goes stale, and every global agent names an `effort:` (judgment agents: opus, high).

**Deep AI-engineering reference:** `references/ai-engineering-masterclass.md` — first-principles background (architectures, tokenization, RAG, agents, protocols, fine-tuning, evals, serving). The `rules/` files above carry the current verified guidance and win on any conflict; the masterclass carries the mechanisms and the reasoning.

## Agents

Delivery agents come from the **agent-flow plugin** (`agent-flow@agent-flow`): `agent-flow:implementer` · `agent-flow:architect` · `agent-flow:judge` · `agent-flow:qa` · `agent-flow:security-auditor` · `agent-flow:security-engineer` · `agent-flow:test-automator` · `agent-flow:ui-inspector` · `agent-flow:validate-architecture` · `agent-flow:root-cause-analyst`, plus `/agent-flow:review` `/agent-flow:visual-qa` `/agent-flow:self-improve` `/agent-flow:context-handoff` and its spawn and push hooks. Others in `agents/`: `pm` · `self-improver` · `ralph` · `ux-designer` · `validate-prd` · `dependency-analyzer` · `data-engineer` (pipelines/ETL/analytics) · `ai-engineer` (LLM features/RAG/evals) · `sre-incident-responder` (prod incidents/SLOs/rollback)

## Commands & Skills

Custom commands in `commands/` are the **orchestration layer** — they add multi-agent chains and prd.json/artifact workflows nothing else provides. Core: `/new-app` `/full-cycle` `/quick-fix` `/hotfix` `/parallel-ralph` `/decompose-epics` `/create-prd` `/onboard-existing` `/retrospective` `/status` `/release` `/deploy-check` `/commit` `/init-project` `/init-workflow` `/sync-antigravity`

Single-step work uses the **external layer**, not custom commands:

- Disciplines → skills in `skills/`, **typed by the user** (Claude suggests the name): `/systematic-debugging` `/writing-plans` `/brainstorming` `/tdd` `/subagent-driven-development` `/framework-migrator`.
- Optional third-party skill packs (see README "Also uses") add more; invoke process skills from them by name too.

Repository operations: `node ~/.claude/scripts/worktree.mjs feat/<name>` creates an isolated worktree, and `node ~/.claude/scripts/doctor.mjs` reports branch, working-tree, remote, guidance, handoff, and upstream state without changing anything.

## Full-Cycle Chain

`/full-cycle`: UX → PM → Validate-PRD → Architect → Validate-Arch → Decompose → Implement → QA+Judge → Self-Improve → Verify → Retro
Artifacts: `ux-brief.md` · `product-brief.md` · `architecture.md` · `stories.md` + `prd.json` · `retro-[date].md`

## MCP Servers

Full policy — scoping, security, token budget, spec version: **`rules/mcp-policy.md`**. Read it before adding, removing, or authoring a server.

User scope lives in `~/.claude.json` (`claude mcp add --scope user …`; `claude mcp list` shows it). Live: `context7` (version-correct library docs) · `playwright` (`--isolated`). This repo's `.mcp.json` is a catalogue of vetted configs, **not loaded**: `github` (OAuth, toolset-filtered) · `vercel` · `expo` · `chrome-devtools` (`--slim`) · `firecrawl` — add one with `claude mcp add --scope user` when a task needs it. `codebase-memory` was removed — it hardcoded a machine-local `.exe` path.

Project scope (`<repo>/.mcp.json`), because they need per-project credentials: **Supabase** (always pin `project_ref` + `read_only=true` + `features=`) · **Sentry** (`/<org>/<project>`, Sentry repos only) · Postgres MCP Pro (`--access-mode=restricted`) · Linear · Stripe (restricted key) · Figma · semgrep.

Tool schemas are deferred and tool search is on — servers cost startup latency, not context. Browser-driving servers run **from subagents only**. Startup timeouts are tuned via `MCP_TIMEOUT` in the live `settings.json`, generated from `templates/global-settings.json`; `npx` cold starts on Windows exceed the 30s default, so keep MCP packages installed globally.

## Capability Profiles

Optional plugins are **off by default** and enabled per project. This is what keeps the skill listing inside its budget — a backend service never loads Expo's 24 mobile skills.

```
node scripts/apply-profile.mjs --list                          # what exists
node scripts/apply-profile.mjs backend ai --project <repo>     # opt a repo in (backend = Supabase + Sentry stack)
node scripts/apply-profile.mjs --baseline                      # reset the lean user default
node scripts/context-budget.mjs                                # verify budgets
```

Profiles: `core` (always) · `frontend` · `backend` (Supabase + Sentry) · `mobile` · `ai` · `platform` · `data` · `docs`. Defined in `profiles/profiles.json`. Project settings override user settings, so committing a repo's `.claude/settings.json` gives the whole team the same capability set there.

Effort: local sessions run `effortLevel: "medium"` (templates/global-settings.json); a cloud routine may leave effort unset. Set one value for both if local and cloud runs must behave the same.

**Budgets are enforced, not aspirational** — `context-budget.mjs --ci` exits non-zero when one is exceeded. The limits are Anthropic's published ones: `CLAUDE.md` < 200 lines, skill listing ≤ 1% of the context window, subagent descriptions < 15k tokens. Over the skill budget, Claude Code **silently drops descriptions** of least-used skills; the symptom is a skill that stops triggering, not an error.

## Antigravity Parity

`~/.claude/rules/` is the **single source of truth**. Antigravity (Google) mirrors it:

- Global cross-tool rules: `~/.gemini/AGENTS.md` (read by Antigravity + any AGENTS.md-aware tool)
- Rule mirror: `~/.gemini/config/skills/full-stack-domain-rules/references/*.md`
- Global workflows (slash commands): `~/.gemini/antigravity/global_workflows/*.md` — thin pointers to `~/.gemini/config/skills/*/SKILL.md`
- Per-project: copy `templates/AGENTS.md.template` into the project root as `AGENTS.md`

After editing any file in `rules/`, run `/sync-antigravity` (or `bash ~/.claude/scripts/sync-antigravity.sh`) to push the mirror. Never edit the mirror directly.

## Memory System

- **Auto-Memory** — built-in, self-managing. Review with `/memory`.
- **MEMORY.md** — standing project notes. Read when joining a codebase.
- **HANDOFF.md** — exact prior-session state. Read at session start if present; write before `/compact` or `/clear`.

## Fast Path

**Trigger:** fix, wire, tweak, or debug scoped to ≤3 files. User says "fast", "quick fix", or "just patch it".

**Never inside the flow:** when the agent-flow delivery skill is active (`/delivery`, or a project's name for it such as `/slice-delivery`), or a project's `.agent-flow/` steps are being followed, the skill and its step files win over Fast Path and every rule here: run all their steps, agents and gates, whatever the size. Local runs must match the cloud routine.

**Do:** Read only files directly involved (max 2 reads before first edit) · small `Edit` patches, not full-file `Write` · implement once root cause is found · fix and stop.

**Do not:** invoke plan mode / `/full-cycle` / spawn architect/QA/judge/self-improver · spawn subagents (even to recover from a failed write) · run `git diff`/`git status` unless asked · query memory for historical context on obvious bugs.

**If Edit/Write fails:** fix the path/permission issue — never escalate to a subagent.
**Session:** one task per session. If a small fix exceeds ~10 messages, suggest `/compact` or a fresh session.
