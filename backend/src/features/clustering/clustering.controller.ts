// src/features/clustering/clustering.controller.ts
import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../core/database/prisma';
import { sendSuccess, sendError } from '../../core/utils/response';
import { PriorityService } from './priority.service';
import { ComplaintStatus, Role } from '@prisma/client';


export class ClusteringController {
  public static async listClusters(req: Request, res: Response, next: NextFunction) {
    try {
      const { category, status } = req.query;

      const clusters = await prisma.complaintCluster.findMany({
        where: {
          ...(category ? { category: category as any } : {}),
          ...(status ? { status: status as any } : {}),
        },
        orderBy: { priorityScore: 'desc' },
        include: {
          _count: { select: { complaints: true } },
        },
      });

      sendSuccess(res, clusters);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to retrieve clusters';
      sendError(res, msg, 500, 'CLUSTERS_FETCH_FAILED');
    }
  }

  public static async getClusterById(req: Request, res: Response, next: NextFunction) {
    try {
      const { id } = req.params;

      const cluster = await prisma.complaintCluster.findUnique({
        where: { id },
        include: {
          complaints: {
            include: {
              user: { select: { id: true, name: true, email: true } },
              resolution: true,
            },
            orderBy: { createdAt: 'asc' },
          },
        },
      });

      if (!cluster) {
        sendError(res, 'Complaint cluster not found.', 404, 'NOT_FOUND');
        return;
      }

      if (req.user?.role === Role.AUTHORITY) {
        const dbUser = await prisma.user.findUnique({
          where: { id: req.user.id },
          select: { authorityApproved: true },
        });
        if (!dbUser?.authorityApproved) {
          sendError(res, 'Authority account is pending admin approval.', 403, 'AUTHORITY_PENDING_APPROVAL');
          return;
        }
      }

      if (req.user?.role === Role.CITIZEN) {
        const ownComplaints = cluster.complaints
          .filter((c) => c.userId === req.user?.id)
          .map((c) => ({
            ...c,
            user: c.user ? { id: c.user.id, name: c.user.name } : c.user,
          }));
        sendSuccess(res, { ...cluster, complaints: ownComplaints });
        return;
      }

      sendSuccess(res, cluster);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch cluster details';
      sendError(res, msg, 500, 'CLUSTER_FETCH_FAILED');
    }
  }

  public static async recalculateAllPriorities(req: Request, res: Response, next: NextFunction) {
    try {
      const openClusters = await prisma.complaintCluster.findMany({
        where: {
          status: {
            notIn: [ComplaintStatus.RESOLVED, ComplaintStatus.REJECTED],
          },
        },
        select: { id: true },
      });

      const totalEvaluated = openClusters.length;
      let updatedCount = 0;

      for (const cluster of openClusters) {
        const score = await PriorityService.recalculate(cluster.id);
        if (score >= 0) updatedCount++;
      }

      sendSuccess(
        res,
        { totalEvaluated, updatedCount },
        'Priority scores recalculated successfully.'
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Priority recalculation failed';
      sendError(res, msg, 500, 'RECALCULATE_FAILED');
    }
  }
}

