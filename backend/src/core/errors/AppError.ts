// src/core/errors/AppError.ts
export class AppError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly expose: boolean;
  public readonly details?: unknown;

  constructor(
    message: string,
    status = 400,
    code = 'BAD_REQUEST',
    expose = true,
    details?: unknown
  ) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.expose = expose;
    this.details = details;
  }
}

export const badRequest = (message: string, code = 'BAD_REQUEST', details?: unknown) =>
  new AppError(message, 400, code, true, details);

export const unauthorized = (message = 'Authentication required.', code = 'UNAUTHORIZED') =>
  new AppError(message, 401, code, true);

export const forbidden = (message = 'Forbidden.', code = 'FORBIDDEN') =>
  new AppError(message, 403, code, true);

export const notFound = (message = 'Resource not found.', code = 'NOT_FOUND') =>
  new AppError(message, 404, code, true);

export const conflict = (message: string, code = 'CONFLICT') =>
  new AppError(message, 409, code, true);
