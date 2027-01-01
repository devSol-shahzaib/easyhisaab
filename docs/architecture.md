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
| `packages/api-client` | typed client generated from the OpenAPI spec | not started |

## Backend layers

```
apps/api/src
  core/      reusable for other products: auth, tenants, users, audit, health, plumbing
  modules/   product features: inventory
```

Core never imports from `modules/`. This keeps the core easy to lift into another product. A lint rule in `apps/api/eslint.config.mjs` enforces it.

| Path                        | What it does                                                                                                                                                          |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/main.ts`               | creates the app, switches to the pino logger, listens on `PORT`                                                                                                       |
| `src/app.setup.ts`          | `configureApp()`: helmet, `/api` prefix, URI versioning, global pipe, interceptor and filter, Swagger. Shared by `main.ts` and the e2e tests so they run the same app |
| `src/core/config`           | Zod env schema, validated at startup                                                                                                                                  |
| `src/core/logging`          | pino request logging and request ids                                                                                                                                  |
| `src/core/http`             | `AppException`, the exceptions filter, the `{ data }` interceptor, the validation pipe, `@ApiData()`, paging (`Page`, `@ApiPage()`)                                   |
| `src/core/database`         | TypeORM connection, shared DataSource options, `AppEntity`, snake_case naming, the CLI data source                                                                    |
| `src/core/auth`             | login, refresh, logout, `GET /auth/me`, the refresh token tables, and `JwtAuth`, which turns an access token into the current user and tenant                         |
| `src/core/health`           | Terminus liveness and readiness checks                                                                                                                                |
| `src/core/tenants`          | the `tenants` table and `POST /signup`                                                                                                                                |
| `src/core/users`            | the `users` table, listing, changing roles and removing users, and `UserPolicy`, the rules for who may manage whom                                                    |
| `src/core/invites`          | the `invites` table; sending, listing, cancelling and accepting invites                                                                                               |
| `src/core/audit`            | the `audit_logs` table, `recordChange()` and `GET /audit-logs`                                                                                                        |
| `src/core/idempotency`      | the `idempotency_keys` table and `@IdempotentCreate()`                                                                                                                |
| `src/core/jobs`             | the connection to Redis for background jobs                                                                                                                           |
| `src/core/tenancy`          | `RequestContext`, `TenantScopedEntity`, `TenantRepository` and `TenancyModule.forFeature()`                                                                           |
| `src/modules/catalog`       | categories and products                                                                                                                                               |
| `src/modules/stock`         | stock movements                                                                                                                                                       |
| `src/modules/low-stock`     | low-stock alerts and the job that opens and closes them                                                                                                               |
| `src/modules/daily-summary` | the daily summaries and the job that saves them                                                                                                                       |
| `src/modules/suppliers`     | suppliers                                                                                                                                                             |
| `src/migrations`            | TypeORM migrations, shared by core and modules                                                                                                                        |

## Request lifecycle

```mermaid
flowchart LR
  Req[Request] --> Helmet[helmet headers]
  Helmet --> Log[pino: request id + log line]
  Log --> Route["/api/v1/... route"]
  Route --> Limit["rate limit guard: per IP"]
  Limit --> Guard["auth guard: user + tenant"]
  Limit -- too many --> Filter
  Guard --> Can["authorization guard: @Can()"]
  Can --> Pipe[Zod validation pipe]
  Can -- not allowed --> Filter
  Guard -- no valid token --> Filter
  Pipe --> Handler
  Handler --> Wrap["ResponseInterceptor: { data }"]
  Pipe -- invalid --> Filter
  Handler -- throws --> Filter["ExceptionsFilter: { error }"]
