---
description: Universal code quality standards — loaded for all source files.
paths:
  - "**/*.ts"
  - "**/*.tsx"
  - "**/*.js"
  - "**/*.py"
  - "**/*.go"
  - "**/*.rs"
---

# Code Quality Standards

## Simplicity First

- **YAGNI**: Only implement what is explicitly needed now. No "future-proofing".
- **KISS**: The simplest solution that works is usually correct.
- **DRY**: Don't repeat yourself, but don't over-abstract either. 3+ identical uses = extract. 2 = copy is fine.
- Prefer flat over nested. Max nesting depth: 3 levels.

## Naming

- Names should be self-documenting. If you need a comment to explain the name, rename it.
- Functions: verb phrases (`getUserById`, `processPayment`, `isExpired`)
- Variables: noun phrases (`userList`, `paymentResult`, `expiryDate`)
- Booleans: `is/has/can/should` prefix (`isActive`, `hasPermission`, `canRetry`)
- Constants: `SCREAMING_SNAKE_CASE`

## Functions

- Single responsibility. If you struggle to name a function, it's doing too much.
- Max ~30 lines. If longer, break it down.
- Max 3 parameters. More = use an options object.
- Return early (guard clauses). Avoid deeply nested `if/else` trees.

## Error Handling

- Handle errors at the level where you can do something about them.
- Never swallow errors silently — at minimum, log them.
- Distinguish between expected errors (validation, not found) and unexpected ones (server errors).
- User-facing messages must be friendly and actionable, never raw stack traces.

## Comments

- Comments explain **why**, not **what**. The code shows what.
- If a workaround was necessary, explain why with a link to the issue if possible.
- Remove TODO comments older than one sprint or convert them to tracked issues.
- Never leave dead code commented out — delete it. Git history preserves it.

## Anti-Patterns to Avoid

- Magic numbers/strings — always name constants
- Deeply nested callbacks (callback hell) — use async/await
- Premature optimization — profile first, then optimize the actual bottleneck
- God objects/classes — split them
- Shotgun surgery — if one change requires editing many files, the abstraction is wrong
