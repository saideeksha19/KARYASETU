import { Router } from 'express';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { db as defaultDb } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import { createAuthMiddleware } from '../middleware/auth.ts';
import {
  createDepartment,
  getDepartmentById,
  listDepartments,
  updateDepartment,
} from '../services/departmentService.ts';
import { idParamSchema } from '../validation/employees.ts';

export function createDepartmentsRouter(
  database: NodePgDatabase<typeof schema> = defaultDb
): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(database);

  router.get('/', requireAuth, async (_req, res, next) => {
    try {
      const items = await listDepartments(database);
      res.status(200).json({ items });
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', requireAuth, async (req, res, next) => {
    try {
      const { id } = idParamSchema.parse(req.params);
      const department = await getDepartmentById(database, id);
      res.status(200).json({ department });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', requireAuth, requireRole('admin'), async (req, res, next) => {
    try {
      const department = await createDepartment(
        database,
        req.body,
        req.auth!.user
      );
      res.status(201).json({ department });
    } catch (error) {
      next(error);
    }
  });

  router.patch(
    '/:id',
    requireAuth,
    requireRole('admin'),
    async (req, res, next) => {
      try {
        const { id } = idParamSchema.parse(req.params);
        const department = await updateDepartment(
          database,
          id,
          req.body,
          req.auth!.user
        );
        res.status(200).json({ department });
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}
