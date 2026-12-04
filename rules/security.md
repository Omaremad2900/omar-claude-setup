---
description: Security rules — auto-loaded for all source files. Enforce safe coding patterns on every change.
paths:
  - "**/*.ts"
  - "**/*.tsx"
  - "**/*.js"
  - "**/*.py"
  - "**/*.go"
---

# Security Rules

Apply these checks to every file you write or modify.

## Input Validation

- Validate all external input at system boundaries (API endpoints, webhooks, form handlers)
- Never trust `req.body`, query params, or headers without parsing and validation
- Use the repo's schema library (Zod, class-validator, Pydantic, Joi) — never manual `if` checks for structure

## Secrets & Credentials

- Never hardcode API keys, tokens, passwords, or secrets in source files
- Always use environment variables — accessed via a config module, not `process.env` scattered inline
- Never log secrets, tokens, or full request bodies containing credentials
- Never commit `.env` files

## Injection Prevention

- SQL: use parameterized queries or an ORM — never string-interpolate user input into SQL
- Command injection: never pass user input to `exec`, `spawn`, or `eval`
- XSS: never render user-supplied content as raw HTML

## Error Handling

- Never expose internal `error.message` or stack traces in API responses
- Use a generic user-facing error message; log the full error internally
- Catch `unknown`, not `any` — always narrow the type before accessing properties

## Auth & Authorization

- Verify auth tokens on every protected route — never skip for "internal" calls
- Check ownership/permissions (RLS or application-level) before returning data
- Never use service-role keys in client-side or publicly accessible code

## Data Exposure

- Never return full database rows — select only the fields the client needs
- Strip sensitive fields (passwords, tokens, internal IDs) from responses
