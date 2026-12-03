import { Router } from 'express';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { db as defaultDb } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import { createAuthMiddleware } from '../middleware/auth.ts';
import { getAuditLogById, listAuditLogs } from '../services/auditService.ts';
import { auditLogIdParamSchema } from '../validation/audit.ts';

export function createAuditLogsRouter(
  database: NodePgDatabase<typeof schema> = defaultDb
): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(database);

  // Strictly read-only, admin-only audit history routes
  router.get(
    '/',
    requireAuth,
    requireRole('admin'),
    async (req, res, next) => {
      try {
        const result = await listAuditLogs(database, req.query, req.auth!.user);
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    }
  );

  router.get(
    '/:id',
    requireAuth,
    requireRole('admin'),
    async (req, res, next) => {
      try {
        const { id } = auditLogIdParamSchema.parse(req.params);
        const auditLog = await getAuditLogById(database, id, req.auth!.user);
        res.status(200).json({ auditLog });
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}
