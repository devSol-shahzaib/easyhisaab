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
| `apps/api`            | NestJS 12 backend                            | scaffold    |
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

Core never imports from `modules/`. This keeps the core easy to lift into another product.

## Multi-tenancy

Shared tables with a `tenant_id` column on every tenant-owned table, enforced in one place. Details land with chunk 3.

## Auth

Lands with chunk 4.

## Stock ledger

Stock level is the sum of stock movements, never a stored number that gets overwritten. Details land with chunk 10.
