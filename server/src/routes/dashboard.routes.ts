import { Router } from 'express';
import {
  getAdminDashboard,
  getDonorDashboard,
  getNgoDashboard,
} from '../controllers/dashboard.controller';
import { authenticate, requireRole } from '../middleware/auth';

const router = Router();

router.use(authenticate);

router.get('/admin', requireRole('admin'), getAdminDashboard);
router.get('/donor', requireRole('donor'), getDonorDashboard);
router.get('/ngo', requireRole('ngo'), getNgoDashboard);

export default router;
