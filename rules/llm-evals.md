---
description: On-demand rule - loads only for matching files. See CLAUDE.md rule index.
paths:
  - "**/evals/**"
  - "**/*eval*"
  - "**/promptfoo*"
  - "**/*.eval.ts"
---

# LLM Evaluation & Testing

The discipline that separates shipping demos from shipping products, and the most commonly under-invested part of AI engineering. Verified 2026-09-04.

## Build the eval set before the feature

Even 20–50 hand-labelled examples, built **before** iteration starts, beats vibes-based prompt tweaking. Without a fixed eval set you are implicitly optimizing against whatever 2–3 examples you happened to be looking at, and silently regressing everything else.

Target 100–200 examples for anything you depend on in production.

## Layered evaluation — never conflate these

1. **Retrieval quality** (if RAG) — recall@k, precision@k, MRR. See [rag-retrieval.md](rag-retrieval.md).
2. **Generation quality** — correctness, relevance, tone/format adherence. Exact-match for structured tasks; rubric-based human scoring or LLM-as-judge for open-ended.
3. **Tool-call correctness** — right tool, right parameters, right order. A distinct failure category from "was the final answer correct".
4. **End-to-end task success** — did the system accomplish what the user needed, independent of how?

If a bad output could have come from any of these and you cannot tell which, you cannot debug the system. Log and score each stage separately.

## LLM-as-judge

Scalable, and **must be validated against human labels first.** Judges carry systematic biases — they favour longer answers and outputs stylistically similar to their own — and they drift as the judge model updates.

- Give the judge a specific, structured rubric. Never "is this good?"
- Re-validate against human labels whenever you change the judge model.
- Use a judge at least as capable as the model being judged for anything subtle.
- See the `judge-evaluation` skill and [judge-threshold.md](judge-threshold.md) for our scoring contract.

## Statistical discipline

A 2-point improvement on 20 examples is noise. **Do not trust deltas under ~5 points on eval sets smaller than 100 examples.** Track run-to-run variance explicitly, especially at nonzero temperature. Report variance alongside the mean or the number is not interpretable.

## Regression testing

Prompts and pipeline configs are **code**: version them, test them, block merges on regressions.

- Prompts live in version-controlled files, never inline string literals scattered through business logic.
- Every prompt, retrieval, or pipeline change runs against the **full** eval set before merge.
- Every prompt change is a behavioural change — note it in the commit message and re-run evals.
- A model upgrade ships only if eval pass rate does not regress. "Better on public benchmarks" does not mean "better on your task".

## Online evaluation

Static eval sets go stale as usage shifts. Supplement with production traffic sampling, human review loops, and implicit signals (retries, thumbs-down, session abandonment).

**Shadow testing / canarying:** run a new prompt or model against a slice of real traffic before full rollout. LLM behaviour changes are not guaranteed to be monotonic improvements even when public benchmarks improve.

## Tooling — the mature pattern is two tools, not one

A CI-time eval harness **plus** a production tracing backend. Single-tool consolidation was the 2025 assumption and it does not hold.

**CI / library level:**

| Tool                      | Use it for                                                                                                                | Note                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| **promptfoo**             | Declarative YAML matrix of prompts × models × providers × cases; **the strongest open red-team / prompt-injection suite** | Fully local, configs in your repo. Still 0.x                                |
| **DeepEval**              | pytest-native assertions — evals as unit tests in CI; broadest metric catalogue                                           | Metric definitions drift across majors; pulls toward Confident AI           |
| **Ragas**                 | RAG-specific metrics (faithfulness, context precision/recall, answer correctness)                                         | Metrics are LLM-judged — noisy and unstable across judge changes. Still 0.x |
| **lm-evaluation-harness** | Academic benchmarks on base models                                                                                        | Not for application evals                                                   |

**Production observability:**

| Tool              | Self-hostable                                        | Note                                                                                                                                          |
| ----------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **Langfuse**      | **Yes, genuinely** — OSS core, first-class self-host | Full OTLP endpoint; best OSS tracing + prompt management. You own the Postgres/ClickHouse ops                                                 |
| **Arize Phoenix** | Yes                                                  | Native schema is **OpenInference (`llm.*`), not `gen_ai.*`** — interoperates via translation. Two competing schemas is a real integration tax |
| **Opik (Comet)**  | Yes                                                  | Apache-licensed; tracing + evals + guardrails in one. Newer, smaller ecosystem                                                                |
| **LangSmith**     | Enterprise only                                      | Deepest LangChain/LangGraph trace fidelity; framework + vendor lock-in                                                                        |
| **Braintrust**    | Enterprise only                                      | Best experiment-comparison UI and release gating for non-engineers                                                                            |
| **W&B Weave**     | No                                                   | Fits teams already on W&B. Still 0.x                                                                                                          |

**Selection rule:** pick a CI tool matching your architecture (Ragas if RAG-centric, DeepEval if general, promptfoo if you need red-teaming) plus an observability platform matching your deployment constraints — self-hosted if data cannot leave your infra, managed otherwise.

## Instrument with OpenTelemetry, not a vendor SDK

**This is the biggest change since 2025.** OTel is now the integration substrate: instrument once with OTLP and fan out to multiple backends. 2025 advice to pick one vendor SDK and code against it is now actively harmful — it makes switching backends a rewrite.

Caveat: the `gen_ai.*` attribute namespace has stabilized but **agent-specific spans remain experimental**, and "OTel-native" is not uniform across vendors (Phoenix's native schema is OpenInference). Verify the current semantic-convention version before pinning attribute names into a rules doc or a dashboard.

## Public benchmarks — treat every score as a snapshot

The 2022–2023 canon (MMLU, HumanEval, GSM8K, HellaSwag) is **saturated and meaningfully contaminated** — portions appear in pretraining corpora, and coding-benchmark problems overlap with public solutions. Current replacements are harder, more recent, and adversarially constructed, and they will saturate too.

Contamination is measurable, not theoretical: on retrieval benchmarks, top-ranked models routinely show low zero-shot scores, meaning they trained on the tasks they are ranked on. A leaderboard position can be a statement about contamination rather than capability.

**Rule:** treat any single public benchmark score skeptically (check saturation, contamination, and harness/scaffolding dependence), and always build your own 100–200 example domain eval set. It is the only score that predicts your production performance.

## Red-teaming is a standing metric, not an audit

Adversarially test your own system before users or attackers do: injection payloads, jailbreak attempts, boundary-pushing requests, inputs designed to break output schemas. This belongs **in the regression eval set, re-run on every change** — tracked over time as a first-class metric alongside quality. A one-time audit goes stale immediately.

See [security.md](security.md) and `references/ai-engineering-masterclass.md` Modules 8, 11.
