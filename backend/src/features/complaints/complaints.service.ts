// src/features/complaints/complaints.service.ts
import { ComplaintStatus } from '@prisma/client';
import { prisma } from '../../core/database/prisma';
import { CreateComplaintInput, ConfirmResolutionInput } from './complaints.schema';
import { sha256 } from '../../core/utils/hash';
import { SpamService } from '../admin/spam.service';
import { ClusteringService } from '../clustering/clustering.service';
import { PriorityService } from '../clustering/priority.service';
import { NotificationService } from '../admin/notification.service';
import { RatnaService } from '../ratna/ratna.service';
import { RatnaEvent } from '@prisma/client';
import { MapService } from '../map/map.service';

export class ComplaintsService {
  public static async createComplaint(userId: string, rawData: CreateComplaintInput) {
    const photoUrl = rawData.imageUrl || rawData.photoUrl || '';
    const description = rawData.title
      ? `${rawData.title}: ${rawData.description}`
      : rawData.description;

    const data = {
      ...rawData,
      photoUrl,
      description,
    };

    const upload = await prisma.upload.findUnique({
      where: { url: photoUrl },
    });
    if (!upload || upload.userId !== userId) {
      throw new Error('UNKNOWN_UPLOAD: Photo must be uploaded by the submitting user.');
    }
    const photoHash = upload.sha256;

    // 1. Run spam heuristic checks
    const spamCheck = await SpamService.checkSpamPatterns(
      userId,
      data.lat,
      data.lng,
      photoHash
    );

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { accountStatus: true, isFlagged: true },
    });
    if (!user) {
      throw new Error('User not found.');
    }
    if (user.accountStatus === 'SUSPENDED') {
      throw new Error('Account is suspended and cannot submit complaints.');
    }

    const isSpamHeld =
      spamCheck.isSpam || user.accountStatus === 'UNDER_REVIEW' || user.isFlagged;
    const initialStatus: ComplaintStatus = isSpamHeld
      ? ComplaintStatus.UNDER_REVIEW
      : ComplaintStatus.SUBMITTED;

    if (spamCheck.isSpam) {
      await prisma.user.update({
        where: { id: userId },
        data: {
          accountStatus: 'UNDER_REVIEW',
          isFlagged: true,
          flagReason: spamCheck.reason,
        },
      });
      console.warn(`🚨 Flagged complaint as SPAM for user ${userId}: ${spamCheck.reason}`);
    }

    // 2. Read-only cluster matching outside transaction (only for non-held complaints)
    const matchedClusterId = isSpamHeld
      ? null
      : await ClusteringService.findMatchingCluster({
        lat: data.lat,
        lng: data.lng,
        photoUrl: data.photoUrl,
        category: data.category,
      });

    // 3. Atomic transaction: attach/create cluster, create complaint, sync count & priority
    const complaint = await prisma.$transaction(async (tx) => {
      const clusterResult = isSpamHeld
        ? { clusterId: null as string | null, isSeed: false }
        : await ClusteringService.attachOrCreate(
          tx,
          { lat: data.lat, lng: data.lng, category: data.category },
          matchedClusterId
        );

      const created = await tx.complaint.create({
        data: {
          userId,
          category: data.category,
          description: data.description,
          photoUrl: data.photoUrl,
          photoHash,
          lat: data.lat,
          lng: data.lng,
          address: data.address,
          status: initialStatus,
          isSpamHeld,
          clusterId: clusterResult.clusterId,
          isSeed: clusterResult.isSeed,
          statusHistory: {
            create: {
              oldStatus: ComplaintStatus.SUBMITTED,
              newStatus: initialStatus,
              changedById: userId,
              notes: spamCheck.isSpam
                ? `Flagged for manual review: ${spamCheck.reason}`
                : 'Complaint submitted by citizen.',
            },
          },
        },
        include: {
          cluster: true,
          statusHistory: true,
        },
      });

      if (clusterResult.clusterId) {
        await ClusteringService.syncClusterCount(tx, clusterResult.clusterId);
        await PriorityService.recalculate(clusterResult.clusterId, tx);
      }

      return created;
    });

    // 4. Award Ratna civic points after transaction commits (non-blocking)
    if (!isSpamHeld) {
      try {
        await RatnaService.award(userId, RatnaEvent.COMPLAINT_SUBMITTED, complaint.id);
        await RatnaService.award(userId, RatnaEvent.QUALITY_PHOTO, complaint.id);
        if (complaint.clusterId && !complaint.isSeed) {
          await RatnaService.award(userId, RatnaEvent.CLUSTER_JOINED, complaint.id);
        }
      } catch (err) {
        console.warn('Ratna award failed after complaint creation:', err);
      }
    }

    MapService.invalidateCache();

    return complaint;
  }

  public static async getMyComplaints(userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;

    const [total, complaints] = await Promise.all([
      prisma.complaint.count({ where: { userId } }),
      prisma.complaint.findMany({
        where: { userId },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          cluster: true,
          assignments: {
            include: {
              assignedTo: { select: { id: true, name: true, jurisdiction: true } },
            },
          },
          resolution: true,
          statusHistory: { orderBy: { createdAt: 'asc' } },
        },
      }),
    ]);

    return {
      complaints,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  public static async getComplaintById(id: string) {
    const complaint = await prisma.complaint.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, name: true, email: true, phone: true } },
        cluster: true,
        assignments: {
          include: {
            assignedTo: { select: { id: true, name: true, jurisdiction: true } },
          },
        },
        resolution: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });

    if (!complaint) {
      throw new Error('Complaint not found.');
    }

    return complaint;
  }

  public static async confirmResolution(
    complaintId: string,
    userId: string,
    data: ConfirmResolutionInput
  ) {
    const complaint = await prisma.complaint.findUnique({
      where: { id: complaintId },
      include: { resolution: true },
    });

    if (!complaint) {
      throw new Error('Complaint not found.');
    }

    if (complaint.userId !== userId) {
      throw new Error('You do not have permission to confirm this resolution.');
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { accountStatus: true },
    });
    if (user?.accountStatus === 'SUSPENDED') {
      throw new Error('Account is suspended and cannot confirm resolutions.');
    }

    if (complaint.isSpamHeld) {
      throw new Error('Spam-held complaints cannot be confirmed.');
    }

    if (!complaint.resolution) {
      throw new Error('No resolution submitted for this complaint yet.');
    }

    if (complaint.resolution.citizenConfirmed || complaint.status === ComplaintStatus.RESOLVED) {
      throw new Error('Resolution has already been confirmed.');
    }

    if (complaint.status !== ComplaintStatus.UNDER_REVIEW) {
      throw new Error('Complaint is not awaiting citizen confirmation.');
    }

    const newStatus = data.confirmed
      ? ComplaintStatus.RESOLVED
      : ComplaintStatus.IN_PROGRESS;

    const updated = await prisma.$transaction(async (tx) => {
      // 1. Update verification record if present
      if (complaint.resolution) {
        await tx.resolutionVerification.update({
          where: { complaintId },
          data: {
            citizenConfirmed: data.confirmed,
            verifiedAt: data.confirmed ? new Date() : null,
          },
        });
      }

      // 2. Conditional update to prevent double-confirmation race
      const updatedCount = await tx.complaint.updateMany({
        where: { id: complaintId, status: ComplaintStatus.UNDER_REVIEW },
        data: { status: newStatus },
      });
      if (updatedCount.count === 0) {
        throw new Error('Resolution has already been confirmed or is not awaiting confirmation.');
      }
      const updatedComp = await tx.complaint.findUnique({ where: { id: complaintId } });

      // 3. Append to status audit trail
      await tx.statusHistory.create({
        data: {
          complaintId,
          oldStatus: complaint.status,
          newStatus,
          changedById: userId,
          notes: data.confirmed
            ? `Citizen confirmed resolution: ${data.feedback || 'Looks good'}`
            : `Citizen rejected resolution: ${data.feedback || 'Issue remains unresolved'}`,
        },
      });

      return updatedComp;
    });

    if (data.confirmed) {
      await RatnaService.award(userId, RatnaEvent.RESOLUTION_CONFIRMED, complaintId);
    } else {
      await RatnaService.award(userId, RatnaEvent.RESOLUTION_REJECTED_CORRECTLY, complaintId);
      const assignment = await prisma.complaintAssignment.findFirst({
        where: { complaintId },
        orderBy: { createdAt: 'desc' },
        select: { assignedToId: true },
      });
      if (assignment) {
        await NotificationService.notifyCitizenRejection(assignment.assignedToId, complaintId);
      }
    }

    MapService.invalidateCache();

    if (complaint.clusterId) {
      await ClusteringService.syncClusterStatus(complaint.clusterId);
      await PriorityService.recalculate(complaint.clusterId);
    }

    return updated;
  }
}
