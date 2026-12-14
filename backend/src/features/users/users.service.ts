// src/features/users/users.service.ts
import { prisma } from '../../core/database/prisma';
import { UpdateProfileInput } from './users.schema';

export class UsersService {
  public static async getProfile(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        phone: true,
        role: true,
        authorityApproved: true,
        accountStatus: true,
        jurisdiction: true,
        isFlagged: true,
        ratnaTotal: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new Error('User not found.');
    }

    return user;
  }

  public static async updateProfile(userId: string, data: UpdateProfileInput) {
    const existing = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(data.name ? { name: data.name } : {}),
        ...(data.phone ? { phone: data.phone } : {}),
        ...(data.jurisdiction !== undefined && existing?.role !== 'AUTHORITY'
          ? { jurisdiction: data.jurisdiction }
          : {}),
      },
      select: {
        id: true,
        email: true,
        name: true,
        phone: true,
        role: true,
        authorityApproved: true,
        accountStatus: true,
        jurisdiction: true,
        updatedAt: true,
      },
    });

    return updated;
  }
}
