---
description: On-demand rule - loads only for matching files. See CLAUDE.md rule index.
paths:
  - "**/*.py"
  - "**/pyproject.toml"
---

# Python Rules

## Tooling & Project Setup

- Use `uv` for dependency and environment management — falls back to `poetry` only if the project already uses it. Never bare `pip install` into the system interpreter.
- Pin the Python version in `pyproject.toml` (`requires-python`) and `.python-version`. Target 3.12+ for new projects.
- Lint + format with `ruff` (replaces flake8, isort, black). Type-check with `mypy --strict` or `pyright`.
- All config lives in `pyproject.toml` — no scattered `setup.cfg`, `.flake8`, `mypy.ini`.

## Typing — mandatory, not optional

- Every function signature must have full type hints, including return type. `-> None` is explicit, not implied.
- No `Any` unless interfacing with an untyped library — and then isolate it behind a typed wrapper.
- Use `TypedDict` / `dataclass` / Pydantic models over raw dicts crossing function boundaries.
- Prefer `X | None` over `Optional[X]`; builtins (`list[str]`, `dict[str, int]`) over `typing.List`.
- Model states with `Enum` or `Literal` unions, not magic strings.

## Data Validation

- Validate all external input (API bodies, env vars, file contents, LLM output) with **Pydantic v2** at the boundary.
- `model_config = ConfigDict(strict=True)` for API request models — no silent coercion.
- Settings via `pydantic-settings` (`BaseSettings`) — never scatter `os.environ[...]` through the codebase.

## Idioms & Anti-Patterns

- Never use mutable default arguments (`def f(x=[])`). Use `None` + guard or `field(default_factory=list)`.
- Use context managers for all resources (`with open(...)`, `async with session`).
- Prefer comprehensions over `map`/`filter` chains; prefer generator expressions for large sequences.
- `pathlib.Path` over `os.path` string manipulation — always.
- f-strings only — no `%` or `.format()`.
- Guard scripts with `if __name__ == "__main__":` and delegate to a `main()` function.
- Catch specific exceptions — bare `except:` and `except Exception: pass` are hard blocks.
- Raise custom exception classes per domain (`class PaymentError(Exception)`), chain with `raise ... from e`.

## Async

- Never mix blocking I/O (requests, time.sleep, sync DB drivers) inside `async def` — use `httpx.AsyncClient`, `asyncio.sleep`, async drivers.
- Parallelize independent awaits with `asyncio.gather` / `TaskGroup` (3.11+) — never sequential awaits for independent calls.
- Set timeouts on every external call: `httpx.AsyncClient(timeout=10.0)` — unbounded calls are forbidden.

## FastAPI (when used)

- Route handlers stay thin — business logic in service functions, mirroring the NestJS controller/service split.
- Dependency injection via `Depends()` for auth, DB sessions, settings — no module-level singletons.
- Response models declared explicitly (`response_model=UserOut`) to strip sensitive fields.
- Auth verified in a dependency, never inside the handler body.

## Testing

- `pytest` only — no unittest classes for new code. Fixtures over setUp/tearDown.
- Parametrize edge cases: `@pytest.mark.parametrize` instead of copy-pasted tests.
- Mock at the boundary with `monkeypatch` or `respx`/`responses` for HTTP — never patch internals.
- Follow `rules/testing.md` for structure (AAA), naming, and coverage mindset.

## Logging & Errors

- `structlog` or stdlib `logging` with structured extra fields — never `print()` in production code.
- Same observability contract as TS services: correlation IDs propagated, entity IDs in every error log, no PII in logs (see `rules/observability.md`).
