# Development rules

How work is planned, written, tested and shipped in this repo.

## Workflow

- Work is split into chunks. One chunk is one feature, built on one branch and merged with one PR into `dev`.
- Every chunk starts with a short written plan that lists the decisions the chunk needs (for example the role matrix or where idempotency keys are stored). Coding starts once the plan is approved.
- Soft cap of about 400 hand-written lines per PR, not counting the lockfile, migrations and generated code. A bigger feature is split into numbered parts, each its own PR.
- Only the repo owner merges.

## Branches and commits

- Flow: feature branch → `dev` → `staging` → `main`. `dev` is the default branch. `main` and `staging` only take PRs and need a green CI.
- Branch names: `feat/<chunk>-<name>` (`feat/01-foundation`, `feat/04-auth-2-refresh`), `fix/<name>` for fixes.
- Commits follow Conventional Commits: `feat(auth): rotate refresh tokens on use`.
- PR title matches the main commit. The PR body has three parts: what changed, how to test it in Swagger step by step, and what is left for later.

## Code

- Node 24, pnpm workspaces, Turborepo. Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm test:e2e` from the root.
- TypeScript is pinned to `~6.0` in the pnpm catalog because typescript-eslint does not support newer versions yet. Upgrade both together.
- The api is ESM: relative imports end in `.js`, use `import.meta.dirname` instead of `__dirname`, mocks are `vi.fn()`.
- Use the first-party `@nestjs/*` package when one exists (authentication, authorization, idempotency, throttler, terminus, schedule, bullmq, config). Write our own only when it does not fit.
- Validation uses Zod schemas from `packages/shared`. The same schemas validate requests and generate the Swagger docs.
- Core code lives in `apps/api/src/core`, feature modules in `apps/api/src/modules`. Core never imports from modules; a lint rule fails the build if it does.
- Comments explain why, not what. Keep them short and written for the next developer.

## Database

- TypeORM with migrations only. `synchronize` is never on outside local throwaway databases.
- Every table has a UUID primary key (the client may generate it), `createdAt`, `updatedAt` and `deletedAt` for soft delete.
- Tenant-owned tables have a `tenant_id` column. Scoping is enforced in one shared place, never by hand in each query.
- Money is an integer in the smallest unit (paisa) stored as `bigint`. Each tenant has one currency, PKR by default.
- Quantities are `numeric(14,3)`. The product's unit decides whether fractions are allowed.

## API

- Every route is under `/api/v1`, health checks included (`/api/v1/health/live`).
- Success: `{ data, meta? }`, with `meta` holding the pagination cursor. The one exception is health checks, which return Terminus' own shape for hosting platforms and monitors (`@RawResponse()`). Error: `{ error: { code, message, details? } }`, where `code` is a stable string such as `STOCK_INSUFFICIENT`. Throw `AppException(code, message, status, details?)` for errors the client should handle. Unexpected errors become `INTERNAL_ERROR` and their message never reaches the client.
- Lists use cursor pagination. Write endpoints accept an idempotency key.
- Request bodies, params and queries are validated with `@Body({ schema })` and friends; failures return `VALIDATION_FAILED` with per-field `details`.
- Document success responses with `@ApiData(schema)`. The error response is added to every operation automatically.
- Every endpoint is documented in Swagger at `/api/docs` as it is built. Swagger is on in every environment except production.

## Testing

- Unit tests (Vitest) for any real logic: stock math, token rotation, tenant scoping.
- One e2e file (Vitest + supertest) per endpoint group, run against a real Postgres: Docker Compose locally, a service container in CI. Each covers the main success path, auth and role failures, and tenant isolation (tenant A cannot see tenant B's data).
- The backend counts as complete when every chunk passes these tests locally. Deployment comes after the frontend.

## Logging and config

- Request logs carry the request id, method, URL, status and duration. Headers and bodies are never logged. The request id is taken from `x-request-id` when it is safe, otherwise generated, and always sent back.
- Each app has its own env file (`apps/api/.env`), so each can be deployed on its own. Env is validated with Zod at startup (`src/core/config/env.ts`); add a variable there when a chunk starts using it, not before.

## Local setup

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
docker compose up -d
pnpm dev
```

Postgres listens on host port 5433 so it can run next to other local Postgres containers.
