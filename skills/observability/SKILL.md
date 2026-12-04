---
name: observability
description: Structured logging, correlation IDs, and Sentry context enrichment for TypeScript/Node services. Use when adding logging to a new service, debugging a production incident, or reviewing observability gaps before a deploy. Covers ctx.logger patterns, trace IDs across microservices, Sentry tags/fingerprinting/breadcrumbs, and the FindAIble-specific logging conventions.
disable-model-invocation: true
version: 1.0.0
---

# Observability

Ship code you can actually debug in production.

## Rule 0 — Never Use console.log

In FindAIble backend code, `console.log` is banned in production paths.

```typescript
// WRONG
console.log("processing request", userId);

// CORRECT — use the handler context logger
ctx.logger.info("processing request", { userId });
```

`ctx.logger` is structured: it emits JSON with `level`, `msg`, `timestamp`, and any extra fields you pass. `console.log` emits unstructured text that can't be queried in Sentry or log aggregators.

**Exception**: scripts, migrations, and one-off CLI tools may use `console.log`.

## Structured Log Levels

| Level              | When                                                         |
| ------------------ | ------------------------------------------------------------ |
| `ctx.logger.info`  | Normal operations, state transitions                         |
| `ctx.logger.warn`  | Expected failures (rate limits, not found, invalid input)    |
| `ctx.logger.error` | Unexpected failures that need investigation                  |
| `ctx.logger.debug` | High-volume detail — only in dev, gated by `LOG_LEVEL=debug` |

Always pass a context object as the second argument:

```typescript
ctx.logger.error("payment failed", {
  userId,
  planId,
  errorCode: err.code, // structured field — queryable
});
// NOT: ctx.logger.error(`payment failed for ${userId}`);  — unqueryable string
```

## Correlation IDs (Trace IDs Across Services)

Every request that crosses a service boundary must carry a `correlationId`.

**Generate at the edge (Frontend → Backend):**

```typescript
const correlationId = crypto.randomUUID();
headers["x-correlation-id"] = correlationId;
```

**Propagate in Backend `createHandler`:**

```typescript
// In the handler wrapper, extract and attach:
const correlationId = req.headers["x-correlation-id"] ?? crypto.randomUUID();
ctx.correlationId = correlationId;
res.setHeader("x-correlation-id", correlationId); // echo back for client tracing
```

**Log it with every relevant event:**

```typescript
ctx.logger.info("started mention scan", { correlationId, domainId });
```

**Pass it to downstream calls (Backend → AI Proxy, Backend → Edge Fns):**

```typescript
fetch(AI_PROXY_URL, {
  headers: { "x-correlation-id": ctx.correlationId },
});
```

This lets you trace a single user action across all 6 services in logs.

## Sentry Context Enrichment

When catching errors, enrich Sentry before reporting — generic errors are useless in production.

### Basic Pattern

```typescript
import * as Sentry from "@sentry/node";

try {
  await processPayment(userId, planId);
} catch (error: unknown) {
  Sentry.withScope((scope) => {
    scope.setTag("feature", "billing");
    scope.setTag("plan", planId);
    scope.setUser({ id: userId });
    scope.setExtra("correlationId", ctx.correlationId);
    scope.setExtra("input", { planId }); // NOT secrets or PII
    Sentry.captureException(error);
  });
  ctx.logger.error("payment processing failed", {
    userId,
    planId,
    correlationId: ctx.correlationId,
  });
  throw error; // re-throw — let createHandler return 500
}
```

### Tags (indexed, filterable in Sentry UI)

Use tags for dimensions you'll filter on:

```typescript
scope.setTag("service", "backend"); // which service
scope.setTag("feature", "keyword-scan"); // which feature area
scope.setTag("plan", user.plan); // billing plan
scope.setTag("aiModel", model); // which AI model was called
```

### Fingerprinting (group related errors together)

Without this, Sentry treats every unique stack trace as a new issue:

```typescript
scope.setFingerprint(["payment-failed", planId]);
// Groups all payment failures for the same plan into one Sentry issue
```

### Breadcrumbs (trail of events leading to the error)

```typescript
Sentry.addBreadcrumb({
  category: "keyword-scan",
  message: `Started scan for domain ${domainId}`,
  level: "info",
  data: { domainId, keywordCount: keywords.length },
});
```

Add breadcrumbs at each meaningful step. They appear in the Sentry issue timeline.

## Error Handling Pattern (Full)

```typescript
import * as Sentry from "@sentry/node";

export const handler = createHandler(async (req, res, ctx) => {
  const { domainId } = req.body;

  Sentry.addBreadcrumb({
    category: "scan",
    message: "handler entered",
    data: { domainId },
  });

  try {
    const result = await runScan(domainId, ctx);
    ctx.logger.info("scan completed", {
      domainId,
      correlationId: ctx.correlationId,
    });
    return res.json({ success: true, result });
  } catch (error: unknown) {
    // Narrow the type
    const message = error instanceof Error ? error.message : "unknown error";

    Sentry.withScope((scope) => {
      scope.setTag("feature", "scan");
      scope.setExtra("domainId", domainId);
      scope.setExtra("correlationId", ctx.correlationId);
      Sentry.captureException(error);
    });

    ctx.logger.error("scan failed", {
      domainId,
      correlationId: ctx.correlationId,
    });

    // NEVER expose internal message to client
    return res
      .status(500)
      .json({ error: "Scan konnte nicht gestartet werden." });
  }
});
```

## Observability Checklist (Pre-Deploy)

Before shipping a new endpoint or background job:

- [ ] No `console.log` in production paths
- [ ] `correlationId` extracted from headers and logged with every significant event
- [ ] `correlationId` forwarded to any downstream service calls
- [ ] All `catch` blocks use `Sentry.withScope` with relevant tags + extras
- [ ] Error returned to client is generic German user message, not `error.message`
- [ ] At least one `logger.info` at start and end of the operation
- [ ] Breadcrumbs added at each phase of multi-step operations
- [ ] No PII (emails, names, passwords) in Sentry `extra` or log fields

## MCP Tool: Sentry

The Sentry MCP (`mcp__claude_ai_Sentry__*`) is available. Use it to:

- Look up recent errors before starting a debug session
- Check if a specific error fingerprint is already tracked
- Retrieve issue details with full context before diving into code

Invoke via `ToolSearch` with query `"sentry"` to load the tools.
