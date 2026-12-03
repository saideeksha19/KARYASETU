# API reference

Base path: `/api`. All request and response bodies are JSON.

## Conventions

### Authentication

- Browser sessions use the HttpOnly `karyasetu_sid` cookie (set by login/bootstrap).
- API clients may send `Authorization: Bearer <session-token>` instead.
- Mutations from a browser must pass the origin guard: a matching `Origin`/`Referer`, or
  `X-Requested-With: XMLHttpRequest` when using cookie auth. The bundled client
  (`src/lib/api.ts`) sets that header and `credentials: 'include'`.

### Errors

Uniform envelope:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Request validation failed.",
             "details": { "email": ["Please provide a valid email address."] } } }
```

| Code | Status | Meaning |
| --- | --- | --- |
| `BAD_REQUEST` | 400 | Semantically invalid request (bad confirmation code, scope mismatch input…) |
| `VALIDATION_ERROR` | 400 | Zod validation failed; `details` maps field → messages |
| `INVALID_JSON` | 400 | Malformed JSON body |
| `UNAUTHORIZED` | 401 | Missing, invalid, expired or revoked session |
| `FORBIDDEN` | 403 | Role/scope/ownership violation, inactive account, CSRF origin failure |
| `NOT_FOUND` | 404 | Unknown resource or unknown `/api` route |
| `CONFLICT` | 409 | Uniqueness or state conflict (duplicate email, last admin, immutable record…) |
| `PAYLOAD_TOO_LARGE` | 413 | Body over 100 kB |
| `RATE_LIMITED` | 429 | Sign-in failure limit; includes `Retry-After` and `details.retryAfterSeconds` |
| `INTERNAL_SERVER_ERROR` | 500 | Unexpected failure; logged server-side, details withheld |

### Pagination and lists

Most list endpoints accept `page` (≥ 1) and `pageSize` (1–100, module-specific defaults) and return:

```json
{ "items": [ ... ],
  "pagination": { "page": 1, "pageSize": 20, "totalItems": 42,
                  "totalPages": 3, "hasNextPage": true, "hasPrevPage": false } }
```

Some endpoints wrap a single resource (`{ "employee": … }`, `{ "skill": … }`) or return focused
payloads (`{ "items": … }`, analytics objects).

## Health

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/api/health` | none | Liveness: `{ status: "ok", service, timestamp }` |
| GET | `/api/ready` | none | Runs `SELECT 1`; `200 ready` or `503 not_ready` |

## Authentication

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/api/auth/status` | none | `{ bootstrapRequired, adminInitialized }` |
| POST | `/api/auth/bootstrap` | none until first admin | `{ fullName, email, password, employeeId? }` → `201` + session; permanently disabled afterwards |
| POST | `/api/auth/login` | none | `{ email, password }` → `200` + session; same 401 message for unknown email/wrong password; 429 after 10 failures per IP+email in 15 minutes |
| POST | `/api/auth/logout` | session | Revokes the current session and clears the cookie |
| GET | `/api/auth/me` | session | `{ authenticated: true, user }` |

Session TTL is 24 hours. Password policy: ≥ 10 characters with upper-case, lower-case and a
number/symbol. Every response carries `X-Request-Id` (reused from an incoming header when supplied);
unexpected errors include it as `error.requestId` so logs can be correlated.

### Password reset (administrator-issued)

There is no email delivery. An administrator issues a single-use grant and delivers it over a
trusted channel:

1. `POST /api/users/:id/password-reset` → `201 { token, expiresAt }` (shown **once**, stored only as
   a SHA-256 hash, valid for 60 minutes, supersedes any earlier grant for that user).
2. The account owner calls `POST /api/auth/password-reset/complete` with `{ token, newPassword }`.
3. On success every existing session for that account is revoked; the token cannot be reused.
   The endpoint is public but failure-limited per client address and generic on invalid/expired
tokens.

Accounts created without a password receive such a grant in the creation response, so no default
password is ever set.

## Accounts (admin only)

All `/api/users` routes require an active administrator session.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/users` | Filters: `search`, `role`, `isActive` (`true`/`false`), `page`, `pageSize`. Never returns password hashes |
| GET | `/api/users/:id` | `{ account }` |
| POST | `/api/users` | `{ fullName, email, role, employeeId?, password? }`. Without `password`, returns a one-time `resetToken` |
| PATCH | `/api/users/:id` | Updates `fullName`, `role` and/or `employeeId`. Guards: last active administrator, archived/already-linked employee |
| POST | `/api/users/:id/status` | `{ isActive }`. Disabling revokes all of the account's sessions; self-disable is refused |
| POST | `/api/users/:id/password-reset` | Issues a one-time grant for an active account |

