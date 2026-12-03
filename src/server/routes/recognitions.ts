import { Router } from 'express';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { db as defaultDb } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import { createAuthMiddleware } from '../middleware/auth.ts';
import {
  createRecognition,
  getRecognitionById,
  listRecognitions,
  moderateRecognition,
  updateRecognition,
} from '../services/recognitionService.ts';
import { recognitionIdParamSchema } from '../validation/recognitions.ts';

export function createRecognitionsRouter(
  database: NodePgDatabase<typeof schema> = defaultDb
): Router {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(database);

  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const result = await listRecognitions(
        database,
        req.query,
        req.auth!.user
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', requireAuth, async (req, res, next) => {
    try {
      const { id } = recognitionIdParamSchema.parse(req.params);
      const recognition = await getRecognitionById(
        database,
        id,
        req.auth!.user
      );
      res.status(200).json({ recognition });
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
        const recognition = await createRecognition(
          database,
          req.body,
          req.auth!.user
        );
        res.status(201).json({ recognition });
      } catch (error) {
        next(error);
      }
    }
  );

  router.patch(
    '/:id',
    requireAuth,
    requireRole('admin', 'manager'),
    async (req, res, next) => {
      try {
        const { id } = recognitionIdParamSchema.parse(req.params);
        const recognition = await updateRecognition(
          database,
          id,
          req.body,
          req.auth!.user
        );
        res.status(200).json({ recognition });
      } catch (error) {
        next(error);
      }
    }
  );

  router.post(
    '/:id/moderate',
    requireAuth,
    requireRole('admin'),
    async (req, res, next) => {
      try {
        const { id } = recognitionIdParamSchema.parse(req.params);
        const recognition = await moderateRecognition(
          database,
          id,
          req.body,
          req.auth!.user
        );
        res.status(200).json({ recognition });
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}
