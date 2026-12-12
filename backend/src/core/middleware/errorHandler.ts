// src/core/middleware/errorHandler.ts
import { Request, Response, NextFunction } from 'express';
import { sendError } from '../utils/response';
import { env } from '../config/env';

/**
 * Global Express error handling middleware.
 * Ensures zero stack-trace leakage in production.
 */
export const errorHandler = (
  err: Error,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  next: NextFunction
): void => {
  console.error(`[Error] ${req.method} ${req.url}:`, err.message);

  if (err instanceof SyntaxError && 'body' in err) {
    sendError(res, 'Invalid JSON in request body.', 400, 'INVALID_JSON');
    return;
  }

  const errWithStatus = err as Error & { status?: number; code?: string; type?: string };
  if (errWithStatus.code === 'CORS_NOT_ALLOWED' || errWithStatus.status === 403) {
    sendError(res, 'Origin not allowed by CORS policy.', 403, 'CORS_NOT_ALLOWED');
    return;
  }

  if (err.name === 'MulterError' || err.message?.includes('Unsupported file format')) {
    sendError(res, `File upload error: ${err.message}`, 400, 'UPLOAD_ERROR');
    return;
  }

  // Express body-parser limit exceeded (Test 11.2 expects 413 Payload Too Large)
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