All account mutations are audited (`entityType: "user"`) without hashes, passwords or raw tokens.

## Departments

| Method | Path | Roles | Notes |
| --- | --- | --- | --- |
| GET | `/api/departments` | all | `{ items }` |
| GET | `/api/departments/:id` | all | `{ department }` |
| POST | `/api/departments` | admin | `{ name, code, description? }` |
| PATCH | `/api/departments/:id` | admin | Partial update; at least one field |
| GET | `/api/departments/:id/skill-targets` | all | Department skill targets with coverage |
| POST | `/api/departments/:id/skill-targets` | admin | `{ skillId, targetProficiency, targetCoveragePct }` |
| PATCH | `/api/departments/:id/skill-targets/:skillId` | admin | Partial target update |
| GET | `/api/departments/:id/skills/analysis` | admin, manager (own dept) | Skill gaps, coverage and distribution |
| GET | `/api/departments/:id/workload/analysis` | admin, manager (own dept) | Capacity utilisation, optional `weekStartDate` |

## Employees

| Method | Path | Roles | Notes |
| --- | --- | --- | --- |
| GET | `/api/employees` | all (scoped) | Filters: `search`, `departmentId`, `status` (`active`/`on_leave`/`archived`/`all`), `includeArchived`, `designation`, `sortBy`, `sortOrder`, `page`, `pageSize`. Employees see only themselves; managers only their department |
| GET | `/api/employees/:id` | all (scoped) | `{ employee }` |
| GET | `/api/employees/:id/profile` | all (scoped) | 360° profile: skills, targets, goals + milestones, tasks, check-ins, follow-ups, recognitions; audit slice for admins only |
| POST | `/api/employees` | admin | Creates employee; `employeeCode` optional (auto-generated `KS-XXXX`) |
| PATCH | `/api/employees/:id` | admin, manager (own dept) | Partial update; managers cannot change department/status/archived fields |
| POST | `/api/employees/:id/archive` | admin | `{ reason? }`; archived employees become read-only |
| POST | `/api/employees/:id/restore` | admin | Restores an archived employee |
| DELETE | `/api/employees/:id` | admin | `{ confirmEmployeeCode }`; refuses when historical growth/workload/recognition data exists or the employee is the last active admin — archive instead |
| GET | `/api/employees/:id/skills` | all (scoped) | `{ items }` |
| POST | `/api/employees/:id/skills` | all (scoped) | `{ skillId, proficiencyLevel, yearsExperience }` |
| PATCH | `/api/employees/:id/skills/:skillId` | all (scoped) | Proficiency/years update |
| DELETE | `/api/employees/:id/skills/:skillId` | all (scoped) | Removes an assignment |
| GET | `/api/employees/:id/skills/gaps` | all (scoped) | Skill gaps versus department targets |
| GET | `/api/employees/:id/workload/summary` | all (scoped) | Hours, capacity, utilisation and check-in trend (privacy-aware) |

## Skills catalogue

| Method | Path | Roles | Notes |
| --- | --- | --- | --- |
| GET | `/api/skills` | all | Filters: `search`, `category`, `sortBy`, `sortOrder`, `page`, `pageSize` |
| GET | `/api/skills/:id` | all (scoped) | Skill plus assignments and department targets |
| POST | `/api/skills` | admin | `{ name, category, description? }`; duplicate names rejected |
| PATCH | `/api/skills/:id` | admin | Partial update |

## Growth plans (`/api/goals`)

| Method | Path | Roles | Notes |
| --- | --- | --- | --- |
| GET | `/api/goals` | all (scoped) | Filters: `employeeId`, `status`, `targetSkillId`, `sourceOpportunityId`, `page`, `pageSize` |
| GET | `/api/goals/:id` | all (scoped) | `{ goal }` |
| POST | `/api/goals` | all (scoped) | Goal for self (employees) or within scope; optional `sourceOpportunityId` |
| PATCH | `/api/goals/:id` | all (scoped) | Progress/status rules enforced; archived employees are read-only |
| GET | `/api/goals/:id/milestones` | all (scoped) | `{ items }` |
| POST | `/api/goals/:id/milestones` | all (scoped) | `{ title, notes?, dueDate? }`; progress recalculated |
| PATCH | `/api/goals/:id/milestones/:milestoneId` | all (scoped) | Completion toggle and edits |
| DELETE | `/api/goals/:id/milestones/:milestoneId` | admin, manager | Removes a milestone |

## Workload tasks (`/api/tasks`)

