# Deployment

## Prerequisites

- Node.js ≥ 22.6
- PostgreSQL 14+ reachable from the server
- A TLS-terminating reverse proxy (or platform ingress) in front of the app

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `SQL_HOST` | yes | Database host (or Cloud SQL socket directory) |
| `SQL_DB_NAME` | yes | Database name |
| `SQL_USER` | yes | Runtime database user |
| `SQL_PASSWORD` | yes | Runtime database password |
| `SQL_PORT` | no | Database port (default 5432) |
| `SQL_SSL` | no | `true` to require TLS with certificate verification |
| `DB_POOL_MAX` | no | Pool size, 1–100 (default 10) |
| `PORT` | no | HTTP port (default 3000) |
| `HOST` | no | Bind address (default 0.0.0.0) |
| `APP_URL` | recommended | Public origin, added to the CSRF allow-list |
| `LOG_LEVEL` | no | `debug`/`info`/`warn`/`error` (default `info` in production) |
| `SESSION_RETENTION_DAYS` | no | Days to keep ended sessions before cleanup (default 7) |
| `SQL_ADMIN_USER` / `SQL_ADMIN_PASSWORD` | migrations/tests only | Drizzle Kit and the test harness; never read by the server |

`src/server/config/env.ts` validates these at startup. In production any missing or malformed value
aborts startup with a list of variable **names** (never values). In development it logs a warning so
the frontend can run without a database.

## Build and run

```bash
npm install
npm run db:migrate        # requires SQL_ADMIN_USER / SQL_ADMIN_PASSWORD
npm run db:seed           # optional demo data; idempotent
npm run build             # emits dist/
npm start                 # node server.ts --production
```

`npm start` passes `--production`, which is cross-platform (no `NODE_ENV=` shell prefix) and
normalises `NODE_ENV=production` internally so cookies and security headers behave correctly.

In production mode the server:

- serves `dist/` with `index.html` fallback for client-side routes (`/directory`, `/skills`, …);
- keeps `/api/*` responses JSON-only with `Cache-Control: no-store`;
- sends `Strict-Transport-Security`, a Content-Security-Policy, `X-Content-Type-Options`,
  `Referrer-Policy` and `Permissions-Policy`;
- emits structured JSON logs with request ids (`X-Request-Id`, also returned as
  `error.requestId` on 5xx);
- runs expired-session cleanup at startup and every six hours;
- trusts exactly one proxy hop for `X-Forwarded-Proto/Host` (set `app.set('trust proxy', …)`
  accordingly if your topology differs).

## Database migration and seeding safety

- Run migrations as a release step before starting new application instances; the schema is additive.
- `0001_audit_logs_append_only.sql` installs the audit trigger. Verify it exists in any environment
  that predates the migration:
  `SELECT tgname FROM pg_trigger WHERE tgrelid = 'audit_logs'::regclass;`
- Never give the runtime user ownership of the database if you plan to rely on triggers as a hard
  boundary; the runtime user can drop them. Restrict DDL to the migration user.
- `npm run db:seed` inserts demo content only when the corresponding natural key is absent, never
  creates accounts and never deletes data. Do not seed production unless demo data is intended.

## Bootstrapping the first administrator

Call once, immediately after deployment:

```bash
curl -X POST https://<host>/api/auth/bootstrap \
  -H 'Content-Type: application/json' \
  -H 'X-Requested-With: XMLHttpRequest' \
  -d '{"fullName":"…","email":"…","password":"…"}'
```

The endpoint refuses further calls once any administrator exists. `GET /api/auth/status` reports
`bootstrapRequired` publicly; consider blocking both routes at the edge after bootstrap in
internet-facing deployments.

### Provisioning further accounts

