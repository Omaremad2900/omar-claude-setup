---
description: On-demand rule - loads only for matching files. See CLAUDE.md rule index.
paths:
  - "**/api/**"
  - "**/routes/**"
  - "**/*.controller.ts"
  - "**/*.proto"
  - "**/openapi*"
---

# API Design Standards

## REST Conventions

- Resource names must be plural nouns: `/users`, `/orders`, `/products` — never verbs.
- Use HTTP methods semantically: GET (read), POST (create), PUT (replace), PATCH (partial update), DELETE (remove).
- Status codes must be precise:
  - 200 OK — successful read or update
  - 201 Created — successful resource creation; include `Location` header
  - 204 No Content — successful delete or action with no response body
  - 400 Bad Request — validation failure; include field-level errors
  - 401 Unauthorized — missing or invalid auth token
  - 403 Forbidden — authenticated but lacks permission
  - 404 Not Found — resource doesn't exist
  - 409 Conflict — duplicate or state conflict
  - 422 Unprocessable Entity — semantically invalid (not structurally malformed)
  - 429 Too Many Requests — rate limit hit; include `Retry-After` header
  - 500 Internal Server Error — unexpected failure; never expose internals

## Versioning

- Version all public APIs: `/api/v1/`, `/api/v2/` — never version via header for public APIs.
- Never remove a field without a deprecation cycle — add `@deprecated` in docs first.
- Breaking changes require a new version. Non-breaking additions are backward compatible.
- Sunset headers: `Sunset: Sat, 01 Jan 2027 00:00:00 GMT` on deprecated version routes.

## Request / Response Shape

- All responses must be JSON with `Content-Type: application/json`.
- Error shape must be consistent across the entire API:
  ```json
  {
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Human-readable summary",
      "details": [{ "field": "email", "message": "Invalid format" }]
    }
  }
  ```
- List responses must include pagination metadata:
  ```json
  {
    "data": [...],
    "meta": {
      "total": 142,
      "page": 1,
      "limit": 20,
      "hasNext": true
    }
  }
  ```
- Never return raw arrays at the root — always wrap in an object. Allows adding metadata without breaking clients.
- Use `camelCase` for all JSON keys — never `snake_case` in REST responses.

## Pagination

- Default page size: 20. Maximum: 100. Never return unbounded lists.
- Use cursor-based pagination for large datasets or real-time feeds — offset pagination breaks under concurrent inserts.
- Cursor pagination: return `nextCursor` in response; client passes `?cursor=X` — never expose internal IDs directly.

## Filtering, Sorting, Search

- Filtering: `?status=active&role=admin` — simple key-value pairs for equality.
- Range filters: `?createdAfter=2025-01-01&createdBefore=2025-06-01`.
- Sorting: `?sort=createdAt&order=desc` — default must be documented.
- Full-text search: `?q=search+term` — separate from filter params.
- Never allow arbitrary filter expressions from untrusted clients — whitelist allowed fields.

## Authentication & Rate Limiting

- All endpoints must require auth by default. Mark public endpoints explicitly.
- Rate limit by user ID (authenticated) or IP (unauthenticated). Headers: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`.
- API keys: send in `Authorization: Bearer <token>` header — never in query params (logged by proxies).

## Webhooks

- Sign every webhook payload with HMAC-SHA256. Header: `X-Webhook-Signature: sha256=<hex>`.
- Always include: `event`, `timestamp`, `data`, `webhookId` in the payload.
- Retry failed deliveries: exponential backoff, max 5 attempts over 24h.
- Emit a `ping` event on webhook registration so clients can verify delivery.
- Document webhook events in OpenAPI alongside REST endpoints.

## OpenAPI / Documentation

- Every API must have an OpenAPI 3.1 spec. Auto-generate where possible (NestJS Swagger, FastAPI, etc.).
- All request bodies, query params, and response shapes must be described.
- Include examples for every endpoint — not just schema descriptions.
- Never ship an undocumented endpoint to production.

## GraphQL (when applicable)

- Use schema-first design — write SDL before resolvers.
- Every query must have a complexity limit. Reject queries exceeding it.
- Always implement `DataLoader` for any resolver that queries by ID — prevents N+1.
- Mutations must return the mutated object, not just a success flag.
- Subscriptions: use for real-time only; prefer webhooks for server-to-server.
- Never expose raw database IDs in GraphQL — use opaque global IDs (`base64(Type:id)`).

## gRPC (when applicable)

- Define `.proto` files first — treat them as the contract, not the implementation.
- Use `protobuf` v3. Never use required fields (use field presence with `optional`).
- Version your proto packages: `package myservice.v1;`
- Implement health check service: `grpc.health.v1.Health`.
- All services must have deadline/timeout propagation — never let calls run unbounded.
