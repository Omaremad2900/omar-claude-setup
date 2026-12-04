---
name: typescript-patterns
description: Advanced TypeScript patterns for production code. Reference when writing complex types, handling unknown errors, narrowing types, using utility types, or designing type-safe interfaces.
disable-model-invocation: true
version: 1.0.0
---

# TypeScript Patterns

## Error Handling — `unknown` not `any`

```typescript
// ✅ Correct
try {
  await doSomething();
} catch (error: unknown) {
  if (error instanceof Error) {
    logger.error({ message: error.message, stack: error.stack });
  } else {
    logger.error({ error });
  }
  throw new AppError('Operation failed');
}

// ❌ Wrong
catch (error: any) { /* loses type safety */ }
catch (error) { error.message /* implicit any */ }
```

## Discriminated Unions — Exhaustive Matching

```typescript
type Result<T> =
  | { status: 'ok'; data: T }
  | { status: 'error'; error: string }
  | { status: 'pending' };

function handle<T>(result: Result<T>) {
  switch (result.status) {
    case 'ok':      return result.data;     // T
    case 'error':   return result.error;    // string
    case 'pending': return null;
    default:        result satisfies never; // compile error if case missing
  }
}
```

## Type Narrowing

```typescript
// instanceof
if (error instanceof ValidationError) { ... }

// in operator
if ('companyId' in payload) { ... }

// type predicates
function isUser(x: unknown): x is User {
  return typeof x === 'object' && x !== null && 'userId' in x;
}

// assertion functions
function assertDefined<T>(val: T | undefined, msg: string): asserts val is T {
  if (val === undefined) throw new Error(msg);
}
```

## Utility Types

```typescript
// Common utility types
type Partial<T>           // all fields optional
type Required<T>          // all fields required
type Readonly<T>          // all fields readonly
type Pick<T, K>           // subset of fields
type Omit<T, K>           // exclude fields
type Record<K, V>         // object with keys K and values V
type Exclude<T, U>        // T minus types in U
type Extract<T, U>        // T intersected with U
type NonNullable<T>       // removes null and undefined
type ReturnType<F>        // return type of function F
type Parameters<F>        // parameter types of function F
type Awaited<T>           // unwraps Promise<T>

// Practical example
type CreatePromptDto = Omit<Prompt, 'id' | 'createdAt' | 'updatedAt'>;
type UpdatePromptDto = Partial<CreatePromptDto>;
type PromptSummary = Pick<Prompt, 'id' | 'name' | 'status'>;
```

## Generics — Constrained

```typescript
// Constrain to specific shapes
function getById<T extends { id: string }>(items: T[], id: string): T | undefined {
  return items.find(item => item.id === id);
}

// Generic with default
type ApiResponse<T = unknown> = { data: T; error: null } | { data: null; error: string };

// Conditional types
type IsArray<T> = T extends unknown[] ? true : false;
type Unwrap<T> = T extends Promise<infer U> ? U : T;
```

## Const Assertions & Literal Types

```typescript
// Const assertion — infers literal types
const STATUS = ['pending', 'active', 'archived'] as const;
type Status = typeof STATUS[number]; // 'pending' | 'active' | 'archived'

// Satisfies — validate shape without widening
const config = {
  endpoint: '/api/prompts',
  method: 'POST',
} satisfies Record<string, string>;
```

## Template Literal Types

```typescript
type EventName = `on${Capitalize<string>}`;
type RouteParam<T extends string> = T extends `${string}/:${infer Param}/${string}`
  ? Param
  : T extends `${string}/:${infer Param}`
  ? Param
  : never;
```

## Strict Config Checklist

```json
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true
  }
}
```
