---
description: Logging, error tracking, and structured observability — enforced on all .ts and .tsx files
paths:
  - "**/app/api/**"
  - "**/handlers/**"
---

# Observability Rules

> **Scope:** the Sentry sections apply only when `@sentry/*` is a dependency. Repos on OpenTelemetry / Azure Application Insights follow their own observability rules.

## ctx.logger — never console.log in production code

- Use `ctx.logger` (structured logger) for ALL logging in handlers, services, and utilities.
- `console.log` is banned in production code — the post-ts-check hook enforces this.
- The only acceptable `console` usage is in standalone scripts and migration files.
- Log levels and when to use them:
  - `ctx.logger.info(msg, meta)` — normal application flow (request received, task completed)
  - `ctx.logger.warn(msg, meta)` — recoverable issues (fallback used, retry triggered, deprecated path)
  - `ctx.logger.error(msg, meta)` — failures that need attention (DB error, auth failure, unhandled exception)
  - `ctx.logger.debug(msg, meta)` — development detail only, never in production handlers

## Structured metadata — always include context

- Never log a bare string for errors. Always include structured metadata:
  ```ts
  ctx.logger.error("Payment processing failed", {
    userId: user.id,
    orderId: order.id,
    provider: "stripe",
    errorCode: err.code,
  });
  ```
- The metadata object must include at minimum: the relevant entity IDs and the operation that failed.
- Never log full request bodies or user PII — log IDs and non-sensitive identifiers only.

## Correlation IDs — propagate across every service boundary

- Generate `x-correlation-id` at the entry point of every request (API route, webhook, cron job).
- Propagate the correlation ID to every downstream call: Supabase RPC, external APIs, background jobs.
- Include `correlationId` in every `ctx.logger` call within a request's lifecycle.
- Pattern for route handlers:
  ```ts
  const correlationId =
    req.headers.get("x-correlation-id") ?? crypto.randomUUID();
  ctx.logger.info("Request received", {
    correlationId,
    path: req.nextUrl.pathname,
  });
  ```

## Sentry error enrichment (Sentry repos only)

- Never call `Sentry.captureException(e)` bare — always use `withScope` to add context:
  ```ts
  Sentry.withScope((scope) => {
    scope.setTag("correlation_id", correlationId);
    scope.setTag("user_id", user?.id ?? "anonymous");
    scope.setFingerprint(["{{ default }}", operationName]);
    scope.addBreadcrumb({
      message: "Operation context",
      data: { ...relevantContext },
    });
    Sentry.captureException(e);
  });
  ```
- Set fingerprints on known error types to group them correctly — without fingerprints, Sentry creates duplicate issues.
- Add breadcrumbs at key decision points before the error site, not after.

## User-facing error messages — always German

- Every error message shown to the user must be in German. Internal log messages are English.
- Never expose internal error details, stack traces, or DB error messages to the client.
- Pattern: log the full error server-side, return a clean German message to the client:
  ```ts
  ctx.logger.error("Unexpected DB error", { error: e.message, correlationId });
  return NextResponse.json(
    {
      error:
        "Ein unerwarteter Fehler ist aufgetreten. Bitte versuche es erneut.",
    },
    { status: 500 },
  );
  ```

## Pre-deploy observability checklist

- Every new handler must have: correlation ID generation, at least one info log on entry, error logging in catch block.
- Verify the error-tracking destination (Sentry DSN, App Insights connection string) is set in the deployment environment before releasing.
- Confirm no `console.log` remains: `grep -r 'console\.' src/ --include='*.ts'` must return zero production hits.
- Error messages in all catch blocks must be in German if user-facing.
