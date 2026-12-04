# omar-claude-setup

My global [Claude Code](https://docs.claude.com/en/docs/claude-code) setup, kept under version control and tested in CI like any other codebase: rules, agents, slash commands, skills, hooks, MCP servers and capability profiles, with context budgets that are enforced, not just written down.

This README is for **humans**. It is not in `rules/` and `CLAUDE.md` does not import it, so it costs no model context.

> **About this repository.** A cleaned public snapshot of the private setup I use every day; its history was reset to
> remove private context, so it starts with a single commit.

---

## Highlights

- **Path-gated rules.** Each of the 27 rules in `rules/` has `paths:` frontmatter, so `typescript.md` loads only when a `*.ts` file is touched and `supabase.md` only for migrations. Three rules (git safety, context management, judge threshold) load in every session. Before gating, all rules loaded in every session and again inside every subagent: **~48.9k tokens**. After gating the always-loaded floor is **~4.4k tokens**.
- **Deterministic safety hooks.** A rule is context, not a control. The rules that actually matter are enforced in `PreToolUse` hooks: hardcoded secrets, hidden Unicode (the "Rules File Backdoor" vector), irreversible SQL migrations (forward part only), plus a warning on test weakening; destructive shell commands in Bash and PowerShell are blocked by the agent-flow plugin's safety and branch guards, and a local hook redirects large-output commands. Fixture tests cover every hook.
- **Capability profiles with enforced budgets.** Optional plugins are off by default and switched on per repo (`core`, `frontend`, `backend`, `mobile`, `ai`, `platform`, `docs`, …) through `scripts/apply-profile.mjs`. `scripts/context-budget.mjs --ci` fails the build when `CLAUDE.md` passes 200 lines, the skill listing passes 1% of the context window, or subagent descriptions pass 15k tokens. Over budget, Claude Code silently drops skill descriptions, so a broken budget shows up as a skill that stops triggering, never as an error.
- **Skill-trigger evals.** `scripts/skill-trigger-eval.mjs` runs real prompts through `claude -p` and records which skill fires. It turned up a split between *topic* skills, which can auto-fire, and *process* skills, which matched 0 of 19 prompts in two separate runs. Process skills are therefore `user-invocable-only` and called by name. The reasoning is in `profiles/profiles.json`.
- **Orchestration commands.** `/full-cycle` runs UX → PM → PRD validation → architect → decompose → implement → QA + judge → self-improve → retro, and every phase writes an artifact so the run can resume. `/new-app`, `/quick-fix`, `/hotfix`, `/parallel-ralph`, `/create-prd`, `/decompose-epics` and others cover the remaining lanes.
- **Antigravity / Gemini mirror.** `rules/` is the single source of truth. `scripts/sync-antigravity.sh` mirrors it into `~/.gemini/` so Antigravity and other `AGENTS.md`-aware tools enforce the same standards (`.agents/AGENTS.md`, `templates/AGENTS.md.template`).
- **Supply-chain hygiene.** `scripts/sbom.mjs` lists every plugin and MCP server that runs code as you, `mcp-lock.json` pins servers, `scripts/install-github-mcp.mjs` checks the GitHub MCP binary against its sha256, and unattended loops run inside `templates/devcontainer/` with `--max-budget-usd`.

## Structure

```
.
├── CLAUDE.md              # Core directives + rule index (loaded every session; kept < 200 lines)
├── rules/                 # 27 domain standards, path-gated via `paths:` frontmatter
├── agents/                # 12 subagents (PM, UX, PRD validator, scaffolders, AI/data/SRE engineers, ralph…)
├── commands/              # 17 orchestration slash commands (/full-cycle, /new-app, /hotfix, …)
├── skills/                # 19 skills (debugging, planning, TDD, LLM evals, guards…)
├── hooks/                 # PreToolUse / PostToolUse / session hooks (safety guards, formatting, TS check)
├── profiles/profiles.json # Capability profiles, plugin trust notes, suppressed-skill decisions
├── scripts/               # install, profiles, budgets, validation, SBOM, audits, evals, worktrees
├── evals/                 # Skill-trigger eval cases
├── tests/                 # Hook enforcement fixtures
├── templates/             # Global settings baseline, project settings, devcontainer, CI template
├── references/            # Deep AI-engineering background (read on demand only)
├── docs/DECISIONS.md      # Standing platform decisions (D01–D15)
├── .agents/AGENTS.md      # Antigravity / Gemini entry point
├── .mcp.json              # User-scope MCP servers (tokens only via ${ENV_VAR})
└── .github/workflows/     # Platform checks + supply-chain CI
```

## Install

Requirements: Claude Code CLI, Node 18+, git. Windows, macOS and Linux all work. Native Windows has no OS sandbox, so unattended runs belong in the devcontainer.

```bash
# 1. Clone somewhere that is NOT ~/.claude: the repo is the source, ~/.claude is the installed output
git clone https://github.com/omaremad2900/omar-claude-setup ~/dev/omar-claude-setup
cd ~/dev/omar-claude-setup

# 2. Preview, then install into ~/.claude (merges, never overwrites; writes a timestamped backup first)
node scripts/install.mjs --dry-run
node scripts/install.mjs

# 3. Plugins: print the install commands from profiles.json, review them, then run them
node scripts/apply-profile.mjs --install-all
node scripts/apply-profile.mjs --install-all --run

# 4. Opt a repo into the capabilities it needs
node scripts/apply-profile.mjs --list
node scripts/apply-profile.mjs backend ai --project /path/to/repo
```

### Companion plugin: agent-flow

The delivery agents referenced throughout (`agent-flow:implementer`, `agent-flow:architect`, `agent-flow:judge`, `agent-flow:qa`, `agent-flow:security-auditor`, `agent-flow:ui-inspector`, …), along with `/agent-flow:review`, `/agent-flow:visual-qa`, `/agent-flow:self-improve`, `/agent-flow:context-handoff` and the spawn and output guard hooks, come from a companion plugin, [github.com/omaremad2900/agent-flow](https://github.com/omaremad2900/agent-flow). Install it inside Claude Code:

```
/plugin marketplace add omaremad2900/agent-flow
/plugin install agent-flow@agent-flow
```

`templates/global-settings.json` already lists that marketplace and enables `agent-flow@agent-flow`.

### MCP servers

`.mcp.json` sets up `context7`, `github` (local binary, token read from `GITHUB_PERSONAL_ACCESS_TOKEN`), `vercel`, `expo`, `chrome-devtools`, `playwright` and `firecrawl`. Servers that need per-project credentials (Supabase, Sentry, Postgres, Linear, Stripe, Figma) go in each project's own `.mcp.json`. `rules/mcp-policy.md` has the policy.

```bash
npm install -g @upstash/context7-mcp chrome-devtools-mcp @playwright/mcp firecrawl-mcp   # avoids npx cold starts
node scripts/install-github-mcp.mjs && node scripts/install-github-mcp.mjs --check
```

## Usage

- Open any project with `claude`. Rules load when you touch matching files, so nothing needs to be read up front.
- Call process skills by name: `/systematic-debugging`, `/writing-plans`, `/brainstorming`, `/tdd`.
- For larger features: `/create-prd` → `/decompose-epics` → `/parallel-ralph`, or the whole chain with `/full-cycle`.
- For small fixes: `/quick-fix`. For a broken production: `/hotfix`.
- Global settings: edit `templates/global-settings.json`, never the live `settings.json`, then `node scripts/apply-global-settings.mjs --push`.
- After editing `rules/`: `bash scripts/sync-antigravity.sh`.

## Testing

None of these need an `npm install`:

```bash
node scripts/verify-all.mjs              # every gate below in one command
node tests/hooks.test.mjs                # 16 enforcement-hook fixtures
node tests/worktree.test.mjs             # worktree branch-name checks
node scripts/validate-config.mjs --ci    # rules gated, agents on live models, skill name == dir
node scripts/context-budget.mjs --ci     # CLAUDE.md, skill listing and subagent budgets
node scripts/check-deprecated-api.mjs --test && node scripts/check-deprecated-api.mjs --ci
node scripts/skill-audit.mjs --ci        # skill inventory is routable
node scripts/sbom.mjs --offline          # supply-chain inventory
node scripts/skill-trigger-eval.mjs      # live trigger eval (spends API usage via `claude -p`)
```

To check a clone before installing it, set `CLAUDE_CONFIG_DIR` to the clone. Most scripts read `~/.claude` by default. On a clone that is not installed, the `Install matches the baseline` gate fails, which is expected: it compares the clone with an installed user `settings.json`. CI (`.github/workflows/platform-checks.yml`) runs the same gates on every push.

## Design notes

- **Rules are context. Hooks and `permissions.deny` are controls.** If a "never" matters, it goes in a hook or in settings, not only in a markdown file.
- **Budgets are measured.** Every profile in `profiles/profiles.json` records its listing cost in tokens, and every removed plugin records why (`doNotInstall`), so nobody re-adds it a month later.
- **No egress in `core`.** Nothing that loads in every repo sends code to a third party. SAST runs as the local Semgrep CLI (`templates/mcp-semgrep-local.json`).
- **Decisions live in `docs/DECISIONS.md`.** Changing a default without updating its entry counts as drift.

## Also uses

These are third-party projects I use alongside this setup. They are **not** vendored here; install them from upstream:

- [SuperClaude Framework](https://github.com/SuperClaude-Org/SuperClaude_Framework): `sc:` commands and persona agents
- [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills): engineering-discipline skills (spec-driven development, incremental implementation, shipping, …)
- [obra/superpowers](https://github.com/obra/superpowers): the original process-skill library that inspired the debugging, planning and brainstorming skills here
- [emilkowalski/skills](https://github.com/emilkowalski/skills): UI polish and animation skills
- [web-quality-skills](https://github.com/addyosmani/web-quality-skills): accessibility, performance, Core Web Vitals and SEO audits
- [Supabase agent skills](https://github.com/supabase/agent-skills): Supabase and Postgres best practices
- [amElnagdy/delegate-skills](https://github.com/amElnagdy/delegate-skills): hand-off skills for delegating work to other coding agents (Codex, Copilot, Aider, OpenCode)

## License

[MIT](LICENSE) © 2026 Omar Emad
