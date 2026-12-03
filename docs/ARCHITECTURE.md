# Architecture

## Shape of the system

A single Node process serves both the API and the frontend:

```
server.ts
  └── createApiApp()                Express application (src/server/app.ts)
        ├── /api/*                  JSON API (routes → services → Drizzle → PostgreSQL)
        └── Vite middleware         Dev: on-the-fly React build
            or dist/ static files   Production build + SPA fallback
```

Each module is layered:

| Layer | Location | Responsibility |
| --- | --- | --- |
| Route | `src/server/routes/*.ts` | HTTP verbs/paths, middleware order, status codes |
| Validation | `src/server/validation/*.ts` | Zod schemas for params, query and bodies |
| Service | `src/server/services/*.ts` | Business rules, RBAC scoping, transactions, SQL |
| Data | `src/db/schema.ts` | Drizzle table/enum/constraint definitions |
| Utilities | `src/server/utils/*` | Errors, cookies, hashing, audit append, CSRF |

Routers and services receive the database handle (`NodePgDatabase`) as a parameter, defaulting to the
shared pool. Tests therefore run the real app against an isolated PostgreSQL schema without touching
production data. `createApiApp({ database, pgPool })` also lets test suites substitute the pool used
by `/api/ready`.

## Request lifecycle

1. **Request logging** — one structured JSON line per `/api` request with method, path (no query
   string), status, duration and a correlation id (`X-Request-Id`). No headers, cookies or bodies.
2. **Security headers** — `X-Content-Type-Options: nosniff`, `Referrer-Policy`,
   `Permissions-Policy`, and in production `HSTS` plus a Content-Security-Policy.
   `Cache-Control: no-store` is set for `/api`. `X-Frame-Options` is deliberately omitted and the CSP
   uses `frame-ancestors *` so the app can be embedded in a preview host. Production CSP:
   `script-src 'self'` (the theme bootstrap is an external file), `style-src 'self' 'unsafe-inline'`
   for React/Tailwind inline styles, fonts only from Google Fonts, `object-src 'none'`.
   Dev mode sends no CSP because Vite injects inline scripts and an HMR socket.
3. **Body parsing** — JSON and urlencoded, 100 kB limit; malformed JSON becomes
   `400 INVALID_JSON`.
4. **Health probes** — `/api/health` (process) and `/api/ready` (`SELECT 1`).
5. **CSRF / origin guard** — for `POST/PUT/PATCH/DELETE` under `/api`, the Origin (or Referer) header
   must match the request host or `APP_URL`. Cookie-authenticated requests with neither header must
   send `X-Requested-With: XMLHttpRequest`.
6. **Routers** — per-module sub-routers; `/api/auth` first, then domain routers.
7. **Unknown `/api` path** — JSON `404 NOT_FOUND`.
8. **Central error handler** — `ZodError` → `400 VALIDATION_ERROR` with per-field details,
   `AppError` → its status/code, oversized payload → `413`, anything else → logged server-side as
   `unhandled_api_error` and returned as a generic `500` with the request id (no stack traces or SQL
   text).

Static assets and the SPA fallback are mounted **after** the API app, so `/api/*` never falls through
to `index.html`.

## Authentication and sessions

- Passwords: scrypt (`N=16384, r=8, p=1`, 64-byte key) with 16-byte random salts, encoded as
  `scrypt$N=…,r=…,p=…$salt$hash`; verification uses `crypto.timingSafeEqual`.
  Policy: 10–128 characters with lower-case, upper-case and a number or symbol.
- Login equalises timing for unknown emails with a precomputed dummy hash and always returns the same
  message for bad email/password.
- Sessions: 32-byte random tokens delivered in the `karyasetu_sid` HttpOnly cookie
  (`SameSite=Lax` on HTTP, `SameSite=None; Secure; Partitioned` behind HTTPS). Only the SHA-256 hash
  is persisted. TTL is 24 hours; `verifySession` requires `revoked_at IS NULL`, an unexpired
  timestamp and an active user.
- Logout revokes the current session and clears the cookie. Bearer tokens are also accepted for API
  clients.

## Account lifecycle

Administrators manage accounts through `/api/users` (`createAccount`, `updateAccount`,
`setAccountActive`, `issuePasswordReset` in `accountService.ts`).

- **Creation** requires either an explicit password (policy-checked) or issues a one-time reset
  grant. When no password is supplied the stored hash is an unusable random secret that is never
  revealed; there is no default password.
- **Employee links** must exist, must not be archived and must not already belong to another account.
  Account and employee checks run under a transaction-scoped advisory lock.
- **Role/isActive guards** prevent removing the last active administrator and prevent
  self-disable. Disabling revokes every session for that account.
- **Password resets** are administrator-issued, 60-minute, single-use grants. Only the SHA-256 hash is
  stored; the raw token is returned once in the API response (never logged or audited). Redemption is
  public, failure-limited, row-locked to prevent concurrent reuse, and revokes all existing sessions.
  Invalid and expired grants receive the same generic message.
- Every action is audited without credentials, hashes or tokens.

## Rate limiting

`FailureRateLimiter` counts *failures* per key with a fixed window. Sign-in keys are `IP + email`
(10 failures / 15 min); reset redemption keys are per client address. Successes reset the counter and
validation errors do not count, so legitimate users are unaffected.

