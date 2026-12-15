// src/features/auth/auth.service.ts
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { prisma } from '../../core/database/prisma';
import { env } from '../../core/config/env';
import { RegisterInput, LoginInput } from './auth.schema';
import { AuthUserPayload } from '../../core/types';
import { AppError } from '../../core/errors/AppError';

export class AuthService {
  public static async register(data: RegisterInput) {
    const existing = await prisma.user.findUnique({
      where: { email: data.email },
    });

    if (existing) {
      throw new Error('An account with this email address already exists.');
    }

    const hashedPassword = await bcrypt.hash(data.password, 12);

    const user = await prisma.user.create({
      data: {
        name: data.name,
        email: data.email,
        password: hashedPassword,
        phone: data.phone,
        role: data.role,
        authorityApproved: false,
        jurisdiction: data.jurisdiction,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        authorityApproved: true,
        jurisdiction: true,
        isFlagged: true,
        ratnaTotal: true,
        createdAt: true,
      },
    });

    const tokens = await this.issueTokens({
      id: user.id,
      email: user.email,
      role: user.role,
    });

    return {
      user: {
        ...user,
        ratnaTotal: user.ratnaTotal ?? 0,
      },
      ...tokens,
    };
  }

  public static async login(data: LoginInput) {
    const user = await prisma.user.findUnique({
      where: { email: data.email },
    });

    if (!user) {
      await bcrypt.compare(
        data.password,
        '$2b$12$C6UzMDM.H6dfI/f/IKcEeO6V5b6F6f6f6f6f6f6f6f6f6f6f6f6f6'
      );
      throw new Error('Invalid email or password.');
    }

    const passwordMatches = await bcrypt.compare(data.password, user.password);
    if (!passwordMatches) {
      throw new Error('Invalid email or password.');
    }

    if (user.accountStatus === 'SUSPENDED') {
      throw new Error('Account is suspended. Please contact an administrator.');
    }

    if (user.isFlagged) {
      // Still allow login, but inform that account is subject to review
    }

    const tokens = await this.issueTokens({
      id: user.id,
      email: user.email,
      role: user.role,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        authorityApproved: user.authorityApproved,
        jurisdiction: user.jurisdiction,
        isFlagged: user.isFlagged,
        ratnaTotal: user.ratnaTotal ?? 0,
      },
      ...tokens,
    };
  }

  public static async issueTokens(payload: AuthUserPayload, familyId?: string) {
    const jti = crypto.randomUUID();
    const fam = familyId || crypto.randomUUID();
    const accessToken = jwt.sign({ ...payload, type: 'access' }, env.JWT_SECRET, {
      expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    });
    const refreshToken = jwt.sign(
      { ...payload, type: 'refresh', jti },
      env.JWT_REFRESH_SECRET,
      { expiresIn: env.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions['expiresIn'] }
    );
    const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    try {
      await prisma.refreshToken.create({
        data: {
          id: jti,
          userId: payload.id,
          familyId: fam,
          tokenHash,
          expiresAt,
        },
      });
    } catch (err: unknown) {
      const prismaErr = err as { code?: string; meta?: unknown; message?: string };
      if (prismaErr?.code === 'P2021') {
        console.error('[AuthService] Missing table public.refresh_tokens:', {
          code: prismaErr.code,
          meta: prismaErr.meta,
          message: prismaErr.message,
        });
        throw new AppError('Authentication service temporarily unavailable.', 503, 'AUTH_STORAGE_ERROR', true);
      }
      throw err;
    }

    return { accessToken, refreshToken };
  }

  public static async refreshAccessToken(refreshToken: string) {
    let decoded: AuthUserPayload & { type?: string; jti?: string };
    try {
      decoded = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET) as AuthUserPayload & {
        type?: string;
        jti?: string;
      };
    } catch {
      throw new AppError('Refresh token is invalid or expired.', 401, 'INVALID_REFRESH_TOKEN');
    }

    if (decoded.type !== 'refresh' || !decoded.jti) {
      throw new AppError('Invalid token type.', 401, 'INVALID_REFRESH_TOKEN');
    }

    const row = await prisma.refreshToken.findUnique({ where: { id: decoded.jti } });
    const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');

    if (!row || row.tokenHash !== tokenHash || row.expiresAt < new Date()) {
      throw new AppError('Refresh token is invalid or expired.', 401, 'INVALID_REFRESH_TOKEN');
    }

    if (row.revokedAt || row.replacedById) {
      await prisma.refreshToken.updateMany({
        where: { familyId: row.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new AppError('Refresh token reuse detected.', 401, 'TOKEN_REUSE');
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.id },
      select: { id: true, email: true, role: true, accountStatus: true },
    });

    if (!user || user.accountStatus === 'SUSPENDED') {
      throw new AppError('User no longer exists or is suspended.', 403, 'ACCOUNT_SUSPENDED');
    }

    const newJti = crypto.randomUUID();
    const accessToken = jwt.sign(
      { id: user.id, email: user.email, role: user.role, type: 'access' },
      env.JWT_SECRET,
      { expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'] }
    );
    const newRefreshToken = jwt.sign(
      { id: user.id, email: user.email, role: user.role, type: 'refresh', jti: newJti },
      env.JWT_REFRESH_SECRET,
      { expiresIn: env.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions['expiresIn'] }
    );
    const newHash = crypto.createHash('sha256').update(newRefreshToken).digest('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await prisma.$transaction([
      prisma.refreshToken.update({
        where: { id: row.id },
        data: { revokedAt: new Date(), replacedById: newJti },
      }),
      prisma.refreshToken.create({
        data: {
          id: newJti,
          userId: user.id,
          familyId: row.familyId,
          tokenHash: newHash,
          expiresAt,
        },
      }),
    ]);

    return { accessToken, refreshToken: newRefreshToken };
  }

  public static async revokeByToken(refreshToken: string) {
    try {
      const decoded = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET) as { jti?: string };
      if (!decoded.jti) return;
      const row = await prisma.refreshToken.findUnique({ where: { id: decoded.jti } });
      if (row) {
        await prisma.refreshToken.updateMany({
          where: { familyId: row.familyId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    } catch {
      // Ignore invalid/expired token on logout
    }
  }

  public static async revokeAllForUser(userId: string) {
    await prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  public static generateTokens(payload: AuthUserPayload) {
    const accessToken = jwt.sign({ ...payload, type: 'access' }, env.JWT_SECRET, {
      expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    });

    const refreshToken = jwt.sign({ ...payload, type: 'refresh' }, env.JWT_REFRESH_SECRET, {
      expiresIn: env.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    });

    return { accessToken, refreshToken };
  }
}
