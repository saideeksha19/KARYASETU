import { Router } from 'express';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { db as defaultDb } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import { createAuthMiddleware } from '../middleware/auth.ts';
import {
  createAccount,
  getAccountById,
  issuePasswordReset,
  listAccounts,
  setAccountActive,
  updateAccount,
} from '../services/accountService.ts';
import { setAccountActiveSchema, userIdParamSchema } from '../validation/accounts.ts';

export function createUsersRouter(
  database: NodePgDatabase<typeof schema> = defaultDb
): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(database);

  // Account administration is strictly administrator-only.
  router.use(requireAuth, requireRole('admin'));

  router.get('/', async (req, res, next) => {
    try {
      const result = await listAccounts(database, req.query);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const { id } = userIdParamSchema.parse(req.params);
      const account = await getAccountById(database, id);
      res.status(200).json({ account });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const result = await createAccount(database, req.body, req.auth!.user);
      res.status(201).json({
        account: result.account,
        ...(result.resetToken
          ? {
              resetToken: result.resetToken,
              resetTokenExpiresAt: result.resetTokenExpiresAt,
              resetTokenNote:
                'Shown once. Deliver it to the account owner over a trusted channel; it is not stored in plaintext.',
            }
          : {}),
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const { id } = userIdParamSchema.parse(req.params);
      const account = await updateAccount(
        database,
        id,
        req.body,
        req.auth!.user
      );
      res.status(200).json({ account });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/status', async (req, res, next) => {
    try {
      const { id } = userIdParamSchema.parse(req.params);
      const { isActive } = setAccountActiveSchema.parse(req.body);
      const result = await setAccountActive(
        database,
        id,
        isActive,
        req.auth!.user
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/approve', async (req, res, next) => {
    try {
      const { id } = userIdParamSchema.parse(req.params);
      // Activate the account.
      await setAccountActive(database, id, true, req.auth!.user);
      // Issue a one-time reset token so the user can set their own password.
      const grant = await issuePasswordReset(database, id, req.auth!.user);
      const account = await getAccountById(database, id);
      res.status(200).json({
        account,
        approved: true,
        resetToken: grant.token,
        resetTokenExpiresAt: grant.expiresAt,
        resetTokenNote:
          'Shown once. Deliver it to the account owner over a trusted channel; it is not stored in plaintext.',
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/password-reset', async (req, res, next) => {
    try {
      const { id } = userIdParamSchema.parse(req.params);
      const grant = await issuePasswordReset(database, id, req.auth!.user);
      res.status(201).json({
        ...grant,
        note: 'Shown once. Deliver it to the account owner over a trusted channel; it is not stored in plaintext.',
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
