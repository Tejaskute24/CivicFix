// src/features/clustering/clustering.service.ts
import { ComplaintCategory, ComplaintStatus, Prisma } from '@prisma/client';
import { prisma } from '../../core/database/prisma';
import { AIService } from '../ai/ai.service';

export const SIMILARITY_THRESHOLD = 0.75;
const CLUSTER_RADIUS_METERS = 500;
const AI_FALLBACK_RADIUS_METERS = 100;
const AI_DEADLINE_MS = 12_000;

let aiFallbacksSinceBoot = 0;
export function getAiFallbacksCount(): number {
  return aiFallbacksSinceBoot;
}

export interface ClusterInputData {
  lat: number;
  lng: number;
  photoUrl: string;
  category: ComplaintCategory;
}

export class ClusteringService {
  /**
   * Read-only: finds up to 2 nearest open clusters within 500m and compares via AI (12s deadline).
   * Falls back to nearest cluster within 100m if AI is unavailable or times out.
   */
  public static async findMatchingCluster(complaint: ClusterInputData): Promise<string | null> {
    let candidates: Array<{ id: string; distance: number }> = [];

    try {
      const nearby = await prisma.$queryRaw<Array<{ id: string; distance: number }>>`
        SELECT id,
               ST_Distance(
                 ST_MakePoint(${complaint.lng}, ${complaint.lat})::geography,
                 ST_MakePoint("centroidLng", "centroidLat")::geography
               ) AS distance
        FROM complaint_clusters
        WHERE status NOT IN ('RESOLVED', 'REJECTED')
          AND category = ${complaint.category}::"ComplaintCategory"
          AND ST_DWithin(
                ST_MakePoint(${complaint.lng}, ${complaint.lat})::geography,
                ST_MakePoint("centroidLng", "centroidLat")::geography,
                ${CLUSTER_RADIUS_METERS}
              )
        ORDER BY distance ASC
        LIMIT 2;
      `;
      if (nearby && nearby.length > 0) {
        candidates = nearby;
      }
    } catch {
      const openClusters = await prisma.complaintCluster.findMany({
        where: {
          category: complaint.category,
          status: { notIn: [ComplaintStatus.RESOLVED, ComplaintStatus.REJECTED] },
        },
      });

      candidates = openClusters
        .map((c) => {
          const dLat = (c.centroidLat - complaint.lat) * 111000;
          const dLng =
            (c.centroidLng - complaint.lng) *
            111000 *
            Math.cos((complaint.lat * Math.PI) / 180);
          return { id: c.id, distance: Math.sqrt(dLat * dLat + dLng * dLng) };
        })
        .filter((c) => c.distance <= CLUSTER_RADIUS_METERS)
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 2);
    }

    if (candidates.length === 0) return null;

    const clustersWithSeeds = await prisma.complaintCluster.findMany({
      where: { id: { in: candidates.map((c) => c.id) } },
      include: {
        complaints: {
          where: { isSeed: true, isSpamHeld: false },
          take: 1,
          select: { photoUrl: true },
        },
      },
    });

    const seedMap = new Map<string, string>();
    for (const cl of clustersWithSeeds) {
      if (cl.complaints[0]?.photoUrl) {
        seedMap.set(cl.id, cl.complaints[0].photoUrl);
      }
    }

    const comparisons = candidates
      .filter((c) => seedMap.has(c.id))
      .map(async (c) => {
        const res = await AIService.arePhotosSameIssue(seedMap.get(c.id)!, complaint.photoUrl);
        return { clusterId: c.id, distance: c.distance, ...res };
      });

    if (comparisons.length === 0) return null;

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const settled = await Promise.race([
        Promise.allSettled(comparisons),
        new Promise<'TIMEOUT'>((resolve) => {
          timer = setTimeout(() => resolve('TIMEOUT'), AI_DEADLINE_MS);
        }),
      ]);

