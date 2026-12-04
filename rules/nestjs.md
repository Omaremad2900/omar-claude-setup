---
description: NestJS patterns — enforced on all NestJS modules, services, controllers, and guards
paths:
  - "**/src/**/*.module.ts"
  - "**/src/**/*.service.ts"
  - "**/src/**/*.controller.ts"
  - "**/src/**/*.guard.ts"
  - "**/src/**/*.interceptor.ts"
  - "**/src/**/*.pipe.ts"
  - "**/src/**/*.dto.ts"
---

# NestJS Rules

> **Scope:** generic NestJS. Where the repo's own rules name an ORM, validation library or auth guard (e.g. TypeORM repositories/EntityManager, class-validator, a BFF session guard), follow them.

## Module structure

- One module per feature domain — never a "catch-all" module.
- Module file imports only what that domain needs. No God modules.
- Use `forwardRef()` ONLY when circular dependency is truly unavoidable — always add a comment explaining why.
- Register `ValidationPipe` globally in `main.ts`: `app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))`.
- Register `HttpExceptionFilter` globally — never let unhandled errors reach the client.

## Controllers

- Controllers handle routing ONLY — no business logic in controllers.
- All business logic goes in the service.
- Every protected endpoint must have a guard (`@UseGuards(JwtAuthGuard)` or custom) — no exceptions.
- Always type the return value: `Promise<UserDto>`, not `Promise<any>`.
- Use `@HttpCode()` explicitly for non-200 responses (e.g. `@HttpCode(201)` for creation).
- Return DTOs — never return raw ORM entities (Prisma, TypeORM, Mongoose) directly to the client.

## Services

- Services contain all business logic. Keep them focused on one domain.
- Never import another service's repository directly — use that service's public methods.
- All database operations must be wrapped in try/catch with typed errors.
- Use the repo's data-access layer (its repositories / ORM, per its rules) — never string-built SQL.
- Mark services `@Injectable()` — without it, DI silently fails.

## DTOs and Validation

- All incoming request bodies must have a DTO with `class-validator` decorators.
- Use `@IsString()`, `@IsEmail()`, `@IsUUID()`, `@IsOptional()`, etc. — never trust raw `body` shape.
- Use `@Exclude()` and `class-transformer` on response DTOs to strip sensitive fields (passwords, tokens).
- DTOs for creation (`CreateUserDto`) and update (`UpdateUserDto`) must be separate — never reuse with all-optional fields.

## Authentication & Guards

- JWT strategy must verify expiry and signature in `validate()`.
- Never store the user's password hash in the JWT payload.
- Use `@Public()` decorator pattern for explicitly marking public endpoints — default should be authenticated.
- Role-based access: use `@Roles()` + `RolesGuard` — never check roles inside the controller method body.

## Error handling

- Use NestJS built-in exceptions: `NotFoundException`, `ForbiddenException`, `UnauthorizedException`, `BadRequestException`, `ConflictException`.
- Never throw raw `Error` — always throw a typed NestJS exception.
- Use an interceptor for logging, not try/catch in every service.
- Never expose stack traces or internal error messages to the client — log them server-side.

## Configuration

- Use `@nestjs/config` with `ConfigService` — never access `process.env` directly in modules/services.
- All env vars must be validated in `app.module.ts` with `ConfigModule.forRoot({ validationSchema })`.
- Use `registerAs()` for grouped config namespaces (e.g. database config, jwt config).

## Background Jobs (BullMQ)

- Each job type gets its own `@Processor('queue-name')` class.
- Processors must handle failures: `@OnQueueFailed()` — log and alert.
- Set explicit `attempts` and `backoff` on every job definition — never rely on defaults.
- Never put heavy computation in the main process thread — always delegate to a worker.

## Forbidden patterns

- No `any` in service return types or DTO fields.
- No `@Inject(TOKEN)` with string tokens when `@InjectRepository()` or typed injection works.
- No direct `req.user` access without typing it — extend `Request` with `user: JwtPayload`.
- No `console.log` in production code — use `Logger` from `@nestjs/common`.
- No business logic in `main.ts` — bootstrap only.
- No hardcoded URLs, secrets, or connection strings — always from `ConfigService`.
