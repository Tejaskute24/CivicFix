import { ComplaintCategory, ComplaintStatus, VerificationMethod, RatnaEvent } from '@prisma/client';
import { prisma } from '../../core/database/prisma';
import {
  UpdateStatusInput,
  AssignComplaintInput,
  ResolveComplaintInput,
} from './authority.schema';
import { AIService } from '../ai/ai.service';
import { NotificationService } from '../admin/notification.service';
import { RatnaService } from '../ratna/ratna.service';
import { AppError } from '../../core/errors/AppError';
import { MapService } from '../map/map.service';
import { PriorityService } from '../clustering/priority.service';
import { ClusteringService } from '../clustering/clustering.service';

const ALLOWED_AUTHORITY_TRANSITIONS: Record<ComplaintStatus, ComplaintStatus[]> = {
  SUBMITTED: [ComplaintStatus.UNDER_REVIEW, ComplaintStatus.ASSIGNED, ComplaintStatus.REJECTED],
  UNDER_REVIEW: [ComplaintStatus.ASSIGNED, ComplaintStatus.REJECTED],
  ASSIGNED: [ComplaintStatus.IN_PROGRESS, ComplaintStatus.UNDER_REVIEW, ComplaintStatus.REJECTED],
  IN_PROGRESS: [ComplaintStatus.UNDER_REVIEW, ComplaintStatus.REJECTED],
  RESOLVED: [],
  REJECTED: [],
};

export class AuthorityService {
  public static async getStaff() {
    return prisma.user.findMany({
      where: {
        role: { in: ['AUTHORITY', 'ADMIN'] },
        isFlagged: false,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        jurisdiction: true,
        createdAt: true,
        updatedAt: true,
        isFlagged: true,
      },
    });
  }