```

1. helmet sets security headers on every response.
2. pino assigns the request id and logs one line when the response finishes, with the user and tenant ids when someone is signed in.
3. The route resolves under `/api/v1`. Unknown routes go straight to the filter as `NOT_FOUND`.
4. The rate limit guard refuses an IP address that sends too many requests, see [Rate limits](#rate-limits).
5. The auth guard requires a valid access token unless the route is `@Public()`, and sets the current tenant.
6. The authorization guard checks the route's `@Can()` rule. A route that declares none is refused.
7. The validation pipe checks any parameter declared with `{ schema }`.
8. The interceptor wraps the handler's return value in `{ data }`, or `{ data, meta }` for a `Page`, unless the handler is marked `@RawResponse()`.
9. Anything thrown ends in `ExceptionsFilter`, which writes `{ error: { code, message, details? } }` and logs 5xx errors.

## Configuration

`apps/api/.env`, validated by `src/core/config/env.ts`:

| Variable       | Default       | Notes                                                                                                |
| -------------- | ------------- | ---------------------------------------------------------------------------------------------------- |
| `NODE_ENV`     | `development` | `development`, `test` or `production`. Swagger is off in production; pretty logs only in development |
| `PORT`         | `3000`        |                                                                                                      |
| `LOG_LEVEL`    | `info`        | pino level; tests run with `silent`                                                                  |
| `TRUST_PROXY`  | `0`           | how many proxies sit in front of the api, see [Rate limits](#rate-limits)                            |
| `JWT_SECRET`   | (required)    | signs access tokens, at least 32 characters. Changing it signs everyone out                          |
| `DATABASE_URL` | (required)    | `postgres://` or `postgresql://` URL. e2e tests point it at `easyhisaab_test`                        |
| `REDIS_URL`    | (required)    | `redis://` or `rediss://` URL, holds the job queues. e2e tests use Redis database 1                  |

## API docs

Swagger UI at `/api/docs`, raw OpenAPI at `/api/docs-json`. The Authorize button keeps the bearer token across reloads.

## Database

```mermaid
flowchart LR
  App["Nest app (TypeOrmModule, autoLoadEntities)"] --> Opts[databaseOptions]
  CLI["TypeORM CLI (dist/core/database/data-source.js)"] --> Opts
  Opts --> PG[(PostgreSQL 18)]
```

- `databaseOptions()` holds the settings both the app and the migration CLI use: the URL, the snake_case naming strategy and error-only SQL logging.
- The app finds entities through `forFeature()` registrations. The CLI finds them by globbing `dist/**/*.entity.js`, and migrations from `dist/migrations`.
- `AppEntity` gives every table `id` (UUIDv7, `DEFAULT uuidv7()`), `created_at`, `updated_at` and `deleted_at`, all timestamps with time zone.

## Pagination

Every list takes `?limit=` (1 to 100, default 50) and `?cursor=`, and answers:

```json
{ "data": [], "meta": { "nextCursor": "01a2ac22-1afc-7ec9-a189-7876994c9686" } }
```

- The client sends `nextCursor` back as `cursor` to get the next page, with the same filters. It is null on the last page.
- Most lists are in creation order, and their cursor is the id of the last row. Ids are UUIDv7, so id order is creation order, and rows added while someone reads never repeat or push out others.
- `TenantRepository.findPage()` does the work. It reads one row more than the limit to know whether another page follows.
- Lists sorted by name use `namePageQuerySchema` and `findPageByName()`. Their cursor holds the last name and id, encoded as one string, so clients treat every cursor as opaque. A row renamed while someone reads can move to a page they have already passed.
- There is no total count, since counting a large table is slow.

## Rate limits

`@nestjs/throttler` counts requests per IP address, for each route on its own.

| Route                                      | Requests a minute |
| ------------------------------------------ | ----------------- |
| `POST /auth/login`, `POST /invites/accept` | 10                |
| `POST /signup`                             | 5                 |
| `GET /products`, `POST /stock-movements`   | 120               |
| Health checks                              | no limit          |
| Every other route                          | 20                |

