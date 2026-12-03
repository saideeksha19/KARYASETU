import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { db, schema } from './index.ts';
import { hashPassword } from '../server/utils/crypto.ts';

/**
 * Demo accounts for local development and demo mode.
 *
 * These are created only by the local dev startup script and are clearly
 * labelled "demo". They must never be used in production.
 *
 *   admin@demo.karyasetu     / DemoAdmin!2026
 *   manager@demo.karyasetu    / DemoManager!2026
 *   employee@demo.karyasetu   / DemoEmployee!2026
 */
const DEMO_PASSWORDS = {
  admin: 'DemoAdmin!2026',
  manager: 'DemoManager!2026',
  employee: 'DemoEmployee!2026',
} as const;

export async function seedDemoAccounts(): Promise<void> {
  // Find employees to link to demo accounts.
  const employees = await db.select().from(schema.employees);
  if (employees.length === 0) {
    throw new Error('Run the main seed first (npm run db:seed) before demo-seed.');
  }

  // Pick stable employee links.
  const byCode = (code: string) => employees.find((e) => e.employeeCode === code);
  const adminEmp = byCode('KS-1001') ?? employees[0];
  const managerEmp = byCode('KS-1003') ?? employees[1];
  const employeeEmp = byCode('KS-1002') ?? employees[2];

  const accounts = [
    {
      email: 'admin@demo.karyasetu',
      fullName: 'Demo Administrator',
      role: 'admin' as const,
      password: DEMO_PASSWORDS.admin,
      employeeId: adminEmp?.id ?? null,
    },
    {
      email: 'manager@demo.karyasetu',
      fullName: 'Demo Manager',
      role: 'manager' as const,
      password: DEMO_PASSWORDS.manager,
      employeeId: managerEmp?.id ?? null,
    },
    {
      email: 'employee@demo.karyasetu',
      fullName: 'Demo Employee',
      role: 'employee' as const,
      password: DEMO_PASSWORDS.employee,
      employeeId: employeeEmp?.id ?? null,
    },
  ];

  for (const account of accounts) {
    const [existing] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, account.email))
      .limit(1);

    const passwordHash = await hashPassword(account.password);

    if (existing) {
      // Update password hash and other fields for existing accounts so that
      // stale hashes (e.g. from an older version or changed password) are
      // corrected. This ensures demo credentials always work.
      await db
        .update(schema.users)
        .set({
          fullName: account.fullName,
          passwordHash,
          role: account.role,
          employeeId: account.employeeId,
          isActive: true,
          pendingApproval: false,
          updatedAt: new Date(),
        })
        .where(eq(schema.users.id, existing.id));
      // eslint-disable-next-line no-console
      console.log(`[demo-seed] updated ${account.email} (${account.role}).`);
      continue;
    }

    await db.insert(schema.users).values({
      email: account.email,
      fullName: account.fullName,
      passwordHash,
      role: account.role,
      employeeId: account.employeeId,
      isActive: true,
      pendingApproval: false,
    });
    // eslint-disable-next-line no-console
    console.log(`[demo-seed] created ${account.email} (${account.role}).`);
  }
}

// Allow running directly - always run when executed as a script.
seedDemoAccounts()
  .then(() => {
    // eslint-disable-next-line no-console
    console.log('[demo-seed] done.');
    process.exit(0);
  })
  .catch((err) => {
    console.error('[demo-seed] failed:', err);
    process.exit(1);
  });