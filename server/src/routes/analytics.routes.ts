import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env';
import {
  exportAnalyticsReport,
  getAdminAnalytics,
  getDonorAnalytics,
  getNgoAnalytics,
} from '../controllers/analytics.controller';
import { authenticate, requireRole } from '../middleware/auth';

const router = Router();

const exportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'test' ? 120 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many report export requests. Please wait before trying again.',
  },
});

router.use(authenticate);

router.get('/admin', requireRole('admin'), getAdminAnalytics);
router.get('/donor', requireRole('donor'), getDonorAnalytics);
router.get('/ngo', requireRole('ngo'), getNgoAnalytics);
router.get('/export', exportLimiter, exportAnalyticsReport);

export default router;
