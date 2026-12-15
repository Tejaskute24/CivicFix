// backend/src/features/ratna/ratna.service.ts
import crypto from 'crypto';
import { prisma } from '../../core/database/prisma';
import { RatnaEvent } from '@prisma/client';

export const REWARD_CATALOG: Record<string, { cost: number; value: number }> = {
  'Swiggy / Zomato': { cost: 50, value: 50 },
  'BigBasket / D-Mart': { cost: 100, value: 150 },
  BookMyShow: { cost: 200, value: 300 },
  'IRCTC Fee Waiver': { cost: 500, value: 500 },
  'JioCinema / Hotstar': { cost: 1000, value: 899 },
  FREE_RIDE: { cost: 100, value: 50 },
};

export const RATNA_REWARD_MAP: Record<RatnaEvent, number> = {
  COMPLAINT_SUBMITTED: 5,
  CLUSTER_JOINED: 2,
  COMPLAINT_RESOLVED: 10,
  RESOLUTION_CONFIRMED: 20,
  RESOLUTION_REJECTED_CORRECTLY: 15,
  REFERRAL_BONUS: 25,
  QUALITY_PHOTO: 1,
  COUPON_REDEEMED: 0,
};

export class RatnaService {
  /**
   * Atomically awards Ratna points to a user and logs the transaction.
   */
  public static async award(
    userId: string,
    event: RatnaEvent,
    complaintId?: string,
    note?: string
  ): Promise<number> {
    const amount = RATNA_REWARD_MAP[event] ?? 5;

    try {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { accountStatus: true, isFlagged: true },
      });
      if (!user || user.accountStatus !== 'ACTIVE' || user.isFlagged) {
        return 0;
      }

      if (complaintId) {
        const existing = await prisma.ratnaLedger.findFirst({
          where: { userId, event, complaintId },
          select: { id: true },
        });
        if (existing) {
          return 0;
        }
      }

      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const todayAgg = await prisma.ratnaLedger.aggregate({
        where: { userId, createdAt: { gte: startOfDay }, ratna: { gt: 0 } },
        _sum: { ratna: true },
      });
      const earnedToday = todayAgg._sum.ratna ?? 0;
      if (earnedToday + amount > 50) {
        return 0;
      }

      await prisma.$transaction([
        prisma.ratnaLedger.create({
          data: {
            userId,
            event,
            ratna: amount,
            complaintId,
            note: note || `Awarded for ${event.replace(/_/g, ' ').toLowerCase()}`,
          },
        }),
        prisma.user.update({
          where: { id: userId },
          data: {
            ratnaTotal: { increment: amount },
          },
        }),
      ]);

      return amount;
    } catch (err) {
      console.warn(`⚠️ Failed to award Ratna (${event}) to user ${userId}:`, err);
      return 0;
    }
  }

  /**
   * Retrieves high-ranking citizens sorted by accumulated Ratna points.
   */
  public static async getLeaderboard(
    scope: 'city' | 'ward' = 'city',
    ward?: string,
    limit = 50
  ) {
    return prisma.user.findMany({
      where: {
        role: 'CITIZEN',
        isFlagged: false,
        ...(scope === 'ward' && ward ? { jurisdiction: ward } : {}),
      },
      orderBy: { ratnaTotal: 'desc' },
      take: limit,
      select: {
        name: true,
        ratnaTotal: true,
        ...(scope === 'ward' ? { jurisdiction: true } : {}),
        _count: { select: { complaints: true } },
      },
    });
  }

  /**
   * Retrieves current balance, tier, and transaction ledger for a citizen.
   */
  public static async getUserStats(userId: string) {
    const [user, ledger, coupons] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, ratnaTotal: true, role: true },
      }),
      prisma.ratnaLedger.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 25,
        include: {
          complaint: {
            select: { id: true, category: true, address: true },
          },
        },
      }),
      prisma.coupon.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const total = user?.ratnaTotal ?? 0;

    // Calculate Tier
    let tierName = 'Nagarik (नागरिक)';
    let tierLevel = 1;
    let nextTierPoints = 50;

    if (total >= 1000) {
      tierName = 'Lok Mitra (लोक मित्र)';
      tierLevel = 5;
      nextTierPoints = 1000;
    } else if (total >= 500) {
      tierName = 'Rakshal (रक्षक)';
      tierLevel = 4;
      nextTierPoints = 1000;
    } else if (total >= 200) {
      tierName = 'Prahari (प्रहरी)';
      tierLevel = 3;
      nextTierPoints = 500;
    } else if (total >= 50) {
      tierName = 'Sevak (सेवक)';
      tierLevel = 2;
      nextTierPoints = 200;
    }

    return {
      total,
      tierName,
      tierLevel,
      nextTierPoints,
      history: ledger,
      coupons,
    };
  }

  /**
   * Deducts Ratna and issues an instant partner coupon code.
   */
  public static async redeemCoupon(userId: string, partner: string) {
    const item = REWARD_CATALOG[partner];
    if (!item) {
      throw new Error('Unknown reward partner.');
    }

    const randomHex = crypto.randomBytes(4).toString('hex').toUpperCase();
    const code = `RATNA-${randomHex}`;
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days

    return prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { accountStatus: true, isFlagged: true },
      });
      if (!user || user.accountStatus !== 'ACTIVE' || user.isFlagged) {
        throw new Error('Account is not eligible to redeem rewards.');
      }

      const updated = await tx.user.updateMany({
        where: { id: userId, ratnaTotal: { gte: item.cost } },
        data: { ratnaTotal: { decrement: item.cost } },
      });

      if (updated.count === 0) {
        throw new Error('Insufficient Ratna balance to redeem this coupon.');
      }

      const createdCoupon = await tx.coupon.create({
        data: {
          userId,
          code,
          partner,
          value: item.value,
          ratnaSpent: item.cost,
          expiresAt,
        },
      });

      await tx.ratnaLedger.create({
        data: {
          userId,
          event: 'COUPON_REDEEMED',
          ratna: -item.cost,
          note: `Redeemed ${partner} coupon (${code})`,
        },
      });

      return createdCoupon;
    });
  }
}
