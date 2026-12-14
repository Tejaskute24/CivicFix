import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

// Mock env before importing modules
vi.mock('../core/config/env', () => ({
  env: {
    PORT: 3001,
    NODE_ENV: 'test',
    FRONTEND_URL: 'http://localhost:3000',
    CORS_ORIGINS: [],
    DATABASE_URL: 'postgresql://localhost:5432/test',
    JWT_SECRET: 'test_jwt_secret_at_least_32_characters_long',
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
    user: {
      findUnique: vi.fn().mockImplementation(async ({ where }: { where: { id: string } }) => {
        if (where.id === 'a1') {
          return { role: 'ADMIN', accountStatus: 'ACTIVE', authorityApproved: true };
        }
        return { role: 'CITIZEN', accountStatus: 'ACTIVE', authorityApproved: false };
      }),
    },
  },
}));

const mockGenerateContent = vi.fn();
vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = {
      generateContent: mockGenerateContent,
    };
  },
}));

import { isAllowedCloudinaryImageUrl, urlToInlinePart } from '../core/external/gemini';
import { AIService } from '../features/ai/ai.service';
import { createComplaintSchema } from '../features/complaints/complaints.schema';
import { resolveComplaintSchema } from '../features/authority/authority.schema';
import app from '../app';

describe('Phase 1: Gemini (E6, H1, H2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('H1: SSRF & Cloudinary URL validation', () => {
    it('allows HTTPS res.cloudinary.com URLs under our cloud name', () => {
      expect(
        isAllowedCloudinaryImageUrl('https://res.cloudinary.com/my-cloud/image/upload/v1/pothole.jpg')
      ).toBe(true);
    });

    it('rejects HTTP, other hosts, and other cloud names', () => {
      expect(
        isAllowedCloudinaryImageUrl('http://res.cloudinary.com/my-cloud/image/upload/v1/pothole.jpg')
      ).toBe(false);
      expect(
        isAllowedCloudinaryImageUrl('https://evil.com/my-cloud/image/upload/v1/pothole.jpg')
      ).toBe(false);
      expect(
        isAllowedCloudinaryImageUrl('https://res.cloudinary.com/other-cloud/image/upload/v1/pothole.jpg')
      ).toBe(false);
      expect(isAllowedCloudinaryImageUrl('http://169.254.169.254/latest/meta-data/')).toBe(false);
    });

    it('rejects disallowed URLs in urlToInlinePart without calling fetch', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      await expect(urlToInlinePart('http://127.0.0.1:8080/secret')).rejects.toThrow();
      expect(fetchSpy).not.toHaveBeenCalled();
      fetchSpy.mockRestore();
    });

    it('rejects non-image content-type in urlToInlinePart', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response('<html></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        })
      );
      await expect(
        urlToInlinePart('https://res.cloudinary.com/my-cloud/image/upload/v1/test.jpg')
      ).rejects.toThrow(/Unsupported image content-type/);
      fetchSpy.mockRestore();
    });

    it('rejects non-Cloudinary URLs in complaint and authority zod schemas', () => {
      const badComplaint = createComplaintSchema.safeParse({
        title: 'Broken road',
        description: 'Large pothole near hospital',
        category: 'POTHOLE',
        latitude: 19.076,
        longitude: 72.8777,
        imageUrl: 'https://evil.com/pothole.jpg',
      });
      expect(badComplaint.success).toBe(false);

      const badResolve = resolveComplaintSchema.safeParse({
        afterImageUrl: 'https://evil.com/after.jpg',
      });
      expect(badResolve.success).toBe(false);
    });
  });

  describe('E6: @google/genai SDK + structured JSON + zod validation', () => {
    it('calls ai.models.generateContent with GEMINI_MODEL and validates JSON with zod', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { 'content-type': 'image/jpeg', 'content-length': '3' },
        })
      );

      mockGenerateContent.mockResolvedValueOnce({
        text: JSON.stringify({ category: 'POTHOLE', confidence: 0.92 }),
      });

      const result = await AIService.analyzeImageForCategory(
        'https://res.cloudinary.com/my-cloud/image/upload/v1/pothole.jpg'
      );

      expect(mockGenerateContent).toHaveBeenCalledWith(
        expect.objectContaining({
          model: 'gemini-3.8-flash',
          config: expect.objectContaining({
            responseMimeType: 'application/json',
          }),
        })
      );
      expect(result).toEqual({
        category: 'POTHOLE',
        confidence: 0.92,
        aiAvailable: true,
      });

      fetchSpy.mockRestore();
    });

    it('returns safe fallback when Gemini returns invalid JSON', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { 'content-type': 'image/jpeg', 'content-length': '3' },
        })
      );

      mockGenerateContent.mockResolvedValueOnce({
        text: 'not valid json',
      });

      const result = await AIService.analyzeImageForCategory(
        'https://res.cloudinary.com/my-cloud/image/upload/v1/pothole2.jpg'
      );
      expect(result).toEqual({ category: 'OTHER', confidence: 0.5, aiAvailable: false });

      fetchSpy.mockRestore();
    });
  });

  describe('H2: /api/ai/health auth + ADMIN role + real model name', () => {
    const secret = 'test_jwt_secret_at_least_32_characters_long';

    it('returns 401 without token', async () => {
      const res = await request(app).get('/api/ai/health');
      expect(res.status).toBe(401);
    });

    it('returns 403 for CITIZEN role', async () => {
      const token = jwt.sign({ id: 'u1', email: 'c@test.com', role: 'CITIZEN', type: 'access' }, secret);
      const res = await request(app)
        .get('/api/ai/health')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(403);
    });

    it('returns 200 with real model name for ADMIN role', async () => {
      mockGenerateContent.mockResolvedValueOnce({ text: 'OK' });
      const token = jwt.sign({ id: 'a1', email: 'a@test.com', role: 'ADMIN', type: 'access' }, secret);
      const res = await request(app)
        .get('/api/ai/health')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(res.body.data.model).toBe('gemini-3.8-flash');
      expect(res.body.data.response).toBe('OK');
    });
  });
});
