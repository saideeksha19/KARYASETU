import { and, desc, eq, ilike, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../../db/schema.ts';
import type { DbTransaction } from '../../db/index.ts';
import { appendAuditLog } from '../utils/audit.ts';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
} from '../utils/crypto.ts';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../utils/errors.ts';
import {
  completePasswordResetSchema,
  createAccountSchema,
  listAccountsQuerySchema,
  updateAccountSchema,
} from '../validation/accounts.ts';
import type { PublicUser } from './authService.ts';

export type AccountRole = (typeof schema.userRoleEnum.enumValues)[number];

export interface AccountView {
  id: number;
  email: string;
  fullName: string;
  role: AccountRole;
  employeeId: number | null;
  employeeCode: string | null;
  departmentId: number | null;
  isActive: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
}

const ACCOUNT_ADVISORY_LOCK_KEY = 90421007;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/**
 * An account created without an explicit password gets an unusable random
 * secret (never revealed anywhere) plus a one-time reset grant. No default or
 * guessable password is ever written.
 */
async function unusablePasswordHash(): Promise<string> {
  return hashPassword(`${generateSessionToken()}Aa1!`);
}

async function assertAnotherActiveAdminExists(
  tx: NodePgDatabase<typeof schema> | DbTransaction,
  excludedUserId: number
): Promise<void> {
  const [{ otherActiveAdmins }] = await tx
    .select({ otherActiveAdmins: sql<number>`count(*)::int` })
    .from(schema.users)
    .where(
      and(
        eq(schema.users.role, 'admin'),
        eq(schema.users.isActive, true),
        ne(schema.users.id, excludedUserId)
      )
    );

  if (otherActiveAdmins === 0) {
    throw new ConflictError(
      'This change would leave the organisation without an active administrator.'
    );
  }
}

async function resolveEmployeeLink(
  tx: NodePgDatabase<typeof schema> | DbTransaction,
  employeeId: number,
  excludingUserId?: number
): Promise<void> {
  const [employee] = await tx
    .select({
      id: schema.employees.id,
      employmentStatus: schema.employees.employmentStatus,
    })
    .from(schema.employees)
    .where(eq(schema.employees.id, employeeId))
    .limit(1);

  if (!employee) {
    throw new NotFoundError('Linked employee record was not found.');
  }

  if (employee.employmentStatus === 'archived') {
    throw new BadRequestError(
      'Archived employee records cannot be linked to a user account.'
    );
  }

  const [linkedUser] = await tx
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.employeeId, employeeId))
    .limit(1);

  if (linkedUser && linkedUser.id !== excludingUserId) {
    throw new ConflictError(
      'This employee record is already linked to a user account.'
    );
  }
}

/** Managers act inside a department, which comes from their employee link. */
function assertManagerHasEmployeeLink(
  role: AccountRole,
  employeeId: number | null
): void {
  if (role === 'manager' && employeeId === null) {
    throw new BadRequestError(
      'Manager accounts must be linked to an employee record so department scope can be derived.'
    );
  }
}

async function revokeAllSessions(
  tx: DbTransaction,
  userId: number
): Promise<number> {
  const revoked = await tx
    .update(schema.userSessions)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(schema.userSessions.userId, userId),
        isNull(schema.userSessions.revokedAt)
      )
    )
    .returning({ id: schema.userSessions.id });

  return revoked.length;
}

async function rowToAccount(
  database: NodePgDatabase<typeof schema> | DbTransaction,
  userId: number
): Promise<AccountView> {
  const [row] = await database
    .select({
      id: schema.users.id,
      email: schema.users.email,
      fullName: schema.users.fullName,
      role: schema.users.role,
      employeeId: schema.users.employeeId,
      employeeCode: schema.employees.employeeCode,
      departmentId: schema.employees.departmentId,
      isActive: schema.users.isActive,
      lastLoginAt: schema.users.lastLoginAt,
      createdAt: schema.users.createdAt,
    })
    .from(schema.users)
    .leftJoin(schema.employees, eq(schema.users.employeeId, schema.employees.id))
    .where(eq(schema.users.id, userId))
    .limit(1);

  if (!row) {
    throw new NotFoundError('User account not found.');
  }

  return {
    ...row,
    employeeCode: row.employeeCode ?? null,
    departmentId: row.departmentId ?? null,
  };
}

