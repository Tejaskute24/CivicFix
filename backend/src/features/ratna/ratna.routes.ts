// backend/src/features/ratna/ratna.routes.ts
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { RatnaController } from './ratna.controller';

const redeemLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many redemption attempts. Try again later.', code: 'RATE_LIMITED' },
});
import { authenticateToken } from '../../core/middleware/auth.middleware';

const router = Router();

// Public / Citizen routes
router.get('/leaderboard', RatnaController.getLeaderboard);
router.get('/me', authenticateToken, RatnaController.getMyStats);
router.get('/balance', authenticateToken, RatnaController.getMyStats); // Test 10.1 alias
router.post('/redeem', authenticateToken, RatnaController.redeemCoupon);

export default router;
