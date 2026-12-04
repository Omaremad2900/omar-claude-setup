# AI Engineering Masterclass — Full Production-Ready Curriculum

A complete, single-document reference from first principles through production deployment — architecture types, the model landscape, hosting/inference, RAG, agents, protocols (MCP/A2A), fine-tuning, evaluation, frameworks, databases, knowledge graphs, datasets, safety, and system design. Written to be the one document you check in your day-to-day AI engineering work.

**How to use this document:** Facts about *mechanisms* (how attention works, why RAG exists, what PagedAttention does) are stable — trust them long-term. Facts about *specific tools, versions, and prices* (which model is "best," which framework is trending, exact benchmark scores) move fast — these are flagged in the **"Recheck periodically"** appendix at the end, so you know exactly what to re-verify rather than treating everything as equally durable.

---

## Module 0 — How Neural Networks & LLMs Actually Work (True Basics)

### What an LLM is, mechanically
A large language model is a neural network trained to predict the next token in a sequence, given all the tokens before it. That's the entire objective function at the core of pretraining. Everything else — chat behavior, reasoning, tool use — is built on top of this one capability through further training stages.

**The three training stages:**
1. **Pretraining**: the model is trained on massive text corpora (trillions of tokens) purely to predict the next token. This is where "knowledge" and language patterns get baked into billions of parameters (weights). Costs tens to hundreds of millions of dollars for frontier models and produces a "base model" — good at completion, bad at following instructions or holding a conversation.
2. **Supervised Fine-Tuning (SFT)**: the base model is further trained on curated (instruction, ideal response) pairs. This turns a raw completion engine into something that behaves like an assistant. Meta's **LIMA** paper (Zhou et al., 2023) showed a 65B model fine-tuned on just **1,000** carefully curated examples (no RLHF at all) produced responses "equivalent or strictly preferred to GPT-4 in 43% of cases" — strong evidence that SFT data *quality* dominates *quantity*.
3. **Preference alignment (RLHF or DPO)**: humans (or AI judges) rank multiple candidate responses; the model is tuned to prefer outputs humans rate higher. This is where "helpfulness," refusal behavior, and tone come from. RLHF trains a separate reward model and optimizes against it with reinforcement learning (complex, expensive); DPO (Direct Preference Optimization) skips the reward model and optimizes directly on (chosen, rejected) pairs — cheaper and now the more common approach.

### Neural network architecture types — what each is for and why it matters

**Feedforward / MLP (Multi-Layer Perceptron):** The base case — fully connected layers, no memory of sequence order, no weight sharing across position. Used as building blocks everywhere (the "feed-forward network" sublayer inside every transformer block), classification heads, and tabular models. Weakness: no inductive bias for spatial or sequential structure, so it needs far more data/parameters to learn patterns that CNNs or transformers get "for free" from their architecture.

**CNNs (Convolutional Neural Networks):** Use learnable kernels/filters that slide across input to extract local features (edges → shapes → objects, in vision); kernel width tunes the receptive field. Strong inductive bias for spatial locality and translation invariance — the same filter detects an edge whether it's top-left or bottom-right of the image. Architecture pattern: stem → stacked conv blocks (body) → classification/detection head. Still the workhorse for dense vision tasks (classification, object detection, segmentation) and some audio/time-series work, and remains far cheaper than Vision Transformers at small-to-medium scale.

**RNNs / LSTMs / GRUs:** Process sequences step-by-step, carrying a hidden state forward token by token. LSTMs and GRUs add gating mechanisms to fight vanishing gradients over long sequences, but three structural problems remained: (1) strictly sequential processing — can't parallelize across the sequence, so training is slow; (2) information degrades over long chains (the further back, the more likely something important got forgotten); (3) weak transfer-learning/pretraining story compared to what came next. **Why transformers replaced them:** self-attention looks at the *entire* sequence at once, is fully parallelizable on GPU/TPU, and gives every token a direct (not step-by-step) path to every other token regardless of distance. RNNs now survive mainly in narrow low-latency streaming/edge niches; some research interest has moved to newer state-space models (e.g., Mamba) for very long sequences, but transformers dominate everything you'll touch day-to-day.

**Transformers, architecture deep-dive:** Introduced in "Attention Is All You Need" (Vaswani et al., 2017). Each transformer block contains: **multi-head self-attention** (lets every token weigh every other token when building its representation — multiple "heads" let it attend to different kinds of relationships in parallel — e.g., one head might track grammatical subject-verb agreement, another might track topical relevance), a position-wise **feed-forward network**, **residual/skip connections** (let gradients flow through many stacked layers without vanishing), and **layer normalization** (stabilizes training). Because attention has no inherent sense of order, **positional encodings** are added to inject sequence position into each token's representation. Three architectural flavors:
- **Encoder-only** (BERT-style): bidirectional — sees the whole input at once, best for embeddings, classification, retrieval (not generation).
- **Decoder-only** (GPT/Llama/Claude-style): autoregressive, generates one token at a time conditioned only on what came before — the basis of essentially all modern chat/generative LLMs.
- **Encoder-decoder** (T5, the original 2017 transformer): encoder digests the full input, decoder generates output conditioned on it — classic for translation and structured seq2seq tasks.
Self-attention's compute cost grows *quadratically* with sequence length (every token attends to every other token) — this single fact is *why* long-context and inference-optimization engineering (Module 9) is such a large part of the field.

**Diffusion models:** A different generative paradigm entirely — trained to reverse a gradual noising process: start from pure noise, iteratively denoise toward a realistic sample. Dominant for image (Stable Diffusion, FLUX), video, and audio generation. Text generation research with diffusion exists but autoregressive transformers remain the LLM standard. Trade-off: very high generation quality, but computationally heavy (many iterative denoising steps vs. one forward pass). Newer architectures (DiT — Diffusion Transformers) increasingly use a transformer as the backbone *inside* a diffusion model, blurring the line.

**How it all relates:** modern LLMs = decoder-only transformers. Multimodal models bolt vision/audio encoders onto that same transformer backbone. Diffusion handles pixel/waveform generation; transformers increasingly serve as the backbone even inside diffusion systems. Embedding models are usually encoder-style transformers optimized for a different objective (similarity, not generation) — see Module 2.

### Tokenization
- Text is split into subword units via **Byte-Pair Encoding (BPE)** or similar — not full words, not single characters, but frequently-occurring chunks. "unhappiness" might become `un` + `happi` + `ness`.
- Rough rule of thumb: ~4 characters per token in English. Code, non-English languages, and dense structured formats (JSON, tables) tokenize less efficiently — this directly affects cost and context budget.
- Numbers and rare words often split into awkward fragments, which is part of why LLMs are historically weak at precise arithmetic — a large number isn't one atomic concept to the model, it's several fragments it has to reassemble.

### Context window
- The maximum number of tokens (input + output combined, for most providers) the model can process in one call. Bigger isn't uniformly better — see "lost in the middle" in Module 3.
- Everything the model "knows" about the current conversation is whatever's present in this window. There is no persistent memory across calls unless *you* explicitly re-inject it.

### Why hallucination happens
The model is a next-token predictor optimized to produce *plausible* continuations, not a database performing lookups. When it lacks the actual fact, it still must produce *some* token, and it produces the most statistically plausible-sounding one — which can be confidently wrong. This single fact is the entire reason RAG exists: it's cheaper and more reliable to hand the model the actual facts in context than to hope its parametric memory stored them correctly.

### Key terms glossary
- **Parameters/weights**: the learned numbers inside the model; frontier models range from single-digit billions to over a trillion.
- **Inference**: running the trained model to produce output (as opposed to training it).
- **Logits**: raw, pre-probability scores the model assigns to each possible next token before sampling.
- **Temperature**: reshapes the probability distribution before sampling — near 0 makes the model almost always pick the most likely token (deterministic, repetitive); higher values flatten the distribution (more random, more creative, more error-prone).
- **Top-p / nucleus sampling**: sample only from the smallest set of tokens whose cumulative probability exceeds p, cutting off the implausible long tail.
- **Context vs. weights**: weights encode general knowledge/behavior learned during training (frozen at inference); context is what you provide per request. You cannot "teach" a model new permanent facts by prompting — only give it facts to reference for that one call.

**Do this before moving on**: run the same prompt through a tokenizer visualizer for English text, code, and a non-English language side by side — seeing the actual token splits makes the cost/context implications concrete instead of abstract.

---