export async function listAccounts(
  database: NodePgDatabase<typeof schema>,
  rawQuery: unknown
) {
  const query = listAccountsQuerySchema.parse(rawQuery);
  const conditions: SQL[] = [];

  if (query.search) {
    const escaped = `%${escapeLikePattern(query.search)}%`;
    conditions.push(
      or(
        ilike(schema.users.fullName, escaped),
        ilike(schema.users.email, escaped)
      )!
    );
  }
  if (query.role) {
    conditions.push(eq(schema.users.role, query.role));
  }
  if (query.isActive !== undefined) {
    conditions.push(eq(schema.users.isActive, query.isActive));
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const offset = (query.page - 1) * query.pageSize;

  const [rows, [{ totalItems }]] = await Promise.all([
    database
      .select({
        id: schema.users.id,
        email: schema.users.email,
        fullName: schema.users.fullName,
        role: schema.users.role,
        employeeId: schema.users.employeeId,
        employeeCode: schema.employees.employeeCode,
        departmentId: schema.employees.departmentId,
        isActive: schema.users.isActive,
        lastLoginAt: schema.users.lastLoginAt,
        createdAt: schema.users.createdAt,
      })
      .from(schema.users)
      .leftJoin(
        schema.employees,
        eq(schema.users.employeeId, schema.employees.id)
      )
      .where(where)
      .orderBy(desc(schema.users.createdAt), desc(schema.users.id))
      .limit(query.pageSize)
      .offset(offset),
    database
      .select({ totalItems: sql<number>`count(*)::int` })
      .from(schema.users)
      .where(where),
  ]);

  const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / query.pageSize);

  return {
    items: rows.map((row) => ({
      ...row,
      employeeCode: row.employeeCode ?? null,
      departmentId: row.departmentId ?? null,
    })) satisfies AccountView[],
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages,
      hasNextPage: query.page < totalPages,
      hasPrevPage: query.page > 1 && totalPages > 0,
    },
  };
}

export async function getAccountById(
  database: NodePgDatabase<typeof schema>,
  userId: number
): Promise<AccountView> {
  return rowToAccount(database, userId);
}

export interface CreatedAccountResult {
  account: AccountView;
  /** Returned exactly once when the account was created without a password. */
  resetToken?: string;
  resetTokenExpiresAt?: Date;
}

export async function createAccount(
  database: NodePgDatabase<typeof schema>,
  rawInput: unknown,
  actor: PublicUser
): Promise<CreatedAccountResult> {
  const input = createAccountSchema.parse(rawInput);
  assertManagerHasEmployeeLink(input.role, input.employeeId ?? null);
  const passwordHash = input.password
    ? await hashPassword(input.password)
    : await unusablePasswordHash();

  const result = await database.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(${ACCOUNT_ADVISORY_LOCK_KEY})`
    );

    const [existingEmail] = await tx
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, input.email))
      .limit(1);

    if (existingEmail) {
      throw new ConflictError('An account with this email already exists.');
    }

    if (input.employeeId !== undefined && input.employeeId !== null) {
      await resolveEmployeeLink(tx, input.employeeId);
    }

    const [created] = await tx
      .insert(schema.users)
      .values({
        email: input.email,
        fullName: input.fullName,
        passwordHash,
        role: input.role,
        employeeId: input.employeeId ?? null,
        isActive: true,
      })
      .returning({ id: schema.users.id });

    let resetToken: string | undefined;
    let resetTokenExpiresAt: Date | undefined;

    if (!input.password) {
      resetToken = generateSessionToken();
      resetTokenExpiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
      await tx.insert(schema.passwordResetTokens).values({
        userId: created.id,
        tokenHash: hashSessionToken(resetToken),
        expiresAt: resetTokenExpiresAt,
        createdByUserId: actor.id,
      });
    }

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'user',
      entityId: created.id,
      entityLabel: input.email,
      action: 'create',
      changes: {
        role: input.role,
        employeeId: input.employeeId ?? null,
        passwordSupplied: Boolean(input.password),
        resetTokenIssued: Boolean(resetToken),
      },
    });

    const account = await rowToAccount(tx, created.id);
    return { account, resetToken, resetTokenExpiresAt };
  });

  return result;
}

export async function updateAccount(
  database: NodePgDatabase<typeof schema>,
  userId: number,
  rawInput: unknown,
  actor: PublicUser
): Promise<AccountView> {
  const input = updateAccountSchema.parse(rawInput);

  return database.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(${ACCOUNT_ADVISORY_LOCK_KEY})`
    );

    const [existing] = await tx
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .limit(1);

    if (!existing) {
      throw new NotFoundError('User account not found.');
    }

    if (
      input.role !== undefined &&
      input.role !== 'admin' &&
      existing.role === 'admin' &&
      existing.isActive
    ) {
      await assertAnotherActiveAdminExists(tx, userId);
    }

    if (input.employeeId !== undefined) {
      if (input.employeeId !== null) {
        await resolveEmployeeLink(tx, input.employeeId, userId);
      }
    }

    assertManagerHasEmployeeLink(
      input.role ?? existing.role,
      input.employeeId !== undefined ? input.employeeId : existing.employeeId
    );

    const [updated] = await tx
      .update(schema.users)
      .set({
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.role !== undefined ? { role: input.role } : {}),
        ...(input.employeeId !== undefined
          ? { employeeId: input.employeeId }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.users.id, userId))
      .returning({ id: schema.users.id });

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'user',
      entityId: updated.id,
      entityLabel: existing.email,
      action: 'update',
      changes: {
        fullName: input.fullName ?? null,
        role:
          input.role !== undefined
            ? { from: existing.role, to: input.role }
            : null,
        employeeId:
          input.employeeId !== undefined
            ? { from: existing.employeeId, to: input.employeeId }
            : null,
      },
    });

    return rowToAccount(tx, updated.id);
  });
}

