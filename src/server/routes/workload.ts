import { Router } from 'express';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { db as defaultDb } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import { createAuthMiddleware } from '../middleware/auth.ts';
import {
  getDepartmentWorkloadAnalysis,
  getEmployeeWorkloadSummary,
} from '../services/workloadAnalyticsService.ts';
import {
  createCheckin,
  createFollowup,
  createTask,
  deleteTask,
  getCheckinById,
  getTaskById,
  listCheckins,
  listFollowups,
  listTasks,
  updateCheckin,
  updateFollowup,
  updateTask,
} from '../services/workloadService.ts';
import { idParamSchema } from '../validation/employees.ts';
import {
  checkinIdParamSchema,
  followupIdParamSchema,
  taskIdParamSchema,
} from '../validation/workload.ts';

export function createTasksRouter(
  database: NodePgDatabase<typeof schema> = defaultDb
): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(database);

  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const result = await listTasks(database, req.query, req.auth!.user);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', requireAuth, async (req, res, next) => {
    try {
      const { id } = taskIdParamSchema.parse(req.params);
      const task = await getTaskById(database, id, req.auth!.user);
      res.status(200).json({ task });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/',
    requireAuth,
    requireRole('admin', 'manager'),
    async (req, res, next) => {
      try {
        const task = await createTask(database, req.body, req.auth!.user);
        res.status(201).json({ task });
      } catch (error) {
        next(error);
      }
    }
  );

  router.patch('/:id', requireAuth, async (req, res, next) => {
    try {
      const { id } = taskIdParamSchema.parse(req.params);
      const task = await updateTask(database, id, req.body, req.auth!.user);
      res.status(200).json({ task });
    } catch (error) {
      next(error);
    }
  });

  router.delete(
    '/:id',
    requireAuth,
    requireRole('admin', 'manager'),
    async (req, res, next) => {
      try {
        const { id } = taskIdParamSchema.parse(req.params);
        const result = await deleteTask(database, id, req.auth!.user);
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}

export function createWorkloadRouter(
  database: NodePgDatabase<typeof schema> = defaultDb
): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(database);

  // Voluntary Check-ins
  router.get('/checkins', requireAuth, async (req, res, next) => {
    try {
      const result = await listCheckins(database, req.query, req.auth!.user);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/checkins/:id', requireAuth, async (req, res, next) => {
    try {
      const { id } = checkinIdParamSchema.parse(req.params);
      const checkin = await getCheckinById(database, id, req.auth!.user);
      res.status(200).json({ checkin });
    } catch (error) {
      next(error);
    }
  });

  router.post('/checkins', requireAuth, async (req, res, next) => {
    try {
      const checkin = await createCheckin(database, req.body, req.auth!.user);
      res.status(201).json({ checkin });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/checkins/:id', requireAuth, async (req, res, next) => {
    try {
      const { id } = checkinIdParamSchema.parse(req.params);
      const checkin = await updateCheckin(
        database,
        id,
        req.body,
        req.auth!.user
      );
      res.status(200).json({ checkin });
    } catch (error) {
      next(error);
    }
  });

  // Manager Follow-ups
  router.get('/followups', requireAuth, async (req, res, next) => {
    try {
      const result = await listFollowups(database, req.query, req.auth!.user);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/followups',
    requireAuth,
    requireRole('admin', 'manager'),
    async (req, res, next) => {
      try {
        const followup = await createFollowup(
          database,
          req.body,
          req.auth!.user
        );
        res.status(201).json({ followup });
      } catch (error) {
        next(error);
      }
    }
  );

  router.patch(
    '/followups/:id',
    requireAuth,
    requireRole('admin', 'manager'),
    async (req, res, next) => {
      try {
        const { id } = followupIdParamSchema.parse(req.params);
        const followup = await updateFollowup(
          database,
          id,
          req.body,
          req.auth!.user
        );
        res.status(200).json({ followup });
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}

export function createDepartmentWorkloadRouter(
  database: NodePgDatabase<typeof schema> = defaultDb
): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(database);

  router.get(
    '/:id/workload/analysis',
    requireAuth,
    requireRole('admin', 'manager'),
    async (req, res, next) => {
      try {
        const { id } = idParamSchema.parse(req.params);
        const result = await getDepartmentWorkloadAnalysis(
          database,
          id,
          req.query,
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

export function createEmployeeWorkloadRouter(
  database: NodePgDatabase<typeof schema> = defaultDb
): Router {
  const router = Router();
  const { requireAuth } = createAuthMiddleware(database);

  router.get('/:id/workload/summary', requireAuth, async (req, res, next) => {
    try {
      const { id } = idParamSchema.parse(req.params);
      const result = await getEmployeeWorkloadSummary(
        database,
        id,
        req.auth!.user
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
