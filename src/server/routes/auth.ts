import { Router } from 'express';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { db as defaultDb } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import { createAuthMiddleware } from '../middleware/auth.ts';
import {
  createLoginRateLimiter,
  loginRateLimitKey,
  type RateLimitStore,
} from '../middleware/rateLimit.ts';
import { completePasswordReset } from '../services/accountService.ts';
import {
  bootstrapFirstAdmin,
  getAuthStatus,
  loginUser,
  requestAccount,
  revokeSession,
} from '../services/authService.ts';
import { clearSessionCookie, setSessionCookie } from '../utils/cookies.ts';
import {
  BadRequestError,
  UnauthorizedError,
  TooManyRequestsError,
} from '../utils/errors.ts';

export interface AuthRouterOptions {
  /**
   * Shared rate-limit store for multi-instance deployments. Defaults to an
   * in-process memory store.
   */
  rateLimitStore?: RateLimitStore;
}

export function createAuthRouter(
  database: NodePgDatabase<typeof schema> = defaultDb,
  options: AuthRouterOptions = {}
): Router {
  const router = Router();
  const { requireAuth } = createAuthMiddleware(database);
  const loginLimiter = createLoginRateLimiter({
    store: options.rateLimitStore,
  });
  const resetLimiter = createLoginRateLimiter({
    store: options.rateLimitStore,
  });

  router.get('/status', async (_req, res, next) => {
    try {
      const status = await getAuthStatus(database);
      res.status(200).json(status);
    } catch (error) {
      next(error);
    }
  });

  router.post('/request-account', async (req, res, next) => {
    try {
      const { email, pending } = await requestAccount(database, req.body);
      res.status(201).json({
        authenticated: false,
        pending,
        email,
        message: 'Account request received. Administrator will review and approve.',
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/bootstrap', async (req, res, next) => {
    try {
      const { user, rawToken, expiresAt } = await bootstrapFirstAdmin(
        database,
        req.body
      );
      setSessionCookie(req, res, rawToken, expiresAt);
      res.status(201).json({
        authenticated: true,
        user,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/login', async (req, res, next) => {
    const rateLimitKey = `login|${loginRateLimitKey(req.ip, req.body?.email)}`;
    const blockedForSeconds = await loginLimiter.retryAfterSeconds(rateLimitKey);
    if (blockedForSeconds !== null) {
      res.setHeader('Retry-After', String(blockedForSeconds));
      next(
        new TooManyRequestsError(
          'Too many failed sign-in attempts. Please try again later.',
          { retryAfterSeconds: blockedForSeconds }
        )
      );
      return;
    }

    try {
      const { user, rawToken, expiresAt } = await loginUser(database, req.body);
      await loginLimiter.reset(rateLimitKey);
      setSessionCookie(req, res, rawToken, expiresAt);
      res.status(200).json({
        authenticated: true,
        user,
      });
    } catch (error) {
      // Only invalid credentials count toward the limit; inactive accounts and
      // validation errors are not brute-force signals.
      if (error instanceof UnauthorizedError) {
        await loginLimiter.recordFailure(rateLimitKey);
      }
      next(error);
    }
  });

  /**
   * Completes an administrator-issued, single-use password reset grant.
   * The token is high entropy, stored hashed, expires in one hour and revokes
   * every existing session for the account when redeemed.
   */
  router.post('/password-reset/complete', async (req, res, next) => {
    const rateLimitKey = `reset|${req.ip ?? 'unknown'}`;
    const blockedForSeconds = await resetLimiter.retryAfterSeconds(rateLimitKey);
    if (blockedForSeconds !== null) {
      res.setHeader('Retry-After', String(blockedForSeconds));
      next(
        new TooManyRequestsError(
          'Too many password reset attempts. Please try again later.',
          { retryAfterSeconds: blockedForSeconds }
        )
      );
      return;
    }

    try {
      await completePasswordReset(database, req.body);
      await resetLimiter.reset(rateLimitKey);
      res.status(200).json({
        reset: true,
        message: 'Password updated. Sign in with your new password.',
      });
    } catch (error) {
      if (error instanceof BadRequestError) {
        await resetLimiter.recordFailure(rateLimitKey);
      }
      next(error);
    }
  });

  router.post('/logout', requireAuth, async (req, res, next) => {
    try {
      const auth = req.auth!;
      await revokeSession(database, auth.sessionId, auth.user);
      clearSessionCookie(req, res);
      res.status(200).json({
        authenticated: false,
        message: 'Signed out successfully.',
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/me', requireAuth, (req, res) => {
    res.status(200).json({
      authenticated: true,
      user: req.auth!.user,
    });
  });

  return router;
}
