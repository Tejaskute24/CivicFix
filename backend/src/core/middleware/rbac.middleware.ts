// src/core/middleware/rbac.middleware.ts
import { Request, Response, NextFunction } from 'express';
import { Role } from '@prisma/client';
import { sendError } from '../utils/response';
import { prisma } from '../database/prisma';

/**
 * Role-Based Access Control Middleware.
 * Ensures the authenticated user possesses one of the allowed roles.
 */
export const requireRole = (...allowedRoles: Role[]) => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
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

    if (req.user.role === Role.AUTHORITY) {
      const dbUser = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: { role: true, authorityApproved: true },
      });

      if (!dbUser || dbUser.role !== Role.AUTHORITY || !dbUser.authorityApproved) {
        sendError(
          res,
          'Authority account is pending admin approval.',
          403,
          'AUTHORITY_PENDING_APPROVAL'
        );
        return;
      }
    }

    next();
  };
};