State lives behind `RateLimitStore` (async `get`/`set`/`delete`, optional `pruneExpired`). The default
is an in-process `InMemoryRateLimitStore`. Passing `createApiApp({ rateLimitStore })` swaps in a
shared adapter; a real adapter must perform each operation atomically (for example a Redis `INCR` with
`PEXPIRE` in a script) because concurrent instances otherwise race. No shared infrastructure is
provisioned in this project, so production deployments rely on this boundary plus edge limiting.

## Logging

`src/server/utils/logger.ts` emits JSON lines (`timestamp`, `level`, `service`, `event`, fields). It
never receives headers, cookies, bodies or query strings, and `redactForLog` removes
password/token/secret/session/note/energy/hash keys while `scrubLogText` removes scrypt hashes and
long credential-shaped strings from free text. Unexpected errors are logged with their request id and
a scrubbed message; 5xx responses expose only the request id. `LOG_LEVEL` controls verbosity (default
`debug` in development, `info` in production).

## Session lifecycle

Sessions are hashed, revocable and expire after 24 hours. `cleanupStaleSessions` deletes only rows that
ended at least `SESSION_RETENTION_DAYS` (default 7) ago — expired sessions and sessions revoked before
the cutoff — in one conditional `DELETE`. Active sessions (`expires_at` in the future) can never
match, negative retention is clamped to zero, and the idempotent statement makes concurrent sweeps
safe. Cleanup runs at startup, every six hours, and on demand via `npm run db:cleanup-sessions`.

## Authorization model

| Role | Scope |
| --- | --- |
| `admin` | Organisation-wide read/write, moderation, permanent deletion, audit history |
| `manager` | Read/write restricted to their own department (via the employee link) |
| `employee` | Own records only, plus organisation-wide read of open opportunities and approved recognition |

Enforcement happens in three places, all in `src/server/middleware/auth.ts`:

- `requireRole(...)` — coarse role gates on routes.
- `requireEmployeeOwnershipOrRole(param)` — employees may only address their own employee IDs.
- `requireManagerScope(resolveDepartmentId)` — managers must resolve to their assigned department.

Services additionally re-scope every query (department filters for managers, self filters for
employees) so a missing route guard cannot expose cross-scope rows. This is what the IDOR tests in
`tests/*` exercise.

## Privacy rules

- Workload check-ins are voluntary and carry `privacy_level`:
  - `manager_visible` — energy and note visible to the owner, their managers and admins.
  - `aggregate_only` — energy and note are redacted for **everyone except the owner**, including
    admins (`enforceWorkloadCheckinPrivacy`).
- Aggregate workload analytics are suppressed below **3 distinct non-archived contributors** per
  scope/week; individual contributor identities are never part of aggregate payloads.
- Employee list/profile payloads exclude private manager notes for non-privileged roles; archived
  employees are hidden by default.
- Audit payloads are sanitised with a deny-list (password, token, secret, session, private note,
  energy level…) before insert, and audit rows are never exposed to non-admin roles.

## Audit trail

`appendAuditLog(executor, input)` is the only write path; there is no update or delete helper.
Business mutations append inside the same transaction as the change, so a rollback also rolls back
the audit entry. Deletion endpoints record a snapshot before removing the row.

Migration `0001_audit_logs_append_only.sql` adds a `BEFORE UPDATE OR DELETE` trigger that:

- rejects every `DELETE`;
- rejects changing any column;
- permits only the foreign-key action that clears `actor_user_id` when a user account is deleted
  (the historical `actor_email` / `actor_role` / payload stay intact).

## Configuration and lifecycle

- `src/server/config/env.ts` resolves `SQL_*`, pool size, `PORT` and `HOST`, and returns a list of
  problems without values. Production refuses to start with missing/invalid database configuration;
  development only warns so the frontend shell can run without a database.
- `server.ts` normalises `NODE_ENV=production` when started with `--production` (cross-platform
  `npm start`), serves `dist/`, and handles `SIGTERM`/`SIGINT` by stopping the listener, draining the
  PostgreSQL pool and exiting (10-second forced-exit timeout).
- `src/db/index.ts` caches the pool on `globalThis` (hot reload safe) and exposes `closePool()`.

## Frontend architecture

- `App.tsx` composes `AppProvider` and a small History-API router (`src/lib/router.ts`). Route
  resolution lives in `src/lib/routeGuard.ts`: `/` is always the public landing page, `/login` is the
  sign-in screen (authenticated visitors are redirected to `/dashboard`), and the eight module paths
  require a verified session. Unauthenticated module visits redirect to `/login`; unknown paths fall
  back to `/` or `/dashboard`.
- `AppProvider` owns theme, role, session state, backend status and toasts. It calls `/api/auth/me`
  on load, revalidates on focus/visibility after a minute and every five minutes while signed in, and
  clears the client session on a 401 so the route guards return the visitor to `/login`. Transient
  network failures do not sign a user out.
- The public page lives in `src/landing/` (React components for the downloaded design, scoped CSS,
  GSAP/ScrollTrigger motion and a Three.js architectural canvas that disposes its renderer on
  unmount). Dashboard modules are lazy-loaded and render the labelled preview dataset from
  `src/data/preview.ts`; `src/lib/api.ts` is the typed client for every existing endpoint, so those
  views can be switched over incrementally.
- Access control is enforced by the API. The frontend additionally hides or locks restricted modules
  and shows an access gate on a direct URL, mirroring the backend RBAC policy.
- Shared UI lives in `components/ui/primitives.tsx`, charts in `components/charts/`, and motion
  helpers (`Reveal`, `Stagger`, `CountUp`) respect `prefers-reduced-motion`.
