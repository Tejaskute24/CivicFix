// src/core/utils/response.ts
import { Response } from 'express';
import { APIResponse, APIError } from '../types';
import { env } from '../config/env';

export const sendSuccess = <T>(
  res: Response,
  data: T,
  message?: string,
  statusCode = 200
): Response<APIResponse<T>> => {
  return res.status(statusCode).json({
    success: true,
    data,
    ...(message ? { message } : {}),
  });
};

export const sendError = (
  res: Response,
  error: string,
  statusCode = 400,
  code?: string,
  details?: unknown
): Response<APIError> => {
  const safeError =
    env.NODE_ENV === 'production' && statusCode >= 500
      ? 'An unexpected internal server error occurred.'
      : error;

  return res.status(statusCode).json({
    success: false,
    error: safeError,
    ...(code ? { code } : {}),
    ...(details ? { details } : {}),
  });
};
