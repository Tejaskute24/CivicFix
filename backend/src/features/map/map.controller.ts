// src/features/map/map.controller.ts
import { Request, Response, NextFunction } from 'express';
import { MapService } from './map.service';
import { sendSuccess, sendError } from '../../core/utils/response';

export class MapController {
  public static async getMapData(req: Request, res: Response, next: NextFunction) {
    try {
      const geojson = await MapService.getMapGeoJSON();
      // GeoJSON responses can be directly rendered or wrapped in standard API envelope
      sendSuccess(res, geojson, 'Map clusters GeoJSON retrieved.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to retrieve map clusters';
      sendError(res, msg, 500, 'MAP_DATA_ERROR');
    }
  }

  public static async getMapSummary(req: Request, res: Response, next: NextFunction) {
    try {
      const summary = await MapService.getMapSummary();
      sendSuccess(res, summary, 'Map summary retrieved.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to retrieve map summary';
      sendError(res, msg, 500, 'MAP_SUMMARY_ERROR');
    }
  }

  public static async getPublicAnalytics(req: Request, res: Response, next: NextFunction) {
    try {
      const { AdminService } = await import('../admin/admin.service');
      const { ComplaintCategory } = await import('@prisma/client');
      const { category, district } = req.query;
      const analytics = await AdminService.getAnalytics({
        category: category && category !== 'ALL' ? (category as InstanceType<typeof Object> & typeof ComplaintCategory[keyof typeof ComplaintCategory]) : undefined,
        district: district && district !== 'ALL' ? String(district) : undefined,
      });

      const { flaggedUsersCount: _f, ...safeOverview } = analytics.overview;
      sendSuccess(res, {
        overview: safeOverview,
        categoryDistribution: analytics.categoryDistribution,
        wardPerformance: analytics.wardPerformance,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to compute analytics';
      sendError(res, msg, 500, 'PUBLIC_ANALYTICS_FAILED');
    }
  }
}
