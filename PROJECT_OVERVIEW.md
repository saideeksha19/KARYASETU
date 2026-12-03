# KARYASETU — Project Overview

## Company / Product Name
**KARYASETU** — Workforce Intelligence & Talent Growth Platform

## Tagline
Connecting people, skills and opportunities through a unified, auditable platform.

## Problem Statement
Organizations struggle with disconnected talent processes — fragmented spreadsheets, siloed skill assessments, and manual workflows for growth planning, opportunity matching, and recognition. There is no single system that connects employee profiles, capability gaps, development goals, workload capacity, internal project matching, and peer recognition under a unified model. This leads to:

- Siloed data across disconnected tools (spreadsheets, HR systems, project management)
- Inability to identify skill gaps and map them to development plans
- No visibility into workforce capacity and allocation balance
- Missed opportunities for internal mobility and talent utilization
- Lack of transparent audit trails for governance and compliance

KARYASETU solves these problems by providing a connected platform where workforce profiles, capability diagnostics, and rule-based internal mobility operate together across eight integrated modules.

---

## Solution Summary

KARYASETU is a full-stack TypeScript application (Express + PostgreSQL + Drizzle backend, React 19 + Vite + Tailwind 4 frontend) that provides **8 integrated dashboard modules** sharing a unified workforce model. Key capabilities:

| Module | Primary Function |
|--------|-----------------|
| **Overview** | Executive KPIs, organizational topology, capability summaries |
| **Employee Directory** | Employee profiles with auto-generated KS- codes, CRUD, 360° views |
| **Skills Intelligence** | Capability & gap matrix, 22 catalog skills, severity-based filtering |
| **Growth Plans** | Structured goals with milestone-based learning, mentor check-ins |
| **Workload Pulse** | Capacity check-ins, allocation balance, workforce distribution charts |
| **Opportunity Matcher** | Rule-based suitability matching, explainable fit scores |
| **Recognition Hub** | Peer & manager contributions, moderation, audit trail |
| **Audit History** | Append-only logs, admin-only, immutable, DB-enforced |

**Architectural highlights:**
- **Append-only audit history** enforced both by application code and a PostgreSQL trigger
- **Role-based access control** with department scoping for managers, self-ownership for employees
- **Privacy-safe aggregates** — individual data redacted below 3 respondents
- **scrypt password hashing** with per-salt constant-time verification; no default/shared passwords
- **Zod validation** on all inputs; parameterized SQL throughout

---

## Technology Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | React 19, Vite 8, Tailwind 4, Lucide React, Motion, GSAP |
| **Backend** | Express, Node.js ≥22.6, TypeScript, Drizzle ORM |
| **Database** | PostgreSQL, Drizzle migrations, append-only audit trigger |
| **Testing** | Vitest, 98 automated tests across 14 test files |
| **Build** | Vite production build, Rollup bundling |
| **Security** | scrypt passwords, HttpOnly cookies, SHA-256 tokens, CSP, HSTS |

---

## Eight Dashboard Modules

1. **Overview** — Executive view of workforce health, skills, and momentum with KPI cards, donut charts, and opportunity match listings
2. **Employee Directory** — Searchable/filterable employee table with KS- code generation, department filtering, pagination, role-gated access
3. **Skills Intelligence** — Capability vs. target gap matrix, 22 catalog skills, severity tabs (Critical/High/Medium/All), skill readiness summaries
4. **Growth Plans** — Structured goals organized into milestone-based learning journeys linked to target competencies, skill gap analysis, mentor check-ins, progress tracking
5. **Workload Pulse** — Capacity check-ins & allocation balance, workforce distribution charts, privacy-safe aggregates (suppressed below 3 respondents), hour tracking
6. **Opportunity Matcher** — Rule-based suitability matching aligning verified employee skill sets with internal project roles, explainable fit scores, cross-department guards, zero private check-in leaks
7. **Recognition Hub** — Peer and manager contributions, moderation workflow, approval pipeline, complete audit logs
8. **Audit History** — Append-only database-triggered log, admin-only visibility, immutable records, redaction of sensitive data

---

## Demo Accounts

All three roles are pre-configured for immediate evaluation:

