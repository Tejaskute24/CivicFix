// src/core/middleware/rateLimiter.ts
import rateLimit from 'express-rate-limit';
import { Request, Response, NextFunction } from 'express';

const createRateLimiter = (
  windowMs: number,
  max: number,
  message = 'Too many requests. Please try again later.',
  extraOptions: Partial<Parameters<typeof rateLimit>[0]> = {}
) => {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true, // Return standard RateLimit headers
    legacyHeaders: false,
    handler: (req: Request, res: Response) => {
      res.status(429).json({
        success: false,
        error: message,
        code: 'RATE_LIMITED',
      });
    },
    ...extraOptions,
  });
};

// 1. Auth Login: 3 failed attempts triggers an immediate 15-minute lockout
const MAX_FAILS = 3;
const LOCK_MS = 15 * 60 * 1000;

interface LoginAttemptRecord {
  fails: number;
  lastFailAt: number;
  lockedUntil: number;
}

const loginAttempts = new Map<string, LoginAttemptRecord>();

const getLoginKey = (req: Request): string => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  return `${req.ip}_${email}`;
};

setInterval(() => {
  const now = Date.now();
  for (const [key, rec] of loginAttempts.entries()) {
    if (rec.lockedUntil <= now && now - rec.lastFailAt > LOCK_MS) {
      loginAttempts.delete(key);
    }
  }
}, 5 * 60 * 1000).unref();

export const authLoginLimiter = (req: Request, res: Response, next: NextFunction): void => {
  const key = getLoginKey(req);
  const rec = loginAttempts.get(key);
  const now = Date.now();

  if (rec && rec.lockedUntil > now) {
    const retryAfter = Math.ceil((rec.lockedUntil - now) / 1000);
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

  next();
};

export const recordLoginFailure = (req: Request): number | null => {
  const key = getLoginKey(req);
  const now = Date.now();
  const existing = loginAttempts.get(key);

  const rec: LoginAttemptRecord =
    !existing || now - existing.lastFailAt > LOCK_MS
      ? { fails: 0, lastFailAt: now, lockedUntil: 0 }
      : existing;

  rec.fails += 1;
  rec.lastFailAt = now;

  if (rec.fails >= MAX_FAILS) {
    rec.lockedUntil = now + LOCK_MS;
    rec.fails = 0;
    loginAttempts.set(key, rec);
    return Math.ceil(LOCK_MS / 1000);
  }

  loginAttempts.set(key, rec);
  return null;
};

export const clearLoginFailures = (req: Request): void => {
  loginAttempts.delete(getLoginKey(req));
};

// 2. Auth Register: 30 requests / 1 hour (account farming defense)
export const authRegisterLimiter = createRateLimiter(
  60 * 60 * 1000,
  30,
  'Too many accounts registered from this IP. Please try again after an hour.'
);

// 3. Complaint Submission: 30 requests / 1 hour (spam submission defense)
export const complaintSubmitLimiter = createRateLimiter(
  60 * 60 * 1000,
  30,
  'Submission limit reached (30 complaints per hour). Please wait before reporting more.'
);

// 4. Global API (authenticated): 100 requests / 1 minute
export const globalApiLimiter = createRateLimiter(
  60 * 1000,
  100,
  'High traffic detected. Please slow down your requests.'
);

// 5. AI Operations: 10 requests / 1 minute (Gemini quota protection)
export const aiLimiter = createRateLimiter(
  60 * 1000,
  10,
  'AI service rate limit exceeded. Please wait a minute before analyzing more images.'
);

// 6. Upload Operations: 5 requests / 1 minute (Cloudinary storage abuse protection)
export const uploadLimiter = createRateLimiter(
  60 * 1000,
  5,
  'Upload limit reached (5 images per minute). Please wait a moment.'
);

// 7. Admin Operations: 30 requests / 15 minutes (sensitive batch/recalculation protection)
export const adminApiLimiter = createRateLimiter(
  15 * 60 * 1000,
  30,
  'Admin rate limit exceeded. Please wait a few minutes.'
);

