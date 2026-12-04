---
name: api-design
description: REST API design principles and patterns. Use when designing new endpoints, reviewing API contracts, or deciding on request/response shapes. Covers naming, HTTP semantics, error formats, pagination, versioning, and auth patterns.
disable-model-invocation: true
version: 1.0.0
---

# API Design Patterns

## URL Structure

```
# ✅ Good — nouns, plural, hierarchical
GET    /api/companies/:id/prompts
POST   /api/companies/:id/prompts
GET    /api/companies/:id/prompts/:promptId
PUT    /api/companies/:id/prompts/:promptId
DELETE /api/companies/:id/prompts/:promptId

# ❌ Bad — verbs in URL
POST /api/createPrompt
GET  /api/getCompanyPrompts
```

Rules:

- Plural nouns for collections (`/prompts`, `/companies`)
- Kebab-case for multi-word resources (`/prompt-runs`)
- Hierarchy only when child always belongs to parent
- Max 3 levels deep: `/resource/:id/sub-resource/:id`

## HTTP Methods & Status Codes

| Operation      | Method | Success            | Error cases             |
| -------------- | ------ | ------------------ | ----------------------- |
| List           | GET    | 200                | 401, 403                |
| Get one        | GET    | 200                | 401, 403, 404           |
| Create         | POST   | 201                | 400, 401, 403, 409, 422 |
| Replace        | PUT    | 200                | 400, 401, 403, 404, 422 |
| Partial update | PATCH  | 200                | 400, 401, 403, 404, 422 |
| Delete         | DELETE | 204                | 401, 403, 404           |
| Trigger action | POST   | 202 (async) or 200 | 400, 401, 403, 422      |

**Status code meanings:**

- `400` Bad Request — malformed syntax, not a validation error
- `401` Unauthorized — missing or invalid auth token
- `403` Forbidden — authenticated but no permission
- `404` Not Found — resource doesn't exist (or user can't see it)
- `409` Conflict — business logic conflict (duplicate, wrong state)
- `422` Unprocessable — validation failed (field-level errors)
- `429` Too Many Requests — rate limited
- `202` Accepted — request queued for async processing

## Response Envelope

Consistent shape across all endpoints:

```typescript
// Success — list
{ data: T[], meta: { total: number, page: number, limit: number } }

// Success — single
{ data: T }

// Error
{ error: string, details?: { field: string, message: string }[] }

// Async trigger
{ jobId: string, status: 'queued', estimatedSeconds?: number }
```

Never: `{ success: true, result: ... }` or inconsistent shapes per endpoint.

## Input Validation

- Validate at the endpoint boundary — never in the service layer
- Return field-level errors for 422:
  ```json
  {
    "error": "Validierungsfehler",
    "details": [{ "field": "email", "message": "Ungültige E-Mail-Adresse" }]
  }
  ```
- Coerce types (string → number for query params) before validation
- Sanitize string inputs — trim whitespace, normalize encodings

## Pagination

```
GET /api/prompts?page=1&limit=20&sort=createdAt&order=desc

Response:
{
  "data": [...],
  "meta": { "total": 247, "page": 1, "limit": 20, "pages": 13 }
}
```

- Default limit: 20. Max limit: 100.
- Cursor-based for high-volume/real-time data (`?cursor=xxx`)
- Offset-based for user-facing paginated tables

## Versioning

- URL versioning for breaking changes: `/api/v2/mentions`
- Header versioning for minor changes: `X-API-Version: 2`
- Deprecate before removing — keep old version alive for 90 days
- Document breaking changes in CHANGELOG

## Auth Headers

```
Authorization: Bearer <jwt-token>      # User endpoints
X-API-Key: <key>                       # Server-to-server
X-Cron-Secret: <secret>               # Internal cron jobs
```

## Idempotency

POST endpoints that create resources should support idempotency keys for safe retries:

```
X-Idempotency-Key: <client-generated-uuid>
```

Cache result for 24h and return same response for duplicate requests.