| Method | Path | Roles | Notes |
| --- | --- | --- | --- |
| GET | `/api/tasks` | all (scoped) | Filters: `search`, `employeeId`, `departmentId`, `status`, `priority`, `overdueOnly`, `sortBy`, `sortOrder`, `page`, `pageSize` |
| GET | `/api/tasks/:id` | all (scoped) | `{ task }` |
| POST | `/api/tasks` | admin, manager | Task assignment within scope |
| PATCH | `/api/tasks/:id` | all (scoped) | Employees may update status only |
| DELETE | `/api/tasks/:id` | admin, manager | Removes a task |

## Workload pulse (`/api/workload`)

| Method | Path | Roles | Notes |
| --- | --- | --- | --- |
| GET | `/api/workload/checkins` | all (scoped) | Filters: `employeeId`, `departmentId`, `weekStartDate`, `privacyLevel`, paging. `aggregate_only` values are redacted for non-owners |
| GET | `/api/workload/checkins/:id` | all (scoped) | Privacy-redacted unless owner |
| POST | `/api/workload/checkins` | all (scoped) | Voluntary check-in; one per employee per week; employees only for themselves |
| PATCH | `/api/workload/checkins/:id` | owner (or admin/manager in scope) | Privacy level and note rules enforced |
| GET | `/api/workload/followups` | all (scoped) | Filters: `employeeId`, `departmentId`, `status`, `actionType`, paging; internal notes hidden from employees |
| POST | `/api/workload/followups` | admin, manager | Manager follow-up action |
| PATCH | `/api/workload/followups/:id` | admin, manager | Status/notes update |

## Opportunities

| Method | Path | Roles | Notes |
| --- | --- | --- | --- |
| GET | `/api/opportunities` | all (scoped) | Filters: `search`, `departmentId`, `opportunityType`, `status`, `availableOnly`, `skillId`, `sortBy`, `sortOrder`, paging. Employees see open opportunities only |
| GET | `/api/opportunities/matches` | all (scoped) | Explainable match scores; filters `employeeId`, `departmentId`, `opportunityId`, `opportunityType`, `minScore`, paging. Never returns private check-in data |
| GET | `/api/opportunities/:id` | all (scoped) | `{ opportunity }` |
| POST | `/api/opportunities` | admin, manager | Creates opportunity with skill requirements (unique per skill) |
| PATCH | `/api/opportunities/:id` | admin, manager | Partial update, cross-department guard |
| POST | `/api/opportunities/:id/growth-goals` | all (scoped) | Converts a skill gap into a development goal transactionally; duplicate goals rejected |

## Recognitions

| Method | Path | Roles | Notes |
| --- | --- | --- | --- |
| GET | `/api/recognitions` | all (scoped) | Filters: `search`, `employeeId`, `departmentId`, `category`, `moderationStatus`, `includeArchived`, `fromDate`, `toDate`, `sortBy`, `sortOrder`, paging. Non-admins only see approved records |
| GET | `/api/recognitions/:id` | all (scoped) | `{ recognition }` |
| POST | `/api/recognitions` | admin, manager | Optional links to a goal/task; validated within scope |
| PATCH | `/api/recognitions/:id` | admin, manager | Update guards on moderation fields |
| POST | `/api/recognitions/:id/moderate` | admin | `{ moderationStatus, moderationReason? }` (approve/flag/hide) |

## Audit history

| Method | Path | Roles | Notes |
| --- | --- | --- | --- |
| GET | `/api/audit-logs` | admin | Filters: `search`, `actorUserId`, `actorEmail`, `action`, `entityType`, `entityId`, `fromDate`, `toDate`, `sortBy`, `sortOrder`, paging. Read-only |
| GET | `/api/audit-logs/:id` | admin | `{ auditLog }` |

No write endpoints exist for audit history, and the database trigger rejects updates and deletes.

## Analytics

| Method | Path | Roles | Notes |
| --- | --- | --- | --- |
| GET | `/api/analytics/overview` | all (role-scoped) | Query: `departmentId`, `fromDate`, `toDate`, `weekStartDate` (YYYY-MM-DD). Admin sees organisation or a chosen department; manager their department; employee personal-only metrics. Privacy thresholds and archived exclusions applied |
| GET | `/api/analytics/skills` | admin, manager | Skill coverage, gaps and category distribution for the caller's scope |
| GET | `/api/analytics/workload` | admin, manager | Capacity utilisation and check-in aggregates; optional `weekStartDate`; suppressed below 3 contributors |

## Frontend usage

`src/lib/api.ts` already exposes `session`, `login`, `logout`, `overview`, `skillsAnalytics`,
`workloadAnalytics`, `employees`, `employeeProfile`, `goals`, `opportunities`, `matches`,
`recognitions` and `auditLogs`. Only `session`, `login` and `logout` are used by the current views;
the remaining module pages render labelled preview data.
