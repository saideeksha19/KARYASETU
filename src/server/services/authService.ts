import { and, eq, gt, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { db as defaultDb } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import { appendAuditLog } from '../utils/audit.ts';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from '../utils/crypto.ts';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../utils/errors.ts';
import {
  bootstrapAdminSchema,
  loginSchema,
  requestAccountSchema,
} from '../validation/auth.ts';

export type UserRole = (typeof schema.userRoleEnum.enumValues)[number];

export interface PublicUser {
  id: number;
  email: string;
  fullName: string;
  role: UserRole;
  employeeId: number | null;
  departmentId: number | null;
  isActive: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
}

export interface AuthenticatedContext {
  sessionId: number;
  expiresAt: Date;
  user: PublicUser;
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const BOOTSTRAP_ADVISORY_LOCK_KEY = 90421001;
// Precomputed constant dummy scrypt hash to equalize login timing when account does not exist
const DUMMY_SCRYPT_HASH =
  'scrypt$N=16384,r=8,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

function toPublicUser(
  user: typeof schema.users.$inferSelect,
  departmentId: number | null = null
): PublicUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    employeeId: user.employeeId,
    departmentId,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };
}

export async function getAuthStatus(
  database: NodePgDatabase<typeof schema> = defaultDb
): Promise<{ bootstrapRequired: boolean; adminInitialized: boolean; demoMode: boolean }> {
  const [existingAdmin] = await database
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.role, 'admin'))
    .limit(1);

  const adminInitialized = Boolean(existingAdmin);
  return {
    bootstrapRequired: !adminInitialized,
    adminInitialized,
    demoMode: process.env.DEMO_MODE === 'true',
  };
}