## Module 1 — The AI Engineering Mental Model

AI engineering is not ML engineering. You are not training models from scratch (usually) — you are building **deterministic systems around a fundamentally non-deterministic, sometimes-wrong component**, and your architecture has to assume the model will occasionally fail in ways you can't fully predict.

**The stack:**
```
Application logic → Orchestration → Context construction → Model call → Output validation → Action
```
Most production failures happen in "context construction" (the model was never given what it needed) and "output validation" (nothing checked whether the response was usable) — rarely in the model itself. Before blaming "the model is bad at X," check what it was actually shown, and check what happened to its output afterward.

**The core engineering tension**: capability vs. cost vs. latency vs. reliability. Every architectural decision trades between these four. A bigger/smarter model call is more capable but slower and pricier; more retrieval/tool calls improve grounding but add latency and failure surface; tighter guardrails improve reliability but can reject valid edge cases. Naming this tradeoff explicitly, for every decision, is most of what "AI engineering judgment" actually is.

---

## Module 2 — The Model Landscape: Types, Families & How to Choose

### The core distinctions you actually need
- **Base/foundation model**: raw next-token predictor from pretraining — completes text but doesn't reliably follow instructions.
- **Instruction-tuned (SFT)**: fine-tuned on instruction→response pairs to follow commands.
- **Chat model**: further tuned (often RLHF/DPO) for multi-turn dialogue, system prompts, and safety behavior.
- **Reasoning model** (o1/o3-style, DeepSeek-R1-style): spends inference-time compute on internal chain-of-thought *before* answering, trading latency/cost for accuracy on hard multi-step problems. Some support **adaptive "thinking budgets."** Notably, DeepSeek-R1-Zero was trained with **pure reinforcement learning and no supervised fine-tuning at all** — the model *discovered* chain-of-thought reasoning on its own, though its raw output had readability problems (language-mixing) later fixed in R1 with a small amount of "cold-start" SFT data first. Practical implication: route only genuinely hard, multi-step tasks to reasoning models — they're slower and pricier, and often don't help on simple lookups.

### Dense vs. Mixture-of-Experts (MoE)
- **Dense**: every parameter activates on every token.
- **MoE**: each token is routed to a small subset of "expert" sub-networks. Example pattern: a model can have **~671B total parameters but only ~37B active per token** — giving it the knowledge capacity of a huge model at closer to the inference cost of a much smaller one. Trade-off: needs a lot of VRAM to hold *all* experts even though only a few fire per token, and routing adds serving complexity.

### Multimodal, embedding, and size tiers
- **Multimodal (vision-language, audio, any-to-any)**: process text/image/audio/video/PDF through one model, increasingly natively rather than via bolted-on adapters.
- **Embedding vs. generative**: embedding models (usually encoder-style) map text to fixed-length vectors for retrieval/clustering/classification; generative models produce tokens. Different training objective, different job — a RAG stack needs both.
- **Small Language Models (SLMs, roughly 1B–15B)**: run on consumer hardware or CPU; good for edge, always-on assistants, and high-volume cost-sensitive tasks. Rule of thumb from practitioners: **a larger model at heavier quantization (Q4) often beats a smaller model at lighter quantization (Q8) within the same memory budget** — bigger-but-compressed usually wins over smaller-but-precise.
- **Distilled models**: a large "teacher" model generates training data that a smaller "student" model is fine-tuned on to mimic its behavior — used both by open labs (e.g., reasoning-model distillations into smaller open-weight bases) and by every major closed-model provider to ship cheap "mini/flash/haiku"-class models.

### Open-weight vs. closed
Closed/proprietary providers (OpenAI, Anthropic, Google) lead on frontier capability and ship first. Open-weight models (Meta Llama, Mistral, DeepSeek, Alibaba Qwen, Google Gemma, and other labs) let you download, fine-tune, inspect, and self-host — critical for data residency, fixed-cost economics at scale, and avoiding vendor lock-in. The capability gap between open and closed narrowed substantially through 2025, making self-hosting a realistic option for far more workloads than a couple years ago.

### Family differentiators (verify exact current versions/pricing against live model cards — see appendix)
- **OpenAI**: GPT-series (general purpose) + o-series (reasoning-focused, pioneered commercial reasoning models). Broad ecosystem, native Agents SDK.
- **Anthropic**: Claude, tiered by size/cost (roughly "cheap/fast," "balanced," "most capable"). Strong reputation for coding and long-document retrieval; Claude Agent SDK gained major adoption for autonomous coding/research workflows.
- **Google**: Gemini, multimodal-native from the ground up, very long context (1M+ tokens in some variants), tight integration with Google Search grounding; Gemma is the open-weight sibling line.
- **Meta**: Llama open-weight family, notable for very long context in some variants; broad community fine-tuning ecosystem.
- **Mistral (France)**: open weights, EU data-residency appeal, on-prem-friendly; ships both dense and MoE frontier models plus small "Ministral" models. Naming quirk to watch: a "Medium" branded release can be newer/more capable than an older "Large."
- **DeepSeek (China)**: MoE architecture, often permissively licensed, historically dramatically cheaper than closed frontier competitors at comparable capability. Caveat: hosted API traffic is processed on Chinese servers subject to local law — for sensitive data, self-host the open weights instead of using the hosted API.
- **Alibaba Qwen**: extremely prolific open-weight family across a huge size range, some variants offering a switchable "thinking / non-thinking" mode, strong multilingual performance.

**Practical takeaway — model routing beats model worship:** don't chase one "best" model. Route cheap/fast models to simple tasks (classification, extraction, simple chat) and reasoning/frontier models to genuinely hard tasks. Practitioners commonly report **60–80% API cost reduction** from routing alone, with negligible quality loss, versus sending every request through the most expensive model by default.

---

## Module 3 — Context & Prompt Engineering, Deep

Prompt engineering is writing good instructions. **Context engineering** — the more important discipline as systems scale — is deciding everything the model sees at all, assembled dynamically per request.

### Prompt structure that works
- **System vs. user vs. assistant roles**: the system prompt sets persistent behavior/persona/constraints; user messages are the actual request; assistant messages (in few-shot setups) demonstrate desired behavior. Mixing instructions into the user turn when they belong in the system turn is a common source of inconsistent behavior across a conversation.
- **Structured delimiters**: XML tags or markdown headers to separate instructions from data (`<document>...</document>`, `<user_query>...</user_query>`). Not cosmetic — measurably helps the model distinguish "text to follow" from "text to process," and is your first line of defense against prompt injection (Module 11).
- **Few-shot examples**: 2-5 well-chosen, *diverse* examples generally outperform one long explanation for format/style/tone transfer. Diversity matters more than count.
- **Chain-of-thought (CoT)**: asking the model to reason step-by-step before answering improves accuracy on multi-step logic, math, and planning tasks. Modern reasoning models (Module 2) do an internal version of this automatically — test whether your model already reasons before adding an explicit CoT scaffold that just burns tokens redundantly.
- **Instruction placement and recency**: due to attention patterns (Module 0), critical constraints often need restating near the end of a long context, not just buried once at the top.
- **Positive over negative framing**: "respond in JSON with these keys" beats "don't respond in prose" — showing the wrong pattern can still prime the model toward it, since it's a pattern-completion engine, not a rule-follower.

### Context engineering at the system level
- **Context budget**: treat the context window like a scarce resource, not an infinite scroll. Every irrelevant token competes with relevant tokens for attention and measurably degrades output quality.
- **Dynamic assembly**: build the context per-request from composable pieces — user profile/state, retrieved documents, relevant tool schemas, pruned conversation history — rather than a static mega-prompt.
- **Context rot**: as conversations grow, stale/irrelevant history dilutes attention on the current turn. Summarize and prune aggressively rather than keeping unbounded history.
- **Ordering effects ("lost in the middle")**: information at the very start or end of a long context is attended to more reliably than information buried in the middle — empirically measurable, and it affects where you place the most important retrieved documents or instructions.

### Failure modes
- **Prompt sprawl**: prompts that grow through patches until nobody can reason about the full behavior. Treat prompts as versioned code artifacts with tests, not scratch text.
- **Silent format drift**: over long generations or many turns, models drift from a requested output format. Enforce structure via tool-calling/structured-output APIs rather than "please respond in valid JSON" — the latter is a request, the former is (near-)guaranteed.
- **Over-specification**: excessively long, rule-laden prompts can paradoxically reduce quality by drowning the actual task in constraints.

