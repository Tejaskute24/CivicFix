// src/app.ts
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import { env } from './core/config/env';
import { globalApiLimiter } from './core/middleware/rateLimiter';
import { errorHandler } from './core/middleware/errorHandler';
import { getAiFallbacksCount } from './features/clustering/clustering.service';

// Feature route modules
import authRoutes from './features/auth/auth.routes';
import usersRoutes from './features/users/users.routes';
import complaintsRoutes from './features/complaints/complaints.routes';
import authorityRoutes from './features/authority/authority.routes';
import clusteringRoutes from './features/clustering/clustering.routes';
import mapRoutes from './features/map/map.routes';
import aiRoutes from './features/ai/ai.routes';
import uploadRoutes from './features/upload/upload.routes';
import adminRoutes from './features/admin/admin.routes';
import ratnaRoutes from './features/ratna/ratna.routes';

const app = express();

// Enable trust proxy for Render / Cloud reverse proxies (resolves real client IP)
app.set('trust proxy', 1);

// 1. Security & Core Middlewares
app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      const devOrigins =
        env.NODE_ENV !== 'production'
          ? [
              'http://localhost:3000',
              'http://localhost:5173',
              'http://127.0.0.1:3000',
              'http://127.0.0.1:5173',
            ]
          : [];
      const allowedOrigins = Array.from(
        new Set([env.FRONTEND_URL, ...env.CORS_ORIGINS, ...devOrigins].filter(Boolean))
      );

      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        const corsErr = new Error(`CORS: Origin '${origin}' is not allowed.`) as Error & {
          status?: number;
          code?: string;
        };
        corsErr.status = 403;
        corsErr.code = 'CORS_NOT_ALLOWED';
        callback(corsErr, false);
      }
    },
    credentials: true,
  })
);
app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));
app.use(express.json({ limit: '10kb' })); // Body limit prevents large payload DoS
app.use(cookieParser());

// 2. Health check probe
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'CivicFix API',
    uptime: process.uptime(),
    aiFallbacks: getAiFallbacksCount(),
  });
});

app.get('/ready', async (req, res) => {
  try {
    const { prisma } = await import('./core/database/prisma');
    await prisma.$queryRaw`SELECT 1`;
    const postgis = await prisma.$queryRaw<Array<{ version: string }>>`
      SELECT PostGIS_Version() AS version
    `;
    res.status(200).json({
      status: 'ready',
      db: 'ok',
      postgis: postgis[0]?.version || 'unknown',
      ai: {
        configured: Boolean(env.GEMINI_API_KEY),
        fallbacksSinceBoot: getAiFallbacksCount(),
      },
    });
  } catch (err) {
    res.status(503).json({
      status: 'not_ready',
      db: 'error',
      ai: {
        configured: Boolean(env.GEMINI_API_KEY),
        fallbacksSinceBoot: getAiFallbacksCount(),
      },
    });
  }
});

app.get('/api/health', async (req, res) => {
  try {
    const { prisma } = await import('./core/database/prisma');
    await prisma.$queryRaw`SELECT 1`;
    const reg = await prisma.$queryRaw<Array<{ refresh_tokens: string | null }>>`
      SELECT to_regclass('public.refresh_tokens')::text AS refresh_tokens
    `;
    res.status(200).json({
      status: 'ok',
      db: 'ok',
      refresh_tokens: reg[0]?.refresh_tokens ?? null,
    });
  } catch {
    res.status(503).json({ status: 'error', db: 'error', refresh_tokens: null });
  }
});

// 3. Mount Feature API Routes
app.use('/api/auth', authRoutes);
app.use('/api/user', globalApiLimiter, usersRoutes);
app.use('/api/complaints', globalApiLimiter, complaintsRoutes);
app.use('/api/authority', globalApiLimiter, authorityRoutes);
app.use('/api/clusters', globalApiLimiter, clusteringRoutes);
app.use('/api/map', globalApiLimiter, mapRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/admin', globalApiLimiter, adminRoutes);
app.use('/api/ratna', globalApiLimiter, ratnaRoutes);

// 4. 404 Fallback
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    error: `Endpoint not found: ${req.method} ${req.originalUrl}`,
    code: 'NOT_FOUND',
  });
});

// 5. Centralized Error Handler (must be last)
app.use(errorHandler);

export default app;
