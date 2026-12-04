---
name: database-patterns
description: SQL and Supabase/PostgreSQL patterns. Reference when writing queries, designing migrations, choosing indexes, handling transactions, or implementing row-level security.
disable-model-invocation: true
version: 1.0.0
---

# Database Patterns

## Query Patterns — Select Only What You Need

```sql
-- ✅ Select specific columns
SELECT id, name, status, created_at FROM prompts WHERE company_id = $1;

-- ❌ Never SELECT * in application code (fragile, transfers unused data)
SELECT * FROM prompts;
```

## N+1 Prevention

```typescript
// ❌ N+1: 1 query for list + N queries for related data
const prompts = await db.from('prompts').select('id, name');
for (const prompt of prompts) {
  const runs = await db.from('prompt_runs').select('*').eq('prompt_id', prompt.id);
}

// ✅ Single join query
const prompts = await db.from('prompts')
  .select('id, name, prompt_runs(id, status, created_at)')
  .eq('company_id', companyId);
```

## Transactions

```sql
BEGIN;
  UPDATE accounts SET balance = balance - 100 WHERE id = $1;
  UPDATE accounts SET balance = balance + 100 WHERE id = $2;
  INSERT INTO transfers (from_id, to_id, amount) VALUES ($1, $2, 100);
COMMIT;
-- ROLLBACK on error
```

```typescript
// Supabase — use RPC for transactions
const { data, error } = await supabase.rpc('transfer_funds', {
  from_id: userId,
  to_id: recipientId,
  amount: 100
});
```

## Indexes

```sql
-- Index for frequent equality lookups
CREATE INDEX idx_prompts_company_id ON prompts(company_id);

-- Composite index for multi-column queries (order matters: most selective first)
CREATE INDEX idx_prompt_runs_company_status ON prompt_runs(company_id, status);

-- Partial index for filtered queries
CREATE INDEX idx_pending_prompt_runs ON prompt_runs(created_at)
  WHERE status = 'pending';

-- Index for text search
CREATE INDEX idx_prompts_name_gin ON prompts USING gin(to_tsvector('german', name));
```

When to add an index:
- Foreign keys used in JOINs
- Columns in WHERE clauses that filter large tables
- Columns in ORDER BY that appear frequently
- Avoid indexing columns with low cardinality (boolean, status with 2-3 values)

## Migrations Best Practices

```sql
-- Always idempotent
ALTER TABLE prompts ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

-- Never drop without a safety window (keep as nullable first)
-- Step 1 (now): stop writing to the column
-- Step 2 (next deploy): add DROP COLUMN

-- Backfill in batches, not one UPDATE on entire table
UPDATE prompts SET status = 'active'
WHERE id IN (SELECT id FROM prompts WHERE status IS NULL LIMIT 1000);
```

## Row-Level Security (Supabase)

```sql
-- Enable RLS
ALTER TABLE prompts ENABLE ROW LEVEL SECURITY;

-- Policy: users see only their company's data
CREATE POLICY "company_isolation" ON prompts
  FOR ALL
  USING (company_id = (
    SELECT company_id FROM users WHERE id = auth.uid()
  ));

-- Policy: service role bypasses all RLS
-- (supabaseAdmin automatically bypasses — no policy needed)
```

## Soft Deletes

```sql
-- Add to table
ALTER TABLE prompts ADD COLUMN deleted_at TIMESTAMPTZ;

-- Always filter in queries
SELECT * FROM prompts WHERE deleted_at IS NULL AND company_id = $1;

-- Partial index for performance
CREATE INDEX idx_prompts_active ON prompts(company_id)
  WHERE deleted_at IS NULL;
```

## Locking — Prevent Race Conditions

```sql
-- Advisory lock for cron jobs (prevents duplicate runs)
SELECT pg_try_advisory_lock(12345);  -- returns false if already locked
SELECT pg_advisory_unlock(12345);

-- Row-level lock for queue processing
SELECT * FROM jobs
WHERE status = 'pending'
ORDER BY created_at
LIMIT 1
FOR UPDATE SKIP LOCKED;  -- skip rows locked by other workers
```

## Connection Pooling

- Use connection pooler (PgBouncer/Supabase pooler) in production
- Keep queries short — don't hold transactions open during external API calls
- Use `supabase.rpc()` for complex multi-step operations to minimize round trips
