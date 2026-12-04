---
description: On-demand rule - loads only for matching files. See CLAUDE.md rule index.
paths:
  - "**/*llm*"
  - "**/ai/**"
  - "**/prompts/**"
  - "**/*prompt*"
---

# AI / LLM Application Rules

Applies to any feature that calls an LLM API (Anthropic, OpenAI, Gemini), builds agents, RAG, or AI-powered UX.

## Model Selection & Cost

- Choose the smallest model that meets quality requirements — benchmark before defaulting to the top tier.
- Always set `max_tokens` explicitly. Open-ended generation is an unbounded cost and latency risk.
- Log token usage per call so cost is observable: `ctx.logger.info('LLM call', { model, promptTokens, completionTokens, latencyMs })`.
- Cache responses by prompt hash for identical inputs — identical prompts must never re-call the API.
- Use prompt caching (Anthropic `cache_control`) for long static system prompts reused across calls.

## Reliability

- Every LLM call must have: explicit timeout, retry with exponential backoff on 429/5xx (max 3 attempts), and a defined fallback behavior when the provider is down.
- Never let a failed LLM call crash a request path — degrade gracefully with a user-friendly message.
- Stream (`stream: true`) any response a user waits for — perceived latency matters more than total latency.
- Idempotency: if an LLM call triggers side effects (DB writes, emails), guard against duplicate execution on retry.

## Structured Output

- Never parse free-text LLM output with regex/string matching. Use tool-use / function-calling or JSON mode with a schema.
- Validate every LLM response against a schema (Zod / Pydantic) before using it — treat model output as untrusted external input.
- On validation failure: retry once with the validation error appended to the prompt, then fall back — never propagate malformed output downstream.

## Prompt Engineering

- Prompts live in version-controlled files/modules — never inline string literals scattered through business logic.
- System prompts define role, constraints, and output format. Few-shot examples for anything format-sensitive.
- Template variables are explicitly delimited (XML tags or fenced sections) — never bare string concatenation of user input into instructions.
- Every prompt change is a behavioral change: note it in the commit message and re-run evals.

## Security (prompt injection & data)

- Treat all user-supplied content embedded in prompts as adversarial. Delimit it clearly and instruct the model to treat it as data, not instructions.
- Never give an LLM tool access broader than the calling user's permissions — the model runs with the user's authority, not service-role authority.
- Never send PII, secrets, or full DB rows to an LLM unless strictly required and documented. Redact before sending.
- LLM output rendered in UI must be sanitized like any user content (XSS) — model output is untrusted.
- Log prompts/completions for debugging only with PII redaction, and respect data-retention policy.

## Evals & Regression Safety

- Any prompt or model powering a user-facing feature needs an eval set: ≥10 representative cases with expected properties (not exact strings).
- Use LLM-as-judge scoring (see `judge-evaluation` skill) with a rubric; track pass rate per prompt version.
- A model upgrade or prompt change ships only if eval pass rate does not regress.

## RAG (when used)

- Chunk by semantic boundary (headings, paragraphs) with overlap — never fixed character counts alone.
- Store embedding model name + version alongside vectors — mixed-model vector stores are silently broken.
- Retrieval results must be filtered by the requesting user's permissions (RLS-scoped) before entering the prompt.
- Always attach source citations to generated answers; unverifiable answers are bugs.

## Agents & Tool Use

- Every tool exposed to a model needs: strict input schema, permission check inside the tool (not just in the prompt), and bounded execution (timeouts, row limits).
- Cap agent loops with a max-iteration budget and cost ceiling — runaway loops are a production incident.
- Human confirmation required for irreversible tool actions (payments, deletes, external sends).
