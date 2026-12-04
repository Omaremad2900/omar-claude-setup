---
description: On-demand rule - loads only for matching files. See CLAUDE.md rule index.
paths:
  - "**/.mcp.json"
  - "**/mcp/**"
  - "**/*mcp*"
---

# MCP Policy — Consuming and Authoring

Verified 2026-09-04 against the spec site and vendor docs. **Current spec revision: `2026-07-28`.**

> ⚠️ **Every 2025-era MCP guide, tutorial, and blog post describing the `initialize` handshake or `Mcp-Session-Id` is wrong for the current spec.** Do not write MCP code from memory or from a pre-2026-07-28 tutorial. Read the spec.

## What `2026-07-28` changed — MCP is now stateless

| Removed / changed                                                                        | Replacement                                                                                                                                                             |
| ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `initialize` + `notifications/initialized` handshake                                     | Every request self-describes via `_meta` (protocol version, client capabilities, client info); servers identify in result `_meta.serverInfo`                            |
| `Mcp-Session-Id` header, protocol-level sessions                                         | **Server-minted handles passed back as ordinary tool arguments** — the model sees and threads them                                                                      |
| Server-initiated requests (`sampling/createMessage`, `elicitation/create`, `roots/list`) | **Multi Round-Trip Requests (MRTR)** — server returns `InputRequiredResult` with `resultType: "input_required"`; client retries the original call with `inputResponses` |
| HTTP GET endpoint, `resources/subscribe`/`unsubscribe`                                   | Single `subscriptions/listen` POST-response stream, opt-in per notification type                                                                                        |
| `ping`, `logging/setLevel`, `notifications/roots/list_changed`                           | Log level per-request via `_meta`; health via ordinary HTTP                                                                                                             |
| SSE resumability (`Last-Event-ID`, event IDs)                                            | Gone. A broken stream loses the in-flight request — clients **must** re-issue with a new request ID                                                                     |

Consequences to design for:

- **Any request can land on any server instance behind plain round-robin, with no shared storage.** Stateless servers are now the easy path, not the hard one.
- All results carry a required `resultType` (`"complete"` | `"input_required"`). Results from older servers that omit it must be treated as `"complete"`.
- **`server/discover`** is a new RPC — servers **must** implement it; clients **may** call it.
- Streamable HTTP POSTs **must** carry `Mcp-Method` and `Mcp-Name` headers so gateways route and authorize without parsing bodies.
- List results (`tools/list`, `prompts/list`, `resources/list`, …) now **require** `ttlMs` + `cacheScope`, and servers **should** return tools in deterministic order to keep upstream LLM prompt caches warm.

## Deprecated — do not build on these

- **Roots, Sampling, and Logging** are formally deprecated (earliest removal: the first revision on or after 2027-07-28). Replace with tool params / resource URIs, direct provider APIs, and stderr or OpenTelemetry respectively. **Elicitation is now the only client feature** — and it is delivered via MRTR, not a server-initiated call.
- **HTTP+SSE transport** — deprecated with a removal clock. Streamable HTTP and stdio are the live transports. Never add a new `-t sse` server.
- **OAuth Dynamic Client Registration (RFC 7591)** — deprecated in favor of **Client ID Metadata Documents (CIMD)**. DCR still works for back-compat and will be removed; 2025 advice to "implement DCR" points at a doomed path.
- **Tasks left the core spec** and is now the `io.modelcontextprotocol/tasks` extension, redesigned: polling `tasks/get` replaced blocking `tasks/result`; `tasks/list` removed.

## Authoring rules

**Three primitives, used correctly:**

- **Tools** — actions the _model_ invokes. Each needs a name, an **LLM-facing description** (the model routes purely on this text — the single highest-leverage thing to get right), and a typed input schema. **Descriptions and server instructions are truncated at 2KB each in Claude Code — front-load the important text.**
- **Resources** — read-only data the _application_ fetches, identified by URI, no side effects. **Prefer resources over tools for anything purely read-only** to avoid model-driven round-trips.
- **Prompts** — reusable templates invoked explicitly by the user/host, never autonomously by the model.

**Production requirements:**

- Scoped credentials, audit logging, and cost/rate caps per tool. Cross-vendor trust and credential scoping — not the protocol — are the genuinely hard parts of a production MCP deployment. Budget a multi-week effort, not a weekend script.
- Structured output: `structuredContent` may now be **any JSON value**, not just an object. `outputSchema` accepts any JSON Schema 2020-12 keywords.
- Tool `annotations` **must** be treated as untrusted unless from a trusted server. This is a spec-level `MUST`.
- Emit OpenTelemetry `traceparent`/`tracestate`/`baggage` via the documented `_meta` conventions.

**SDKs — Tier 1 (100% conformance, features before spec release): TypeScript, Python, Go, C#.** Rust is beta.

> ⚠️ **TypeScript v2 is a package split.** `@modelcontextprotocol/server` and `@modelcontextprotocol/client` are the `2026-07-28` line. `@modelcontextprotocol/sdk` is frozen as the v1 line — bugfix/security only. Schemas now use Standard Schema (Zod v4, Valibot, ArkType). Python's `2026-07-28` line is `mcp` 2.x.

## Security threat model — it changed

