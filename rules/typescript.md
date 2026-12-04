---
description: TypeScript strict patterns — enforced on all .ts and .tsx files
paths:
  - "**/*.ts"
  - "**/*.tsx"
---

# TypeScript Rules

## No `any` — ever

- Never use `any` as a type. Use `unknown` and narrow it, or define a proper interface.
- `catch (e: unknown)` not `catch (e: any)` or bare `catch (e)`.
- Narrow unknown errors before accessing properties:
  ```ts
  if (e instanceof Error) ctx.logger.error(e.message);
  ```
- The post-ts-check hook will warn on `any` usage — treat it as a hard error, not a warning.

## Explicit return types on all exported functions

- Every exported function and async handler must declare its return type explicitly.
- Good: `export async function getUser(id: string): Promise<User | null>`
- Bad: `export async function getUser(id: string)` — inferred return type is fragile across refactors.

## `satisfies` over `as` for shape validation

- Use `satisfies` to validate object shapes without widening the inferred type.
- Only use `as` when you have certainty the cast is safe AND add a comment explaining why.
- Never use `as any` — this is a hard block.

## Non-null assertions require justification

- Never use `!` (non-null assertion) without a comment explaining why null is impossible here.
- Prefer optional chaining `?.` and nullish coalescing `??` over assertions.
- Never chain assertions: `obj!.prop!.value` is always wrong.

## Discriminated unions over boolean flags

- Model state with discriminated unions, not multiple boolean flags.
- Good: `type State = { status: 'loading' } | { status: 'error'; error: Error } | { status: 'success'; data: T }`
- Bad: `isLoading: boolean; isError: boolean; data?: T`
- Use `satisfies never` in exhaustive switch statements to catch missing cases at compile time.

## Strict null handling

- Treat every value from an external source (API, DB, params) as potentially null/undefined until narrowed.
- Use Zod or similar schema libraries at all input boundaries — never assume shape.
- `noUncheckedIndexedAccess` is effectively active — always guard array/record access.

## Utility types — use them

- `Omit<T, 'id' | 'createdAt'>` for create DTOs, not manual re-declaration.
- `Partial<T>` for update DTOs. `Pick<T, 'id' | 'name'>` for projections.
- `Readonly<T>` for data that must not be mutated after creation.
- Never re-declare types that can be derived — derived types stay in sync automatically.

## Import discipline

- No circular imports — if A imports B and B imports A, extract a shared C.
- Group imports: external packages → internal absolute → relative. One blank line between groups.
- Never use barrel re-exports (`index.ts` that re-exports everything) — they break tree-shaking.
