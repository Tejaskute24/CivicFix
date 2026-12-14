// src/features/map/map.routes.ts
import { Router } from 'express';
import { MapController } from './map.controller';

const router = Router();

// Public map and incident transparency endpoints (rate limited by globalApiLimiter)
router.get('/complaints', MapController.getMapData);
router.get('/geojson', MapController.getMapData); // alias — test prompt uses /geojson
router.get('/summary', MapController.getMapSummary);
router.get('/analytics', MapController.getPublicAnalytics);

export default router;
