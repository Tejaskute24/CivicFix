import { describe, it, expect, vi } from 'vitest';
import { Request, Response, NextFunction } from 'express';

vi.mock('../core/config/env', () => ({
  env: {
    NODE_ENV: 'production',
  },
}));

import { errorHandler } from '../core/middleware/errorHandler';
import { AppError } from '../core/errors/AppError';

function createMockRes() {
  const res: Partial<Response> = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res as Response;
}

describe('Task 6: errorHandler production masking', () => {
  const req = { method: 'GET', url: '/test' } as Request;
  const next = vi.fn() as NextFunction;

  it('masks unexpected internal errors in production', () => {
    const res = createMockRes();
    errorHandler(new Error('SELECT * FROM users WHERE secret = 1'), req, res, next);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        error: 'An unexpected internal server error occurred.',
        code: 'INTERNAL_SERVER_ERROR',
      })
    );
  });

  it('exposes AppError status, code, and message', () => {
    const res = createMockRes();
    errorHandler(new AppError('Complaint not found.', 404, 'NOT_FOUND'), req, res, next);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        error: 'Complaint not found.',
        code: 'NOT_FOUND',
      })
    );
  });
});
