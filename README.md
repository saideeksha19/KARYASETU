# KARYASETU

**Workforce Intelligence & Talent Growth Platform** — connecting people, skills and opportunities.

[![License](https://img.shields.io/badge/license-Apache%202.0-brightgreen.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/typeScript-strict-blue.svg)](https://www.typescriptlang.org)
[![Tests: 98 passing](https://img.shields.io/badge/tests-98%20passing-brightgreen.svg)](vitest.config.ts)
[![Build: passing](https://img.shields.io/badge/build-passing-success.svg)](vite.config.ts)

---

## 📬 Quick Overview

KARYASETU is a full-stack TypeScript application that provides a unified platform for workforce intelligence, talent growth, and internal mobility. It connects employee profiles, skill assessments, growth plans, workload management, opportunity matching, and recognition into a single, auditable system with role-based access control.

The platform eliminates disconnected spreadsheets and fragmented talent processes by offering **8 integrated dashboard modules** that share a unified workforce model.

---

## ✨ Key Features

| Category | Features |
|----------|----------|
| **Employee Management** | Auto-generated KS- codes, CRUD operations, 360° profiles, departmental topology, archival/restore |
| **Skills Intelligence** | Capability & gap matrix, severity-based filtering, 22 catalog skills, target vs. current coverage |
| **Growth Plans** | Structured goals with milestone-based learning, mentor check-ins, skill gap analysis, progress tracking |
| **Workload Pulse** | Capacity check-ins & allocation balance, workforce distribution charts, privacy-safe aggregates |
| **Opportunity Matcher** | Rule-based suitability matching, explainable fit scores, cross-department guards, zero private check-in leaks |
| **Recognition Hub** | Peer & manager contributions, moderation workflow, audit trail, approval pipeline |
| **Audit History** | Append-only database trigger, admin-only visibility, immutable records, redaction of sensitive data |
| **Overview Dashboard** | Executive KPIs, organizational topology, capability summaries, privacy-safe analytics |

---

## 🛠 Technology Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | React 19, Vite 8, Tailwind 4, Lucide React, Motion/GSAP |
| **Backend** | Express, Node.js ≥22.6, Drizzle ORM, PostgreSQL |
| **Database** | PostgreSQL with Drizzle migrations, append-only audit trigger |
| **Testing** | Vitest, 98 automated tests across 14 test files |
| **Build** | Vite production build, Rollup bundling |
| **Passwords** | scrypt with per-password salts, constant-time verification |
| **Session Security** | HttpOnly cookies, SHA-256 token hashes, periodic cleanup |
| **Security** | CSP, HSTS, nosniff, referrer policy, rate limiting |

---

## 🏗 System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    KARYASETU Platform                           │
├─────────────────────────────────────────────────────────────────┤
│  ┌─────────────────┐   ┌─────────────────────┐               │
│  │  React Frontend│   │  Express Backend     │               │
│  │  (Vite HMR)    │   │  (TypeScript/ESM)  │               │
│  └───────▲───────┘   └───────▲────────────┘               │
│          │                     │                       │
│  ┌───────┴───────┐  ┌────────┴────────┐               │
│  │   API Routes  │  │   Auth & RBAC   │               │
│  │   (8 modules) │  │   (sessions,     │               │
│  └───────▲───────┘  │   roles, policies)│               │
│          │          └───────▲────────────┘               │
│  ┌───────┴───────┐          │                       │
│  │   Drizzle ORM │          │                       │
│  │   (SQL queries)│       │                       │
│  └───────▲───────┘          │                       │
│  │    PostgreSQL │◄───────┘   Append-only audit      │
│  │   (data store) │           │   trigger (DB level)   │
│  └─────────────────────────┘                       │
└─────────────────────────────────────────────────────────────────┘
```

**Key architectural decisions:**
- **Append-only audit history** enforced both by application code and a PostgreSQL trigger — no updates or deletes
- **Role-based access control** with department scoping for managers and self-ownership checks for employees
- **Privacy-safe workload aggregates** — individual energy/notes redacted below 3 respondents
- **scrypt password hashing** with per-salt constant-time verification; no default or shared passwords
- **Zod validation** on all inputs; parameterized SQL throughout

---

## 🚀 Installation & Local Setup

### Option A — Demo Mode (Recommended, No External Database)

```bash
# 1. Install dependencies
npm install

# 2. Start the app in demo mode (embedded PostgreSQL, migrations, seeds, demo accounts)
npm run dev
```

The first run takes a few seconds to initialize the embedded PostgreSQL. Subsequent runs reuse the persistent data directory in `.tmp/dev-postgres`. A yellow **DEMO MODE** banner appears in the app so demo data is never mistaken for production data.

**Demo Accounts:**

| Role | Email | Password |
|------|-------|----------|
| Administrator | `admin@demo.karyasetu` | `DemoAdmin!2026` |
| Manager | `manager@demo.karyasetu` | `DemoManager!2026` |
| Employee | `employee@demo.karyasetu` | `DemoEmployee!2026` |

---

### Option B — Production PostgreSQL

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
#    then set SQL_* to your PostgreSQL credentials

# 3. Create the schema
npm run db:migrate

# 4. Optional: seed demo workforce data (idempotent, no user accounts created)
npm run db:seed

# 5. Start the dev server (Express + Vite middleware on http://localhost:3000)
npm run dev
```

---

## 🌐 Environment Variables

| Variable | Required? | Description |
|----------|-----------|-------------|
| `NODE_ENV` | Yes | `development` | `production` | `test` |
| `APP_URL` | Yes | Public origin for CSRF validation (e.g. `http://localhost:3000`) |
| `SQL_HOST` | Yes | PostgreSQL host (e.g. `localhost`) |
| `SQL_DB_NAME` | Yes | Database name (e.g. `karyasetu`) |
| `SQL_USER` | Yes | Application runtime user |
| `SQL_PASSWORD` | Yes | Application runtime password |
| `SQL_ADMIN_USER` | Yes | Admin user for Drizzle migrations (e.g. `postgres`) |
| `SQL_ADMIN_PASSWORD` | Yes | Admin password for Drizzle migrations |
| `DEMO_MODE` | No | Set to `true` for demo mode with embedded PostgreSQL |
| `SESSION_RETENTION_DAYS` | No | Days to keep expired/revoked sessions (default: `7`) |
| `LOG_LEVEL` | No | Structured logging level (`debug` | `info` | `warn` | `error`) |

**.env** is gitignored — copy `.env.example` and fill in real credentials. Never commit actual secrets.

---

## 📊 Database Setup

### Demo Mode (Embedded PostgreSQL)
- Automatically started by `npm run dev`
- Database `karyasetu` created on first run
- Migrations applied from `drizzle/` directory
- Demo data seeded automatically (employees, departments, skills, sample data)
- Data persists in `.tmp/dev-postgres/`

### Production PostgreSQL
```bash
# Create the database
createdb karyasetu

# Apply all migrations
npm run db:migrate

# Seed demo workforce data (idempotent)
npm run db:seed
```

**Schema Overview:**

| Table | Key Fields |
|-------|-----------|
| `users` | `id`, `fullName`, `email`, `role`, `departmentId`, `passwordHash`, `status` |
| `departments` | `id`, `name`, `headcount`, `weeklyHours`, `targetMet` |
| `employees` | `id`, `userId`, `employeeCode` (KS-### format), `status` |
| `skills` | `id`, `name`, `catalog`, `proficiencyLevel` |
| `employee_skills` | Junction table linking employees to skills with proficiency |
| `goals` | `id`, `title`, `description`, `status`, `employeeId`, `milestones` |
| `milestones` | `id`, `title`, `description`, `targetSkillId`, `completed` |
| `check_ins` | `id`, `employeeId`, `energy`, `notes`, `archived` |
| `follow_ups` | `id`, `employeeId`, `goalId`, `notes` |
| `recognitions` | `id`, `title`, `description`, `actorEmail`, `status`, `moderated` |
| `opportunities` | `id`, `title`, `description`, `skillRequirements`, `matchWeight` |
| `audit_logs` | `id`, `actorEmail`, `action`, `target`, `when` (append-only, DB trigger) |

**Append-only audit trigger:** All `audit_logs` inserts are automatically captured via a PostgreSQL trigger. No UPDATE or DELETE operations are permitted on audit logs — they are strictly append-only.

---

## 👤 Demo Account Credentials

| Role | Email | Password | Permissions |
|------|-------|----------|-------------|
| **Administrator** | `admin@demo.karyasetu` | `DemoAdmin!2026` | Full access to all 8 modules, user management, audit history, moderation |
| **Manager** | `manager@demo.karyasetu` | `DemoManager!2026` | Department-scoped access (Engineering), recognitions, opportunities, own-department employees |
| **Employee** | `employee@demo.karyasetu` | `DemoEmployee!2026` | Self-scoped data only, growth plans, personal opportunities, no directory/audit access |

**All demo accounts are for local development only.** Data is ephemeral and resets on server restart.

---

## 🔐 Role-Based Access Control

### Administrator
- Full access to all dashboard modules
- Can create/manage user accounts
- Can view all audit logs
- Can moderate recognitions
- Can archive/restore employees
- Can bootstrap first admin account

### Manager
- Department-scoped access (Engineering in demo)
- Can view and create recognitions for their team
- Can view opportunities and matches
- **Cannot** access Audit History (admin-only)
- **Cannot** access full Employee Directory
- Can only manage employees in their department

### Employee
- Self-scoped data only (own profile, own check-ins)
- Can view growth plans and personal goals
- Can view opportunity matches
- **Cannot** access Employee Directory
- **Cannot** access Audit History
- Can only view their own department's workload data

---

## 🧪 Testing Results

### Automated Test Suite
- **98 tests passing** across **14 test files**
- Integration suites use isolated PostgreSQL schemas per file
- All database suites are skipped without `SQL_*` env vars
- Unit tests cover route guards, role access, auth/security, RBAC, IDOR

### Test Coverage by Module

| Module | Test File | Tests |
|--------|-----------|-------|
| Routing | `tests/routing.test.ts` | 13 |
| Auth Security | `tests/auth.security.test.ts` | 6 |
| Auth Rate Limit | `tests/auth.ratelimit.test.ts` | 6 |
| Employees + Departments | `tests/employees.departments.test.ts` | 28 |
| Growth Plans | `tests/skills.growth.test.ts` | 28 |
| Workload Pulse | `tests/workload.test.ts` | 4 |
| Opportunities | `tests/opportunities.test.ts` | 3 |
| Recognitions + Audit | `tests/recognitions.audit.test.ts` | 28 |
| Overview Analytics | `tests/overview.analytics.test.ts` | 7 |
| Frontend Contracts | `tests/frontend.contract.test.ts` | 9 |
| Session Cleanup | `tests/session.cleanup.test.ts` | 4 |
| Security Headers | `tests/security.headers.test.ts` | 6 |

### Test Commands
```bash
# Run all 98 tests
npm test

# Run integration suite (starts embedded PostgreSQL)
npm run test:integration

# Type-check
npm run typecheck

# Lint
npm run lint

# Build
npm run build
```

---

## 📸 Screenshots

*(Placeholders for GitHub repository)*

| Page | Description |
|------|-------------|
| Landing Page | KARYASETU homepage with hero, showcase story, and Three.js visual |
| Dashboard (Admin) | Executive overview with KPIs, charts, opportunity matches, recognition feed |
| Dashboard (Manager) | Department-scoped view with fewer profiles, tailored KPIs |
| Dashboard (Employee) | Self-scoped view with personal growth data |
| Employee Directory | Table with employee codes (KS- format), filters, pagination |
| Growth Plans | Goal creation with milestone-based learning journeys |
| Skills Intelligence | Capability & gap matrix with severity tabs |
| Audit History | Append-only log table, admin-only visibility |

---

## 📝 Known Limitations

| Limitation | Context |
|------------|---------|
| **No email delivery** | Password reset grants are shown once to administrator; must be delivered out-of-band |
| **Rate limiting is per process** | Multi-instance deployments need a shared store adapter or edge rate limiting |
| **CSP is production-only** | Vite's dev server needs inline scripts and an HMR socket |
| **Backup/restore not executed** | `pg_dump`/`pg_restore` not installed; guarded rehearsal script exits 75 without claiming success |
| **No centralized error tracking** | Structured logs go to stdout/stderr |
| **Frontend component testing manual** | Component interaction testing not automated; route resolution and role access covered |
| **Dashboard pages lazy-loaded** | Landing chunk carries Three.js and GSAP, so Vite warns about size |
| **No centralised analytics storage** | Aggregated data is ephemeral; durable analytics would require R2/D1 integration |

---

## 🚀 Future Improvements

- Email delivery for password reset grants
- Shared rate limiting across deployments (Redis-backed)
- Component interaction tests with Cypress/Playwright
- R2 storage for profile avatars and documents
- Real-time presence and collaboration features
- Custom domain support with SSL
- Advanced reporting and export formats (PDF, Excel)
- Integration with HRIS systems via REST API
- Mobile-native responsive improvements
- A/B testing framework for recognition features

---

## 📄 License

See project metadata. Backend source files carry an Apache-2.0 SPDX header where applicable.

---

## 📁 Documentation Files

| File | Purpose |
|------|---------|
| `README.md` | Project overview, installation, environment vars, testing, architecture |
| `PROJECT_OVERVIEW.md` | Concise project summary for recruiters and evaluators |
| `DEMO_GUIDE.md` | 3–5 minute demonstration sequence covering all three roles |
| `.env.example` | Safe environment variable placeholders (no real secrets) |
| `docs/ARCHITECTURE.md` | Layering, request lifecycle, RBAC, privacy, audit |
| `docs/API.md` | Endpoints, roles, filters, error and pagination conventions |
| `docs/DATABASE.md` | Tables, relationships, constraints, migrations, seeding |
| `docs/DEPLOYMENT.md` | Environment setup, build, migrations, readiness, logging, CSP, backups/restore, hardening |

---