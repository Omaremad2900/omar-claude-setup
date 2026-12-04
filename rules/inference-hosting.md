---
description: On-demand rule - loads only for matching files. See CLAUDE.md rule index.
paths:
  - "**/serving/**"
  - "**/vllm/**"
  - "**/inference/**"
  - "**/Dockerfile*"
---

# Model Hosting, Serving & Quantization

Read when self-hosting open-weight models or choosing a hosting tier. Verified 2026-09-04 — versions and hardware guidance move fast.

## Hosting tiers

1. **API-based** (Anthropic, OpenAI, Google direct) — zero ops, latest models, pay per token. Most expensive at scale; you inherit the vendor's roadmap and data policy.
2. **Cloud-managed** (Claude Platform on AWS, Bedrock, Azure/Microsoft Foundry, Vertex AI) — adds IAM, VPC endpoints, audit logging, provisioned throughput, managed guardrails. Budget **1.5–2× your naive calculated API cost** early on for retries and experimentation.
3. **Self-hosted open weights** — highest ops burden, lowest marginal cost at sustained scale, full data control.
4. **Serverless GPU** (Together, Fireworks, Modal, RunPod, Baseten, Replicate) — the won middle ground. Usually the right default past prototype scale but without dedicated infra headcount.

**CPU inference** is viable only for edge/single-user/small-model cases — throughput is a fraction of GPU serving.

## Serving engines

| Engine           | Status                         | Best at                                                                             | Failure mode                                                                   |
| ---------------- | ------------------------------ | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| **vLLM**         | Very active, ~2 releases/month | **The default.** Widest hardware + model + quant coverage; largest ecosystem        | Still 0.x — breaking changes between minors. **Pin the version in your image** |
| **SGLang**       | Very active                    | Prefix-heavy, structured, and agentic workloads; frontier-MoE decode on newest GPUs | Narrower model/hardware long tail; more opt-in flags to hit advertised numbers |
| **TensorRT-LLM** | Active, NVIDIA-only, post-1.0  | Peak per-GPU NVIDIA performance                                                     | Stable cadence is slow — in practice you run release candidates                |
| **llama.cpp**    | Extremely active               | CPU, Apple Silicon, consumer GPU; GGUF; `llama-server` is genuinely capable now     | See the versioning note below                                                  |
| **Ollama**       | Very active                    | Frictionless local dev and model pulls                                              | Not built for multi-user serving                                               |
| **LMDeploy**     | Active                         | TurboMind kernels; InternLM/InternVL; Ascend NPU                                    | Thinnest ecosystem                                                             |
| **HF TGI**       | **DEAD**                       | Nothing                                                                             | See below                                                                      |

### Things that changed since 2025 — the important ones

- **HuggingFace TGI is dead.** Maintenance mode declared December 2025, last release 2025-12-19, repo archived read-only, essentially no commits since March 2026. HF's own README recommends **vLLM, SGLang, llama.cpp, or MLX** instead. **If any Dockerfile or internal doc still names TGI, that is a migration ticket.**
- **vLLM V0 is fully gone.** There is no `VLLM_USE_V1` decision to make; V1 is the only engine.
- **`trtllm-build` no longer exists.** The TensorRT engine backend was _removed_ in TRT-LLM 1.2 — PyTorch is the sole backend, `backend="tensorrt"` raises, and the `tensorrt` pip dependency is gone. The entire per-model/per-GPU/per-batch-shape engine-build workflow that defined TRT-LLM's pain is deleted. Use `trtllm-serve` + the LLM API.
- **Triton is no longer NVIDIA's LLM front door — Dynamo is.** TRT-LLM has retreated to being the engine; Dynamo is the datacenter layer.
- **llama.cpp now uses semantic versioning.** Stable tags exist alongside the nightly `bNNNN` dev channel. Subtlety: stable releases are **git tags only** — no GitHub Release object — so the "latest release" you see on GitHub may be a nightly. Distributors must pass `-DLLAMA_BUILD_IS_DEV=OFF`.
- **Ollama is no longer just a llama.cpp wrapper.** It pins llama.cpp _and_ MLX and ships its own Go engine; recent engine work is almost entirely MLX. On Apple Silicon it is effectively an MLX engine.
- **Serving engines now speak the Anthropic Messages API.** vLLM, SGLang, and `llama-server` all expose Anthropic-compatible endpoints (vLLM adds Cohere; SGLang adds Ollama-compatible). Engines are being tuned for coding agents specifically.
- **vLLM default `max_num_batched_tokens` rose from 8192 to 16384**, prefix caching is now default-on for Mamba models, and `bitsandbytes` moved out-of-tree to a plugin. **Re-benchmark your tuning after upgrading.**

## Inference optimization — know what these do

Mostly bundled into vLLM/SGLang/TRT-LLM; you tune them rather than implement them.

