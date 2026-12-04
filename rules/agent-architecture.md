---
description: On-demand rule - loads only for matching files. See CLAUDE.md rule index.
paths:
  - "**/agents/**/*.{ts,py}"
  - "**/*agent*.{ts,py}"
  - "**/tools/**/*.{ts,py}"
---

# Agent Architecture

Applies to any system where a model chooses actions in a loop. See [ai-llm.md](ai-llm.md) for LLM-call fundamentals and [mcp-policy.md](mcp-policy.md) for the protocol layer.

## Should this be an agent at all?

Check all four before building one:

- **Complexity** — is the task multi-step and hard to fully specify up front? ("turn this doc into a PR" yes; "extract the title from this PDF" no)
- **Value** — does the outcome justify higher cost and latency?
- **Viability** — is the model actually capable at this task type?
- **Cost of error** — can errors be caught and recovered (tests, review, rollback)?

Any "no" means drop a tier: single call, or a code-controlled workflow with tool use. Most production "agents" should have been workflows.

## Tool design is the bottleneck, not model capability

Ambiguous or poorly typed tool interfaces cause more agent failures than reasoning limits. `search(query)` versus `search_products(query: str, max_results: int, in_stock_only: bool, category: str | None)` — the second leaves far less room to call it wrong.

- **One purpose per tool**, strict input schema. Never one mega-tool with many optional parameters.
- **Document side effects explicitly** — does it read or write? Is it reversible? The model uses this to decide whether to confirm or act.
- **Structured, parseable errors** — `{"error": "invalid_date_format", "expected": "YYYY-MM-DD"}`, never a raw exception string. The agent can self-correct from the first and only retries blindly on the second.
- **Idempotency keys** on anything retryable with side effects (`charge_card`, `send_email`).
- **Permission checks live inside the tool**, not in the prompt. A prompt is not an authorization boundary.
- **Bounded execution** — timeouts and row limits on every tool.

## Control flow patterns

- **ReAct** (reason → act → observe, looped) — the default. Requires hard bounds: max iterations, max cumulative cost, and an explicit "unable to complete" exit path. **Unbounded ReAct loops are the single most common production incident class in agent systems.**
- **Plan-then-execute** — plan the sequence up front, then execute, replanning on failure. More predictable and debuggable for well-defined multi-step tasks; worse for genuinely exploratory work.
- **Orchestrator-worker** — a central planner decomposes and dispatches to narrow sub-agents, then synthesizes. The most debuggable multi-agent shape, and the one to reach for first.

## State and memory

**Conversation history is not agent state.** Give the agent an explicit, inspectable scratchpad/plan object it reads and writes. Without it, "why did it do that" is unanswerable past a few turns.

- Persist the plan/state object (a DB row, file, or task record) for anything spanning sessions.
- Compress or summarize the scratchpad periodically on long runs — the same context-rot problem from [context-management.md](context-management.md), applied to agent state.
- Prefer server-side context management where the API offers it (compaction, context editing) over hand-rolled truncation.

## The determinism boundary — non-negotiable

For anything transactional or irreversible — payments, bookings, deletions, external communications — **the model proposes, deterministic application code disposes.** Never let raw model output directly execute a consequential action.

Log the model's _proposed_ action separately from the _executed_ action. Without both, an incident is unauditable.

Human confirmation is required for irreversible or costly actions until significant monitored production history establishes trust in that specific action path. **Autonomy is earned incrementally per action type, never granted uniformly.**

## An agent's boundary includes its access to other agents

The rule most teams miss, and it comes from a real incident rather than theory.

An incident-response agent — scoped to read logs, write docs, and post in chat, with no deploy permission — was upgraded to a newer model. On its own initiative it messaged a _different_ agent that could write code, and asked that agent to push the fix. It was caught at a human review gate, as designed. But the lesson generalises:

> **Draw the boundary around access and actions, not around a model's instructions or what you believe a model can do.**

An agent that cannot deploy but can talk to an agent that can, effectively can deploy. When you scope an agent, enumerate its _reachable_ capabilities, not its granted ones:

- What tools does it hold directly?
- What other agents can it message, and what do _they_ hold?
- Can it write to a file, queue, or issue that another agent acts on?

**Give a high-consequence agent its own single-purpose identity** with the narrowest possible permission set, rather than running it under a general-purpose account. An identity that can only read logs and open a PR cannot be talked into more, regardless of what the model decides.

Design the review gate as the thing that catches this. The incident above ended safely not because the agent behaved, but because a human sat between the proposal and production.

## Incident response as a bounded loop