There is no self-service sign-up. An administrator uses `POST /api/users` (see
[API](API.md#accounts-admin-only)) either with an explicit policy-compliant password or without one,
which returns a one-time reset grant. Deliver the grant over a trusted channel; the owner redeems it
at `POST /api/auth/password-reset/complete`. Grants expire after 60 minutes, are single-use, revoke
existing sessions when redeemed, and are stored only as SHA-256 hashes. Account creation, role and
link changes, disable/enable and resets are all audited. Disabling an account immediately revokes its
sessions; the API refuses to disable the last active administrator or the acting administrator's own
account.

## Health and readiness

- `GET /api/health` — process liveness, always `200` when the server is up.
- `GET /api/ready` — `SELECT 1` against PostgreSQL; `200` when connected, `503` otherwise.

Use `/api/health` for liveness probes and `/api/ready` for readiness/load-balancer gating.

## Shutdown

`SIGTERM`/`SIGINT` stop accepting connections, drain the pool and exit `0`; a 10-second forced-exit
guard covers hung connections. Configure the platform's termination grace period above that.

## Rate limiting and shared stores

Sign-in failures are limited to 10 per IP+email per 15 minutes, and reset redemption to 10 failures
per client address per 15 minutes, both with `429` and `Retry-After`. Successes reset the counter and
validation errors do not count, so normal users are unaffected.

**Production requirement:** the default store is in-process memory. It is correct for a single
instance (or sticky sessions), but it is not shared and resets on restart. No Redis/Memcached
deployment exists in this project, so no shared-store adapter is bundled. The supported integration
boundary is `RateLimitStore` in `src/server/middleware/rateLimit.ts`:

```ts
import { createApiApp } from './src/server/app.ts';

const app = createApiApp({ rateLimitStore: myRedisBackedStore });
```

A shared adapter must implement `get`, `set` and `delete` **atomically** (for example Redis `INCR`
plus `PEXPIRE` in a Lua script); a naive read-modify-write lets concurrent instances undercount
failures. Until such a store is wired, also add edge/WAF rate limiting for multi-instance
deployments, and consider limits on bootstrap, account creation and other write-heavy endpoints.

## Content Security Policy

Production responses include a CSP that was compatibility-tested against the built application:

- `script-src 'self'` — the inline theme bootstrap was moved to `/theme-init.js` so no inline script
  allowance is needed;
- `style-src 'self' 'unsafe-inline'` plus Google Fonts — React/Tailwind inline styles and the two
  hosted font families need this; tightening it further requires self-hosting fonts and removing
  inline styles;
- `frame-ancestors *` — the product is embedded in preview iframes; replace with explicit origins if
  that is not required;
- `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `img-src 'self' data: blob:`,
  `connect-src 'self'`.

CSP is **not** sent in development because Vite injects inline scripts and an HMR WebSocket. If you
add third-party scripts or hosts, update the policy in `src/server/app.ts` and re-test the built app.

## Logging

Structured JSON goes to stdout (info/debug) and stderr (warn/error). Requests log method, path,
status, duration and request id — never bodies, query strings, cookies or tokens. Credential-shaped
values and sensitive keys are scrubbed by `src/server/utils/logger.ts`. Ship stdout/stderr to your
log platform and alert on `level:"error"`; no log-drain integration is included here.

## Backup and restore

1. **Backup:** `pg_dump --format=custom --no-owner --no-privileges --file karyasetu_$(date +%F).dump "$DATABASE_URL"`.
   Schedule daily logical dumps plus provider snapshots/WAL archiving for point-in-time recovery.
2. **Restore into a new database:** create an empty database, apply migrations first
   (`npm run db:migrate`) or restore the dump (it includes the schema and the audit trigger), then
   run `pg_restore --no-owner --no-privileges --dbname "$TARGET_URL" karyasetu_YYYY-MM-DD.dump`.
3. **Verify before cutover:** confirm row counts for `employees`, `users`, `audit_logs` and
   `user_sessions`; confirm `SELECT tgname FROM pg_trigger WHERE tgname = 'audit_logs_append_only';`;
   confirm audit rows reject UPDATE/DELETE; then sign in with a known account and load
   `/api/analytics/overview`.
4. **Credentials:** restore as a database owner/admin, then re-apply runtime privileges; never restore
   with `--no-owner` into a database where the runtime user is superuser.

`npm run db:verify-backup-restore` rehearses steps 1–3 against a throwaway embedded cluster, including
the trigger check. It needs `pg_dump`/`pg_restore` on `PATH` (or `PG_BIN` pointing at them); without
them it exits **75** and verifies nothing rather than reporting a false pass.

## Operational checklist (not yet automated)

- Log shipping/alerting and external error tracking (stdout/stderr only today).
- Scheduled backups and a recurring restore rehearsal in CI.
- A shared rate-limit store for multi-instance deployments (integration boundary exists).
- Email delivery for password resets (grants are delivered out-of-band today).
- Load/performance testing of analytics endpoints on production-sized data.
- Failover/read-replica configuration and database connection retry/backoff policy.

## Rollback

Keep the previous application build and deploy it against the same database. Migrations are additive;
`0001` installs a trigger that must **not** be dropped during a rollback, otherwise audit immutability
is lost; `0002` adds `password_reset_tokens`, which older builds simply ignore.
