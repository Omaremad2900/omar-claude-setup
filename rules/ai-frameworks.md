---
description: On-demand rule - loads only for matching files. See CLAUDE.md rule index.
paths:
  - "**/*llm*.{ts,py}"
  - "**/*agent*.{ts,py}"
  - "**/ai/**"
  - "**/prompts/**"
---

# AI / LLM Framework Selection

Verified against primary registries and official docs on **2026-09-04**. Version numbers and maintenance status are the fastest-moving facts here — re-verify before betting a project on any single line. Mechanisms and selection logic are durable.

## Selection order — do not skip a tier

1. **Raw SDK calls** (`anthropic`, `@anthropic-ai/sdk`). The correct default for anything with non-trivial custom logic. Frameworks charge an abstraction tax that is usually paid back in debugging time, not saved.
2. **A harness only where you need one** — a tool loop, durable state, or streaming UI.
3. **A full framework only when its single genuine strength is the core of your problem.**

Rule: prefer whatever lets you see the exact literal prompt and context sent on every call. Any layer that hides this is a debugging tax you pay during an incident.

## Orchestration — current state

| Framework                     | Current                   | Status                            | Genuinely best at                                                                    | Failure mode                                       |
| ----------------------------- | ------------------------- | --------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------- |
| LangChain (py)                | 1.4.x                     | Active, post-1.0 stability pledge | Provider-agnostic tool-calling agent loop + middleware                               | Namespace churn; stale tutorials                   |
| LangGraph                     | 1.2.x                     | Active                            | Durable, checkpointed, interruptible agent graphs; HITL; time-travel                 | Graph-state modelling is a real learning cliff     |
| LlamaIndex                    | `llama-index-core` 0.14.x | Active, **still pre-1.0**         | Ingestion + retrieval breadth (readers, parsers, property-graph)                     | Integration-package sprawl; pin hell               |
| Haystack                      | **3.1.x**                 | Active                            | Typed, inspectable, serializable DAG pipelines                                       | Smallest community; more glue code                 |
| DSPy                          | 3.3.x                     | Active                            | **Optimizing** prompts/weights against a metric — nothing else compiles your program | Not a runtime; useless without an eval set         |
| CrewAI                        | 1.15.x                    | Active, very fast cadence         | Fastest path to a role-based multi-agent prototype                                   | Role-play hides control flow; token-hungry         |
| **Microsoft Agent Framework** | py 1.17.x / .NET 1.20.x   | **GA**                            | The sanctioned Microsoft path; co-equal C# impl; A2A + MCP interop                   | Young for a 1.0; Python trails .NET; Azure gravity |
| Pydantic AI                   | **2.x**                   | Active, daily releases            | Type-safe agents, validated structured output, 6 durable-execution backends          | Velocity; v1 tutorials are stale                   |
| Vercel AI SDK                 | `ai` **7.x**              | Active (v5/v6 still patched)      | Streaming LLM UX in TS/React — the de facto frontend layer                           | Package-major skew inside one SDK                  |
| Mastra                        | `@mastra/core` 1.6x       | Active, extreme cadence           | Batteries-included TS agent dev (Studio, memory, evals, deploy)                      | "1.0" is not a stability signal here               |
| OpenAI Agents SDK             | 0.22.x py / 0.17.x ts     | Active, **still 0.x**             | Thin agent loop with handoffs + zero-setup tracing                                   | Vendor gravity; no durable execution               |
| Claude Agent SDK              | 0.2.x py / 0.3.x ts       | Active, near-daily, **still 0.x** | Coding/computer-use agents — ships the whole Claude Code harness                     | Pin exactly; py and ts on different minor lines    |

## What changed since 2025 — assume old guidance is wrong here

- **`create_react_agent` is deprecated.** LangChain's `create_agent` + middleware is the recommended pattern. The 2025 advice "skip LangChain, use LangGraph's prebuilt" is now backwards. `AgentExecutor` and legacy chains moved to `langchain-classic`, which is itself barely maintained.
- **AutoGen and Semantic Kernel both lost.** `microsoft/autogen` is in explicit maintenance mode (no release since 2025-09-30). Semantic Kernel's own README declares itself superseded. **Microsoft Agent Framework is the successor and is GA.** `ag2ai/ag2` (now 1.x) is the only live AutoGen-lineage fork.
- **Haystack is on 3.x, not 2.x.** 2.31 security patches end around **end of October 2026** — the nearest hard deadline in this table. Migrate now if you are on 2.x.
- **Pydantic AI is 2.x; Vercel AI SDK is 7.x.** Both a full major beyond most 2025 guidance. AI SDK ships codemods (`npx @ai-sdk/codemod`) — use them, don't hand-migrate.
- **CrewAI (1.0) and Mastra (1.0) left 0.x.** Mastra also **decoupled from the Vercel AI SDK** — its docs now tell you not to install AI SDK packages by default.
- **"Claude Code SDK" no longer exists as a package.** It is `claude-agent-sdk` / `@anthropic-ai/claude-agent-sdk`; `@anthropic-ai/claude-code` is the CLI. On upgrade note the breaking change: **the system prompt is no longer applied by default.**

## Pinning policy — mandatory

These are **still 0.x** and offer no semver guarantee: `llama-index-core`, `openai-agents`, `claude-agent-sdk`, `promptfoo`, `ragas`, `lancedb`, `weave`, `vllm`. Pin exact versions in `package.json` / `pyproject.toml` and in every Dockerfile. Never use a caret range on a 0.x AI dependency. `llama.cpp` has no stable line at all — pin a build number.

Post-1.0 does not mean stable in this ecosystem: Mastra shipped 64 minors in ~7 months after 1.0, Pydantic AI shipped a breaking major 9 months after 1.0. Pin regardless.

## Choosing, in one pass

- **Retrieval is the core of the system** → LlamaIndex for the ingestion/retrieval tier, then a thin orchestrator on top.
- **Stateful, resumable, human-in-the-loop agent** → LangGraph, or Pydantic AI with a durable-execution backend.
- **Type safety and structured output are the priority (Python)** → Pydantic AI.
- **Streaming chat UX in a Next.js app** → Vercel AI SDK. It is a UX/model-access layer, not an orchestrator — pair it with real backend logic.
- **.NET / Azure enterprise** → Microsoft Agent Framework. Not a close call.
- **Coding or computer-use agent on your own infra** → Claude Agent SDK.
- **You have labelled data and a scoreable metric** → DSPy for the prompt-sensitive steps specifically, not end-to-end.
- **Prototype speed matters more than debuggability** → CrewAI, with a plan to replace it.

Framework choice is largely reversible. The durable investment is your context/data layer — see [rag-retrieval.md](rag-retrieval.md), [llm-evals.md](llm-evals.md).

## Anti-patterns

- Adopting a multi-agent framework to solve an in-house coordination problem that orchestrator-worker solves ([agent-architecture.md](agent-architecture.md)).
- Combining LangChain + LlamaIndex + CrewAI in one service because each was best at one thing. Every added abstraction multiplies the surface where the real prompt becomes invisible.
- Pointing new work at Semantic Kernel, AutoGen, `create_react_agent`, or Haystack 2.x.
- Using a framework's default model string. Model IDs come from the `claude-api` skill, never from framework docs or memory.
