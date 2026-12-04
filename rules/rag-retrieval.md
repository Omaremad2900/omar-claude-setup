---
description: On-demand rule - loads only for matching files. See CLAUDE.md rule index.
paths:
  - "**/rag/**"
  - "**/*retriev*"
  - "**/*embed*"
  - "**/*vector*"
---

# RAG & Retrieval Standards

Verified 2026-09-04. Model names and leaderboard positions move fast — re-verify those. The architecture rules are durable.

## The default architecture — do not ship less than this

**Dense + BM25 (fused) → rerank → generate.** Dense-only retrieval is a defect in any corpus containing proper nouns, IDs, error codes, SKUs, code, or non-English morphology.

Six layers:

1. **Ingestion** — parse, chunk, extract metadata, schedule re-indexing for freshness.
2. **Embedding** — access-control-aware indexing if multi-tenant.
3. **Retrieval** — hybrid (dense + sparse), fused via Reciprocal Rank Fusion, with metadata filters applied **pre-search**.
4. **Reranking** — cross-encoder over the top-N. The single highest-ROI addition; the most commonly skipped.
5. **Orchestration** — query rewriting/decomposition; agentic retrieval where the question warrants it.
6. **Generation + eval** — the LLM call, then groundedness/faithfulness scoring and tracing.

## BM25 is not a legacy fallback

Measured on current retrieval benchmarks, plain BM25 outranks a large number of dense embedding models — including several that 2025 guidance recommended by name. It ranks at or near the top on long-document retrieval and competitively on morphologically rich languages. Treat lexical search as a first-class retrieval signal, not a compatibility shim.

Native BM25 now exists in Postgres (`pg_textsearch`, Block-Max WAND), Pinecone (document indexes with Lucene syntax), Chroma (BM25 + SPLADE), Milvus (SINDI), Qdrant and Weaviate. There is no longer a good reason to run a separate search engine just for keyword search.

## Chunking — the 2025 dogma is dead

"512 tokens with 50-token overlap" is cargo cult. Current practice:

- **Longer retrieval units, fewer chunks.** Small focused documents may need **no chunking at all**.
- **Structure-aware boundaries** — never split a table, code block, or list. Use markdown/HTML structure where available.
- **Contextualized chunk embeddings** — embed each chunk _with_ its document context rather than in isolation. This is now a productized API feature, not something you hand-roll by LLM-prepending a summary to every chunk.
- **Late chunking** — embed the whole document at token level, then pool per chunk.
- **Parent-document retrieval** — embed small for precision, return the surrounding section for generation.
- Fixed-size chunking is the thing you start with and the first thing you replace.

## Embedding models

**Do not default to `text-embedding-3-large`.** OpenAI has shipped no new embedding model since January 2024 and it now sits well down the retrieval rankings, behind several open sub-2B models. If you inherit an OpenAI-embedding codebase, treat re-embedding as a live option.

Current strong choices (verify before adopting):

- **API** — Voyage 4 family (`voyage-4-large`, `voyage-4`, `voyage-4-lite`; shared embedding space across the series, so you can mix without re-embedding), `voyage-context-4` for contextualized chunks, Gemini Embedding 2 (multimodal, auto-renormalizes truncated dims), Cohere `embed-v4.0` (128K context, native int8/binary).
- **Open weight** — the NVIDIA Nemotron embed family, Qwen3-Embedding (0.6B/4B/8B, MRL + instruction-aware), Jina v5 text/omni.
- **Legacy — stop recommending:** `bge-m3` and the whole BGE text line (untouched since mid-2024), E5, Nomic, Stella, `embeddinggemma-300m`. High download counts on these measure tutorial inertia, not quality.

**Leaderboard caveat:** the MTEB views you were told to check (`MTEB(eng, v2)`, `MTEB(Multilingual)`) no longer exist. Retrieval is now judged on **RTEB**, which mixes public and private splits specifically to expose overfitting — a large open↔private gap is a published contamination signal. BEIR is demonstrably contaminated. A single "MTEB score" is not a meaningful number. Use leaderboards to build a shortlist, never to make the decision; the only score that predicts your production performance is your own eval set.

## Matryoshka truncation and quantization are the default

Every current API model exposes dimension truncation as a first-class parameter, and int8/binary output types are standard. Measured cost is small — on domain benchmarks an INT8 1024-dim build loses well under a point against a 4096-dim fp32 build at ~16× less storage.

**Default: 1024 dims + int8.** Go higher only after measuring a recall problem. Two gotchas: truncation is only safe on MRL-trained models (slicing a non-MRL embedding is just data loss), and some models require you to re-normalize after manual truncation.

