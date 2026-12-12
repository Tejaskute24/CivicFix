import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ComplaintStatus } from '@prisma/client';

const {
  mockUserFindUnique,
  mockUserUpdate,
  mockUserUpdateMany,
  mockCouponCreate,
  mockComplaintFindUnique,
  mockResolutionUpdate,
  mockComplaintUpdate,
  mockStatusHistoryCreate,
  mockRatnaLedgerFindFirst,
  mockTransaction,
} = vi.hoisted(() => ({
  mockUserFindUnique: vi.fn(),
  mockUserUpdate: vi.fn(),
  mockUserUpdateMany: vi.fn(),
  mockCouponCreate: vi.fn(),
  mockComplaintFindUnique: vi.fn(),
  mockResolutionUpdate: vi.fn(),
  mockComplaintUpdate: vi.fn(),
  mockStatusHistoryCreate: vi.fn(),
  mockRatnaLedgerFindFirst: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock('../core/config/env', () => ({
  env: {
    PORT: 3001,
    NODE_ENV: 'test',
    FRONTEND_URL: 'http://localhost:3000',
    CORS_ORIGINS: [],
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
    user: {
      findUnique: mockUserFindUnique,
      update: mockUserUpdate,
      updateMany: mockUserUpdateMany,
    },
    coupon: { create: mockCouponCreate },
    complaint: {
      findUnique: mockComplaintFindUnique,
      update: mockComplaintUpdate,
    },
    resolutionVerification: { update: mockResolutionUpdate },
    statusHistory: { create: mockStatusHistoryCreate },
    ratnaLedger: { findFirst: mockRatnaLedgerFindFirst },
    $transaction: mockTransaction,
  },
}));

import { RatnaService } from '../features/ratna/ratna.service';
import { ComplaintsService } from '../features/complaints/complaints.service';
import { AuthorityService } from '../features/authority/authority.service';
import { AdminService } from '../features/admin/admin.service';

describe('Phase 3: Points and Complaint States', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTransaction.mockImplementation(async (fnOrArr: unknown) => {
      if (typeof fnOrArr === 'function') {
        return fnOrArr({
          user: {
            findUnique: mockUserFindUnique,
            updateMany: mockUserUpdateMany,
          },
          coupon: { create: mockCouponCreate },
          complaint: {
            findUnique: mockComplaintFindUnique,
            update: mockComplaintUpdate,
          },
          complaintAssignment: { create: vi.fn() },
          statusHistory: { create: mockStatusHistoryCreate },
          resolutionVerification: { update: mockResolutionUpdate },
        });
      }
      return Promise.all(fnOrArr as Promise<unknown>[]);
    });
  });

  it('E3: redeemCoupon rejects unknown partner and insufficient balance atomically', async () => {
    await expect(RatnaService.redeemCoupon('u1', 'HACKED_PARTNER')).rejects.toThrow(
      /Unknown reward partner/
    );

    mockUserFindUnique.mockResolvedValueOnce({ accountStatus: 'ACTIVE', isFlagged: false });
    mockUserUpdateMany.mockResolvedValueOnce({ count: 0 });
    await expect(RatnaService.redeemCoupon('u1', 'FREE_RIDE')).rejects.toThrow(
      /Insufficient Ratna balance/
    );
  });

  it('D4: redeemCoupon blocks UNDER_REVIEW and SUSPENDED users', async () => {
    mockUserFindUnique.mockResolvedValueOnce({ accountStatus: 'UNDER_REVIEW', isFlagged: true });
    await expect(RatnaService.redeemCoupon('u1', 'FREE_RIDE')).rejects.toThrow(
      /not eligible to redeem/
    );
  });

  it('E4: confirmResolution rejects missing resolution and already confirmed complaint', async () => {
    mockComplaintFindUnique.mockResolvedValueOnce({
      id: 'c1',
      userId: 'u1',
      status: ComplaintStatus.IN_PROGRESS,
      resolution: null,
    });
    mockUserFindUnique.mockResolvedValueOnce({ accountStatus: 'ACTIVE' });
    await expect(
      ComplaintsService.confirmResolution('c1', 'u1', { confirmed: true })
    ).rejects.toThrow(/No resolution submitted/);

    mockComplaintFindUnique.mockResolvedValueOnce({
      id: 'c1',
      userId: 'u1',
      status: ComplaintStatus.RESOLVED,
      resolution: { citizenConfirmed: true },
    });
    mockUserFindUnique.mockResolvedValueOnce({ accountStatus: 'ACTIVE' });
    await expect(
      ComplaintsService.confirmResolution('c1', 'u1', { confirmed: true })
    ).rejects.toThrow(/already been confirmed/);
  });

  it('H7: authority cannot resolve an already RESOLVED complaint or transition RESOLVED -> IN_PROGRESS', async () => {
    mockComplaintFindUnique.mockResolvedValueOnce({
      id: 'c1',
      status: ComplaintStatus.RESOLVED,
    });
    await expect(
      AuthorityService.resolveComplaint('c1', 'off1', {
        afterImageUrl: 'https://res.cloudinary.com/my-cloud/image/upload/v1/after.jpg',
      })
    ).rejects.toThrow(/already resolved or rejected/);

    mockComplaintFindUnique.mockResolvedValueOnce({
      id: 'c1',
      status: ComplaintStatus.RESOLVED,
    });
    await expect(
      AuthorityService.updateStatus('c1', 'off1', { status: ComplaintStatus.IN_PROGRESS })
    ).rejects.toThrow(/Invalid status transition/);
  });

  it('H8: assignComplaint rejects assigning to a CITIZEN', async () => {
    mockComplaintFindUnique.mockResolvedValueOnce({
      status: ComplaintStatus.SUBMITTED,
      clusterId: null,
    });
    mockUserFindUnique.mockResolvedValueOnce({
      role: 'CITIZEN',
      authorityApproved: false,
    });
    await expect(
      AuthorityService.assignComplaint('c1', 'off1', { assignedToId: 'cit1' })
    ).rejects.toThrow(/must be an approved authority officer or admin/);
  });

  it('H10: AdminService.updateUser handles SUSPENDED and clears flagReason on ACTIVE', async () => {
    mockUserUpdate.mockResolvedValueOnce({ id: 'u1', accountStatus: 'SUSPENDED' });
    await AdminService.updateUser('u1', { status: 'SUSPENDED' });
    expect(mockUserUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ accountStatus: 'SUSPENDED' }),
      })
    );

    mockUserUpdate.mockResolvedValueOnce({ id: 'u1', accountStatus: 'ACTIVE', flagReason: null });
    await AdminService.updateUser('u1', { status: 'ACTIVE' });
    expect(mockUserUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          accountStatus: 'ACTIVE',
          isFlagged: false,
          flagReason: null,
        }),
      })
    );
  });
});
