# Node.js → Bun Migration Reference

## Target Directory Structure (Elysia / Bun Best Practice)

```
my-app/
├── src/
│   ├── index.ts            # Entry point
│   ├── routes/             # Route handlers grouped by domain
│   │   ├── auth.ts
│   │   └── users.ts
│   ├── middleware/         # Middleware (cors, auth, logger)
│   ├── services/           # Business logic (no HTTP concerns)
│   ├── db/
│   │   ├── index.ts        # DB client (Drizzle / Prisma)
│   │   └── schema.ts
│   ├── types/              # Shared TypeScript types
│   └── lib/                # Utility helpers
├── test/
│   └── *.test.ts           # Bun test runner
├── .env
├── .env.example
├── bunfig.toml             # Bun config (optional)
├── tsconfig.json
└── package.json
```

## Runtime Compatibility

### What Works Without Changes
- Standard Web APIs: `fetch`, `Request`, `Response`, `Headers`, `URL`
- `crypto`, `console`, `setTimeout`, `setInterval`
- Most npm packages (Bun is npm-compatible)
- ES Modules (`import`/`export`)
- TypeScript natively (no ts-node needed)

### What Needs Changing
| Node.js | Bun Equivalent |
|---|---|
| `require()` (CJS) | `import` (ESM) — Bun prefers ESM |
| `__dirname`, `__filename` | `import.meta.dir`, `import.meta.file` |
| `fs`, `path` (Node built-ins) | Same API, but also `Bun.file()`, `Bun.write()` |
| `node:crypto` | `node:crypto` works, or use Web Crypto API |
| `process.env.X` | Same — works in Bun |
| `ts-node` / `tsx` | Not needed — Bun runs `.ts` natively |
| `nodemon` | `bun --hot` or `bun --watch` |

### Express → Elysia (if applicable)
| Express | Elysia |
|---|---|
| `app.get('/path', handler)` | `.get('/path', handler)` |
| `req.params.id` | `({ params }) => params.id` |
| `req.body` | `({ body }) => body` |
| `req.query` | `({ query }) => query` |
| `res.json(data)` | `return data` (Elysia auto-serialises) |
| `res.status(404).json(...)` | `error(404, ...)` |
| `app.use(middleware)` | `.use(plugin)` |
| `express.Router()` | `new Elysia({ prefix: '/route' })` |

### Elysia App Template
```typescript
import { Elysia } from 'elysia'
import { cors } from '@elysiajs/cors'
import { swagger } from '@elysiajs/swagger'

const app = new Elysia()
  .use(cors())
  .use(swagger())
  .get('/', () => ({ status: 'ok' }))
  .listen(3000)

console.log(`Server running at ${app.server?.hostname}:${app.server?.port}`)
```

## Package Swaps
| Remove | Add |
|---|---|
| `express` | `elysia` |
| `nodemon`, `ts-node`, `tsx` | Not needed (Bun native) |
| `jest` | `bun test` (built-in) |
| `dotenv` | Not needed (`Bun.env` / `.env` auto-loaded) |
| `cors` (express middleware) | `@elysiajs/cors` |

## Scripts in package.json
```json
{
  "scripts": {
    "dev": "bun --hot src/index.ts",
    "start": "bun src/index.ts",
    "test": "bun test",
    "build": "bun build src/index.ts --outdir dist --target bun"
  }
}
```

## bunfig.toml (optional)
```toml
[install]
registry = "https://registry.npmjs.org"

[test]
preload = ["./test/setup.ts"]
```

## tsconfig.json for Bun
```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "types": ["bun-types"],
    "paths": {
      "@/*": ["./src/*"]
    }
  }
}
```

## Common Gotchas
- `require()` CJS syntax: Bun supports it but prefer ESM. Rewrite dynamic `require()` to `await import()`
- `__dirname` is not defined in ESM — use `import.meta.dir`
- `.env` is loaded automatically by Bun, no `dotenv` import needed
- Test files: use `bun test` instead of Jest. Syntax is mostly compatible (`describe`, `it`, `expect`)
- Native Node addons (`.node` files) are not supported by Bun