Storing fp32 vectors at scale is now the unusual choice that needs justification.

## Rerankers

Non-optional. Current: Cohere `rerank-v4.0-pro`/`-fast`, Voyage `rerank-3`, `jina-reranker-v3.5` (0.6B listwise, very long context), Qwen3-Reranker family, NVIDIA Llama-Nemotron rerank. **`bge-reranker-v2-m3` and `ms-marco-MiniLM` are 2024-era** — still heavily downloaded, no longer current.

**Late interaction (ColBERT-style) is no longer academic.** It wins outright on visual document retrieval and is competitive with BM25 on long-context retrieval at 128 dims and ~150M params. Go via Weaviate multi-vector, Qdrant multivectors, or `colpali-engine`/`pylate` — **not `byaldi`, which is abandoned.**

## Vector store selection

**Default: pgvector, if you are already on Postgres and under ~10–20M vectors.** Embeddings, documents, and metadata in one DB with SQL joins, transactional consistency, RLS, and one backup story beats a second system that must stay in sync.

pgvector specifics that matter:

- `hnsw.ef_search` defaults to **40** — the number one cause of "why did I get fewer rows after adding the index".
- **Iterative index scans** (`hnsw.iterative_scan`) are the fix for post-filter recall collapse. This is not pre-filtering; prefer real pre-filtering where the store supports it.
- `halfvec` (fp16, indexable to 4,000 dims), `bit` (Hamming/Jaccard), `sparsevec`, `binary_quantize()`, and `subvector()` — the last is what makes Matryoshka truncation work in-database.
- **Honest caveat:** core pgvector has had no feature release since late 2024 and spent 2026 shipping bugfixes, several for HNSW index corruption and vacuum pathologies. Stay current on patch versions. Do not expect DiskANN or RaBitQ in core.
- Postgres 18 async I/O materially helps vector index _scans_ (read-heavy random access); it does not help index builds.

Escalate only on measured evidence:

- **Filtered search at high QPS, aggressive quantization, self-hosted** → Qdrant (4-bit as primary storage — you can drop the originals).
- **Hybrid + multi-vector/late interaction + multi-tenant SaaS** → Weaviate (rotational quantization; MUVERA multi-vector compression).
- **Zero-ops managed, now genuinely one-index hybrid** → Pinecone. Note new indexes are **document indexes** with schemas by default; the old `create_index(dimension=...)` mental model is obsolete. Full-text search is public preview and sparse-index throughput caps are low — design around them.
- **100M–10B+, or indexing a data lake in place** → Milvus 3.x (lake-native: indexes Iceberg/Parquet/Lance without copying). 2.6.x is the conservative line.
- **Local prototype** → Chroma. Note the inversion: Chroma _Cloud_ is production-grade (Rust, object storage, BM25 + SPLADE, forking, CMEK); the self-hosted single-node `pip install` package is the toy.
- **Multimodal + training data + retrieval on the same files** → LanceDB. Breaking changes are frequent and explicit — pin hard.

Common migration trigger in practice: ~50–100M vectors, or managed hosting cost crossing a few hundred a month with growth ahead.

## Metadata and access control

Plan filter fields — tenant/org ID, date, source, permission level — into the schema **from the start**. Retrofitting multi-tenancy or access control onto a populated vector index is a genuinely painful migration. Apply filters pre-search, not post-search: post-filtering is both a correctness bug (under-returns) and a cost bug.

Retrieval results must be filtered by the requesting user's permissions **before** entering the prompt. A semantic cache keyed only on query similarity can leak one tenant's answer to another.

## Evaluating retrieval as its own stage

Score retrieval independently of generation: **recall@k, precision@k, MRR**, against a labelled set of (query, correct-chunk-id) pairs. 20–50 pairs is a reasonable start; 100–200 for a system you depend on.

If you cannot tell whether a bad answer came from bad retrieval or bad generation, you cannot debug RAG. Always log and score these separately. See [llm-evals.md](llm-evals.md).

## Still unsolved — do not claim otherwise

Reasoning-heavy retrieval remains poor: the best scores on multi-hop reasoning retrieval benchmarks are around 0.27. Any claim that embeddings "understand" a multi-hop query is unsupported. Decompose the query instead.

Whether long context displaces RAG is genuinely open. What the data shows: long-document retrieval quality is still won by BM25 and late-interaction models over dense long-context embedders, and the entire 2026 tooling investment went into retrieval. Treat "just use a big context window" as a claim needing measurement, not a default.

Also see [database.md](database.md) for index/schema fundamentals and `references/ai-engineering-masterclass.md` Modules 4, 13, 14.