export async function bootstrapFirstAdmin(
  database: NodePgDatabase<typeof schema>,
  rawInput: unknown
): Promise<{ user: PublicUser; rawToken: string; expiresAt: Date }> {
  const input = bootstrapAdminSchema.parse(rawInput);

  return database.transaction(async (tx) => {
    // Transaction-scoped advisory lock guarantees two concurrent bootstrap calls serialize safely.
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(${BOOTSTRAP_ADVISORY_LOCK_KEY})`
    );

    const [existingAdmin] = await tx
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.role, 'admin'))
      .limit(1);

    if (existingAdmin) {
      throw new ForbiddenError(
        'Administrator bootstrap is permanently disabled once an administrator exists.'
      );
    }

    const [existingEmail] = await tx
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, input.email))
      .limit(1);

    if (existingEmail) {
      throw new ConflictError('An account with this email already exists.');
    }

    let departmentId: number | null = null;
    if (input.employeeId !== undefined && input.employeeId !== null) {
      const [employee] = await tx
        .select({
          id: schema.employees.id,
          departmentId: schema.employees.departmentId,
        })
        .from(schema.employees)
        .where(eq(schema.employees.id, input.employeeId))
        .limit(1);

      if (!employee) {
        throw new NotFoundError('Linked employee record was not found.');
      }

      const [linkedUser] = await tx
        .select({ id: schema.users.id })
        .from(schema.users)
        .where(eq(schema.users.employeeId, input.employeeId))
        .limit(1);

      if (linkedUser) {
        throw new ConflictError(
          'This employee record is already linked to a user account.'
        );
      }

      departmentId = employee.departmentId;
    }

    const passwordHash = await hashPassword(input.password);
    const now = new Date();

    const [createdAdmin] = await tx
      .insert(schema.users)
      .values({
        email: input.email,
        fullName: input.fullName,
        passwordHash,
        role: 'admin',
        employeeId: input.employeeId ?? null,
        isActive: true,
        lastLoginAt: now,
      })
      .returning();

    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

    await tx.insert(schema.userSessions).values({
      userId: createdAdmin.id,
      tokenHash,
      expiresAt,
    });

    await appendAuditLog(tx, {
      actorUserId: createdAdmin.id,
      actorEmail: createdAdmin.email,
      actorRole: createdAdmin.role,
      entityType: 'auth',
      entityId: createdAdmin.id,
      entityLabel: createdAdmin.email,
      action: 'bootstrap',
      changes: {
        role: createdAdmin.role,
        employeeId: createdAdmin.employeeId,
      },
    });

    return {
      user: toPublicUser(createdAdmin, departmentId),
      rawToken,
      expiresAt,
    };
  });
}

/**
 * Public endpoint: an employee or manager requests an account. The account is
 * created inactive and pending administrator approval. No session is issued.
 * An unusable password hash is stored; the administrator issues a reset grant
 * upon approval.
 */
export async function requestAccount(
  database: NodePgDatabase<typeof schema>,
  rawInput: unknown
): Promise<{ email: string; pending: boolean }> {
  const input = requestAccountSchema.parse(rawInput);

  // Managers must be linked to an employee record for department scoping.
  if (input.role === 'manager' && !input.employeeId) {
    throw new BadRequestError(
      'Manager accounts must be linked to an employee record.'
    );
  }

  return database.transaction(async (tx) => {
    const [existingEmail] = await tx
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, input.email))
      .limit(1);

    if (existingEmail) {
      throw new ConflictError('An account with this email already exists.');
    }

    if (input.employeeId !== undefined && input.employeeId !== null) {
      const [employee] = await tx
        .select({ id: schema.employees.id, employmentStatus: schema.employees.employmentStatus })
        .from(schema.employees)
        .where(eq(schema.employees.id, input.employeeId))
        .limit(1);

      if (!employee) {
        throw new NotFoundError('Linked employee record was not found.');
      }
      if (employee.employmentStatus === 'archived') {
        throw new BadRequestError('Archived employee records cannot be linked.');
      }

      const [linked] = await tx
        .select({ id: schema.users.id })
        .from(schema.users)
        .where(eq(schema.users.employeeId, input.employeeId))
        .limit(1);

      if (linked) {
        throw new ConflictError('This employee record is already linked to an account.');
      }
    }

    // Unusable password hash so the account cannot be logged into until approved.
    const unusableHash = await hashPassword(
      `${generateSessionToken()}Aa1!`
    );

    await tx.insert(schema.users).values({
      email: input.email,
      fullName: input.fullName,
      passwordHash: unusableHash,
      role: input.role,
      employeeId: input.employeeId ?? null,
      isActive: false,
      pendingApproval: true,
    });

    return { email: input.email, pending: true };
  });
}

export async function loginUser(
  database: NodePgDatabase<typeof schema>,
  rawInput: unknown
): Promise<{ user: PublicUser; rawToken: string; expiresAt: Date }> {
  const input = loginSchema.parse(rawInput);

  const [userRow] = await database
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, input.email))
    .limit(1);

  if (!userRow) {
    await verifyPassword(input.password, DUMMY_SCRYPT_HASH);
    throw new UnauthorizedError('Invalid email or password.');
  }

  const passwordValid = await verifyPassword(
    input.password,
    userRow.passwordHash
  );
  if (!passwordValid) {
    throw new UnauthorizedError('Invalid email or password.');
  }

  if (!userRow.isActive) {
    throw new ForbiddenError('This user account is inactive.');
  }

  return database.transaction(async (tx) => {
    const now = new Date();
    const [updatedUser] = await tx
      .update(schema.users)
      .set({ lastLoginAt: now, updatedAt: now })
      .where(eq(schema.users.id, userRow.id))
      .returning();

    let departmentId: number | null = null;
    if (updatedUser.employeeId !== null) {
      const [emp] = await tx
        .select({ departmentId: schema.employees.departmentId })
        .from(schema.employees)
        .where(eq(schema.employees.id, updatedUser.employeeId))
        .limit(1);
      departmentId = emp?.departmentId ?? null;
    }

    const rawToken = generateSessionToken();
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

    await tx.insert(schema.userSessions).values({
      userId: updatedUser.id,
      tokenHash,
      expiresAt,
    });

    await appendAuditLog(tx, {
      actorUserId: updatedUser.id,
      actorEmail: updatedUser.email,
      actorRole: updatedUser.role,
      entityType: 'auth',
      entityId: updatedUser.id,
      entityLabel: updatedUser.email,
      action: 'login',
      changes: {
        role: updatedUser.role,
      },
    });

    return {
      user: toPublicUser(updatedUser, departmentId),
      rawToken,
      expiresAt,
    };
  });
}

export async function verifySession(
  database: NodePgDatabase<typeof schema>,
  rawToken: string
): Promise<AuthenticatedContext | null> {
  if (!rawToken || rawToken.length < 16) {
    return null;
  }

  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();

  const [row] = await database
    .select({
      sessionId: schema.userSessions.id,
      expiresAt: schema.userSessions.expiresAt,
      userId: schema.users.id,
      email: schema.users.email,
      fullName: schema.users.fullName,
      role: schema.users.role,
      employeeId: schema.users.employeeId,
      isActive: schema.users.isActive,
      lastLoginAt: schema.users.lastLoginAt,
      createdAt: schema.users.createdAt,
      departmentId: schema.employees.departmentId,
    })
    .from(schema.userSessions)
    .innerJoin(schema.users, eq(schema.userSessions.userId, schema.users.id))
    .leftJoin(
      schema.employees,
      eq(schema.users.employeeId, schema.employees.id)
    )
    .where(
      and(
        eq(schema.userSessions.tokenHash, tokenHash),
        isNull(schema.userSessions.revokedAt),
        gt(schema.userSessions.expiresAt, now),
        eq(schema.users.isActive, true)
      )
    )
    .limit(1);

  if (!row) {
    return null;
  }

  return {
    sessionId: row.sessionId,
    expiresAt: row.expiresAt,
    user: {
      id: row.userId,
      email: row.email,
      fullName: row.fullName,
      role: row.role,
      employeeId: row.employeeId,
      departmentId: row.departmentId ?? null,
      isActive: row.isActive,
      lastLoginAt: row.lastLoginAt,
      createdAt: row.createdAt,
    },
  };
}

/**
 * Deletes only sessions that ended at least `graceDays` ago:
 * - expired sessions whose expiry is older than the grace window, and
 * - revoked sessions revoked before the grace window.
 * Active sessions (expires_at in the future) can never match the predicate.
 * A single conditional DELETE is idempotent, so concurrent cleanups are safe.
 */
export async function cleanupStaleSessions(
  database: NodePgDatabase<typeof schema>,
  options: { graceDays?: number } = {}
): Promise<{ deleted: number }> {
  const requestedGrace = options.graceDays ?? 7;
  const graceDays = Number.isFinite(requestedGrace)
    ? Math.min(Math.max(requestedGrace, 0), 3650)
    : 7;

  const cutoff = new Date(Date.now() - graceDays * 24 * 60 * 60 * 1000);

  const deleted = await database
    .delete(schema.userSessions)
    .where(
      or(
        lt(schema.userSessions.expiresAt, cutoff),
        and(
          isNotNull(schema.userSessions.revokedAt),
          lt(schema.userSessions.revokedAt, cutoff)
        )
      )
    )
    .returning({ id: schema.userSessions.id });

  return { deleted: deleted.length };
}

export async function revokeSession(
  database: NodePgDatabase<typeof schema>,
  sessionId: number,
  actor: PublicUser
): Promise<void> {
  await database.transaction(async (tx) => {
    const now = new Date();
    await tx
      .update(schema.userSessions)
      .set({ revokedAt: now })
      .where(
        and(
          eq(schema.userSessions.id, sessionId),
          isNull(schema.userSessions.revokedAt)
        )
      );

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'auth',
      entityId: actor.id,
      entityLabel: actor.email,
      action: 'logout',
      changes: {
        sessionRevoked: true,
      },
    });
  });
}
