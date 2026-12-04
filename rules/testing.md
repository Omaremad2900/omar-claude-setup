---
description: Universal testing guidelines — loaded when writing or modifying test files.
paths:
  - "**/*.test.ts"
  - "**/*.test.tsx"
  - "**/*.test.js"
  - "**/*.spec.*"
  - "**/tests/**"
  - "**/__tests__/**"
---

# Testing Guidelines

## Test Structure (AAA Pattern)

Every test follows: **Arrange → Act → Assert**

- Arrange: set up inputs, mocks, and preconditions
- Act: call the code under test — one call per test
- Assert: verify the outcome — one logical outcome per test

## What to Test

- **Happy path**: valid inputs → expected output
- **Boundary values**: empty string, zero, null, max length, negative numbers
- **Error cases**: invalid input, service failures, auth errors
- **Side effects**: DB writes, external calls, emitted events

## What NOT to Test

- Implementation details (private methods, internal state)
- Third-party library behavior
- Framework boilerplate
- Trivial getters/setters with no logic

## Test Naming

```
it('should [expected behavior] when [condition]')
it('should return 401 when token is missing')
it('should throw ValidationError when email is invalid')
```

## Mocking Rules

- Mock at the boundary (external I/O), not inside business logic
- Use realistic test data, not `"test"`, `1`, `"foo"`
- Reset mocks between tests (`beforeEach`)
- If you mock something more than 3 times, consider a factory function

## Quality Standards

- Tests must be deterministic — no reliance on system time, random data, or test order
- Tests must be independent — no shared mutable state between tests
- No `// TODO: fix this test` in committed code
- No `describe.skip` or `it.skip` without a tracked issue reference
- Aim for tests that catch real bugs, not tests that just increase coverage metrics

## Test Coverage Mindset

Coverage is a signal, not a goal. 80% coverage with tests that catch real bugs > 100% coverage with tests that only verify happy paths.
