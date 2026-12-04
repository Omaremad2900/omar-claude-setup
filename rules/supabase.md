---
description: Supabase patterns — enforced on database files, migrations, API routes, and Supabase client usage
paths:
  - "**/lib/supabase*"
  - "**/supabase/**"
---

# Supabase Rules

> **Scope:** Repos that use Supabase (a `supabase/` folder or `@supabase/*` dependency). The repo's own rules win (`AGENTS.md`, `.agents/rules/`, `.claude/`): a repo on NestJS + TypeORM + PostgreSQL with roles from Postgres and Azure Application Insights, for example, follows its own patterns, not these.

## Row Level Security — non-negotiable

- Every table that stores user data MUST have RLS enabled and at least one policy.
- RLS disabled on a user-data table is a hard security block — do not proceed.
- All policies must scope to `auth.uid()` — never write a policy that returns rows for all users.
- After any migration that creates a new table, immediately write the RLS policy in the same migration file.
- Template for standard user-scoped policy:
  ```sql
  ALTER TABLE your_table ENABLE ROW LEVEL SECURITY;
  CREATE POLICY "Users can only access their own rows"
    ON your_table FOR ALL USING (user_id = auth.uid());
  ```

## Client vs service role key

- `supabase` (anon key client) — used in Server Components and route handlers for user-scoped operations.
- `supabaseAdmin` (service role key) — ONLY for server-side admin operations that intentionally bypass RLS.
- NEVER import or instantiate `supabaseAdmin` in any client-side file or component.
- NEVER expose the service role key via an API response or client-accessible env var.
- Audit every use of `supabaseAdmin` — each one bypasses RLS entirely and is a potential data leak.

## Authentication

- Always call `supabase.auth.getUser()` server-side to verify the session — never trust client-passed user IDs.
- Never use `supabase.auth.getSession()` alone on the server — it does not revalidate the JWT with Supabase's server.
- Check auth before any database operation in route handlers. Pattern:
  ```ts
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  ```

## Queries

- Never use `SELECT *` — always select only the columns you need.
- Use Supabase join selects (`.select('*, related_table(*)')`) instead of multiple sequential queries — prevents N+1.
- For multi-step operations, wrap in `supabase.rpc()` with a PostgreSQL function and a transaction — never rely on sequential client calls being atomic.
- Always handle both `data` and `error` from every Supabase call. Never assume success.

## Migrations

- All migrations must be idempotent: use `ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`.
- Never modify a migration file after it has been applied to any environment — create a new migration instead.
- Backfill large tables in batches (1000 rows max per statement) to avoid table locks.
- Number migrations sequentially and descriptively: `20260322_001_add_rls_to_documents.sql`.

## Realtime subscriptions

- Every `supabase.channel()` subscription must be unsubscribed in the cleanup function of useEffect or component unmount.
- Never subscribe to a channel without RLS — realtime respects RLS policies.
- Pattern: `return () => { supabase.removeChannel(channel) }` in every useEffect that subscribes.

## Storage

- Every storage bucket must have explicit access policies — never leave a bucket with default open access.
- Validate file type and size server-side before inserting a storage record.
- Use signed URLs for private assets — never expose public bucket URLs for user-uploaded private content.