**Build**: prompts stored as version-controlled files (not inline strings in code), with a diff-based regression test that runs every change against your Module 8 eval set before merge.

---

## Module 4 — Retrieval-Augmented Generation, Deep

RAG's bad reputation comes from naive implementations (chunk → embed → top-k → stuff into prompt) being genuinely mediocre. Here's what makes it work in production.

### Chunking — the highest-leverage decision
- **Fixed-size chunking**: the default everyone starts with, and usually the first thing worth replacing — splits mid-sentence, mid-table, mid-thought.
- **Semantic chunking**: split at points where embedding similarity between adjacent sentences drops — approximates topic boundaries.
- **Structure-aware chunking**: never split a table, code block, or list across chunks; use markdown/HTML structure as boundaries where available.
- **Parent-document / small-to-big retrieval**: embed small, precise chunks for matching, but return the larger surrounding section for generation — precision in search, context in generation.
- **Overlap**: 10-20% overlap between adjacent chunks prevents boundary information loss.
- **Contextual retrieval**: prepend a short LLM-generated summary of a chunk's surrounding context before embedding it — meaningfully improves retrieval for chunks that are ambiguous in isolation. Anthropic's 2024 "Contextual Retrieval" work found hybrid embeddings + BM25 alone cut retrieval failure rate by 49%, and adding a reranker on top of contextual embeddings + BM25 cut the top-20-chunk failure rate by 67% (from 5.7% to 1.9%) — reranking is not optional polish, it's one of the largest single levers available.

### Retrieval strategies
- **Dense (vector) search**: embeds query and documents into the same vector space, retrieves by similarity (usually cosine). Strong at semantic/paraphrase matching, weaker at exact terms.
- **Sparse (BM25/keyword) search**: classic term-frequency search. Strong on exact matches — IDs, acronyms, product names, jargon — where dense embeddings blur precision.
- **Hybrid search**: combine both (commonly via Reciprocal Rank Fusion) — this is now the **default** in production RAG, consistently beating either alone on real-world corpora mixing natural language and exact-match content.
- **Reranking**: after initial retrieval (e.g., top-50 candidates), run a more expensive cross-encoder that scores query-document pairs directly and re-sorts to the final top-k. Cheap relative to generation cost; the single most-skipped, highest-ROI addition to a RAG pipeline.
- **Query transformation**:
  - *HyDE* (Hypothetical Document Embeddings): generate a hypothetical answer first, embed and search with *that* instead of the raw query — works because answers are semantically closer to source documents than questions are.
  - *Multi-query expansion*: generate several rephrasings of the query, retrieve for each, merge/dedupe — improves recall for ambiguous phrasing.
  - *Query decomposition*: break a compound question into sub-questions, retrieve separately, synthesize.
- **Metadata filtering**: apply filters (date, source, tenant/permission scope) *before* vector search, not as a post-filter — both a correctness issue (post-filtering can under-return relevant results) and a cost issue.

### Embedding models & rerankers — actually choosing one
On the **MTEB leaderboard**, the *Retrieval* category (nDCG@10) is what matters for RAG, not the overall average. Practical options as of 2025–2026 (re-verify current top performers — this list changes often): **OpenAI text-embedding-3-large** (high-dimensional, supports truncation via Matryoshka representation learning), **Cohere Embed v3/v4** (input-type-aware prompts, native int8/binary quantization for cheap storage), **Voyage AI voyage-3/voyage-3-large** (retrieval-first design, domain-specific variants, long context, quantization-aware), and open-weight **BGE-M3** (unifies dense + sparse + multi-vector/ColBERT-style retrieval in one model, long context, permissively licensed). For rerankers: managed **Cohere Rerank** (lowest integration friction), open **bge-reranker-v2-m3** (permissively licensed, multilingual), Voyage's rerank line, and lightweight cross-encoders like `ms-marco-MiniLM` for cost-sensitive setups.

### Advanced RAG patterns
- **Multi-hop RAG**: some questions genuinely require retrieve → reason → retrieve again (e.g., "what changed between two policy versions?"). A single retrieve-then-generate pass structurally cannot answer these.
- **GraphRAG**: build an explicit knowledge graph over the corpus for questions needing relationship traversal rather than similarity — see Module 14 for the full treatment.
- **Agentic RAG**: let the model itself decide whether/what/how many times to retrieve, rather than a fixed single retrieval step (Self-RAG / FLARE-style patterns) — useful for open-ended research tasks, adds latency/cost for simple lookups.

