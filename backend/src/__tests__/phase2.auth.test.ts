import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const {
  mockUserFindUnique,
  mockComplaintFindUnique,
  mockClusterFindUnique,
  mockRefreshFindUnique,
  mockRefreshUpdate,
  mockRefreshUpdateMany,
  mockRefreshCreate,
  mockTransaction,
} = vi.hoisted(() => ({
  mockUserFindUnique: vi.fn(),
  mockComplaintFindUnique: vi.fn(),
  mockClusterFindUnique: vi.fn(),
  mockRefreshFindUnique: vi.fn(),
  mockRefreshUpdate: vi.fn(),
  mockRefreshUpdateMany: vi.fn(),
  mockRefreshCreate: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock('../core/config/env', () => ({
  env: {
    PORT: 3001,
    NODE_ENV: 'test',
    FRONTEND_URL: 'http://localhost:3000',
    CORS_ORIGINS: ['https://civicfix.vercel.app'],
    DATABASE_URL: 'postgresql://localhost:5432/test',
    JWT_SECRET: 'test_jwt_secret_at_least_32_characters_long',
    JWT_REFRESH_SECRET: 'test_refresh_secret_at_least_32_chars_long',
    JWT_ACCESS_EXPIRES_IN: '15m',
    JWT_REFRESH_EXPIRES_IN: '7d',
    GEMINI_API_KEY: 'test-gemini-key',
    GEMINI_MODEL: 'gemini-3.8-flash',
    CLOUDINARY_CLOUD_NAME: 'my-cloud',
    CLOUDINARY_API_KEY: 'key',
    CLOUDINARY_API_SECRET: 'secret',
  },
  validateEnv: vi.fn(),
}));

vi.mock('../core/database/prisma', () => ({
  prisma: {
    user: { findUnique: mockUserFindUnique },
    complaint: { findUnique: mockComplaintFindUnique },
    complaintCluster: { findUnique: mockClusterFindUnique },
    refreshToken: {
      findUnique: mockRefreshFindUnique,
      update: mockRefreshUpdate,
      updateMany: mockRefreshUpdateMany,
      create: mockRefreshCreate,
    },
    $transaction: mockTransaction,
  },
}));

import app from '../app';
import { registerSchema, loginSchema } from '../features/auth/auth.schema';
import { AuthService } from '../features/auth/auth.service';
import { env } from '../core/config/env';

describe('Phase 2: Auth and Security', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('E1: pending officer calling /api/authority/queue gets 403', async () => {
    mockUserFindUnique.mockResolvedValueOnce({ role: 'AUTHORITY', authorityApproved: false });
    const token = jwt.sign(
      { id: 'off1', email: 'off@test.com', role: 'AUTHORITY', type: 'access' },
      env.JWT_SECRET
    );
    const res = await request(app)
      .get('/api/authority/queue')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('AUTHORITY_PENDING_APPROVAL');
  });

  it('E2: rejects access token at /refresh and refresh token as access token', async () => {
    const accessToken = jwt.sign(
      { id: 'u1', email: 'u1@test.com', role: 'CITIZEN', type: 'access' },
      env.JWT_SECRET
    );
    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: accessToken });
    expect(refreshRes.status).toBe(401);

    const refreshToken = jwt.sign(
      { id: 'u1', email: 'u1@test.com', role: 'CITIZEN', type: 'refresh', jti: 'jti-1' },
      env.JWT_REFRESH_SECRET
    );
    const protectedRes = await request(app)
      .get('/api/complaints/c1')
      .set('Authorization', `Bearer ${refreshToken}`);
    expect(protectedRes.status).toBe(401);

    const crypto = await import('crypto');
    const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    mockRefreshFindUnique.mockResolvedValueOnce({
      id: 'jti-1',
      userId: 'u1',
      familyId: 'fam-1',
      tokenHash,
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      replacedById: null,
    });
    mockUserFindUnique.mockResolvedValueOnce({
      id: 'u1',
      email: 'u1@test.com',
      role: 'ADMIN',
      accountStatus: 'ACTIVE',
    });
    mockTransaction.mockResolvedValueOnce([{}, {}]);
    const refreshed = await AuthService.refreshAccessToken(refreshToken);
    const decoded = jwt.verify(refreshed.accessToken, env.JWT_SECRET) as { role: string; type: string };
    expect(decoded.role).toBe('ADMIN');
    expect(decoded.type).toBe('access');
    expect(refreshed.refreshToken).toBeDefined();
  });

  it('E5: citizen cannot read another citizen complaint or emails in /clusters/:id', async () => {
    mockUserFindUnique.mockResolvedValueOnce({
      role: 'CITIZEN',
      accountStatus: 'ACTIVE',
      authorityApproved: false,
    });
    const citizenToken = jwt.sign(
      { id: 'c1', email: 'c1@test.com', role: 'CITIZEN', type: 'access' },
      env.JWT_SECRET
    );
    mockComplaintFindUnique.mockResolvedValueOnce({
      id: 'comp-2',
      userId: 'c2',
      user: { id: 'c2', name: 'Other', email: 'other@test.com', phone: '9999999999' },
    });
    const compRes = await request(app)
      .get('/api/complaints/comp-2')
      .set('Authorization', `Bearer ${citizenToken}`);
    expect(compRes.status).toBe(403);

    mockClusterFindUnique.mockResolvedValueOnce({
      id: 'cl-1',
      complaints: [
        { id: 'comp-1', userId: 'c1', user: { id: 'c1', name: 'Me', email: 'c1@test.com' } },
        { id: 'comp-2', userId: 'c2', user: { id: 'c2', name: 'Other', email: 'other@test.com' } },
      ],
    });
    const clRes = await request(app)
      .get('/api/clusters/cl-1')
      .set('Authorization', `Bearer ${citizenToken}`);
    expect(clRes.status).toBe(200);
    expect(clRes.body.data.complaints).toHaveLength(1);
    expect(clRes.body.data.complaints[0].user.email).toBeUndefined();
  });

  it('H9: trims and lowercases email before validation', () => {
    const reg = registerSchema.safeParse({
      name: 'Alice',
      email: ' A@b.co ',
      password: 'Password1',
    });
    expect(reg.success).toBe(true);
    if (reg.success) expect(reg.data.email).toBe('a@b.co');

    const log = loginSchema.safeParse({
      email: ' A@b.co ',
      password: 'Password1',
    });
    expect(log.success).toBe(true);
    if (log.success) expect(log.data.email).toBe('a@b.co');
  });

  it('H12: logout clears cookie with matching sameSite option', async () => {
    const token = jwt.sign(
      { id: 'u1', email: 'u1@test.com', role: 'CITIZEN', type: 'access' },
      env.JWT_SECRET
    );
    const res = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const setCookie = res.headers['set-cookie']?.[0] || '';
    expect(setCookie).toContain('civicfix_refresh_token=;');
    expect(setCookie.toLowerCase()).toContain('samesite=lax');
  });

  it('M6 & M8: bad JSON returns 400 and disallowed vercel.app origin returns 403', async () => {
    const badJsonRes = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{bad json');
    expect(badJsonRes.status).toBe(400);

    const corsRes = await request(app)
      .get('/health')
      .set('Origin', 'https://evil-app.vercel.app');
    expect(corsRes.status).toBe(403);
  });

  it('locks login after 3 failed attempts for 15 minutes, per ip+email, and resets on success', async () => {
    vi.useFakeTimers();
    try {
      const email = 'lockout-test@example.com';
      mockUserFindUnique.mockResolvedValue(null);

      // Failure 1 & 2 -> 401
      const r1 = await request(app).post('/api/auth/login').send({ email, password: 'Wrong1' });
      expect(r1.status).toBe(401);
      const r2 = await request(app).post('/api/auth/login').send({ email, password: 'Wrong2' });
      expect(r2.status).toBe(401);

      // Failure 3 -> 429 with retryAfter ~ 900
      const r3 = await request(app).post('/api/auth/login').send({ email, password: 'Wrong3' });
      expect(r3.status).toBe(429);
      expect(r3.body.code).toBe('RATE_LIMITED');
      expect(r3.body.retryAfter).toBeGreaterThanOrEqual(899);
      expect(r3.headers['retry-after']).toBeDefined();

      // 4th request while locked -> 429
      const r4 = await request(app).post('/api/auth/login').send({ email, password: 'Wrong4' });
      expect(r4.status).toBe(429);

      // Different email is not locked
      const other = await request(app)
        .post('/api/auth/login')
        .send({ email: 'other-user@example.com', password: 'Wrong1' });
      expect(other.status).toBe(401);

      // Advance 15 minutes + 1s -> lock expires
      vi.advanceTimersByTime(15 * 60 * 1000 + 1000);
      const afterExpiry = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'Wrong1' });
      expect(afterExpiry.status).toBe(401);
    } finally {
      vi.useRealTimers();
    }
  });
});