  /**
   * Retrieves priority-sorted complaint queue for municipal authority officers.
   */
  public static async getQueue(filters: {
    category?: ComplaintCategory;
    status?: ComplaintStatus;
    page?: number;
    limit?: number;
  }) {
    const page = filters.page || 1;
    const limit = filters.limit || 25;
    const skip = (page - 1) * limit;

    const where = {
      isSpamHeld: false,
      status: filters.status
        ? filters.status
        : { notIn: [ComplaintStatus.RESOLVED, ComplaintStatus.REJECTED] as ComplaintStatus[] },
      ...(filters.category ? { category: filters.category } : {}),
    };

    const [total, complaints] = await Promise.all([
      prisma.complaint.count({ where }),
      prisma.complaint.findMany({
        where,
        skip,
        take: limit,
        orderBy: [
          { cluster: { priorityScore: 'desc' } },
          { createdAt: 'asc' },
        ],
        include: {
          user: { select: { id: true, name: true, phone: true } },
          cluster: true,
          assignments: {
            include: {
              assignedTo: { select: { id: true, name: true } },
            },
          },
          resolution: true,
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

  public static async updateStatus(
    complaintId: string,
    authorityId: string,
    data: UpdateStatusInput
  ) {
    const complaint = await prisma.complaint.findUnique({
      where: { id: complaintId },
    });

    if (!complaint) {
      throw new AppError('Complaint not found.', 404, 'NOT_FOUND');
    }

    if (complaint.isSpamHeld) {
      throw new AppError('Complaint is held for admin spam review.', 409, 'SPAM_HELD');
    }

    if (!ALLOWED_AUTHORITY_TRANSITIONS[complaint.status]?.includes(data.status)) {
      throw new Error(`Invalid status transition from ${complaint.status} to ${data.status}.`);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const updated = await tx.complaint.updateMany({
        where: { id: complaintId, status: complaint.status },
        data: { status: data.status },
      });
      if (updated.count === 0) {
        throw new AppError('Complaint status was modified concurrently.', 409, 'CONFLICT');
      }
      const comp = await tx.complaint.findUnique({ where: { id: complaintId } });

      await tx.statusHistory.create({
        data: {
          complaintId,
          oldStatus: complaint.status,
          newStatus: data.status,
          changedById: authorityId,
          notes: data.notes || `Status updated to ${data.status} by authority.`,
        },
      });

      return comp;
    });

    await NotificationService.notifyStatusChange(
      complaint.userId,
      complaintId,
      data.status
    );

    MapService.invalidateCache();

    if (complaint.clusterId) {
      await ClusteringService.syncClusterStatus(complaint.clusterId);
      await PriorityService.recalculate(complaint.clusterId);
    }

    return updated;
  }

  public static async assignComplaint(
    complaintId: string,
    authorityId: string,
    data: AssignComplaintInput
  ) {
    const assignedToId = data.assignedToId || authorityId;
    let clusterId: string | null = null;
    const assignment = await prisma.$transaction(async (tx) => {
      const current = await tx.complaint.findUnique({
        where: { id: complaintId },
        select: { status: true, clusterId: true, isSpamHeld: true },
      });

      if (!current) {
        throw new AppError('Complaint not found.', 404, 'NOT_FOUND');
      }

      if (current.isSpamHeld) {
        throw new AppError('Complaint is held for admin spam review.', 409, 'SPAM_HELD');
      }

      if (current.status === ComplaintStatus.RESOLVED || current.status === ComplaintStatus.REJECTED) {
        throw new Error('Cannot assign a resolved or rejected complaint.');
      }

      const assignee = await tx.user.findUnique({
        where: { id: assignedToId },
        select: { role: true, authorityApproved: true },
      });
      if (
        !assignee ||
        (assignee.role !== 'ADMIN' && !(assignee.role === 'AUTHORITY' && assignee.authorityApproved))
      ) {
        throw new Error('Assignee must be an approved authority officer or admin.');
      }

      clusterId = current.clusterId;

      const assign = await tx.complaintAssignment.create({
        data: {
          complaintId,
          assignedToId,
          assignedById: authorityId,
          notes: data.notes,
        },
        include: {
          assignedTo: { select: { id: true, name: true } },
        },
      });

      await tx.complaint.update({
        where: { id: complaintId },
        data: { status: ComplaintStatus.ASSIGNED },
      });

      await tx.statusHistory.create({
        data: {
          complaintId,
          oldStatus: current.status,
          newStatus: ComplaintStatus.ASSIGNED,
          changedById: authorityId,
          notes: `Assigned to ${assign.assignedTo.name}.`,
        },
      });

      return assign;
    });

    MapService.invalidateCache();

    if (assignment && clusterId) {
      await PriorityService.recalculate(clusterId);
    }

    return assignment;
  }

  /**
   * Authority uploads after-repair photo.
   * Runs AI image comparison (Gemini 2.0 Flash).
   * If AI verifies resolution (similarity >= 0.70): sets status to RESOLVED and prompts citizen confirmation.
   * Else: routes to UNDER_REVIEW and requests citizen confirmation.
   */
  public static async resolveComplaint(
    complaintId: string,
    authorityId: string,
    data: ResolveComplaintInput
  ) {
    const complaint = await prisma.complaint.findUnique({
      where: { id: complaintId },
    });

    if (!complaint) {
      throw new AppError('Complaint not found.', 404, 'NOT_FOUND');
    }

    if (complaint.isSpamHeld) {
      throw new AppError('Complaint is held for admin spam review.', 409, 'SPAM_HELD');
    }

    if (complaint.status === ComplaintStatus.RESOLVED || complaint.status === ComplaintStatus.REJECTED) {
      throw new Error('Complaint is already resolved or rejected.');
    }

    // 1. Run AI before/after image comparison
    const afterPhotoUrl = data.afterPhotoUrl || data.afterImageUrl || '';
    const aiResult = await AIService.compareImages(
      complaint.photoUrl,
      afterPhotoUrl
    );

    const isAiResolved = aiResult.resolved && aiResult.similarity >= 0.7;
    // D2: Always remain UNDER_REVIEW until citizen confirms
    const nextStatus = ComplaintStatus.UNDER_REVIEW;

    const verificationMethod = isAiResolved
      ? VerificationMethod.AI_COMPARISON
      : VerificationMethod.CITIZEN_CONFIRMATION;

    const result = await prisma.$transaction(async (tx) => {
      // Upsert resolution verification
      const verification = await tx.resolutionVerification.upsert({
        where: { complaintId },
        create: {
          complaintId,
          beforePhotoUrl: complaint.photoUrl,
          afterPhotoUrl,
          aiSimilarityScore: aiResult.similarity,
          verificationMethod,
          verifiedAt: null,
        },
        update: {
          afterPhotoUrl,
          aiSimilarityScore: aiResult.similarity,
          verificationMethod,
          verifiedAt: null,
        },
      });

      // Update complaint status
      const updatedComp = await tx.complaint.update({
        where: { id: complaintId },
        data: { status: nextStatus },
      });

      // Audit trail
      await tx.statusHistory.create({
        data: {
          complaintId,
          oldStatus: complaint.status,
          newStatus: nextStatus,
          changedById: authorityId,
          notes: `Resolution photo submitted. AI verification: similarity ${aiResult.similarity.toFixed(
            2
          )} (${aiResult.reasoning}). ${data.notes || ''}`,
        },
      });

      return { complaint: updatedComp, verification, aiResult };
    });

    // Notify citizen to confirm
    await NotificationService.notifyResolutionConfirmationRequest(
      complaint.userId,
      complaintId
    );

    MapService.invalidateCache();

    if (complaint.clusterId) {
      await ClusteringService.syncClusterStatus(complaint.clusterId);
      await PriorityService.recalculate(complaint.clusterId);
    }

    return result;
  }
}