- Over the limit, the route answers 429 `TOO_MANY_REQUESTS` to that address for one minute. The `Retry-After` header holds the seconds left.
- Other responses carry `X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset`.
- Login also has a limit per email, see [Failed logins](#failed-logins).
- Counts live in memory: a restart clears them, and each copy of the api would count on its own. They move to Redis when a second copy runs.
- `TRUST_PROXY` must match the number of proxies in front of the api, the web app's server included. Too low and everyone behind a proxy shares one limit; too high and a client can fake its address with `X-Forwarded-For`.

## Idempotency keys

A client that gets no answer, for example because the connection dropped, can't know whether its request worked. With an `Idempotency-Key` header it can send the request again and never create the same thing twice. Built on `@nestjs/idempotency`.

```mermaid
flowchart LR
  Req["POST with a key"] --> Seen{"key seen before?"}
  Seen -- no --> Run["run it, save the answer"]
  Seen -- "yes, finished" --> Same["send the first answer again"]
  Seen -- "yes, still running" --> Wait["409, try again in a second"]
```

- `POST /categories`, `POST /products`, `POST /suppliers` and `POST /stock-movements` accept it. It is optional: without it, they work as usual.
- The client makes a new key, such as a UUID, for each thing it creates, and sends the same one when it retries. Keys last 24 hours and belong to one user.
- A repeated answer has the header `Idempotent-Replayed: true`. Nothing runs again, so there is no second audit log entry.
- Only successes are kept. After an error the same key can be used again, with a corrected body too.
- `PostgresIdempotencyStore` keeps the keys in `idempotency_keys`. Expired ones are deleted whenever a key is used.
- If the api stops in the middle of a request, its key is free again after a minute. When the row was already saved, the retry gets an error such as `SKU_TAKEN` instead of the first answer.
- Signup and invites don't accept a key, because their answers hold tokens that must not be stored.

| Error                         | When                                                                  |
| ----------------------------- | --------------------------------------------------------------------- |
| 409 `IDEMPOTENCY_KEY_IN_USE`  | the first request is still running; `Retry-After` says when to retry  |
| 422 `IDEMPOTENCY_KEY_REUSED`  | the key was already used for a different request                      |
| 400 `IDEMPOTENCY_KEY_INVALID` | the key is longer than 255 characters or has characters outside ASCII |

## Background jobs

Work that nobody has to wait for runs in jobs. Built on `@nestjs/bullmq`, which keeps the queues in Redis.

```mermaid
flowchart LR
  Request["a request saves its change"] --> Queue["queue in Redis"]
  Clock["schedule, also in Redis"] --> Queue
  Queue --> Worker["worker, inside the api"]
  Worker -- "RequestContext.run({ tenantId })" --> Service
```

- The worker runs in the same process as the api. With several copies of the api, each job still runs once.
- A job that fails is tried 5 times, waiting longer each time. Every failure is logged, and after the last one the job is kept in Redis to look into.
- A request adds its job after its change is saved, and never waits for Redis. When Redis is down the request still works, the error is logged, and a nightly job makes up for what was lost. `/health/ready` does not check Redis for the same reason.
- A job can run twice, so running it again must change nothing.
- A scheduled job adds one job for each business, so a failure in one does not touch the others.
- A scheduled run that comes due while the api is off is skipped, not run later.

## Health

| Route                      | Checks                       | Fails with                                                |
| -------------------------- | ---------------------------- | --------------------------------------------------------- |
| `GET /api/v1/health/live`  | nothing, the process answers | never, if it answers                                      |
| `GET /api/v1/health/ready` | database ping                | `503`, Terminus body with the failing check marked `down` |

Both return Terminus' own JSON instead of `{ data }`, so platforms and monitors can read them.

## Multi-tenancy

Shared tables with a `tenant_id` column on every tenant-scoped table, filtered in one place: `TenantRepository`.

```mermaid
flowchart LR
  MW["middleware: new RequestContext per request"] --> Guard["JwtAuth or job: setTenantId()"]
  Guard --> Service["module service"]
  Service --> Repo["TenantRepository: adds tenant_id to every query"]
  Repo --> PG[(PostgreSQL)]
```

- **`RequestContext`** keeps the current tenant, user and request id in `AsyncLocalStorage`. A middleware gives each request a context with only its request id; whatever learns the tenant calls `setTenantId()`. Jobs use `RequestContext.run({ tenantId }, fn)`. Reading `RequestContext.tenantId` with none set throws, which the client sees as a 500, so a missing tenant never means "all tenants".
- **`TenantScopedEntity`** extends `AppEntity` with an indexed `tenant_id` and a foreign key to `tenants`.
- **`TenantRepository`** wraps a TypeORM repository:

  | Method                     | Tenant handling                                                                                         |
  | -------------------------- | ------------------------------------------------------------------------------------------------------- |
  | `find`, `findOne`, `count` | adds `tenantId` to the where (to each branch of an or-list), overriding any given one                   |
  | `insert(data)`             | sets `tenantId` from the context; an existing id is `409 ALREADY_EXISTS`, never updated                 |
  | `update(id, patch)`        | `WHERE id AND tenant_id AND deleted_at IS NULL`; `id` and `tenantId` are stripped; else `404 NOT_FOUND` |
  | `softDelete(id)`           | same where; else `404 NOT_FOUND`                                                                        |

  Every write also adds an [audit log](#audit-log) entry in the same transaction.

  `transaction()` runs several steps together, `findAndLock(ids)` holds rows until it ends, and `sumBy()` adds up a column. All of them stay within the tenant.

  `findPage` reads one page of a list the same way as `find`, see [Pagination](#pagination).

  `createQuery(alias)` starts a query builder for totals that `find` can't express. It reads from a subquery that holds only the tenant's rows, so a later `.where()` can't drop the tenant filter. To join a second table, give it its own `createQuery()`.

  There is no `save()`: TypeORM's `save()` finds rows by id alone, so it could overwrite another tenant's row.

- **Modules** register entities with `TenancyModule.forFeature([Entity])` and inject `@InjectTenantRepository(Entity)`. A lint rule stops `src/modules/**` from importing `@nestjs/typeorm` or `Repository`, `DataSource` and `EntityManager` from `typeorm`.
- **Core** reads `users` with a plain repository on purpose: signup and login run before a tenant is known.

```mermaid
erDiagram
  tenants ||--o{ users : has
  tenants ||--o{ invites : has
  tenants ||--o{ audit_logs : has
  users ||--o{ audit_logs : "makes changes"
  users ||--o{ refresh_token_families : "logs in"
  refresh_token_families ||--o{ refresh_tokens : has
  tenants {
    uuid id PK
    text name
    char currency
  }
  users {
    uuid id PK
    uuid tenant_id FK
    text email
    text name
    user_role role
    text password_hash
  }
  invites {
    uuid id PK
    uuid tenant_id FK
    text email
    user_role role
    text token_hash
    timestamptz expires_at
    timestamptz accepted_at
  }
  audit_logs {
    uuid id PK
    uuid tenant_id FK
    uuid user_id FK
    audit_action action
    text entity
    uuid entity_id
    jsonb changes
    text request_id
  }
  refresh_token_families {
    uuid id PK
    text key
    uuid user_id FK
    timestamptz expires_at
    timestamptz revoked_at
  }
  refresh_tokens {
    uuid id PK
    text token_hash
    uuid family_id FK
    timestamptz expires_at
    timestamptz used_at
    jsonb claims
  }
```

- A tenant is one business. Its `currency` (ISO 4217, `PKR` by default) applies to all its money columns.
- Each user belongs to one tenant. Emails are unique across all tenants, so login needs only email and password. The unique index skips soft-deleted users.
- `role` is a Postgres enum: `owner`, `manager`, `staff`.
- `password_hash` is scrypt from `@nestjs/authentication`'s `PasswordHasher` and is left out of normal selects.

### Signup

`POST /api/v1/signup` with `{ businessName, currency?, name, email, password }` creates the tenant and its owner in one transaction and returns both with an access token and the refresh cookie (201), so the owner is signed in right away. `currency` is an ISO 4217 code from the runtime's list (`Intl.supportedValuesOf('currency')`), `PKR` when left out, and fixed from then on. The email is trimmed and lowercased. A taken email returns 409 `EMAIL_TAKEN`; the unique index decides, so two signups at once can't both get the same email.

## Auth

Built on `@nestjs/authentication`. Its global guard protects every route; `@Public()` opts one out (health, signup, login, refresh, logout, accepting an invite).

```mermaid
flowchart LR
  Login["POST /auth/login or /signup"] -- access token --> Client
  Client -- "Authorization: Bearer" --> Guard[AuthenticationGuard]
  Guard --> JwtAuth["JwtAuth: load the user by id"]
  JwtAuth --> Ctx["RequestContext.setTenantId()"]
  Ctx --> Handler["handler: @CurrentUser()"]
```

| Route                       | Returns                                                      |
| --------------------------- | ------------------------------------------------------------ |
| `POST /api/v1/auth/login`   | `{ accessToken, expiresIn, user }` and the refresh cookie    |
| `POST /api/v1/auth/refresh` | `{ accessToken, expiresIn }` and a new cookie                |
| `POST /api/v1/auth/logout`  | 204, ends the login the cookie belongs to, clears the cookie |
| `GET /api/v1/auth/me`       | `{ user, tenant }`                                           |

- The access token is an HS256 JWT that lasts 15 minutes and holds only the user id. `JwtAuth` loads the user on every request, so a deleted user is locked out at once and the tenant always comes from the database.
- A wrong password and an unknown email both return 401 `INVALID_CREDENTIALS` and take the same time. A missing, invalid or expired token returns 401 `UNAUTHENTICATED`.

### Failed logins

- After 10 failed logins for one email, from any IP address, login answers 429 `TOO_MANY_LOGINS` for that email until 15 minutes after the first one. `details.retryAfterSeconds` holds the wait.
- The right password is refused too, otherwise a bot could keep guessing. Trying again doesn't make the wait longer, and people who are already signed in are not affected.
- A login that works sets the count back to zero.
- Unknown emails are limited the same way, so the answer doesn't reveal which emails exist.
- Someone can block a login for a while by typing wrong passwords. That is why it is a short wait and never a lock.
- Counts live in memory, like the [rate limits](#rate-limits).

### Refresh tokens

```mermaid
flowchart LR
  Login["login or signup"] -- "cookie: token 1" --> R1["refresh"]
  R1 -- "cookie: token 2" --> R2["refresh"]
  R1 -. "token 1 used again" .-> Revoked["whole login revoked"]
```

- The refresh token lives only in the `refresh_token` cookie: httpOnly, `SameSite=Strict`, path `/api/v1/auth`, `Secure` in production. It is never in a response body.
- Each token works once and lasts 30 days. A refresh returns a new one, up to 90 days after the login.
- A used token that comes back means it was copied, so the whole login is revoked. Two refreshes at the same time look the same, so a client must send one at a time, across browser tabs too.
- A missing, unknown, expired, revoked or reused token, or a deleted user, returns 401 `REFRESH_TOKEN_INVALID`.
- Logout ends one login. An access token already issued keeps working until it expires, at most 15 minutes.
- `refresh_token_families` has one row per login and `refresh_tokens` one per token, stored as a SHA-256 hash. `PostgresRefreshTokenStore` reads and writes them for the package's `TokenService`. Expired logins are hard-deleted whenever a token is saved.

## Roles

Built on `@nestjs/authorization`. A policy is a class whose methods answer "may this user do this?"; `@Can(Policy, 'method')` puts the check on a route. Its guard runs after the authentication guard and refuses any route without `@Can()`, `@Can.Anyone()` or `@Public()`, so a forgotten check closes the route instead of opening it. A user who is not allowed gets 403 `FORBIDDEN`.

| Action                           | Owner | Manager | Staff |
| -------------------------------- | ----- | ------- | ----- |
| See pending invites              | yes   | yes     | no    |
| Invite or cancel a staff         | yes   | yes     | no    |
| Invite or cancel a manager       | yes   | no      | no    |
| List users                       | yes   | yes     | no    |
| Change a role (manager or staff) | yes   | no      | no    |
| Remove a staff                   | yes   | yes     | no    |
| Remove a manager                 | yes   | no      | no    |
| Read the audit log               | yes   | no      | no    |
| See categories and products      | yes   | yes     | yes   |
| See cost prices                  | yes   | yes     | no    |
| Add, change, delete either       | yes   | yes     | no    |
| Record sales, customer returns   | yes   | yes     | yes   |
| Record other stock movements     | yes   | yes     | no    |
| See the stock history            | yes   | yes     | no    |
| See and manage suppliers         | yes   | yes     | no    |
| See low-stock alerts             | yes   | yes     | no    |
| See daily summaries              | yes   | yes     | no    |

The rules about people are in `UserPolicy` (`src/core/users/user.policy.ts`). Each business has exactly one owner, the account that signed up; nobody can be invited as an owner, and the owner can't be changed or removed.

### Users

| Route                      | Returns                                                              |
| -------------------------- | -------------------------------------------------------------------- |
| `GET /api/v1/users`        | everyone in the business, oldest first, [paged](#pagination)         |
| `PATCH /api/v1/users/:id`  | the user with their new role. Body: `{ role }`, `manager` or `staff` |
| `DELETE /api/v1/users/:id` | 204; the user is locked out                                          |

- A new role applies from the user's next request, since `JwtAuth` loads the user each time.
- Removing a user is a soft delete that also ends all their logins. Their email can be invited or sign up again, which creates a new account.
- Another business's user is 404.

### Invites

```mermaid
flowchart LR
  Create["POST /invites"] -- "token, shown once" --> Inviter
  Inviter -- "shares it" --> Person["invited person"]
  Person -- "token, name, password" --> Accept["POST /invites/accept"]
  Accept --> User["new user, can log in"]
```

| Route                         | Returns                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------------------ |
| `POST /api/v1/invites`        | `{ id, email, role, expiresAt, token }` (201)                                              |
| `GET /api/v1/invites`         | the invites that can still be accepted, newest first, without tokens, [paged](#pagination) |
| `DELETE /api/v1/invites/:id`  | 204; the token stops working                                                               |
| `POST /api/v1/invites/accept` | the new user (201). Public, and signs nobody in                                            |

- No email is sent. The token is in the create response only and is stored as a SHA-256 hash.
- An invite lasts 7 days and works once. The business, email and role come from the invite, never from the person accepting it.
- Inviting the same email again replaces the pending invite, so only the newest token works. That needs the same permission as cancelling the old one.
- An email that already has an account, in any business, returns 409 `EMAIL_TAKEN`, both when inviting and when accepting.
- An unknown, used, cancelled or expired token returns 400 `INVITE_INVALID`. Another business's invite is 404.

## Audit log

Who changed what, and when. `TenantRepository` records every insert, update and delete by itself, so a feature has nothing to call.

```mermaid
flowchart LR
  Service["any service"] --> Repo["TenantRepository: insert, update, softDelete"]
  Repo -- "same transaction" --> Row["the changed row"]
  Repo -- "same transaction" --> Log["audit_logs row"]
```

`GET /api/v1/audit-logs` lists the entries of the business, newest first and [paged](#pagination), to the owner only. `entity`, `entityId` and `userId` narrow it down.

```json
{
  "id": "...",
  "user": { "id": "...", "name": "Ali" },
  "action": "updated",
  "entity": "User",
  "entityId": "...",
  "changes": { "role": { "from": "staff", "to": "manager" } },
  "requestId": "...",
  "createdAt": "2026-12-25T09:30:00.000Z"
}
```

- The change and its entry are saved together or not at all.
- `changes` holds only the fields that changed. A created row has `from: null` everywhere, a deleted one `to: null`. An update that changes nothing adds no entry.
- Columns marked `select: false` (password and token hashes) are never recorded, so an update of only such a column adds no entry.
- `user` is null when a background job made the change. Removed users still show by name.
- Accepting an invite does not go through `TenantRepository`, so it calls `recordChange()` itself, with the new user as the one who did it. Signup, logins and logouts are not recorded.
- No route or code edits or deletes entries, and they are kept forever.

## Catalog

`src/modules/catalog` holds what a business sells. Everyone in the business can see it; owners and managers change it (`CatalogPolicy`).

### Categories

| Route                           | Returns                                                                 |
| ------------------------------- | ----------------------------------------------------------------------- |
| `GET /api/v1/categories`        | `{ id, name }` for every category, sorted by name, [paged](#pagination) |
| `POST /api/v1/categories`       | the new category (201). Body: `{ name, id? }`                           |
| `PATCH /api/v1/categories/:id`  | the renamed category. Body: `{ name }`                                  |
| `DELETE /api/v1/categories/:id` | 204                                                                     |

- Categories are one flat list, with no sub-categories.
- A name is unique within the business, ignoring upper and lower case; a taken one is 409 `CATEGORY_NAME_TAKEN`. The column is `citext`, which also makes sorting ignore case.
- Deleting is a soft delete, and the name can then be used again. A category that still has products is 409 `CATEGORY_IN_USE`. Saving a product holds its category for that moment, so the two can't slip past each other.

### Products

| Route                         | Returns                                                                                      |
| ----------------------------- | -------------------------------------------------------------------------------------------- |
| `GET /api/v1/products`        | products sorted by name, [paged](#pagination)                                                |
| `GET /api/v1/products/:id`    | one product                                                                                  |
| `POST /api/v1/products`       | the new product (201)                                                                        |
| `PATCH /api/v1/products/:id`  | the changed product. Only the fields sent are changed; `null` clears the barcode or category |
| `DELETE /api/v1/products/:id` | 204. A soft delete that frees the SKU and barcode. Only without stock                        |

| Field                    | Rule                                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------------------- |
| `name`                   | required                                                                                       |
| `sku`                    | required, unique in the business ignoring case, else 409 `SKU_TAKEN`                           |
| `barcode`                | optional, unique in the business when set, else 409 `BARCODE_TAKEN`                            |
| `unit`                   | `piece`, `box`, `pack`, `kg`, `g`, `litre`, `ml` or `metre`                                    |
| `costPrice`, `salePrice` | whole numbers in paisa. Staff never get `costPrice`, since it shows the profit                 |
| `reorderLevel`           | 0 by default, up to 3 decimals. A fraction of a piece, box or pack is 400 `QUANTITY_NOT_WHOLE` |
| `categoryId`             | optional. One that doesn't exist in the business is 400 `CATEGORY_NOT_FOUND`                   |

- `?search=` finds part of the name or SKU, `?barcode=` an exact barcode, `?categoryId=` one category. They can be combined.
- Prices and quantities are plain JSON numbers. Postgres sends `bigint` and `numeric` as strings, and `numberTransformer` turns them back.
- `stock` is how much there is now, in the product's unit, and staff see it too. It is read only: it is added up from the [stock ledger](#stock-ledger) on every read.
- A product with stock can't be deleted, 409 `PRODUCT_HAS_STOCK`. At zero it can, and its history stays.
- The unit can't change once the product has movements, 409 `PRODUCT_UNIT_LOCKED`, since the quantities in the history would mean something else.

## Suppliers

`src/modules/suppliers` holds who the business buys from. Only owners and managers see it (`SupplierPolicy`), since suppliers are as private as cost prices.

| Route                          | Returns                                                                                        |
| ------------------------------ | ---------------------------------------------------------------------------------------------- |
| `GET /api/v1/suppliers`        | suppliers sorted by name, [paged](#pagination). `?search=` finds part of the name or phone     |
| `GET /api/v1/suppliers/:id`    | one supplier                                                                                   |
| `POST /api/v1/suppliers`       | the new supplier (201). Body: `{ name, phone?, email?, address?, notes?, id? }`                |
| `PATCH /api/v1/suppliers/:id`  | the changed supplier. Only the fields sent are changed; `null` clears any of them but the name |
| `DELETE /api/v1/suppliers/:id` | 204. A soft delete that frees the name                                                         |

- A name is unique within the business, ignoring upper and lower case; a taken one is 409 `SUPPLIER_NAME_TAKEN`.
- The phone number is kept as typed, so a search has to match its spaces and dashes too.
- A supplier is not linked to products. Purchases will show who supplied what.

## Stock ledger

`src/modules/stock` records every change to the stock as a movement. The stock of a product is the sum of its movements, never a stored number that gets overwritten.

| Route                          | Returns                                                                                                    |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `POST /api/v1/stock-movements` | the new movements (201). Body: `{ type, supplierId?, note?, lines }`                                       |
| `GET /api/v1/stock-movements`  | the history, newest first, [paged](#pagination). `?productId=`, `?supplierId=` and `?type=` narrow it down |

| Type              | Stock      | Also takes                                                  | Who               |
| ----------------- | ---------- | ----------------------------------------------------------- | ----------------- |
| `purchase`        | up         | `unitPrice` on each line, what one unit cost; `supplierId?` | owner and manager |
| `sale`            | down       |                                                             | everyone          |
| `customer_return` | up         |                                                             | everyone          |
| `supplier_return` | down       | `supplierId?`                                               | owner and manager |
| `adjustment`      | either way | `note`, required. A `quantity` below zero takes stock out   | owner and manager |

```mermaid
flowchart LR
  Lock["lock the products"] --> Sum["add up their stock"]
  Sum -- enough --> Add["insert the movements"]
  Sum -- short --> No["409 STOCK_INSUFFICIENT, nothing saved"]
```

- One request has 1 to 100 lines, `{ productId, quantity }`, each for a different product. All are saved or none, and they share a `batchId`.
- Stock never goes below zero. The products stay locked until the movements are saved, so two sales of the last item can't both succeed. They are always locked in id order, so two requests can't wait for each other.
- `STOCK_INSUFFICIENT` lists every product that is short in `details`, with what is available.
- A sale is saved with the product's sale price at that moment, so later price changes don't rewrite history. A purchase doesn't change the product's cost price.
- A field that doesn't belong to the type, such as a price on a sale, is refused instead of ignored.
- Movements are never edited or deleted. A mistake is fixed with an adjustment.
- Each movement also gets an [audit log](#audit-log) entry, saved in the same transaction.
- Only owners and managers see the history (`StockPolicy`), because it shows costs and suppliers. Deleted products, suppliers and users still show by name.

## Low-stock alerts

`src/modules/low-stock` warns when a product runs low. An alert opens when the stock is at or below the product's `reorderLevel`, and closes by itself when it is above it again or the product is deleted.

`GET /api/v1/low-stock-alerts` lists the open alerts, newest first and [paged](#pagination), to owners and managers. `?status=closed` lists past ones.

- A product has at most one open alert. Running low again later opens a new one.
- `stock` and `reorderLevel` are the values when the alert opened. The stock now is on the product.
- With the default reorder level of 0, the alert means the product is sold out. A product that never had stock gets none.
- A [job](#background-jobs) checks a product after its stock or reorder level changes or it is deleted, usually within a second. Every product is checked again at 03:00 in Pakistan.
- The check locks the products like a sale does, so it never decides on an old stock.
- Alerts are in the [audit log](#audit-log) without a user, since a job writes them. No emails are sent yet.

## Daily summaries

`src/modules/daily-summary` saves one row for each business and day, just after the day is over.

`GET /api/v1/daily-summaries` lists them, newest first and [paged](#pagination), to owners and managers.

| Field              | Meaning                                                                           |
| ------------------ | --------------------------------------------------------------------------------- |
| `day`              | such as `2026-12-31`                                                              |
| `salesCount`       | sales recorded; one with several products counts once                             |
| `salesValue`       | what they sold for, in paisa                                                      |
| `purchasesValue`   | what the purchases cost, in paisa                                                 |
| `stockValue`       | all stock at the end of the day, at cost price, in paisa                          |
| `lowStockProducts` | products at or below their reorder level at the end of the day, sold out included |

- A day runs from midnight to midnight in Pakistan, for every business.
- Returns are not taken off `salesValue` or `purchasesValue`, since a return is recorded without a price.
- Quantities are not added up, because pieces and kilos have no common total.
- The [job](#background-jobs) runs at 00:05 and again every hour. The later runs only add what is missing, for example after the api was off at midnight. When it is off for a whole day, the day before stays missing.
- A late job still uses the stock as it was at midnight, but the cost prices and reorder levels of that moment.
- A saved day is never changed, and a unique index allows one row for each day.
- Days before this feature, or before the business signed up, are not filled in.
