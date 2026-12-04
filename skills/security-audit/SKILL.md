---
name: security-audit
description: Comprehensive security review checklist covering OWASP Top 10, auth, secrets, injection, data exposure, and API security. Use when reviewing code changes, before deploying new endpoints, or during a dedicated security pass.
disable-model-invocation: true
version: 1.0.0
argument-hint: "[file, directory, or feature to audit]"
allowed-tools: Read, Grep, Glob
---

# Security Audit

Audit $ARGUMENTS for security vulnerabilities.

## A1 — Injection

```bash
# Search for raw string interpolation into queries
grep -r "query.*\${" --include="*.ts" src/
grep -r "sql.*+" --include="*.ts" src/
grep -r "exec\|eval\|spawn" --include="*.ts" src/
```

Check:
- [ ] All SQL uses parameterized queries or ORM — never string interpolation
- [ ] No user input passed to `exec()`, `eval()`, `spawn()`, `Function()`
- [ ] Template strings in SQL are constants only, never user-supplied

## A2 — Broken Authentication

- [ ] JWT tokens validated on EVERY protected route (not just some)
- [ ] Token expiry is checked — expired tokens rejected
- [ ] Refresh tokens rotate on use (prevent replay attacks)
- [ ] No auth tokens stored in localStorage (use httpOnly cookies or memory)
- [ ] Password reset tokens are time-limited and single-use

## A3 — Sensitive Data Exposure

```bash
# Search for hardcoded secrets
grep -r "api_key\s*=\s*['\"]" --include="*.ts" .
grep -r "password\s*=\s*['\"]" --include="*.ts" .
grep -rn "sk-\|eyJ\|Bearer " --include="*.ts" . | grep -v ".env\|test\|mock"
```

Check:
- [ ] No secrets in source code — all via environment variables
- [ ] `.env` in `.gitignore` — never committed
- [ ] API responses don't include password hashes, tokens, or internal IDs
- [ ] Logs don't contain tokens, passwords, or PII
- [ ] HTTPS enforced everywhere — no HTTP fallback in production

## A4 — XML External Entities / A8 — Insecure Deserialization

- [ ] No XML parsing of user-supplied data without disabling XXE
- [ ] `JSON.parse()` on untrusted data wrapped in try/catch with validation
- [ ] No `eval()` on serialized user data

## A5 — Broken Access Control

- [ ] Ownership check on every resource: does this user own this record?
- [ ] RLS policies enforced on all tables (or service-role intent is explicit)
- [ ] Admin endpoints reject non-admin tokens (role check, not just auth check)
- [ ] IDOR: IDs are UUIDs (not sequential integers) — or ownership verified
- [ ] `supabaseAdmin` (bypasses RLS) used only for system operations, never user-scoped reads

## A6 — Security Misconfiguration

- [ ] CORS: `allowedOrigins` is explicit, not `*` in production
- [ ] Error responses don't include stack traces or internal details
- [ ] Rate limiting on auth endpoints (login, signup, password reset)
- [ ] `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options` headers set

## A7 — Cross-Site Scripting (XSS)

- [ ] User-supplied content is never rendered as raw HTML (`dangerouslySetInnerHTML`)
- [ ] API responses containing user content are escaped before rendering
- [ ] Content-Type headers are set correctly (prevent MIME sniffing)

## A9 — Using Components with Known Vulnerabilities

```bash
npm audit --audit-level=high
```

- [ ] No high/critical CVEs in production dependencies
- [ ] Dependencies updated within 30 days of security patches

## A10 — Insufficient Logging & Monitoring

- [ ] Auth failures logged with IP and user identifier
- [ ] Repeated failed attempts trigger alerts (or at minimum, are logged)
- [ ] Sensitive operations (delete, payment, permission change) logged with actor + timestamp
- [ ] Logs don't contain sensitive data (passwords, tokens, full request bodies)

## Secrets Scan Summary

```bash
grep -r "process\.env\." --include="*.ts" src/ | grep -v "config\|env\.ts" | head -20
# Any direct process.env access outside config layer = flag
```

## Report Format

```
🔴 CRITICAL: [issue] → [fix required]
🟡 WARNING:  [issue] → [fix recommended]
🟢 PASS:     [area] — [what was verified]
```
