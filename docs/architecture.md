# Architecture

This file describes what is built, not what is planned. Each chunk updates the sections it touches. The plan lives in [spec.md](spec.md).

## Overview

```mermaid
flowchart LR
  Browser --> Web["apps/web (Next.js)"]
  Web -- "/api/* rewrite" --> Api["apps/api (NestJS)"]
  Api --> Postgres[(PostgreSQL)]
  Api --> Redis[(Redis / BullMQ)]
```

The browser only talks to the Next.js origin. Next.js rewrites `/api/*` to the NestJS api, so there is no CORS and the refresh token can live in an httpOnly cookie.

## Repo layout

| Path                  | What it holds                                | Status      |
| --------------------- | -------------------------------------------- | ----------- |
| `apps/api`            | NestJS 12 backend                            | foundation  |
| `apps/web`            | Next.js 16 landing page and app              | scaffold    |
| `packages/config`     | shared tsconfig base and ESLint config       | built       |
| `packages/shared`     | Zod schemas and types shared by api and web  | not started |
| `packages/api-client` | typed client generated from the OpenAPI spec | not started |

## Backend layers

```
apps/api/src
  core/      reusable for other products: auth, tenants, users, audit, health, plumbing
  modules/   product features: inventory
```

Core never imports from `modules/`. This keeps the core easy to lift into another product. A lint rule in `apps/api/eslint.config.mjs` enforces it.

| Path               | What it does                                                                                                                                                          |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/main.ts`      | creates the app, switches to the pino logger, listens on `PORT`                                                                                                       |
| `src/app.setup.ts` | `configureApp()`: helmet, `/api` prefix, URI versioning, global pipe, interceptor and filter, Swagger. Shared by `main.ts` and the e2e tests so they run the same app |
| `src/core/config`  | Zod env schema, validated at startup                                                                                                                                  |
| `src/core/logging` | pino request logging and request ids                                                                                                                                  |
| `src/core/http`    | `AppException`, the exceptions filter, the `{ data }` interceptor, the validation pipe, `@ApiData()`                                                                  |
| `src/core/health`  | Terminus liveness check                                                                                                                                               |

## Request lifecycle

```mermaid
flowchart LR
  Req[Request] --> Helmet[helmet headers]
  Helmet --> Log[pino: request id + log line]
  Log --> Route["/api/v1/... route"]
  Route --> Pipe[Zod validation pipe]
  Pipe --> Handler
  Handler --> Wrap["ResponseInterceptor: { data }"]
  Pipe -- invalid --> Filter
  Handler -- throws --> Filter["ExceptionsFilter: { error }"]
```

1. helmet sets security headers on every response.
2. pino assigns the request id and logs one line when the response finishes.
3. The route resolves under `/api/v1`. Unknown routes go straight to the filter as `NOT_FOUND`.
4. The validation pipe checks any parameter declared with `{ schema }`.
5. The interceptor wraps the handler's return value in `{ data }`, unless the handler is marked `@RawResponse()`.
6. Anything thrown ends in `ExceptionsFilter`, which writes `{ error: { code, message, details? } }` and logs 5xx errors.

## Configuration

`apps/api/.env`, validated by `src/core/config/env.ts`:

| Variable    | Default       | Notes                                                                                                |
| ----------- | ------------- | ---------------------------------------------------------------------------------------------------- |
| `NODE_ENV`  | `development` | `development`, `test` or `production`. Swagger is off in production; pretty logs only in development |
| `PORT`      | `3000`        |                                                                                                      |
| `LOG_LEVEL` | `info`        | pino level; tests run with `silent`                                                                  |

## API docs

Swagger UI at `/api/docs`, raw OpenAPI at `/api/docs-json`. The Authorize button keeps the bearer token across reloads.

## Multi-tenancy

Shared tables with a `tenant_id` column on every tenant-owned table, enforced in one place. Details land with chunk 3.

## Auth

Lands with chunk 4.

## Stock ledger

Stock level is the sum of stock movements, never a stored number that gets overwritten. Details land with chunk 10.