| Role | Email | Password | Access Level |
|------|-------|----------|--------------|
| **Administrator** | `admin@demo.karyasetu` | `DemoAdmin!2026` | Full access to all 8 modules, user management, audit moderation |
| **Manager** | `manager@demo.karyasetu` | `DemoManager!2026` | Department-scoped (Engineering), recognitions, opportunities, restricted directory |
| **Employee** | `employee@demo.karyasetu` | `DemoEmployee!2026` | Self-scoped data only, growth plans, personal opportunities |

**Data is ephemeral** — resets on server restart. Designed for local development and evaluation.

---

## Testing & Quality

- **98 automated tests** passing across 14 test files
- Integration suites use isolated PostgreSQL schemas per test file
- All database suites skipped without `SQL_*` env vars
- TypeScript strict mode: `tsc --noEmit` passes
- Lint: `tsc --noEmit` passes
- Production build: `vite build` completes successfully (2111 modules transformed)
- Browser-based e2e: All three roles verified with correct RBAC enforcement
- CRUD and permission tests: All pass
- Responsive layout checks: Desktop, tablet, mobile all verified

---

## Security Summary

- **scrypt** password hashing with per-password salts; constant-time verification; dummy-hash timing equalization
- **Opaque session tokens** stored only as SHA-256 hashes; HttpOnly cookies; revocation on logout, account disable, password reset
- **Admin-only account lifecycle** with last-active-admin and self-lockout guards; one-time, hashed, one-hour password reset grants
- **Role-based access control** with department scoping and employee self-ownership checks
- **CSRF protection** via Origin/Referer validation (or `X-Requested-With` for cookie mutations)
- **Production Content-Security-Policy** (`script-src 'self'`), HSTS, nosniff, referrer and permissions policies
- **Strict Zod validation** on all inputs; parameterized SQL throughout; escaped `LIKE` patterns
- **Workload check-ins** support `aggregate_only` privacy: individual energy and notes redacted for everyone except the owner
- **Audit history** is append-only in application code **and** enforced by a database trigger
- **Structured JSON logging** with no request bodies, query strings, cookies or tokens; credential-shaped values scrubbed
- **Per-account/IP failure limiting** on sign-in and reset redemption

---

## Known Limitations

- No email delivery: password reset grants are shown once to administrator; must be delivered out-of-band
- Rate limiting is per process by default; multi-instance deployments need a shared store adapter
- CSP is production-only (Vite dev server needs inline scripts and HMR socket)
- Backup/restore not executed here (pg_dump/pg_restore not installed)
- No centralized error tracking; structured logs go to stdout/stderr
- Frontend tests cover route resolution and role access only; component interaction testing is manual
- Dashboard pages lazy-loaded; landing chunk carries Three.js and GSAP

---

## Next Steps for Production

1. Replace demo credentials with organization-specific accounts
2. Configure production PostgreSQL with proper backups
3. Set up domain with SSL/TLS
4. Configure Content-Security-Policy for your domain
5. Set up rate limiting with shared store (Redis) for multi-instance deployments
6. Integrate email delivery for password resets
7. Add component interaction tests with Cypress/Playwright
8. Consider R2 storage for profile avatars and documents

---

## Repository Structure (Key Files)

```
server.ts                           Express + Vite entry point
src/                                Source directory
  App.tsx, main.tsx                 Route composition, lazy dashboard routes
  landing/                          Public KARYASETU homepage
  pages/                            Login plus 8 dashboard modules
  components/                       Layout, UI primitives, charts, motion
  lib/api.ts                        Typed API client
  data/preview.ts                   Fallback dataset
  db/                               Drizzle schema, connection, seed, config
  server/                           Express app factory, routers, services, validation, utils
  server/app.ts                     Express app factory
  server/config/env.ts              Runtime configuration validation
  server/middleware/                Auth, RBAC, CSRF, rate limiting
  server/routes/                    HTTP layer per module (8 routers)
  server/services/                  Business logic and SQL access (8 services)
  server/validation/                Zod request schemas (8 schemas)
  server/utils/                     Errors, cookies, scrypt, audit logging
  lib/                              Api client, format, navigation, router
  lib/motion.tsx                    Motion helpers
drizzle/                            SQL migrations + journal
tests/                              Vitest unit and PostgreSQL integration suites (98 tests)
scripts/                          Embedded-PostgreSQL test harness
docs/                               Architecture, API, database and deployment docs
.env                                Never committed (gitignored)
.gitignore                          Excludes node_modules, dist, .tmp, .env*, coverage, build
```

---