### Evaluating RAG (as a separate concern from generation)
- **Retrieval metrics** (independent of the LLM's response): recall@k, precision@k, MRR (mean reciprocal rank).
- Build against a labeled set of (query, correct-chunk-id) pairs — 20-50 examples is a reasonable start.
- **The critical discipline**: if you can't tell whether a bad final answer came from bad retrieval or bad generation, you cannot debug RAG systematically. Always log and evaluate these as separate stages.

**Build**: a pipeline with hybrid search + reranking + contextual chunk embeddings, and a retrieval-only eval harness that runs independently of end-to-end generation quality.

---

## Module 5 — Tools & Agents, Deep (including building MCP servers)

### Why tool design is the actual bottleneck
Model capability is rarely the limiting factor in agent reliability — ambiguous or poorly-typed tool interfaces are. Compare `search(query)` to `search_products(query: str, max_results: int, in_stock_only: bool, category: Optional[str])` — the second gives the model far less room to call it wrong.

- **Explicit side-effect documentation**: does this tool read or write? Is it reversible? The model uses this to decide when to ask for confirmation vs. act autonomously.
- **Structured, parseable errors**: `{"error": "invalid_date_format", "expected": "YYYY-MM-DD"}`, not a raw exception string, so the agent can self-correct rather than retrying blindly or giving up.
- **Idempotency**: guard against duplicate side effects (idempotency keys) for any tool that might be retried, e.g. `charge_card`, `send_email`.

### Control flow patterns
- **ReAct** (Reason → Act → Observe, looped): the default pattern. Needs hard bounds — max iterations, max cumulative cost, an explicit "unable to complete" exit path. Unbounded ReAct loops are the single most common production incident class in agent systems.
- **Plan-then-execute**: fully plan a sequence up front, then execute (optionally replanning on failure). More predictable/debuggable for well-defined multi-step tasks; worse for genuinely exploratory tasks.
- **Orchestrator-worker**: a central planner decomposes a task and dispatches to narrow sub-agents/tools, then synthesizes. Easier to eval and debug piece-by-piece than one agent doing everything.

### State and memory
- **Conversation history ≠ agent state.** Give the agent an explicit, inspectable scratchpad/plan object it reads and writes — without this, debugging "why did it do that" is nearly impossible past a few turns.
- **Persistent memory**: long-running/multi-session agents need memory surviving beyond one context window — a DB row, file, or structured task object.
- **Working memory management**: periodically summarize/compress the scratchpad on long agent runs rather than letting it grow unbounded — the same context-rot problem from Module 3, applied to agent state.

### Building MCP (Model Context Protocol) servers — the technical detail

**Why it exists:** standardizing tool interfaces via a shared protocol pays off exactly at the scale of managing many connectors (a handful of bespoke integrations is fine; two dozen+ becomes unmanageable without a shared shape) — the alternative is inconsistent auth flows and inconsistent error formats per integration. MCP was created by Anthropic in late 2024 and is now governed by a vendor-neutral foundation (under the Linux Foundation umbrella) — often described as "USB-C for AI," a single standard connector between models and the outside world.

**Architecture:** client-server, using **JSON-RPC 2.0**. A host application runs an MCP **client** that maintains a stateful 1:1 session with each MCP **server**. Lifecycle: `initialize` (negotiate protocol version + capabilities) → `initialized` notification → normal operation (requests/responses/notifications) → clean shutdown. Clients discover what a server offers dynamically (`listTools`, `listResources`, `listPrompts`) rather than needing hardcoded knowledge of it.

**Three primitives:**
- **Tools**: actions/functions the *model* can invoke (API calls, DB queries, computations) — the most commonly used primitive. Each tool has a name, an **LLM-facing description** (the model reads this to decide when/how to call it — this is the single highest-leverage thing to get right), and a typed input schema.
- **Resources**: read-only data the *application* fetches and injects as context (files, DB records, config) — identified by URIs, like a GET endpoint, no side effects. Prefer resources over tools for anything purely read-only, to avoid unnecessary model-driven round-trips.
- **Prompts**: reusable, user-selected templates with dynamic arguments that encode best practices for using a given server — invoked explicitly by the user/host, not autonomously by the model.

**Transports:** **stdio** for local processes; **Streamable HTTP** for remote/networked servers (the older HTTP+SSE transport was deprecated in a 2025 spec revision — use Streamable HTTP for anything new).

**SDKs:** official TypeScript SDK and official Python SDK are both first-class/production-ready; both have scaffolding tools to bootstrap a new server quickly.

**Best practices & pitfalls:**
- Write clear, *disambiguated* tool descriptions — the model routes purely on the text you give it.
- Keep tools single-purpose with strict input schemas rather than one mega-tool with many optional parameters.
- Use resources, not tools, for anything read-only.
- Add scoped credentials, audit logging, and cost/rate caps per tool for production — cross-vendor trust and credential scoping (not the core protocol) are the genuinely hard parts of a production MCP deployment.
- **Token overhead**: every tool definition loaded into context costs tokens whether used that turn or not. Dynamically load only the subset of tool schemas relevant to the current task rather than the full registry every call, and periodically audit which connectors are actually invoked vs. sitting idle in context.

**Build**: an orchestrator-worker agent with a persisted plan/state object, hard iteration/cost caps, structured tool-error handling for self-correction, and at least one custom MCP server wrapping 2-3 of your own internal tools end to end (including auth scoping and audit logging — treat this as a multi-week production effort, not a weekend script).

---

## Module 6 — Agent-to-Agent (A2A) Communication

**What it is and why it's different from MCP:** A2A is an open protocol (originated at Google, now under the same vendor-neutral foundation as MCP) for AI agents built on *different vendors or frameworks* to discover each other, delegate tasks, and coordinate — without sharing internal memory or tool implementations. **MCP is vertical (agent ↔ tools/data, hub-and-spoke)**; **A2A is horizontal (agent ↔ agent, peer-to-peer across organizational boundaries)**. They're complementary, not competing — a common production pattern is: Agent A (Company 1) → A2A → Agent B (Company 2), and Agent B then uses *its own* MCP client internally to actually execute the requested action against its tools.

**How it works:**
- **Agent Cards**: public JSON metadata (name, purpose, endpoint, auth requirements, supported modalities, skills) that let one agent discover what another agent can do, analogous to a service's public API description. Newer revisions add cryptographic signing of Agent Cards for identity verification.
- **Transport**: JSON-RPC 2.0 over HTTPS as the primary transport, with gRPC/REST options and Server-Sent Events for streaming; webhooks support long-running tasks.
- **Core objects**: AgentCard, AgentSkill, Task, Message, Part, Artifact — a client agent sends a task/message to a remote agent, which executes and returns artifacts, with support for streaming updates and task cancellation.
- **Roles**: a client agent delegates; a remote agent executes and reports back.

**When to actually use it:** only once you have genuinely cross-vendor/cross-organization agents that need to interoperate — e.g., your agent needs to hand off a sub-task to a partner's or a different platform's agent it doesn't control. Within a single team's system, plain orchestrator-worker patterns (Module 5) are simpler and sufficient — don't adopt a cross-org interoperability protocol to solve an in-house coordination problem.

**Open challenge worth knowing:** cross-organizational *trust* and *discovery* at scale remains genuinely hard — A2A defines the message format and lifecycle, but establishing who's allowed to call whom, at what cost, with what data-sharing guarantees, is largely left to the integrating parties.

---

## Module 7 — Fine-Tuning & Model Customization, Deep

### Decision framework (in strict order of cost/complexity)
1. **Better prompt/context** — fixes most tone, format, and reasoning-style issues. Cheapest, fastest to iterate.
2. **RAG** — fixes "the model doesn't know this fact." Fine-tuning is a poor tool for injecting knowledge; it's expensive to update and doesn't reliably "store facts" the way people hope.
3. **Fine-tuning** — justified when you need a new *behavior pattern* at scale (a consistent style, a specialized skill, reliably following a complex output schema), or when you need a smaller/cheaper model to match a larger model's performance on one narrow, well-defined task.

### Techniques
- **Full fine-tuning**: updates all model weights. Expensive; rarely justified outside large, well-resourced teams with genuinely large curated datasets.
- **LoRA (Low-Rank Adaptation) / QLoRA**: freezes the base model and trains small "adapter" matrices inserted into the network — dramatically cheaper, faster to iterate, adapters are swappable (multiple task-specific adapters on one base model). The practical default for most custom fine-tuning today.
- **RLHF**: trains a separate reward model from human preference rankings, then uses reinforcement learning (commonly PPO) to optimize the target model against it. Powerful, operationally complex.
- **DPO**: skips the reward model, directly optimizes on (prompt, chosen, rejected) triples. Far simpler to implement/stabilize; the accessible modern default for preference tuning.
- **Distillation**: use a large "teacher" model to generate labeled outputs for your specific task, then fine-tune a smaller "student" on them. Extremely effective for cutting inference cost once a task is validated with a frontier model.

### Practical reality
- Fine-tuning has a slow iteration loop (curate data → train → evaluate → redeploy, hours-to-days per cycle) vs. prompt/RAG changes measured in minutes. Only commit once you have *evidence* (from your eval harness, Module 8) that the base model's behavior — not its knowledge or your prompting — is the actual bottleneck.
- Data quality dominates outcomes far more than data quantity — a few hundred carefully curated examples reliably outperform tens of thousands of noisy ones (see LIMA, Module 0).
- Catastrophic forgetting is a real risk: aggressive fine-tuning on a narrow task can degrade general capability — evaluate on both the target task and a general-capability holdout set.
- **Licensing caveat for synthetic data**: some closed-model providers' terms restrict using their outputs to train a competing model; many open-weight licenses explicitly permit it — check terms before using a given model as your "teacher."

**Build**: pick one narrow, well-defined task; generate a labeled dataset via a frontier model; distill into a small fine-tuned model; compare cost, latency, and quality against the frontier-model baseline with your own eval harness.

---

## Module 8 — Evaluation & Testing, Deep

This is the discipline that separates people who ship demos from people who ship products — and the most commonly under-invested part of AI engineering.

### Build the eval set before the feature
Even 20-50 hand-labeled examples, built *before* iteration starts, beats vibes-based prompt tweaking. Without a fixed eval set, you're implicitly optimizing against whatever 2-3 examples you happened to be staring at, and silently regressing everything else.

### Layered evaluation (don't conflate these)
- **Retrieval quality** (if RAG is involved): recall@k, precision@k, MRR — Module 4.
- **Generation quality**: correctness, relevance, tone/format adherence — via exact-match (structured tasks), rubric-based human scoring, or LLM-as-judge (open-ended tasks).
- **Tool-call correctness**: right tool, right parameters, right order — a distinct failure category from "was the final answer correct."
- **End-to-end task success**: did the overall system accomplish what the user needed, independent of *how*?

### LLM-as-judge
Scalable scoring for open-ended outputs. **Must be validated against human labels first** — judges have systematic biases (favor longer answers, favor stylistically-similar-to-self outputs) and drift as the judge model itself updates. Give the judge a specific, structured rubric, not "is this good?"

### Regression testing
Every prompt, retrieval, or pipeline change should run against the *full* eval set before merging. Treat prompts and pipeline configs as code: version, test, block merges on regressions.

### Statistical discipline
A 2-percentage-point improvement measured on 20 examples is noise, not signal. As a rule of thumb, don't trust deltas under ~5 points on eval sets smaller than 100 examples; track run-to-run variance, especially at nonzero temperature.

### Online evaluation (production, not just offline)
Static eval sets go stale as usage patterns shift — supplement with production traffic sampling, human review loops, and implicit signals (retries, thumbs down, session abandonment). **Shadow testing/canarying**: run a new prompt/model against a slice of real traffic before full rollout — LLM behavior changes are not guaranteed to be monotonic improvements even when public benchmarks say otherwise.

### Concrete harness/tooling landscape
The mature-team pattern is **one CI-time tool + one production observability platform**:
- **CI/library-level**: **Ragas** (the canonical RAG-specific framework — faithfulness, answer relevancy, context precision, context recall, answer correctness); **DeepEval** (pytest-style general regression harness, broadest metric catalogue — G-Eval rubrics, hallucination, bias, tool-call correctness, conversation simulation — best when RAG is one piece of a bigger app); **promptfoo** (YAML-driven matrix of prompts × models × providers × test cases, best for prompt/provider bake-offs, strongest open-source red-team/adversarial suite); **OpenAI Evals**; **lm-evaluation-harness** (the academic-benchmark standard for base models).
- **Observability + eval platforms**: **LangSmith** (LangChain/LangGraph-native, promotes production traces into versioned eval datasets); **Braintrust** (strong experiment-comparison UI, release-gating); **Arize Phoenix** (OpenTelemetry-native, self-hostable, deep LlamaIndex/LangChain auto-instrumentation); **TruLens** (real-time tracking, custom feedback functions); **Langfuse** (open-source, self-hostable observability leader); **HumanLoop, W&B Weave, Comet Opik** round out the space.
- **Selection rule**: pick a CI tool that matches your architecture (Ragas if RAG-centric, DeepEval if general) plus an observability platform that matches your deployment constraints (self-hosted if data can't leave your infra, managed otherwise).

**Build**: an eval harness that runs your fixed labeled set through the pipeline, scores it per-layer, and diffs against the previous run — run this on every change, no exceptions.

---

## Module 9 — Model Hosting, Deployment & Inference Optimization

### Four hosting tiers
1. **API-based** (OpenAI, Anthropic, Google direct): zero ops, always the latest model, pay-per-token. Most expensive at scale; you're subject to the vendor's roadmap and data policies.
2. **Cloud-managed** (AWS Bedrock, Azure AI Foundry, Google Vertex AI): adds IAM auth, VPC endpoints, audit logging, provisioned throughput, managed guardrails/RAG.
   - **Bedrock**: broadest third-party model marketplace (Claude, Llama, Mistral, Cohere, Amazon's own models behind one API); strongest compliance posture (FedRAMP High in GovCloud, HIPAA, SOC 2, PCI); best for AWS-native/multi-cloud teams.
   - **Azure AI Foundry**: deepest Microsoft 365/Copilot/Teams/SharePoint integration; model catalog now extends well beyond OpenAI. Best for Microsoft-standardized enterprises.
   - **Vertex AI**: Gemini-native, very long context, Google Search grounding, deep BigQuery integration, flexible fine-tuning. Best when your data estate is already GCP/BigQuery.
   - Common enterprise pattern: split — one platform for internal productivity agents, another co-located with customer data for customer-facing inference. Budget for hidden overhead (retries, experimentation) — often 1.5-2× your naive calculated API cost early on.
3. **Self-hosting open-weight models**:
   - **vLLM**: the production standard for high-throughput GPU serving — PagedAttention, continuous batching, OpenAI-compatible server. The best default for production self-hosted serving.
   - **TGI (HuggingFace Text Generation Inference)**: strong built-in observability; **now in maintenance mode — not recommended for new projects**, use vLLM instead.
   - **Ollama**: easiest local runtime, excellent for development/single-user/local experimentation; **not built for production concurrency** (no PagedAttention-style memory management, throughput plateaus quickly under load).
   - **LM Studio**: GUI-based local model runner, dev/experimentation only.
   - Others worth knowing: SGLang and LMDeploy (competitive/leading throughput in some benchmarks), TensorRT-LLM (max raw performance, high implementation complexity), llama.cpp (CPU/edge, works with GGUF quantized models).
4. **Serverless GPU inference platforms**: **Together AI / Fireworks AI** (OpenAI-compatible serverless inference over many open models, per-token pricing, custom inference kernels for latency); **Modal** (Python-native dev experience, GPU memory snapshots to cut cold starts, best for bursty/idle-heavy workloads); **RunPod** (often cheapest raw GPU pricing, serverless + dedicated); **Baseten** (production-focused packaging, SLAs, monitoring); **Replicate** (easiest model-as-API, strong for image/audio). This tier is the "won" middle ground for 2025-2026 — cheaper than managed APIs at volume, far less ops than self-hosting from scratch.

### Quantization — shrinking model weights for cheaper/faster inference
- **GGUF** (used by llama.cpp/Ollama): mixed-precision format enabling CPU+GPU hybrid inference via layer offloading; universal compatibility. **Q4_K_M** is the common local sweet spot; **Q6_K** better preserves multilingual quality.
- **AWQ**: protects the most important ("salient") weights identified via activation analysis; slightly better quality than GPTQ at 4-bit; commonly recommended for production vLLM serving on NVIDIA GPUs.
- **GPTQ**: layer-wise quantization using second-order error information; mature tooling, the main 4-bit format with strong LoRA-adapter support in vLLM.
- **INT8/INT4/FP8**: INT8 is near-lossless; INT4 gives major memory savings (a 70B model drops from ~140GB at FP16 to ~35-40GB) but can visibly hurt quality on math/code/reasoning tasks — test before shipping INT4 for anything reasoning-heavy. FP8 on newer GPU architectures gives the best quality+speed combination on hardware that supports it.
- **Bottom line**: quantization is what makes running large open-weight models economically feasible outside a data center — pick the lightest quantization that still passes your eval harness (Module 8) for your specific task, don't just default to the smallest file size.

### Inference optimization techniques (mostly bundled into vLLM/TensorRT-LLM — know what they do, not necessarily how to implement them)
- **KV caching**: stores per-token attention key/value tensors to avoid recomputing them every step; memory grows linearly with batch size × sequence length and can rival the size of the model weights themselves at long context lengths.
- **PagedAttention** (the core innovation behind vLLM): treats the KV cache like OS virtual memory — fixed-size blocks stored non-contiguously, mapped via a per-sequence block table — cutting KV-cache memory waste dramatically and enabling much higher concurrent throughput (published results show multi-x throughput gains over earlier serving systems at the same latency). Also enables automatic prefix caching (reusing KV cache across requests sharing a common prompt prefix, e.g., a shared system prompt).
- **Continuous batching** (iteration-level scheduling): instead of waiting for a whole batch to finish before starting a new one, the scheduler inserts newly-arrived requests into in-progress batches every token step, keeping the GPU saturated. This is one of the largest throughput levers in modern LLM serving.
- **Speculative decoding**: a small, fast "draft" model proposes several tokens ahead; the larger "target" model verifies them in parallel in a single forward pass (mathematically lossless — output distribution unchanged). Typical speedups are meaningful at low-to-moderate concurrency and shrink at high batch sizes where the target model is already compute-bound. Variants: Medusa (extra decoding heads on the target model itself), the EAGLE family (lightweight feature-level draft heads), and n-gram/prompt-lookup decoding (no neural draft model needed — great for code/repetitive text).
- **FlashAttention**: an IO-aware *exact* (not approximate) attention algorithm that avoids ever materializing the full quadratic attention-score matrix in slow GPU memory, cutting memory use from quadratic to linear in sequence length and substantially speeding up both training and inference. Newer versions target newer GPU architectures specifically (asynchrony, lower-precision formats) for further speedups.
- **Prefill vs. decode**: prefill (processing the whole input prompt at once) is compute-bound; decode (generating one token at a time) is memory-bandwidth-bound with low GPU utilization per step. **Chunked prefill** splits long prompt-processing into pieces and interleaves it with ongoing decode steps from other requests to keep the GPU busy; **prefix caching** reuses KV cache for shared prompt prefixes (system prompts, RAG context, few-shot examples) across requests.

### Cost/latency/privacy tradeoffs, summarized
- **API**: lowest ops, highest per-token cost, data leaves your perimeter.
- **Self-hosted**: highest ops, lowest marginal cost at sustained scale, full data control.
- **Serverless GPU**: middle ground — usually the right default for teams past prototype scale but without dedicated infra headcount.
- **CPU inference** (via GGUF/llama.cpp) is viable only for edge/single-user/small-model use cases — throughput is a fraction of GPU serving.

**Build**: benchmark the same open-weight model at two quantization levels on your own eval harness (Module 8), and separately benchmark request throughput under load with and without continuous batching enabled — seeing the actual numbers on your hardware is worth more than any published benchmark.

---

## Module 10 — Production Architecture & System Design, Deep

### Serving and latency
- **Streaming**: send tokens to the client as generated rather than waiting for the full response — users tolerate "visibly working" far better than "silent then fast." Implement via server-sent events or websockets.
- **Time-to-first-token vs. total generation time**: different metrics for different UX — a chat UI cares about first token, a batch report generator cares about total time.

### Caching
- **Exact-match caching**: cache full responses for identical requests (hash the full prompt+context) — trivial win for repeated-query patterns.
- **Semantic caching**: embed incoming queries, check similarity against recently cached queries, serve the cached response above a similarity threshold — meaningful savings on high-traffic, repetitive-intent workloads; requires care around threshold tuning (too loose and you serve wrong answers to slightly-different questions).
- **Prefix/prompt caching** at the inference layer (Module 9) is a distinct, complementary lever from application-level response caching.

### Model routing
Route by task complexity, not uniformly: small/cheap/fast models for classification/intent-routing/simple extraction, frontier or reasoning models only for the steps that genuinely need that capability (Module 2). Often the single biggest cost lever available.

### Observability
Log **full traces** per request: exact prompt sent, retrieved context, every tool call and its result, token counts (input/output separately), latency per stage, and cost. You cannot debug a production LLM incident from the final output alone — you need the full causal chain. Correlate traces with user-facing outcomes (retries, thumbs-down, abrupt session end) to prioritize what's actually worth fixing.

### The determinism boundary
For anything transactional or irreversible (payments, bookings, deletions, external communications), the model **proposes**, deterministic application code **disposes**. Never let raw model output directly execute a consequential action — validate/confirm through explicit, testable logic first, and log the model's proposed action separately from the actual executed action for auditability.

### Resilience
Provider rate limits, timeouts, and outages will happen. Design graceful degradation: fallback to a secondary provider/model, serve a cached/stale response with a clear caveat, or an honest "try again shortly" state — never a raw unhandled error. Implement retries with backoff for transient failures, but bound them (Module 5's iteration caps apply here too).

### Cost modeling
Track cost **per request type**, not just aggregate spend — a single expensive pattern (e.g., an agent loop averaging 8 tool calls per request) can dominate your bill while looking unremarkable in an aggregate dashboard. Model unit economics as cost-per-successful-task-completion, not cost-per-API-call — that's the number that maps to business viability.

### Reference production RAG architecture (six layers, current 2025-2026 default)
1. **Ingestion**: document parsing, semantic chunking (Module 4), metadata extraction, scheduled re-indexing for freshness, connectors to wherever your source documents live.
2. **Embedding**: embedding model choice (Module 4) → vector store, with access-control-aware indexing if the system is multi-tenant/permissioned.
3. **Retrieval**: hybrid search (BM25 + dense, fused via Reciprocal Rank Fusion) as the default, plus metadata filtering.
4. **Reranking**: cross-encoder rerank on the top-N candidates — the single highest-ROI addition, per Module 4.
5. **Orchestration**: query rewriting/decomposition, prompt construction, generation — increasingly "agentic" (the model can request more evidence, rewrite its own query, or stop early) rather than a fixed retrieve-once-then-generate pipeline.
6. **Generation + eval**: the LLM call, followed by continuous evaluation (groundedness/faithfulness/context-adherence) and observability (Module 8).

### Scaling and governance concerns
- **Scaling**: HNSW-based ANN indexing (Module 13) for retrieval at scale; separate retriever/generator/orchestration tiers so each can scale and be debugged independently; consider disaggregated serving (splitting prefill and decode workloads onto separate GPU pools) at very high inference volume.
- **Governance**: access-control-aware retrieval, provenance/citations in generated answers for trust, PII detection/guardrails (Module 11), and documentation of model-selection rationale where regulatory frameworks require it.

### Common production/system-design interview patterns
Classify the workload first — pure inference vs. RAG vs. agentic have sharply different requirements. Expect to reason about: chunking strategy and why; hybrid vs. dense-only retrieval; how to evaluate a RAG system end-to-end (and how to calibrate an LLM judge); handling hallucination (grounding + reranking + citations, not just "better prompting"); latency budgets and where to cache; model routing for cost; multi-tenancy/data isolation; and how MCP/A2A fit into a multi-agent design.

**Build**: instrument one existing pipeline with full per-request tracing (prompt, context, tokens, cost, latency, tool calls) and build a dashboard that lets you answer "why did cost spike yesterday" in under 5 minutes without reading raw logs.

---

## Module 11 — Safety, Security & Guardrails, Deep

### Prompt injection — the #1 practical security issue
Any untrusted content the model processes — user input, retrieved documents, scraped web pages, tool outputs, even filenames — can contain text crafted to look like instructions and hijack the model's behavior. This is structurally different from classic injection attacks (SQL/XSS) because there's no clean syntactic boundary between "code" and "data" in a text-in-text-out system — it must be enforced through disciplined context construction, not just a filter.

**Mitigations (layered, none sufficient alone):**
- Clear structural delimiters between instructions and untrusted content (Module 3) — makes injected instructions less likely to be treated as authoritative, though not immune.
- Instruction-hierarchy-aware prompting: explicitly tell the model that content within data delimiters is data to process, never instructions to follow.
- Least-privilege tool access: an agent processing untrusted web content shouldn't simultaneously hold unrestricted access to send emails or move money.
- Output-side monitoring: flag responses suggesting the model followed injected instructions (sudden unrelated behavior, requests to exfiltrate data).

### Output validation
Structured output/tool-calling enforcement prevents downstream parsing failures and closes off a class of injection/escape attempts that rely on breaking expected output format. Validate business-logic constraints too, not just syntactic schema — e.g., a generated discount percentage should be range-checked before being applied, regardless of whether it "parses."

### PII and content filtering
Apply filters on both input and output, and critically **before logging** — trace/observability logs (Module 10) are an easy place to accidentally persist PII you never meant to store long-term. In multi-tenant systems, guard explicitly against cross-tenant leakage in retrieved context and in cached responses — a semantic cache keyed only on query similarity can leak one tenant's cached answer to another.

### Human-in-the-loop for high-stakes actions
Anything irreversible or costly (refunds, deletions, external communications, financial transactions) should have an explicit confirmation step rather than full agent autonomy — until significant, monitored production history establishes trust in that specific action path. Autonomy should be earned incrementally per action type, not granted uniformly.

### Red-teaming
Adversarially test your own system before users (or attackers) do — injection payloads, jailbreak attempts, boundary-pushing requests, edge-case inputs designed to break output schemas. This should be a standing part of your eval set (Module 8), re-run on every change — not a one-time audit that goes stale.

**Build**: a suite of adversarial test cases integrated into your regression eval pipeline, tracked over time as a first-class metric alongside quality metrics.

---

## Module 12 — Multi-Agent Systems, Deep

### When to actually go multi-agent
Start single-agent. Split into multiple agents only when you hit a concrete, measured bottleneck — context overload, a genuine need for parallel specialized reasoning, or a task that decomposes cleanly into independent subtasks. Coordination overhead and cost compound quickly, and multi-agent systems are meaningfully harder to debug than a single agent — don't adopt the pattern by default or because it sounds more sophisticated.

### Patterns
- **Orchestrator-worker**: a central planning agent decomposes a task and dispatches to narrow, single-purpose worker agents, then synthesizes. The most common and most debuggable pattern.
- **Pipeline**: sequential handoffs where each stage owns one narrow transformation — simple to reason about, but a failure in an early stage propagates through everything after it.
- **Debate/critique**: one agent generates, a second critiques, the first revises — useful for quality-sensitive tasks, at the cost of roughly doubling (or more) compute per task.

### Failure modes unique to multi-agent systems
- **Error compounding across handoffs**: a subtle error in an early agent's output can be treated as ground truth by a later agent, amplifying rather than correcting.
- **No shared ground truth**: agents operating on different views of the same task can talk past each other.
- **Emergent deadlock/loops**: two agents each implicitly waiting on the other, or repeatedly "handing back" a task neither is equipped to finish — needs the same hard iteration/cost bounds as single-agent ReAct loops (Module 5), applied at the system level.

### Design priority
Shared state/memory design (a common blackboard/shared plan object all agents read/write) usually matters more for reliability than how cleverly any individual agent's prompt is written — context fragmentation across agents is the dominant failure source, not any single agent's reasoning quality.

**Build**: convert an existing single-agent pipeline into an orchestrator + 2 worker pattern for a task with genuinely separable subtasks, and *measure* — don't assume — whether it improved quality, cost, or latency versus the single-agent baseline.

---

## Module 13 — Vector Databases & Data Infrastructure, Deep

### Index algorithms (know the tradeoffs, rarely implement from scratch)
- **HNSW (Hierarchical Navigable Small World)**: graph-based approximate nearest-neighbor search; the most common default in modern vector databases. Fast query time, good recall, higher memory usage.
- **IVF (Inverted File Index)**: clusters vectors and searches only the most relevant clusters at query time; more memory-efficient at very large scale, with some accuracy tradeoff depending on cluster-count tuning.
- You'll rarely hand-implement these, but understanding the speed/memory/accuracy tradeoff matters when tuning index parameters as your dataset scales.

### Choosing a vector store — full comparison
- **pgvector** (Postgres extension): the strongest default for most RAG under roughly 10M vectors — embeddings, documents, and metadata in one DB with SQL joins/filters/transactional consistency. With HNSW indexing it's competitive with dedicated engines at the million-vector scale, and it avoids running a separate system that has to stay in sync with your application DB. Given a Postgres/Supabase-based stack, this is the sensible default until you have specific, measured evidence (query latency, real scale) that justifies a dedicated system.
- **Pinecone**: fully managed, closed-source, zero-ops, scales to billions of vectors; increasingly ships built-in embedding/reranking and hybrid full-text search. Best when you want no infrastructure at all; trade-off is cost and running a separate system from your app DB.
- **Qdrant**: open-source, written in Rust, best-in-class filtered-search performance, native sparse and multi-vector (ColBERT-style) support, generous free tier, flexible multi-tenancy/sharding. Best for budget-conscious self-hosting and fastest filtered search.
- **Weaviate**: open-source, built-in hybrid search (vector + BM25 + filters) in one query, modular vectorization plugins, GraphQL API. Good developer experience; heavier to self-host (JVM-based runtime); steeper schema model.
- **Milvus / Zilliz Cloud**: built for billion-vector scale, most mature sharding/partitioning story. Requires real engineering investment to operate well — reach for it only once you're genuinely at that scale.
- **Chroma**: best for local dev/prototyping/MVPs — extremely fast to get running, now has an object-storage backend for lightweight production use.
- Others worth knowing exist for edge/local (LanceDB), billion-scale hybrid with learned ranking (Vespa), and vector-search-bolted-onto-existing-infra (OpenSearch k-NN, Redis, MongoDB Atlas Vector Search) — useful when you're already standardized on one of those systems for other reasons.

**Decision framework**: start with pgvector if already on Postgres and under ~10M vectors; migrate to Qdrant/Weaviate for self-hosted dedicated at scale, Pinecone for zero-ops managed, or Milvus for billion-scale. Common migration trigger in practice: somewhere around 50-100M vectors, or managed-hosting cost crossing a few hundred dollars a month with room to grow further — at that point the operational cost of a dedicated system starts paying for itself.

### Metadata and schema design
Plan filtering fields (tenant/org ID, date, source, permission level) into your schema from the start — retrofitting access control or multi-tenancy onto a vector index after the fact, once real data and real queries depend on it, is a genuinely painful migration. Decide early whether metadata filters apply pre-search (recommended, Module 4) or post-search.

### Traditional (relational) databases in AI architectures
Postgres and relational DBs generally handle everything that isn't similarity search: application state, conversation/session history, user metadata, agent checkpoints (a persisted plan/state object, Module 5), evaluation results, audit logs, and structured metadata that RAG filters on. The current trend is *consolidation* — pgvector lets one Postgres instance serve both vector and relational needs, avoiding a separate sync layer between your app DB and a standalone vector store.

**Build**: benchmark your actual data volume and query patterns against both pgvector and one dedicated vector DB before committing to a migration — most teams over-provision infrastructure relative to their actual scale.

---

## Module 14 — Knowledge Bases & Knowledge Graphs

### Why GraphRAG exists
Plain vector RAG misses relationships that span documents and struggles with global/summarization questions ("what are the main themes across this corpus?"). Knowledge graphs capture entities and their relationships explicitly, enabling multi-hop traversal and structured reasoning that similarity search alone can't do. The honest finding across benchmarks: GraphRAG consistently beats vanilla RAG on complex reasoning and contextual summarization, while the gap narrows or disappears for simple fact lookup — so don't add graph complexity to a system whose questions are actually simple lookups.

### The GraphRAG pattern (Microsoft's reference approach, now widely copied)
Two stages:
1. **Indexing**: an LLM extracts entities and relationships from document chunks to build a knowledge graph, then a community-detection algorithm (e.g., Leiden) clusters entities, and the LLM generates summaries of each cluster at multiple levels of abstraction.
2. **Query**: a **local retriever** combines vector similarity + graph traversal for entity-specific questions ("what does X depend on?"); a **global retriever** iterates over the community summaries for corpus-level questions ("what are the main themes?").

### LlamaIndex Property Graph Index (a different implementation worth knowing)
Nodes have labels (Person, Organization, etc.) and properties, extracted via schema-constrained extractors per chunk; queries can be answered via a combination of vector similarity on graph *nodes* (not document chunks — a meaningful design difference from the Microsoft approach) and text-to-Cypher query generation at query time.

### Graph databases
**Neo4j** is the most widely adopted — supports the Cypher query language and native vector indexes, enabling hybrid retrieval (vector similarity + graph traversal) in a single store rather than two separate systems. Its ecosystem includes text-to-Cypher tooling (translating a natural-language question into a graph query automatically) and a managed cloud option.

### Ontology design basics
Define entity types (labels), relationship types, and properties up front for schema-guided extraction — a predefined schema improves extraction consistency versus letting the LLM invent categories freely. Balance expressivity against extraction reliability: an over-specified ontology increases LLM extraction errors, since the model has to correctly classify into more and finer-grained categories.

### Combining vector + graph — the dominant real-world pattern
Vector search finds entry-point nodes (the most relevant starting entities), then graph traversal expands context along relationships from there; prune aggressively to control "neighborhood explosion" in dense graphs (a naive multi-hop expansion can pull in thousands of loosely-related nodes). Typical pipeline: document parsing → structured entity/relationship extraction → load into a graph database → query via a retriever that blends vector similarity and graph traversal.

**Open challenges worth knowing**: neighborhood explosion in dense graphs, correctly identifying which node actually answers a multi-hop question, and scaling to billion-node graphs are all still active problems — this is not a "solved, just use it" technology, it's a genuine added-complexity tradeoff you take on deliberately for the specific subset of questions that need it.

**Build**: take a small, genuinely relational subset of your own domain data, extract entities/relationships with an LLM against a small predefined schema, load into Neo4j, and compare answer quality on 10-15 genuinely multi-hop questions against your existing vector-only RAG baseline — this is the only way to know if the added complexity is actually worth it for your data.

---

## Module 15 — Datasets: Types, Formats, Curation & Benchmarks

### Types across the AI lifecycle
- **Pretraining datasets**: massive web-scale text/code corpora — you'll rarely touch these directly unless training a foundation model from scratch.
- **Instruction-tuning/SFT datasets**: (instruction, ideal response) pairs — this is what you'll actually build if fine-tuning.
- **Preference/RLHF-DPO datasets**: (prompt, chosen response, rejected response) triplets, often synthetically generated with an LLM judge comparing candidate outputs.
- **Evaluation/benchmark datasets**: standardized test sets for measuring capability (see below) or your own hand-labeled domain eval sets (Module 8) — the ones you'll build and maintain most often day-to-day.
- **RAG corpora**: your own private documents, chunked and embedded (Module 4) — not a "dataset" in the training sense, but it's the data asset you'll spend the most ongoing engineering time curating and keeping fresh.

### Formats
- **JSONL** (one JSON object per line): the standard for SFT/chat/preference data — carries prompt, response, labels, and metadata together in one line per example, easy to stream and append.
- **Parquet** (columnar, compressed): used for large pretraining-scale mixtures where you need efficient filtering/stratification by column (source, quality score, content type) across millions of rows.

### Data curation and synthetic data generation
Quality-over-quantity is now well-established practice, not just a slogan (see LIMA in Module 0 — 1,000 curated examples beating far larger, noisier datasets on many evaluations). **Synthetic data generation** is now standard practice for SFT and preference datasets: seed a small set of human-written examples, use a strong "teacher" LLM to expand it into many more examples following the same pattern, generate responses, and filter aggressively for quality before using it. Always check the licensing terms of whichever model you use as a teacher — some providers restrict using their outputs to train a directly competing model, while many open-weight model licenses explicitly permit it.

### Data versioning
Treat your training/eval datasets like code: version them so every training or eval run is reconstructible from a specific commit/snapshot. Common pattern: immutable cold storage for raw data + a manifest/checksum for what went into each version + a data-versioning tool (Git-centric tools like DVC, or data-lake-native tools for larger scale) + an experiment tracker that logs which dataset version and hash produced which model/eval result.

### Popular benchmarks and their current relevance
The 2022-2023 canon — MMLU, HumanEval, GSM8K, HellaSwag — is now **largely saturated (frontier models cluster near the top) and meaningfully contaminated** (portions of these test sets have been shown to appear in pretraining corpora, and coding-benchmark problems can overlap with public solutions the model may have seen during training). The benchmarks that have replaced them as the current signal to watch include harder, more recent, and more adversarially-constructed suites — reasoning-heavy graduate-level question sets, verified real-world software-engineering task suites, competition-math sets refreshed yearly to avoid contamination, and long-context "needle in a haystack"-style stress tests. **Practical rule**: treat any single public benchmark score skeptically (check for saturation, contamination, and harness/scaffolding dependence) and always build your own 100-200 example domain eval set (Module 8) — it's the only score that reliably predicts your actual production performance.

---

## Module 16 — AI Frameworks & Tooling Landscape, Deep

No framework wins on every dimension; resilient production stacks typically **combine** several rather than picking one and using it for everything.

- **Raw API calls**: the right default when building anything with non-trivial custom logic and you want full visibility into exactly what's sent to the model. Frameworks add an abstraction tax that often costs more in debugging time than it saves in initial development time for bespoke systems.
- **LangChain**: the largest ecosystem — huge library of pre-built integrations across vector stores and LLM providers. "Swiss army knife," useful for rapid prototyping of standard patterns. Known criticism: abstraction layers can obscure the actual prompt/context being sent, which becomes a real liability once debugging a subtle production quality issue.
- **LangGraph**: a graph-based state-machine extension of LangChain purpose-built for stateful, cyclic, branching agent workflows with checkpointing and human-in-the-loop support — the safer default of the two for complex, auditable multi-step agent logic.
- **LlamaIndex**: best-in-class specifically for RAG/retrieval — the richest set of data connectors and indexing strategies (vector, tree, keyword, hybrid, and property-graph/GraphRAG support). If your system is fundamentally a retrieval system, start here.
- **DSPy**: a genuinely different paradigm — "programming, not prompting." You define an evaluation metric and labeled examples, and it automatically optimizes prompts (and optionally weights) against that metric rather than you hand-crafting prompt text. The forcing function of "define your metric first" is valuable discipline on its own, independent of whether you adopt the framework end-to-end; steeper, less familiar learning curve than the others.
- **CrewAI**: role/task-based "crews" — the fastest path to a working multi-agent prototype, very readable code. Watch token footprint — chatty multi-agent conversation styles can burn meaningfully more tokens than a single well-structured agent for the same simple task.
- **AutoGen/AG2 and Semantic Kernel (Microsoft)**: conversational multi-agent orchestration (AutoGen) and enterprise plugin orchestration (Semantic Kernel) respectively — both lineages have been converging into a unified Microsoft agent framework, so for new Microsoft-stack projects check the current unified offering rather than starting fresh on either standalone library.
- **Haystack (deepset)**: composable DAG-style pipelines, battle-tested specifically for RAG, has evolved into broader agent orchestration — a solid choice when you want production reliability over the newest features.
- **Pydantic AI**: "FastAPI for agents" — typed agents, dependency injection, validated structured output with automatic retry on validation failure. The strongest Python story for type-safe, structured-output-heavy agents; increasingly chosen over LangGraph specifically when type safety is the priority. Ecosystem still maturing relative to LangChain's.
- **Vercel AI SDK**: the default TypeScript toolkit for AI features inside web apps (React/Next/Svelte/Vue) — streaming UI primitives, tool calling, multi-step agent loops built for a frontend-first development experience.
- **Vendor-native SDKs** (OpenAI Agents SDK, Claude Agent SDK, and similar): increasingly capable out of the box (sandboxing, sub-agents, native tool/MCP support) and becoming a serious alternative to third-party frameworks for teams standardized on one model provider.

**Common real-world stack**: LlamaIndex for the retrieval tier → LangGraph or a vendor SDK for orchestration → CrewAI/AutoGen-style modules where their specific strength fits a sub-problem → DSPy to optimize the most prompt-sensitive individual steps. Framework choice is largely reversible; the durable investment is your context/data layer (Modules 3, 4, 13, 14), not which orchestration library you picked.

**General selection principle**: prefer whatever lets you see the exact, literal prompt and context sent to the model on every call. Any tool that hides this from you — however elegant its abstraction — is a debugging tax you will pay later, usually during an incident.

---

## Module 17 — Minimum Math & Stats You Actually Need

- **Probability distributions**: understand sampling (temperature, top-p) as reshaping and drawing from a probability distribution over the vocabulary — not a mysterious "creativity dial."
- **Vector similarity**: cosine similarity (angle between vectors, ignores magnitude) is the standard for embedding comparison; understand why normalization and embedding dimensionality choices affect retrieval quality and index performance.
- **Evaluation statistics**: precision, recall, F1 as the basic vocabulary for any classification-shaped eval (including retrieval); understand roughly when a measured improvement is signal vs. noise given your sample size — small eval sets produce unreliable deltas, and this should make you skeptical of "it got better" claims backed by a handful of examples.
- **Preference-optimization intuition**: enough to know that DPO/RLHF optimize for *relative preference* between outputs (which response do humans prefer), while supervised fine-tuning optimizes for *matching a target output* directly — these are different objectives that produce different kinds of behavior change, and knowing which one you need is more important than the underlying derivation.

---

## Module 18 — Capstone Projects (Production-Readiness Proof)

Build 2-3 of these to genuine production standard — evals, tracing, cost tracking, error handling, and guardrails included, not demo-only:

1. **Production RAG system** over a real, messy document corpus (not a clean PDF) — hybrid search, reranking, contextual chunking, a retrieval-only eval harness, and cost/latency tracking.
2. **Multi-step agent** performing a real task with external tool calls (research + synthesis + action), with hard iteration/cost bounds, structured tool-error recovery, and a persisted plan/state object — including at least one custom MCP server as a real tool integration.
3. **Fine-tuned small model** matching a frontier model's performance on one narrow, well-defined task, with a documented cost/quality comparison against the frontier baseline.
4. **GraphRAG comparison**: build the same question-answering system twice — once as hybrid vector RAG, once with a knowledge graph added — over genuinely relational data, and measure whether the graph actually improves answers on a set of multi-hop questions.
5. **End-to-end eval pipeline** for one of the above: labeled eval set, layered metrics (retrieval/generation/tool-call/end-to-end), regression tracking across iterations, and an adversarial/red-team test suite as a standing part of the harness.

The goal isn't the demo — it's being able to walk into a system-design discussion or a live production incident and reason clearly, from first principles, about why each architectural choice was made and exactly what would break it.

---

## Appendix — Recheck Periodically (things that move fast)

Everything above about *mechanisms* (why transformers replaced RNNs, why PagedAttention works, why hybrid search beats pure vector search) is durable knowledge. The following categories change often enough that you should re-verify them against current sources rather than trusting this document indefinitely:

- **Exact model version numbers, pricing, and context-window sizes** for any provider — these change every few months; always check the live model card/pricing page before making a cost or capability decision.
- **"Best" model/framework/vector-DB claims** — leaderboards (MTEB, public benchmark boards) reorder constantly; re-check the live leaderboard for your specific language/domain rather than trusting a snapshot.
- **Tool maturity status** — e.g., a tool described here as "actively maintained" or "in maintenance mode" can change; check the project's current repo status before betting a new project on it.
- **Protocol adoption status** (MCP/A2A) — adoption numbers, governance details, and spec versions are evolving quickly; check the protocol's official site for the current spec version before building against it.
- **Public benchmark scores generally** — treat any specific percentage/score cited anywhere (including in this document) as a snapshot, not a permanent fact; benchmarks saturate, get contaminated, and get replaced by harder ones.

## How to keep learning after this

- Read model providers' release notes and system cards for every frontier model release — behavior changes (not just benchmark score deltas) affect any production system you maintain on top of that model.
- Follow production post-mortems and incident writeups from teams running LLMs at scale — the failure modes repeat across companies and are far more instructive than tutorials, which almost never cover failure.
- Re-run your own eval harness against new model versions before upgrading anything in production — "better on public benchmarks" does not guarantee "better on your specific task and data," and the only way to know is to measure it yourself.