export async function setAccountActive(
  database: NodePgDatabase<typeof schema>,
  userId: number,
  isActive: boolean,
  actor: PublicUser
): Promise<{ account: AccountView; sessionsRevoked: number }> {
  return database.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(${ACCOUNT_ADVISORY_LOCK_KEY})`
    );

    const [existing] = await tx
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .limit(1);

    if (!existing) {
      throw new NotFoundError('User account not found.');
    }

    if (!isActive && actor.id === existing.id) {
      throw new ConflictError(
        'Administrators cannot disable their own account.'
      );
    }

    if (!isActive && existing.role === 'admin' && existing.isActive) {
      await assertAnotherActiveAdminExists(tx, userId);
    }

    if (existing.isActive === isActive) {
      return {
        account: await rowToAccount(tx, userId),
        sessionsRevoked: 0,
      };
    }

    const now = new Date();
    await tx
      .update(schema.users)
      .set({ isActive, updatedAt: now })
      .where(eq(schema.users.id, userId));

    const sessionsRevoked = isActive ? 0 : await revokeAllSessions(tx, userId);

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'user',
      entityId: userId,
      entityLabel: existing.email,
      action: 'update',
      changes: {
        isActive: { from: existing.isActive, to: isActive },
        sessionsRevoked,
      },
    });

    return { account: await rowToAccount(tx, userId), sessionsRevoked };
  });
}

export async function issuePasswordReset(
  database: NodePgDatabase<typeof schema>,
  userId: number,
  actor: PublicUser
): Promise<{ token: string; expiresAt: Date }> {
  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

  return database.transaction(async (tx) => {
    const [existing] = await tx
      .select({
        id: schema.users.id,
        email: schema.users.email,
        isActive: schema.users.isActive,
      })
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .limit(1);

    if (!existing) {
      throw new NotFoundError('User account not found.');
    }

    if (!existing.isActive) {
      throw new BadRequestError(
        'Password resets cannot be issued for a disabled account.'
      );
    }

    // Supersede any outstanding grants so only the newest token can be redeemed.
    await tx
      .update(schema.passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(schema.passwordResetTokens.userId, userId),
          isNull(schema.passwordResetTokens.usedAt)
        )
      );

    await tx.insert(schema.passwordResetTokens).values({
      userId,
      tokenHash: hashSessionToken(token),
      expiresAt,
      createdByUserId: actor.id,
    });

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'user',
      entityId: userId,
      entityLabel: existing.email,
      action: 'update',
      changes: { passwordResetIssued: true, expiresAt: expiresAt.toISOString() },
    });

    // The raw token is returned once to the acting administrator and never logged.
    return { token, expiresAt };
  });
}

export async function completePasswordReset(
  database: NodePgDatabase<typeof schema>,
  rawInput: unknown
): Promise<{ email: string; sessionsRevoked: number }> {
  const input = completePasswordResetSchema.parse(rawInput);
  const tokenHash = hashSessionToken(input.token);

  return database.transaction(async (tx) => {
    // Row lock makes redemption single-use even under concurrent requests.
    const [grant] = await tx
      .select()
      .from(schema.passwordResetTokens)
      .where(eq(schema.passwordResetTokens.tokenHash, tokenHash))
      .limit(1)
      .for('update');

    const now = new Date();
    if (!grant || grant.usedAt !== null || grant.expiresAt <= now) {
      throw new BadRequestError(
        'This password reset grant is invalid or has expired.'
      );
    }

    const [user] = await tx
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, grant.userId))
      .limit(1);

    if (!user) {
      throw new BadRequestError(
        'This password reset grant is invalid or has expired.'
      );
    }

    if (!user.isActive) {
      throw new ForbiddenError(
        'This account is disabled. Contact an administrator.'
      );
    }

    // Hashing happens only after the grant is proven valid (no scrypt work for
    // arbitrary unauthenticated tokens).
    const newPasswordHash = await hashPassword(input.newPassword);

    await tx
      .update(schema.passwordResetTokens)
      .set({ usedAt: now })
      .where(eq(schema.passwordResetTokens.id, grant.id));

    await tx
      .update(schema.users)
      .set({ passwordHash: newPasswordHash, updatedAt: now })
      .where(eq(schema.users.id, user.id));

    const sessionsRevoked = await revokeAllSessions(tx, user.id);

    await appendAuditLog(tx, {
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      entityType: 'user',
      entityId: user.id,
      entityLabel: user.email,
      action: 'update',
      changes: { passwordReset: true, sessionsRevoked },
    });

    return { email: user.email, sessionsRevoked };
  });
}
