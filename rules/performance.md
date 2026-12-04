---
description: Performance patterns — enforced on all .ts, .tsx, and .sql files
paths:
  - "**/app/api/**"
  - "**/services/**"
  - "**/lib/**"
  - "**/utils/**"
  - "**/*.sql"
---

# Performance Rules

## Measure before optimising — always

- Never add caching, indexes, or optimisations speculatively. Confirm the bottleneck first.
- Database: use `EXPLAIN ANALYZE` before writing an optimised query. The plan must justify the change.
- Frontend: use Chrome DevTools Performance tab or Lighthouse before adding memoisation.
- API: check `pg_stat_statements` for slow queries before adding an index.
- Document what you measured and what the improvement was — if you can't measure it, don't change it.

## Database — highest leverage, first priority

- N+1 queries are a hard block. Use joins or batch loads (ORM relations, Supabase join selects), not sequential queries in a loop.
- Always add indexes on: foreign key columns, columns used in WHERE on large tables, columns used in ORDER BY.
- Partial indexes for common filtered queries: `CREATE INDEX ON orders(user_id) WHERE status = 'pending'`.
- Never SELECT \* in production queries — select only needed columns.
- Paginate all list queries — never return unbounded result sets. Default 20, max 100.
- For writes touching 1000+ rows, batch in chunks to avoid table locks and timeouts.

## Parallel execution — use it for independent operations

- Parallelise independent async calls with `Promise.all` — never await them sequentially.

  ```ts
  // Bad: 3 sequential round trips
  const user = await getUser(id);
  const orders = await getOrders(id);
  const prefs = await getPreferences(id);

  // Good: 1 round trip
  const [user, orders, prefs] = await Promise.all([
    getUser(id),
    getOrders(id),
    getPreferences(id),
  ]);
  ```

- Only await sequentially when the second call depends on the result of the first.
- For fan-out with many items, limit concurrency to avoid overwhelming downstream services (max 10 concurrent).

## Caching — cache at the right layer

- Cache expensive computations by input hash, not by time alone.
- Use Next.js `fetch` cache options for external API calls in Server Components — set explicit revalidation windows.
- For DB queries that are identical across many requests, cache the result in memory with a short TTL (30–60s).
- Never cache data that is user-scoped or permission-sensitive — cache is shared.
- Always define a cache invalidation strategy before implementing the cache.

## AI / LLM calls — cost and latency are both performance issues

- Cache LLM responses by prompt hash for identical inputs — identical prompts must not re-call the API.
- Use streaming (`stream: true`) for any response the user waits for — perceived latency drops significantly.
- Choose the smallest model that meets quality requirements. Don't default to Opus for routine tasks.
- Always set `max_tokens` — open-ended generation is an unbounded cost and latency risk.
- Log token usage per call so costs are observable: `ctx.logger.info('LLM call', { model, promptTokens, completionTokens })`.

## React — memoisation has a cost too

- Only add `React.memo`, `useMemo`, or `useCallback` when you have a measured render performance problem.
- Premature memoisation adds complexity without benefit and can cause stale closure bugs.
- For lists of 50+ items, use virtualisation (react-window or similar) — DOM size is the real bottleneck.
- Avoid storing derived data in state — derive it inline or with `useMemo` only if the derivation is expensive.

## Bundle size

- Never import an entire library when you need one function: `import { format } from 'date-fns'` not `import * as dateFns`.
- Check `next build` bundle analysis after adding any new dependency over 50KB.
- Lazy-load heavy components that are not needed on initial render: `const Chart = dynamic(() => import('./Chart'))`.
- Keep the initial page bundle under 200KB (gzipped). Anything over 300KB needs justification.
