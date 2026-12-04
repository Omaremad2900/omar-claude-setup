# Platform Decisions

Standing decisions for this platform, and the one recorded exception to them.
Extracted from the build plan on 2026-09-06 when that plan was untracked — the
plan was working state, these are not.

**Read this before changing a default.** Every entry below is already reflected
in the live configuration; changing one here without changing the config (or the
reverse) is drift, and drift between a stated decision and actual behaviour is
worse than having neither.

Entries marked **[evidence]** follow from verified research or published vendor
limits. Entries marked **[judgement]** are reasoned preferences another team
could reasonably decide differently — those are the ones worth re-examining.

**To change one:** edit the row and say why in the commit message. A decision
that has been ratified and later changes needs an ADR under `docs/decisions/`.

---

## The fifteen

| # | Decision | Default | Why | Owner |
| --- | --- | --- | --- | --- |
| D01 | Tier 1 operating systems | Windows 11, macOS (current and current-1), Ubuntu LTS. Everything else best-effort, WSL included | [judgement] matches team hardware and available CI runners | Eng Lead @ T00 |
| D02 | Claude/GitHub org controls available | **Assume NOT available until confirmed.** Build the enforcement layer on per-machine `managed-settings.json` via imaging/MDM; treat server-managed policy and org plugin sync as an upgrade | [evidence] org plugin sync requires a Team/Enterprise plan and a private/internal marketplace repo; assuming it and being wrong invalidates Phase 5 | Eng Lead @ T00 - **highest-impact unknown, verify first** |
| D03 | Identity | GitHub org membership as the identity boundary; per-service OAuth for MCP; OS keychain for local tokens. **No central secret manager** | [judgement] the platform stores no secrets by design, so a vault adds ops burden without removing a risk | Security @ T30 |
| D04 | Artifact registry | GitHub Releases, alongside the plugin marketplace | [judgement] one less integration; provenance and checksums both supported | SRE @ T21 |
| D05 | Telemetry backend | Export OpenTelemetry/OTLP and defer the backend choice; self-hostable options first (Langfuse, Phoenix, Opik) | [evidence] instrument once with OTel and fan out; vendor-SDK instrumentation makes switching a rewrite | SRE @ T46 |
| D06 | Data classes allowed to reach external models | Source code for repos the org owns: yes. Customer data, PII, secrets, production credentials: no. Web-research results: allowed but treated as untrusted input | [judgement] regulated-client work needs legal review before this default applies to it | Security @ T09 |
| D07 | Is Codex mandatory for independent review? | **No.** The requirement is _independence_ - a different harness or a fresh-context agent. Codex is one approved implementation, not the contract | [evidence] Codex silently truncates combined AGENTS.md at 32 KiB, which is a poor property to hard-depend on | Eng Lead @ T36 |
| D08 | Canonical work-management system | **GitHub Issues.** T57 drift tickets and T52 deprecation notices land there | [judgement] the platform already lives in GitHub (marketplace, releases, CODEOWNERS, Actions); a second system adds an integration and a sync problem | Eng Lead @ T00 |
| D09 | Cost budget and alerting | Alert at a **daily per-engineer threshold**; review at a **monthly per-engineer threshold** (set both from your own usage baseline) | [judgement] thresholds should sit above typical use so they flag outliers, not normal work; derive them from observed usage and the provider's published guidance | Eng Lead @ T47 |
| D10 | Default `effortLevel` | **`high`** for interactive work; `low`/`medium` for subagents and bulk tasks; `xhigh` reserved for hard architecture and debugging | [evidence] `high` is the harness default and effort matters more on current models than on prior generations; the present `medium` is below default and silently trades quality for cost | AI Platform Eng @ T56 |
| D11 | Model tier per role | reasoning (`opus` → claude-opus-5-5) -> architect, judge, security-auditor. balanced (`sonnet` → claude-sonnet-5-5) -> implementation, QA, PM, review. cheap (`haiku` → claude-haiku-5-5) -> test-automator, bulk extraction, Explore | [evidence] matches the tiering already applied to the agent fleet on 2026-09-04; agents pin aliases since 2026-10-27 | AI Platform Eng @ T56 |
| D12 | Minimum MCP protocol revision | Accept servers speaking **`2026-07-28`**. Pre-`2026-07-28` servers allowed only with a recorded migration date. **Reject SSE transport outright** for new additions | [evidence] `2026-07-28` made the protocol stateless; SSE is deprecated with a removal clock | Security @ T29 |
| D13 | Does EXC-001 (`@latest` MCP servers) survive the pilot? | **No - pin before team rollout.** `@latest` stays acceptable on the maintainer's machine only | [judgement] the reproducibility cost falls on the team, not the maintainer; the owner may reaffirm at T51 | Security @ T51 |
| D14 | Default framework per project shape (ADR only to deviate) | TS streaming UI -> Vercel AI SDK. Python typed agent -> Pydantic AI. Durable/stateful agent -> LangGraph. Retrieval-heavy -> LlamaIndex retrieval tier + thin orchestrator. .NET -> Microsoft Agent Framework. Coding/computer-use agent -> Claude Agent SDK | [evidence] `rules/ai-frameworks.md`, verified against primary registries 2026-09-05 | AI Platform Eng @ T27 |
| D15 | Production-deploy evidence by risk tier | **Low:** tests pass + self-review. **Medium:** + human PR review + eval pass. **High/irreversible:** + named approver + rehearsed rollback | [judgement] mirrors the determinism boundary - the model proposes, deterministic code and a human dispose | Eng Lead @ T12 |

---

## EXC-001 — the one standing exception

**EXC-001 — MCP servers run on `@latest`, not pinned.** Decided by the platform owner on 2026-09-05, overriding the default reading of T08. Accepted risks: silent auto-update of code executing with user privileges, non-reproducible tool surfaces across engineers, breaking changes in 0.x packages (`@playwright/mcp` is 0.0.80) that alter model behavior and invalidate prompt caches, and slower cold starts from registry tag resolution. Compensating controls **required** for this exception to stand: T57 upstream-drift watch, T32 emergency-disable path, and T29 registry health checks. Revisit before the team pilot (T51) — the reproducibility cost lands on the team, not the maintainer. Owner: Security Owner. Expiry: T51.

**Status 2026-09-06:** still in force on the maintainer's machine. Two of its
compensating controls now exist that did not when it was granted:

- `mcp-lock.json` records the resolved version of every `@latest` MCP package,
  so "which version broke it" is answerable after the fact. Regenerate with
  `node scripts/sbom.mjs --pin`.
- `scripts/sbom.mjs` produces a CycloneDX inventory of every plugin and server
  that executes with user privileges, attested to the commit in CI.

D13 says this exception should not survive the team rollout. `mcp-lock.json` is
the reviewed diff to pin from when that happens.

---

## What is deliberately NOT decided here

Configuration lives in configuration. This file records *why*, never *what*.
The current values are in `templates/global-settings.json`,
`profiles/profiles.json`, `.mcp.json`, and the `rules/` files. Those tracked
files are the source of truth. The ignored root `settings.json` is machine-local
output, not reviewed configuration. A number written in two places drifts in
one of them.