The current Security Best Practices document has **no section titled "Prompt Injection" or "Tool Poisoning".** If you cite "the MCP spec's prompt-injection guidance," you are citing something that does not exist as a named section — injection defense is handled through the consent/trust principles and the untrusted-annotations `MUST`.

The genuinely new threat classes to know:

- **State Handle Hijacking** — a direct consequence of the new server-minted-handle pattern. Handles must be unguessable and authorization-checked on every use, not just at mint time.
- **CIMD Trust Policies** — decide which client metadata documents you trust.
- **SSRF**, including against authorization servers.
- **Mix-up attacks** — authorization servers **should** return `iss` (RFC 9207) and clients **must** validate it before redeeming a code.
- **Localhost redirect URI impersonation**; clients **must** set `application_type` during registration.
- **Token passthrough is explicitly forbidden.** Validate the `aud` claim; never forward an unmodified token downstream. It breaks rate limits, request validation, and audit trails.
- **Client credentials are issuer-bound** — key by issuer, no cross-AS reuse, re-register on AS change.
- **Local MCP server compromise** and stdio transport security in proxy scenarios.

Standing rule from the docs: _plugins and MCP servers are highly trusted components that can execute arbitrary code with your user privileges._ Audit `hooks/`, `bin/`, `scripts/`, `.mcp.json`, and `settings.json` before enabling anything.

## Token overhead management

**Tool search is on by default in Claude Code** — MCP tools are deferred and discovered on demand rather than all loaded up front, which is why a multi-server config no longer costs tens of thousands of tokens at startup. It requires a model supporting `tool_reference` blocks. Side effect worth knowing: **failed-server reporting depends on tool search** — with it off, connection failures are invisible to the model.

Relevant knobs (set in `settings.json` `env`):

- `MCP_TIMEOUT` — server **startup** timeout. On Windows, `npx`-based stdio servers routinely exceed the 30s default on cold start; this is the usual cause of `CONNECT_TIMEOUT`. Pre-installing packages globally warms the cache.
- `MCP_TOOL_TIMEOUT` — per-tool-call timeout; per-server `"timeout"` in `.mcp.json` overrides it.
- `MAX_MCP_OUTPUT_TOKENS` — warning at 10,000, hard default 25,000.

**Narrow at the server before relying on client-side deferral.** Server-side scoping is stronger and cheaper: GitHub's `X-MCP-Toolsets` header or per-toolset URLs, Supabase's `features=` groups, Sentry's org/project path, Vercel's `/<org>/<project>` path.

When you build your own agents against the API, use `mcp_toolset` with an allowlist rather than exposing everything:

```json
{
  "type": "mcp_toolset",
  "mcp_server_name": "supabase",
  "default_config": { "enabled": false, "defer_loading": true },
  "configs": {
    "execute_sql": { "enabled": true, "defer_loading": false },
    "list_tables": { "enabled": true }
  }
}
```

## Our server policy

**User scope (`~/.claude.json`, managed with `claude mcp add --scope user`) — Tier 1 only, everything scoped and read-only by default.** Live: context7, playwright (`--isolated`). `~/.claude/.mcp.json` is a catalogue of vetted configs that Claude Code does not load: github (OAuth + toolset filter), vercel, expo, chrome-devtools (`--slim`), firecrawl.

**Project scope (`<repo>/.mcp.json`)** — anything needing per-project credentials or identifiers: **Supabase** (always pin `project_ref`, `read_only=true`, and `features=` — unscoped it exposes account-level project and branch tools against prod), **Sentry** (`/<org>/<project>`), **Postgres MCP Pro** (`--access-mode=restricted` + `DATABASE_URI`), Linear, Stripe (restricted key, never a live secret key), Figma, Notion.

**Browser-driving servers (playwright, chrome-devtools) are invoked from subagents only**, never the main session — accessibility snapshots and traces are token-hungry. See [visual-qa.md](visual-qa.md).

**Do not install** — archived reference servers (`server-github`, `server-gitlab`, `server-postgres`, `server-puppeteer`, `server-slack`, `server-sqlite`, `server-redis`, `brave-search`), or servers that duplicate native tools: `server-filesystem` (Read/Write/Edit/Glob), `server-git` (Bash git — and our git-safety hooks gate Bash, not MCP), `server-memory` (auto-memory + MEMORY.md), `server-sequential-thinking` (superseded by native extended thinking — pure token tax), `server-everything` (test fixture). `desktop-commander` duplicates Bash/PowerShell/Read/Write while widening the destructive-command blast radius our PreToolUse hooks exist to narrow.

**MCP Registry is still preview** a year after launch, with no durability guarantee. Do not build a hard dependency on it.

## Governance context

MCP was donated by Anthropic to the **Agentic AI Foundation** (a Linux Foundation directed fund) in December 2025, co-founded with OpenAI and Block. It is Apache-2.0 code and spec, developed via **SEPs** through Working Groups, with individual (not corporate) maintainer seats and a formal feature-lifecycle policy carrying a minimum 12-month deprecation window. The 2025 "it's a vendor protocol" objection no longer applies — and neither does the assumption that Anthropic can unilaterally change it.

Also see `references/ai-engineering-masterclass.md` Module 5.
