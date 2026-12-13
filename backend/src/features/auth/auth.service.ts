// src/features/auth/auth.service.ts
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { prisma } from '../../core/database/prisma';
import { env } from '../../core/config/env';
import { RegisterInput, LoginInput } from './auth.schema';
import { AuthUserPayload } from '../../core/types';

export class AuthService {
  public static async register(data: RegisterInput) {
    const existing = await prisma.user.findUnique({
      where: { email: data.email },
    });

    if (existing) {
      throw new Error('An account with this email address already exists.');
    }

    const hashedPassword = await bcrypt.hash(data.password, 10);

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

    const tokens = this.generateTokens({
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

    const tokens = this.generateTokens({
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

  public static async refreshAccessToken(refreshToken: string) {
    try {
      const decoded = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET) as AuthUserPayload & {
        type?: string;
      };
      if (decoded.type !== 'refresh') {
        throw new Error('Invalid token type.');
      }

      const user = await prisma.user.findUnique({
        where: { id: decoded.id },
        select: { id: true, email: true, role: true, accountStatus: true },
      });

      if (!user || user.accountStatus === 'SUSPENDED') {
        throw new Error('User no longer exists or is suspended.');
      }

      const accessToken = jwt.sign(
        { id: user.id, email: user.email, role: user.role, type: 'access' },
        env.JWT_SECRET,
        { expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'] }
      );
      return { accessToken };
    } catch {
      throw new Error('Refresh token is invalid or expired.');
    }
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
