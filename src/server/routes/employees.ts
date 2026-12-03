import { Router } from 'express';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { db as defaultDb } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import { createAuthMiddleware } from '../middleware/auth.ts';
import {
  archiveEmployee,
  createEmployee,
  getEmployee360Profile,
  getEmployeeById,
  listEmployees,
  permanentlyDeleteEmployee,
  restoreEmployee,
  updateEmployee,
} from '../services/employeeService.ts';
import { idParamSchema } from '../validation/employees.ts';

export function createEmployeesRouter(
  database: NodePgDatabase<typeof schema> = defaultDb
): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(database);

  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const result = await listEmployees(database, req.query, req.auth!.user);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/profile', requireAuth, async (req, res, next) => {
    try {
      const { id } = idParamSchema.parse(req.params);
      const profile = await getEmployee360Profile(
        database,
        id,
        req.auth!.user
      );
      res.status(200).json({ profile });
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', requireAuth, async (req, res, next) => {
    try {
      const { id } = idParamSchema.parse(req.params);
      const employee = await getEmployeeById(database, id, req.auth!.user);
      res.status(200).json({ employee });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', requireAuth, requireRole('admin'), async (req, res, next) => {
    try {
      const employee = await createEmployee(database, req.body, req.auth!.user);
      res.status(201).json({ employee });
    } catch (error) {
      next(error);
    }
  });

  router.patch(
    '/:id',
    requireAuth,
    requireRole('admin', 'manager'),
    async (req, res, next) => {
      try {
        const { id } = idParamSchema.parse(req.params);
        const employee = await updateEmployee(
          database,
          id,
          req.body,
          req.auth!.user
        );
        res.status(200).json({ employee });
      } catch (error) {
        next(error);
      }
    }
  );

  router.post(
    '/:id/archive',
    requireAuth,
    requireRole('admin'),
    async (req, res, next) => {
      try {
        const { id } = idParamSchema.parse(req.params);
        const employee = await archiveEmployee(
          database,
          id,
          req.body,
          req.auth!.user
        );
        res.status(200).json({ employee });
      } catch (error) {
        next(error);
      }
    }
  );

  router.post(
    '/:id/restore',
    requireAuth,
    requireRole('admin'),
    async (req, res, next) => {
      try {
        const { id } = idParamSchema.parse(req.params);
        const employee = await restoreEmployee(database, id, req.auth!.user);
        res.status(200).json({ employee });
      } catch (error) {
        next(error);
      }
    }
  );

  router.delete(
    '/:id',
    requireAuth,
    requireRole('admin'),
    async (req, res, next) => {
      try {
        const { id } = idParamSchema.parse(req.params);
        const result = await permanentlyDeleteEmployee(
          database,
          id,
          req.body,
          req.auth!.user
        );
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}
