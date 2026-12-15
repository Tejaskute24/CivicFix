// src/features/auth/auth.controller.ts
import { Request, Response, NextFunction } from 'express';
import { AuthService } from './auth.service';
import { sendSuccess, sendError } from '../../core/utils/response';
import { env } from '../../core/config/env';
import { AppError } from '../../core/errors/AppError';
import { recordLoginFailure, clearLoginFailures } from '../../core/middleware/rateLimiter';

const REFRESH_COOKIE_NAME = 'civicfix_refresh_token';

const getRefreshCookieOptions = () => ({
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  // Cross-site Vercel -> Render requires 'none' in prod; moving under one registrable domain would allow 'lax'/'strict'
  sameSite: (env.NODE_ENV === 'production' ? 'none' : 'lax') as 'none' | 'lax',
  path: '/api/auth',
});

export class AuthController {
  public static async register(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await AuthService.register(req.body);

      res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, {
        ...getRefreshCookieOptions(),
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      });

      sendSuccess(
        res,
        { user: result.user, accessToken: result.accessToken },
        'User registered successfully.',
        201
      );
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Registration failed';
      sendError(res, message, 400, 'REGISTRATION_ERROR');
    }
  }

  public static async login(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await AuthService.login(req.body);
      clearLoginFailures(req);

      res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, {
        ...getRefreshCookieOptions(),
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      sendSuccess(
        res,
        { user: result.user, accessToken: result.accessToken },
        'Logged in successfully.'
      );
    } catch (err: unknown) {
      if (err instanceof AppError) {
        next(err);
        return;
      }
      const retryAfter = recordLoginFailure(req);
      if (retryAfter !== null) {
        const mins = Math.max(1, Math.ceil(retryAfter / 60));
        res.setHeader('Retry-After', String(retryAfter));
        res.status(429).json({
          success: false,
          error: `Too many failed login attempts. Try again in ${mins} minute(s).`,
          code: 'RATE_LIMITED',
          retryAfter,
        });
        return;
      }
      const message = err instanceof Error ? err.message : 'Invalid credentials';
      sendError(res, message, 401, 'INVALID_CREDENTIALS');
    }
  }

  public static async refresh(req: Request, res: Response, next: NextFunction) {
    try {
      const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
      if (!refreshToken) {
        sendError(res, 'Missing refresh token.', 401, 'UNAUTHORIZED');
        return;
      }

      const { accessToken, refreshToken: newRefreshToken } =
        await AuthService.refreshAccessToken(refreshToken);

      res.cookie(REFRESH_COOKIE_NAME, newRefreshToken, {
        ...getRefreshCookieOptions(),
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      sendSuccess(res, { accessToken }, 'Access token refreshed.');
    } catch (err: unknown) {
      res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieOptions());
      const message = err instanceof Error ? err.message : 'Token refresh failed';
      sendError(res, message, 401, 'REFRESH_FAILED');
    }
  }

  public static async logout(req: Request, res: Response, next: NextFunction) {
    try {
      const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
      if (refreshToken) {
        await AuthService.revokeByToken(refreshToken);
      }
      res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieOptions());
      sendSuccess(res, null, 'Logged out successfully.');
    } catch (err) {
      next(err);
    }
  }

  public static async logoutAll(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        sendError(res, 'Unauthorized', 401, 'UNAUTHORIZED');
        return;
      }
      await AuthService.revokeAllForUser(req.user.id);
      res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieOptions());
      sendSuccess(res, null, 'Logged out from all sessions.');
    } catch (err) {
      next(err);
    }
  }
}