- **KV caching** — stores per-token attention key/value tensors to avoid recomputation. Memory grows linearly with batch × sequence length and can rival the model weights at long context.
- **PagedAttention** — treats the KV cache like OS virtual memory (fixed-size non-contiguous blocks, per-sequence block table), cutting waste dramatically and enabling far higher concurrency. Also enables **automatic prefix caching** across requests sharing a prompt prefix.
- **Continuous batching** (iteration-level scheduling) — inserts newly arrived requests into in-progress batches every token step instead of waiting for a batch to drain. One of the largest throughput levers in modern serving.
- **RadixAttention** (SGLang) — prefix-cache reuse via a radix tree; wins on shared-prefix, multi-turn, and agentic workloads.
- **Speculative decoding** — a small draft model proposes tokens, the target verifies in parallel. Mathematically lossless. Gains are meaningful at low-to-moderate concurrency and shrink at high batch sizes where the target is already compute-bound. Variants: Medusa, EAGLE, and n-gram/prompt-lookup (no draft model — great for code and repetitive text).
- **FlashAttention** — IO-aware _exact_ attention that never materializes the full quadratic score matrix in slow GPU memory.
- **Prefill vs decode** — prefill is compute-bound, decode is memory-bandwidth-bound with low per-step utilization. **Chunked prefill** interleaves long prompt processing with ongoing decode steps to keep the GPU busy. Consider **disaggregated serving** (separate prefill and decode GPU pools) only at very high volume.

## Quantization — the guidance is now hardware-conditional

The 2025 rule "AWQ or GPTQ for 4-bit" is obsolete. Pick by architecture:

| Hardware                     | Recommended                           | Alternative |
| ---------------------------- | ------------------------------------- | ----------- |
| **Blackwell** (SM100)        | **NVFP4** or **MXFP4**                | MXFP8, FP8  |
| **Hopper** (H100/H200)       | **W8A8-FP8**                          | W4AFP8      |
| **Ampere** (A100/30-series)  | **W4A16**                             | W8A8-INT8   |
| **Turing**                   | W8A8-INT8                             | W4A16       |
| **Apple Silicon**            | **GGUF** (llama.cpp/Metal) or **MLX** | —           |
| **Consumer Ada (40-series)** | FP8 W8A8                              | —           |

- **NVFP4** — two-level scaling, finer block granularity, better per-block accuracy than MXFP4, but **requires calibration data**.
- **MXFP4** — OCP Microscaling, no calibration needed with RTN; pick it for **cross-platform portability** (works on Blackwell _and_ AMD MI355X).
- **FP8 is the safe choice for reasoning-heavy work.** Neither FP4 format is a safe drop-in for FP8 on multi-step math, long chain-of-thought, or code generation — quantization noise compounds along the reasoning chain.
- **Consumer Blackwell (50-series, SM120) is not SM100.** Verify FP4 kernel coverage before planning on it.

### Format and tooling changes

- **`AutoGPTQ` and `AutoAWQ` are both archived.** The canonical packages are gone.
- **GPTQ and AWQ survive as _algorithms_, not formats** — applied inside `llm-compressor` to produce modern **compressed-tensors** checkpoints. "GPTQ" in 2026 means the algorithm producing an NVFP4/FP8/W4A16 checkpoint, not the 2023 on-disk format. **Stop producing new `gptq`/`awq`-format checkpoints**; vLLM keeps the loaders for the back catalogue, which is compatibility, not direction.
- **`llm-compressor` + `compressed-tensors` is the vLLM-native path.** Mixed-precision models are first-class (different compressors per layer group) — frontier MoE recipes commonly pair NVFP4 routed experts with FP8 elsewhere.
- **2:4 sparsity is dead** — removed from llm-compressor for lack of hardware support and user interest. Delete any 2025 note recommending sparse + quant.
- **Prefer offline quantization over online.** Use published pre-quantized checkpoints (NVIDIA ModelOpt, NeuralMagic collections) where they exist.
- **GGUF is a local-inference format only** — llama.cpp/Ollama/Apple Silicon. It is not a server-side format. Don't cross the streams.

### KV-cache quantization

Real and shipped, with one dominant footgun: **if dequantization is not fused with the attention kernel, you get significant throughput degradation that negates the memory saving.** Always verify your attention backend supports quantized KV cache before enabling it.

Note also: vLLM **removed runtime KV scale calculation** (`calculate_kv_scales`). If you relied on it, you must now ship a calibrated checkpoint — a hard break.

## Multi-node / Kubernetes — no single standard, but a clear convergence

The **routing API has consolidated; the control plane has not.**

- **`InferencePool` (Gateway API Inference Extension) is the standard** — it now hosts the API and the conformance tests only.
- **llm-d is the reference implementation** — the endpoint picker, `InferenceObjective`, and body-based router moved out of the GIE repo into llm-d repos and will be archived in GIE. Routing is KV-cache- and request-cost-aware, with declarative LoRA routing and blue-green base-model upgrades.
- Other live contenders: **NVIDIA Dynamo**, **KServe** (now CNCF, `LLMInferenceService` CRD), **Ray Serve LLM** (best when serving is one stage of a larger Ray pipeline).

**Write your rules against vLLM or SGLang as the engine and keep the orchestration layer swappable.** Anyone claiming a settled winner here is guessing — vLLM's own integration list names eleven orchestrators.

## Benchmark honesty

There is **no neutral, current head-to-head benchmark of vLLM vs SGLang.** Every published number is self-measured by the project that published it, on its own model and hardware choice. The same applies to vendor claims about quantization quality and storage reduction. **Re-measure on your own workload before making a decision**, and benchmark the same model at two quantization levels against your own eval harness ([llm-evals.md](llm-evals.md)) rather than trusting a published table.

Pick the **lightest quantization that still passes your eval harness** for your specific task — not the smallest file size.

See `references/ai-engineering-masterclass.md` Module 9.
