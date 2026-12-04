---
description: On-demand rule - loads only for matching files. See CLAUDE.md rule index.
paths:
  - "**/schema.prisma"
  - "**/prisma/**"
  - "**/supabase/migrations/**"
---

# Database Design & Migration Standards

> **Scope:** Prisma and Supabase repos. The schema and transaction advice is general; the RLS and Prisma sections apply only when the repo uses them. The repo's own rules win (`AGENTS.md`, `.agents/rules/`, `.claude/`): a repo on NestJS + TypeORM + PostgreSQL with roles from Postgres and Azure Application Insights, for example, follows its own patterns, not these.

## Schema Design

- Every table must have: `id` (UUID v4, primary key), `created_at` (timestamptz, default now()), `updated_at` (timestamptz, auto-updated via trigger).
- Use `UUID` for all primary keys — never auto-increment integers (leaks row count, bad for distributed systems).
- Foreign keys must always have an index. Unindexed FK columns cause full-table scans on joins.
- Soft deletes: add `deleted_at timestamptz NULL`. Filter with `WHERE deleted_at IS NULL`. Hard deletes only when data retention policy requires.
- Timestamps: always `timestamptz` (with timezone) — never `timestamp` (loses timezone context).
- Money/currency: always `integer` (cents) or `numeric(19,4)` — never `float` (precision loss).
- Boolean columns: default must be explicit (`DEFAULT false`) — never leave nullable booleans.
- Enum types: use `text` with a `CHECK` constraint or a reference table — not DB-native `ENUM` (hard to migrate).

## Indexes

- Add an index for every column used in `WHERE`, `JOIN ON`, `ORDER BY`, or `GROUP BY` on tables with >1000 rows.
- Composite indexes: column order matters — put the most selective column first.
- Partial indexes for filtered queries (saves space and speeds targeted scans):
  ```sql
  CREATE INDEX idx_orders_pending ON orders(user_id) WHERE status = 'pending';
  ```
- Don't over-index write-heavy tables — each index slows INSERT/UPDATE/DELETE.
- Review unused indexes monthly: `pg_stat_user_indexes` where `idx_scan = 0`.

## Migrations

- All migrations are idempotent: `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`.
- Never modify an applied migration — create a new one.
- Number migrations sequentially: `20260705_001_add_user_roles.sql`.
- Each migration file must: up-migrate only (separate rollback script if needed), include a comment explaining WHY.
- Backfill large tables in batches to avoid table locks:
  ```sql
  UPDATE users SET role = 'member' WHERE role IS NULL AND id IN (
    SELECT id FROM users WHERE role IS NULL LIMIT 1000
  );
  ```
- Test migrations on a staging snapshot before production. Never migrate prod first.
- After every migration, verify: row counts match, no orphaned FKs, indexes exist.

## Queries

- Never `SELECT *` — always name columns.
- Paginate all list queries. Default 20, max 100. Never return unbounded result sets.
- Use `EXPLAIN ANALYZE` before merging any query on a table with >10k rows.
- Avoid `LIKE '%term%'` on large tables (full scan). Use full-text search (`tsvector`) instead.
- Avoid functions on indexed columns in WHERE: `WHERE LOWER(email) = ...` → index not used. Store pre-lowercased or use functional index.
- N+1 prevention: use JOINs or batch loads — never query in a loop.
- Transactions: wrap multi-step writes in a single transaction. If one step fails, all roll back.

## Row Level Security (Supabase auth only)

- RLS must be enabled on every user-data table. No exceptions.
- Always scope policies to `auth.uid()` — never write a policy that returns all rows.
- Test policies explicitly: use `SET ROLE authenticated; SET request.jwt.claims = '{"sub":"<user_id>"}';` in a test transaction.
- After enabling RLS, verify that an unauthenticated query returns 0 rows.
- Service role bypasses RLS — audit every use of service role clients.

## Connection Management

- Never open a new connection per request in serverless functions — use a connection pooler (PgBouncer, Supabase Pooler, Prisma Accelerate).
- Set `pool_size` based on DB max connections: `max_connections / num_replicas - 5` for overhead.
- Always set `statement_timeout` and `lock_timeout` on application connections to prevent runaway queries from blocking tables.
- Use read replicas for analytics/reporting queries — never run heavy reports on the primary.

## Prisma (when used)

- Run `prisma generate` after every schema change — committed generated client is stale.
- Use `prisma migrate dev` for development, `prisma migrate deploy` for production — never `db push` on prod.
- Seed data goes in `prisma/seed.ts` — run with `prisma db seed`, not raw SQL.
- Never use `prisma.$executeRaw` with string interpolation — use tagged template literals for parameterization.
- Enable query logging in dev: `log: ['query', 'warn', 'error']` in PrismaClient constructor.
