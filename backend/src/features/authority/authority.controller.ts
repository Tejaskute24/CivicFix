// src/features/authority/authority.controller.ts
import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../core/database/prisma';
import { ComplaintStatus } from '@prisma/client';
import { AuthorityService } from './authority.service';
import { sendSuccess, sendError } from '../../core/utils/response';

export class AuthorityController {
  public static async getStaff(req: Request, res: Response, next: NextFunction) {
    try {
      const staff = await AuthorityService.getStaff();
      sendSuccess(res, staff);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch staff';
      sendError(res, msg, 500, 'STAFF_FETCH_FAILED');
    }
  }

  public static async getQueue(req: Request, res: Response, next: NextFunction) {
    try {
      const { category, status, page, limit } = req.query;

      const result = await AuthorityService.getQueue({
        category: category as any,
        status: status as any,
        page: page ? parseInt(page as string, 10) : 1,
        limit: limit ? parseInt(limit as string, 10) : 25,
      });

      sendSuccess(res, result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch queue';
      sendError(res, msg, 500, 'QUEUE_FETCH_FAILED');
    }
  }

  public static async updateStatus(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        sendError(res, 'Unauthorized', 401, 'UNAUTHORIZED');
        return;
      }

      const { id } = req.params;
      const updated = await AuthorityService.updateStatus(id, req.user.id, req.body);
      sendSuccess(res, updated, 'Status updated successfully.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Status update failed';
      sendError(res, msg, 400, 'STATUS_UPDATE_FAILED');
    }
  }

  public static async assignComplaint(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        sendError(res, 'Unauthorized', 401, 'UNAUTHORIZED');
        return;
      }

      const id = req.params.id;
      if (!id && req.body.clusterId) {
        const openComplaints = await prisma.complaint.findMany({
          where: {
            clusterId: req.body.clusterId,
            isSpamHeld: false,
            status: { notIn: [ComplaintStatus.RESOLVED, ComplaintStatus.REJECTED] },
          },
          take: 200,
          select: { id: true },
        });
        if (openComplaints.length === 0) {
          sendError(res, 'No open complaints found in this cluster.', 404, 'NOT_FOUND');
          return;
        }
        const assignedToId = req.body.assignedToId || req.user.id;
        const assignments = await Promise.all(
          openComplaints.map((c) =>
            AuthorityService.assignComplaint(c.id, req.user!.id, {
              ...req.body,
              assignedToId,
            })
          )
        );
        sendSuccess(res, assignments[0], 'Cluster complaints assigned successfully.', 200);
        return;
      }

      if (!id) {
        sendError(res, 'Complaint ID or clusterId is required.', 400, 'MISSING_ID');
        return;
      }

      const assignedToId = req.body.assignedToId || req.user.id;
      const assignment = await AuthorityService.assignComplaint(id, req.user.id, {
        ...req.body,
        assignedToId,
      });
      sendSuccess(res, assignment, 'Complaint assigned successfully.', 200);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Assignment failed';
      sendError(res, msg, 400, 'ASSIGNMENT_FAILED');
    }
  }

  public static async resolveComplaint(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        sendError(res, 'Unauthorized', 401, 'UNAUTHORIZED');
        return;
      }

      const id = req.params.id;
      if (!id && req.body.clusterId) {
        const openComplaints = await prisma.complaint.findMany({
          where: {
            clusterId: req.body.clusterId,
            isSpamHeld: false,
            status: { notIn: [ComplaintStatus.RESOLVED, ComplaintStatus.REJECTED] },
          },
          take: 200,
          select: { id: true },
        });
        if (openComplaints.length === 0) {
          sendError(res, 'No open complaints found in this cluster.', 404, 'NOT_FOUND');
          return;
        }
        const afterPhotoUrl = req.body.afterPhotoUrl || req.body.afterImageUrl;
        const results = await Promise.all(
          openComplaints.map((c) =>
            AuthorityService.resolveComplaint(c.id, req.user!.id, {
              ...req.body,
              afterPhotoUrl,
            })
          )
        );
        sendSuccess(res, results[0], 'Cluster resolution verified and processed.');
        return;
      }

      if (!id) {
        sendError(res, 'Complaint ID or clusterId is required.', 400, 'MISSING_ID');
        return;
      }

      const afterPhotoUrl = req.body.afterPhotoUrl || req.body.afterImageUrl;
      const result = await AuthorityService.resolveComplaint(id, req.user.id, {
        ...req.body,
        afterPhotoUrl,
      });
      sendSuccess(res, result, 'Resolution verified and processed.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Resolution processing failed';
      if (msg.toLowerCase().includes('not found')) {
        sendError(res, msg, 404, 'NOT_FOUND');
        return;
      }
      if (msg.toLowerCase().includes('already resolved') || msg.toLowerCase().includes('required')) {
        sendError(res, msg, 400, 'RESOLUTION_INVALID');
        return;
      }
      sendError(res, msg, 500, 'RESOLUTION_FAILED');
    }
  }
}
