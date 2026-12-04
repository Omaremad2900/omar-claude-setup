---
name: tdd
description: Enforces the RED-GREEN-REFACTOR test-driven development cycle. Use when implementing a new function, service, or endpoint — AND when debugging a production bug (write a failing test that reproduces the bug before touching any code). Always trigger this skill when the user says "implement X", "add feature Y", "fix this bug", or wants to verify a fix with tests. Writing the failing test first eliminates wrong-approach cycles by giving the implementation a concrete, runnable success criterion upfront.
disable-model-invocation: true
version: 1.0.0
argument-hint: "[function, feature, or bug to reproduce]"
allowed-tools: Bash
---

# Test-Driven Development

Implement $ARGUMENTS using RED-GREEN-REFACTOR.

**Do not write implementation code before a failing test exists.**

## RED — Write a Failing Test

1. Create or open the test file for this unit
2. Write the test that describes the desired behavior:
   - Name it: `it('should [expected behavior] when [condition]')`
   - Use realistic input data
   - Assert the exact expected output
3. Run the test — **confirm it fails** for the right reason:
   ```bash
   # adapt to project stack
   npx vitest run path/to/test  # or: pytest -v, go test ./...
   ```
4. If the test passes without implementation, the test is wrong — fix it first

## GREEN — Write Minimum Implementation

Write the **simplest code that makes the test pass**:

- No extra logic, no premature abstractions
- No handling of edge cases not yet covered by tests
- Ugly is fine at this stage

Run the test — **confirm it passes**.

## Add More RED Tests

For each behavior that needs covering:

- Validation errors
- Auth failures
- Edge cases (null, empty, boundary values)
- Error handling (service failures)

Write one test at a time. Make it red. Make it green. Repeat.

## REFACTOR — Clean Up

Only after all tests are green:

- Extract duplicated logic
- Improve naming
- Remove dead code
- Simplify conditionals

**All tests must remain green throughout refactoring.**

## Final Verification

```bash
# Run the full test suite, not just this file
npm test  # or equivalent
```

Report:

```
Tests written: N
Tests passing: N
Coverage of: happy path / validation / auth / edge cases / errors
```
