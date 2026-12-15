// src/core/middleware/auth.middleware.ts
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import { env } from '../config/env';
import { sendError } from '../utils/response';
import { AuthUserPayload } from '../types';
import { memoryCache } from '../cache/memoryCache';
import { prisma } from '../database/prisma';

interface CachedAuthUser {
  role: Role;
  accountStatus: 'ACTIVE' | 'UNDER_REVIEW' | 'SUSPENDED';
  authorityApproved: boolean;
}

export function invalidateAuthUser(userId: string): void {
  memoryCache.del(`authuser:${userId}`);
}

export const authenticateToken = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;

  if (!token) {
    sendError(res, 'Authentication required. Missing Bearer token.', 401, 'UNAUTHORIZED');
    return;
  }

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as AuthUserPayload & { type?: string };
    if (decoded.type !== 'access') {
      sendError(res, 'Invalid token type.', 401, 'INVALID_TOKEN');
      return;
    }

    const cacheKey = `authuser:${decoded.id}`;
    let authUser = memoryCache.get<CachedAuthUser>(cacheKey);
    if (!authUser) {
      const dbUser = await prisma.user.findUnique({
        where: { id: decoded.id },
        select: { role: true, accountStatus: true, authorityApproved: true },
      });
      if (dbUser) {
        authUser = dbUser;
        memoryCache.set(cacheKey, authUser, 30);
      }
    }

    if (!authUser) {
      sendError(res, 'Invalid or expired authentication token.', 401, 'INVALID_TOKEN');
      return;
    }

    if (authUser.accountStatus === 'SUSPENDED') {
      sendError(res, 'Account is suspended.', 403, 'ACCOUNT_SUSPENDED');
      return;
    }

    req.user = {
      ...decoded,
      role: authUser.role,
      authorityApproved: authUser.authorityApproved,
    } as AuthUserPayload & { authorityApproved: boolean };

    next();
  } catch {
    sendError(res, 'Invalid or expired authentication token.', 401, 'INVALID_TOKEN');
  }
};
