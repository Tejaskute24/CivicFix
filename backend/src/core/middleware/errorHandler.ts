// src/core/middleware/errorHandler.ts
import { Request, Response, NextFunction } from 'express';
import { Prisma } from '@prisma/client';
import { sendError } from '../utils/response';
import { env } from '../config/env';
import { AppError } from '../errors/AppError';

/**
 * Global Express error handling middleware.
 * Ensures zero stack-trace or internal Prisma leakage in production.
 */
export const errorHandler = (
  err: Error,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  next: NextFunction
): void => {
  console.error(`[Error] ${req.method} ${req.url}:`, err.message);

  if (err instanceof AppError) {
    sendError(
      res,
      err.expose || env.NODE_ENV !== 'production' ? err.message : 'An unexpected error occurred.',
      err.status,
      err.code,
      err.details
    );
    return;
  }

  if (err instanceof SyntaxError && 'body' in err) {
    sendError(res, 'Invalid JSON in request body.', 400, 'INVALID_JSON');
    return;
  }

  const errWithStatus = err as Error & { status?: number; code?: string; type?: string };
  if (errWithStatus.code === 'CORS_NOT_ALLOWED') {
    sendError(res, 'Origin not allowed by CORS policy.', 403, 'CORS_NOT_ALLOWED');
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      sendError(res, 'A record with this value already exists.', 409, 'CONFLICT');
      return;
    }
    if (err.code === 'P2025') {
      sendError(res, 'Requested record was not found.', 404, 'NOT_FOUND');
      return;
    }
    sendError(res, 'Database operation failed.', 500, 'DATABASE_ERROR');
    return;
  }

  if (err instanceof Prisma.PrismaClientValidationError) {
    sendError(res, 'Invalid request parameters.', 400, 'VALIDATION_ERROR');
    return;
  }

  if (err.name === 'MulterError' || err.message?.includes('Unsupported file format')) {
    sendError(res, `File upload error: ${err.message}`, 400, 'UPLOAD_ERROR');
    return;
  }

  if (errWithStatus.type === 'entity.too.large' || errWithStatus.status === 413) {
    sendError(res, 'Payload Too Large: request body exceeds 10kb limit', 413, 'PAYLOAD_TOO_LARGE');
    return;
  }

  const message =
    env.NODE_ENV === 'production'
      ? 'An unexpected internal server error occurred.'
      : err.message || 'Internal server error';

  sendError(res, message, 500, 'INTERNAL_SERVER_ERROR');
};
