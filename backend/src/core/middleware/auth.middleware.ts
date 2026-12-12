// src/core/middleware/auth.middleware.ts
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { sendError } from '../utils/response';
import { AuthUserPayload } from '../types';

export const authenticateToken = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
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
    req.user = decoded;
    next();
  } catch (err) {
    sendError(res, 'Invalid or expired authentication token.', 401, 'INVALID_TOKEN');
  }
};