      if (settled === 'TIMEOUT') {
        aiFallbacksSinceBoot++;
        console.warn(JSON.stringify({ event: 'ai_fallback', reason: 'deadline_exceeded' }));
        return candidates[0].distance <= AI_FALLBACK_RADIUS_METERS ? candidates[0].id : null;
      }

      let anyAiAvailable = false;
      for (const item of settled) {
        if (item.status === 'fulfilled') {
          if (item.value.aiAvailable) anyAiAvailable = true;
          if (item.value.isSameIssue && item.value.confidence >= SIMILARITY_THRESHOLD) {
            return item.value.clusterId;
          }
        }
      }

      if (!anyAiAvailable) {
        aiFallbacksSinceBoot++;
        console.warn(JSON.stringify({ event: 'ai_fallback', reason: 'ai_unavailable' }));
        return candidates[0].distance <= AI_FALLBACK_RADIUS_METERS ? candidates[0].id : null;
      }

      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * Transactional: locks target cluster (if matched) or creates a new cluster.
   */
  public static async attachOrCreate(
    tx: Prisma.TransactionClient,
    complaint: Pick<ClusterInputData, 'lat' | 'lng' | 'category'>,
    matchedClusterId: string | null
  ): Promise<{ clusterId: string; isSeed: boolean }> {
    if (matchedClusterId) {
      await tx.$queryRaw`
        SELECT id FROM complaint_clusters WHERE id = ${matchedClusterId} FOR UPDATE
      `;
      return { clusterId: matchedClusterId, isSeed: false };
    }

    const cluster = await tx.complaintCluster.create({
      data: {
        centroidLat: complaint.lat,
        centroidLng: complaint.lng,
        category: complaint.category,
        complaintCount: 1,
        status: ComplaintStatus.SUBMITTED,
      },
    });
    return { clusterId: cluster.id, isSeed: true };
  }

  public static async syncClusterCount(
    tx: Prisma.TransactionClient,
    clusterId: string
  ): Promise<number> {
    const count = await tx.complaint.count({
      where: { clusterId, isSpamHeld: false },
    });
    await tx.complaintCluster.update({
      where: { id: clusterId },
      data: { complaintCount: count },
    });
    return count;
  }

  public static async clusterComplaint(complaint: ClusterInputData & { id?: string }) {
    const matchedId = await this.findMatchingCluster(complaint);
    return prisma.$transaction(async (tx) => {
      const res = await this.attachOrCreate(tx, complaint, matchedId);
      await this.syncClusterCount(tx, res.clusterId);
      return res;
    });
  }

  public static async syncClusterStatus(clusterId: string): Promise<void> {
    if (!clusterId) return;

    const cluster = await prisma.complaintCluster.findUnique({
      where: { id: clusterId },
      include: {
        complaints: {
          where: { isSpamHeld: false },
          select: { status: true },
        },
      },
    });

    if (!cluster || !cluster.complaints.length) return;

    const statuses = cluster.complaints.map((c) => c.status);
    let nextStatus: ComplaintStatus = ComplaintStatus.SUBMITTED;

    if (statuses.every((s) => s === ComplaintStatus.RESOLVED)) {
      nextStatus = ComplaintStatus.RESOLVED;
    } else if (statuses.every((s) => s === ComplaintStatus.REJECTED)) {
      nextStatus = ComplaintStatus.REJECTED;
    } else if (statuses.includes(ComplaintStatus.IN_PROGRESS)) {
      nextStatus = ComplaintStatus.IN_PROGRESS;
    } else if (statuses.includes(ComplaintStatus.ASSIGNED)) {
      nextStatus = ComplaintStatus.ASSIGNED;
    } else if (statuses.includes(ComplaintStatus.UNDER_REVIEW)) {
      nextStatus = ComplaintStatus.UNDER_REVIEW;
    }

    if (cluster.status !== nextStatus) {
      await prisma.complaintCluster.update({
        where: { id: clusterId },
        data: { status: nextStatus },
      });
    }
  }
}
