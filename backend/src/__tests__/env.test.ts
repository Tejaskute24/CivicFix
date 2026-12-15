import { describe, it, expect, afterEach } from 'vitest';
import { validateEnv } from '../core/config/env';

describe('Task 2: validateEnv fail-closed', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('passes in development without production secrets', () => {
    process.env.NODE_ENV = 'development';
    expect(() => validateEnv()).not.toThrow();
  });

  it('throws when NODE_ENV is unset and secrets are missing', () => {
    delete process.env.NODE_ENV;
    delete process.env.JWT_SECRET;
    expect(() => validateEnv()).toThrow(/Missing required environment variables/);
  });

  it('throws when JWT_SECRET is shorter than 32 chars in production', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'short';
    process.env.JWT_REFRESH_SECRET = 'a'.repeat(32);
    process.env.DATABASE_URL = 'postgresql://localhost:5432/db';
    process.env.GEMINI_API_KEY = 'key';
    process.env.CLOUDINARY_CLOUD_NAME = 'cloud';
    process.env.CLOUDINARY_API_KEY = 'k';
    process.env.CLOUDINARY_API_SECRET = 's';
    expect(() => validateEnv()).toThrow(/at least 32 characters/);
  });

  it('throws when JWT_SECRET and JWT_REFRESH_SECRET are identical', () => {
    process.env.NODE_ENV = 'production';
    const same = 'x'.repeat(32);
    process.env.JWT_SECRET = same;
    process.env.JWT_REFRESH_SECRET = same;
    process.env.DATABASE_URL = 'postgresql://localhost:5432/db';
    process.env.GEMINI_API_KEY = 'key';
    process.env.CLOUDINARY_CLOUD_NAME = 'cloud';
    process.env.CLOUDINARY_API_KEY = 'k';
    process.env.CLOUDINARY_API_SECRET = 's';
    expect(() => validateEnv()).toThrow(/must be different/);
  });
});
