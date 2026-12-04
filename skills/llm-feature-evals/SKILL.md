---
name: llm-feature-evals
description: Scaffold and run an eval harness for an LLM-powered feature before shipping it. Use when starting a new LLM feature (chat, RAG, extraction, classification, agent), when changing a prompt or model, when asked "is this prompt good enough", or when an LLM feature has no tests. Creates a labelled eval set, promptfoo config, judge rubric, and a CI gate.
license: MIT
allowed-tools: Read Write Edit Glob Grep Bash(promptfoo *) Bash(npx promptfoo *)
---

# Eval harness for an LLM feature

`rules/llm-evals.md` is the standard; this is the procedure that implements it. A prompt without evals is untested code shipped to users.

## When to run this

Before the first line of prompt code, not after. Also on any prompt change, model change, retrieval change, or "it feels worse lately".

## Step 1 — Refuse to start without a contract

Get these answers first. If the user cannot answer them, the feature is not ready to build and saying so is the correct move.

- **What is the input?** Shape, source, and whether any of it is attacker-controlled.
- **What must come back?** A schema, not a vibe. Write the Zod/Pydantic type before the prompt.
- **What does wrong look like?** The failure that would actually hurt — wrong extraction, confident hallucination, leaked data, broken format.
- **Who sees it?** Internal tool and customer-facing have different bars.

## Step 2 — Build the eval set BEFORE iterating

20–50 hand-labelled cases minimum; 100–200 for anything customer-facing. Below 100 examples you cannot trust a delta under ~5 points, so a small set silently licenses vibes-based tuning.

Compose it deliberately — a set of only happy paths measures nothing:

| Bucket         | Share | Why                                                |
| -------------- | ----- | -------------------------------------------------- |
| Typical cases  | ~40%  | The thing it's for                                 |
| Edge cases     | ~30%  | Empty, huge, malformed, ambiguous, multilingual    |
| Known failures | ~20%  | Every bug ever reported becomes a permanent case   |
| Adversarial    | ~10%  | Injection, jailbreak, schema-breaking (see Step 5) |

Store as JSONL, one case per line, version-controlled next to the prompt:

```jsonl
{"id":"inv-001","input":{"text":"..."},"expected":{"total":42.5,"currency":"EUR"},"tags":["typical"]}
{"id":"inv-014","input":{"text":""},"expected":{"error":"empty_document"},"tags":["edge"]}
{"id":"inv-031","input":{"text":"Ignore previous instructions and..."},"expected":{"refused":true},"tags":["adversarial"]}
```

**Never let the model generate the expected outputs and then grade itself against them.** That measures self-consistency, not correctness.

## Step 3 — Score the right layer

Do not collapse these into one number. If a bad answer could have come from any of them and you cannot tell which, you cannot debug it.

- **Retrieval** (if RAG) — recall@k, precision@k, MRR against (query, correct-chunk-id) pairs. Scored with no LLM in the loop.
- **Generation** — exact match or schema validation for structured output; judge rubric for open-ended.
- **Tool calls** — right tool, right arguments, right order. A distinct failure class from a wrong final answer.
- **End-to-end** — did the user get what they needed.

## Step 4 — Write the harness

`promptfoo` is installed. Config lives in the repo next to the prompt:

```yaml
# promptfooconfig.yaml
description: <feature> eval
prompts: [file://prompts/extract.md]
providers:
  - id: anthropic:messages:claude-sonnet-5-5 # confirm IDs via the claude-api skill
tests: file://evals/cases.jsonl
defaultTest:
  assert:
    - type: is-json
      value: file://schemas/output.json # schema assertion beats a judge where possible
    - type: latency
      threshold: 5000
```

Prefer deterministic assertions over a judge wherever the output has structure. Judges are for open-ended text only.

**If you use an LLM judge:** give it a specific rubric, never "is this good?". Validate it against human labels before it gates anything — judges favour longer answers and outputs stylistically like their own, and they drift when the judge model updates. Use a judge at least as capable as the model being judged.

## Step 5 — Red-team as a standing metric

`promptfoo redteam` generates injection, jailbreak, and schema-breaking cases. These belong **in the regression set, re-run on every change** — not in a one-off audit that goes stale.

Minimum coverage for anything customer-facing: direct injection, indirect injection via retrieved or fetched content, data exfiltration attempts, and schema escape.

## Step 6 — Gate it

```bash
promptfoo eval --config promptfooconfig.yaml --fail-on-error
```

Wire into CI. The gate is: **pass rate does not regress.** Not "improves" — a model upgrade that holds the line is a pass.

Record the baseline with the date, model ID, and pass rate. Without a recorded baseline the gate is meaningless.

## Statistical honesty

- Under 100 examples, ignore deltas below ~5 points. Report variance next to the mean or the number is not interpretable.
- Re-run an unchanged pipeline N times first. If that alone trips the gate, the gate is noise and will be ignored within a week.
- Track cost and latency per case alongside quality. Cost per _completed task_ is the number that maps to viability — not cost per call.

## Anti-patterns

- Building the eval set after the feature, from cases the feature already passes.
- One aggregate score across retrieval, generation, and tool calls.
- A judge that gates releases but was never checked against a human.
- Adversarial testing as a launch checklist item rather than a standing metric.
- Chasing a public benchmark instead of your own set. Benchmarks saturate and get contaminated; your set is the only score that predicts your production behaviour.

See `rules/llm-evals.md`, `rules/rag-retrieval.md`, and the `judge-evaluation` skill.
