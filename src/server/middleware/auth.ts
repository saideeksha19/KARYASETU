import type { NextFunction, Request, Response } from 'express';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { db as defaultDb } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import {
  type AuthenticatedContext,
  type UserRole,
  verifySession,
} from '../services/authService.ts';
import {
  SESSION_COOKIE_NAME,
  isTrustedOriginHeader,
  parseCookies,
} from '../utils/cookies.ts';
import {
  BadRequestError,
  ForbiddenError,
  UnauthorizedError,
} from '../utils/errors.ts';

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedContext;
    }
  }
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function extractAuthCredentials(req: Request): {
  token: string | null;
  source: 'cookie' | 'bearer' | null;
} {
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    return { token: cookieToken, source: 'cookie' };
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearerToken = authHeader.slice('Bearer '.length).trim();
    if (bearerToken) {
      return { token: bearerToken, source: 'bearer' };
    }
  }

  return { token: null, source: null };
}

/**
 * Protects state-changing endpoints against CSRF by validating Origin/Referer
 * against the server host and requiring same-origin or X-Requested-With on cookie auth.
 */
export function csrfProtection(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (!MUTATING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const origin = req.get('origin');
  const referer = req.get('referer');

  if (origin) {
    if (!isTrustedOriginHeader(req, origin)) {
      next(new ForbiddenError('Origin validation failed for this request.'));
      return;
    }
    next();
    return;
  }

  if (referer) {
    if (!isTrustedOriginHeader(req, referer)) {
      next(new ForbiddenError('Referer validation failed for this request.'));
      return;
    }
    next();
    return;
  }

  const { source } = extractAuthCredentials(req);
  if (source === 'cookie') {
    const requestedWith = req.get('x-requested-with');
    if (requestedWith !== 'XMLHttpRequest') {
      next(
        new ForbiddenError(
          'Missing Origin or X-Requested-With header for cookie-authenticated mutation.'
        )
      );
      return;
    }
  }

  next();
}

export function createAuthMiddleware(
  database: NodePgDatabase<typeof schema> = defaultDb
) {
  const requireAuth = async (
    req: Request,
    _res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { token } = extractAuthCredentials(req);
      if (!token) {
        next(new UnauthorizedError('Authentication required.'));
        return;
      }

      const context = await verifySession(database, token);
      if (!context) {
        next(new UnauthorizedError('Session is invalid, expired, or revoked.'));
        return;
      }

      req.auth = context;
      next();
    } catch (error) {
      next(error);
    }
  };

  const requireRole = (...allowedRoles: UserRole[]) => {
    return (req: Request, _res: Response, next: NextFunction): void => {
      if (!req.auth) {
        next(new UnauthorizedError('Authentication required.'));
        return;
      }

      if (!allowedRoles.includes(req.auth.user.role)) {
        next(
          new ForbiddenError(
            'Your role does not have permission to perform this action.'
          )
        );
        return;
      }

      next();
    };
  };

  const requireEmployeeOwnershipOrRole = (
    paramName = 'id',
    ...privilegedRoles: UserRole[]
  ) => {
    return (req: Request, _res: Response, next: NextFunction): void => {
      if (!req.auth) {
        next(new UnauthorizedError('Authentication required.'));
        return;
      }

      const rawId = req.params[paramName];
      const targetEmployeeId = Number(rawId);
      if (!Number.isInteger(targetEmployeeId) || targetEmployeeId <= 0) {
        next(new BadRequestError('Invalid employee identifier.'));
        return;
      }

      const user = req.auth.user;
      if (privilegedRoles.includes(user.role)) {
        next();
        return;
      }

      if (user.employeeId !== null && user.employeeId === targetEmployeeId) {
        next();
        return;
      }

      next(
        new ForbiddenError(
          'Employees may only access their own personal records.'
        )
      );
    };
  };

  const requireManagerScope = (
    resolveDepartmentId: (req: Request) => Promise<number | null> | number | null
  ) => {
    return async (
      req: Request,
      _res: Response,
      next: NextFunction
    ): Promise<void> => {
      try {
        if (!req.auth) {
          next(new UnauthorizedError('Authentication required.'));
          return;
        }

        const user = req.auth.user;
        if (user.role === 'admin') {
          next();
          return;
        }

        if (user.role !== 'manager') {
          next(
            new ForbiddenError(
              'Manager or administrator permissions are required.'
            )
          );
          return;
        }

        if (user.departmentId === null) {
          next(
            new ForbiddenError(
              'Manager account has no assigned department scope.'
            )
          );
          return;
        }

        const targetDeptId = await resolveDepartmentId(req);
        if (targetDeptId === null || targetDeptId !== user.departmentId) {
          next(
            new ForbiddenError(
              'Managers may only access records within their assigned department.'
            )
          );
          return;
        }

        next();
      } catch (error) {
        next(error);
      }
    };
  };

  return {
    requireAuth,
    requireRole,
    requireEmployeeOwnershipOrRole,
    requireManagerScope,
  };
}

/**
 * Enforces employee aggregate-only workload privacy on individual check-in records.
 * Even administrators and managers cannot read individual energyLevel or personal note
 * values when privacyLevel === 'aggregate_only'.
 */
export function enforceWorkloadCheckinPrivacy<
  T extends {
    employeeId: number;
    energyLevel: number;
    note: string | null;
    privacyLevel: 'aggregate_only' | 'manager_visible';
  },
>(
  checkin: T,
  requester: { employeeId: number | null }
): Omit<T, 'energyLevel' | 'note'> & {
  energyLevel: number | null;
  note: string | null;
  privacyRedacted: boolean;
} {
  const isOwner =
    requester.employeeId !== null &&
    requester.employeeId === checkin.employeeId;

  if (checkin.privacyLevel === 'aggregate_only' && !isOwner) {
    return {
      ...checkin,
      energyLevel: null,
      note: null,
      privacyRedacted: true,
    };
  }

  return {
    ...checkin,
    privacyRedacted: false,
  };
}
