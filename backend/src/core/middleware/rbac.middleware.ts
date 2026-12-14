// src/core/middleware/rbac.middleware.ts
import { Request, Response, NextFunction } from 'express';
import { Role } from '@prisma/client';
import { sendError } from '../utils/response';

/**
 * Role-Based Access Control Middleware.
 * Ensures the authenticated user possesses one of the allowed roles
 * and that AUTHORITY accounts are admin-approved.
 */
export const requireRole = (...allowedRoles: Role[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      sendError(res, 'Authentication required.', 401, 'UNAUTHORIZED');
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      sendError(
        res,
        `Forbidden: Access requires one of [${allowedRoles.join(', ')}] role.`,
        403,
        'FORBIDDEN'
      );
      return;
    }

    const userWithApproval = req.user as typeof req.user & { authorityApproved?: boolean };
    if (req.user.role === Role.AUTHORITY && !userWithApproval.authorityApproved) {
      sendError(
        res,
        'Authority account is pending admin approval.',
        403,
        'AUTHORITY_PENDING_APPROVAL'
      );
      return;
    }

    next();
  };
};