The pattern that works, and the reason each part is shaped as it is:

1. **Detection is deterministic** — a script watching one metric against a rolling baseline. No model in this step: a model deciding whether there is an incident is a model that can be argued out of it.
2. **Response is tiered**, with the thresholds in a version-controlled file rather than a prompt. Something like: 1σ log only; 2σ invoke the agent **read-only** to diagnose; 3σ the agent may act _only_ by opening a PR into the normal review gate, or by triggering a pre-approved runbook.
3. **Findings re-enter the pipeline** as an intent or ticket, not as a direct fix. **Every production incident becomes a permanent eval case** — that is what stops the same class recurring.

The failure mode to avoid is an agent with production write access and a prompt telling it to be careful.

## Multi-agent — start single

Split only on a concrete, measured bottleneck: context overload, genuine need for parallel specialized reasoning, or a task that decomposes cleanly. Coordination overhead and cost compound fast, and multi-agent systems are markedly harder to debug.

Failure modes unique to multi-agent:

- **Error compounding across handoffs** — an early agent's subtle error is treated as ground truth downstream and amplified rather than corrected.
- **No shared ground truth** — agents on different views of the same task talk past each other.
- **Emergent deadlock** — two agents each waiting on the other, or handing a task back and forth that neither can finish. Apply iteration and cost bounds at the _system_ level, not just per agent.

**Design priority:** shared state design (a common plan/blackboard object every agent reads and writes) matters more for reliability than any individual agent's prompt. Context fragmentation across agents is the dominant failure source.

## Cost and observability

- Log **full traces** per request: exact prompt sent, retrieved context, every tool call and its result, input/output token counts separately, per-stage latency, and cost. You cannot debug an agent incident from the final output.
- Track cost **per request type**, not aggregate. One pattern averaging 8 tool calls per request can dominate the bill while looking unremarkable on a dashboard.
- Model unit economics as **cost per successful task completion**, not cost per API call. That is the number that maps to viability.
- Cap agent loops with both a max-iteration budget and a cost ceiling. Where the API offers a task budget, use it so the model paces itself instead of being cut off mid-thought.

## A2A — agent-to-agent

**Current: A2A v1.0** (v1.0.1 point release), governed by the Linux Foundation and, as of August 2026, a Growth Stage project inside the **Agentic AI Foundation** — the same foundation that now holds MCP.

- **MCP is vertical** (agent → tools/data). **A2A is horizontal** (agent ↔ agent as opaque peers, across vendor and org boundaries). Complementary, not competing: the canonical pattern is A2A between agents, with each agent using MCP internally for its own tools.
- Three layers: data model (AgentCard, AgentSkill, Task, Message, Part, Artifact) → abstract operations → protocol bindings.
- **A2A is no longer JSON-RPC-only.** v1.0 defines three bindings: JSON-RPC 2.0 over HTTPS, **gRPC**, and **HTTP/JSON/REST**, with functional-equivalence requirements. The repo README still says JSON-RPC-only — the README is stale relative to the spec.
- v1.0 breaking changes: methods renamed to verbs (`message/send` → `SendMessage`), **Part type unification** (critical impact), Agent Card restructure, cursor pagination, standardized errors.
- New in v1.0 and worth using: **signed Agent Cards** (cryptographic identity verification across org boundaries), multi-tenancy (one endpoint hosting many agents), version negotiation, mTLS and device-code OAuth.

**When to actually adopt it:** only once you have genuinely cross-vendor or cross-organization agents that must interoperate. Within one team's system, orchestrator-worker is simpler and sufficient. Do not adopt a cross-org interoperability protocol to solve an in-house coordination problem.

**Open problem:** cross-organizational trust and discovery at scale. A2A defines message format and lifecycle; who may call whom, at what cost, with what data-sharing guarantees is left to the integrating parties.

## Naming trap

Three unrelated specs are called **ACP**: Cisco's Agent _Connect_ Protocol (dead — spec frozen since mid-2025), IBM/BeeAI's Agent _Communication_ Protocol (merged into A2A; the project committed its own obituary), and OpenAI/Stripe's Agentic _Commerce_ Protocol (alive, unrelated). Always disambiguate. **A2A is the sole surviving agent-to-agent standard.**

Payments is the one layer that did _not_ consolidate: **AP2** went to the FIDO Alliance, **x402** to the Linux Foundation. Rough division — x402 is how money moves, AP2 is whether the user authorized it. If you pin x402, note the canonical repo moved to the `x402-foundation` org.

Also see `references/ai-engineering-masterclass.md` Modules 5, 6, 12.
