import { Router } from 'express';
import {
  listActivityLogs,
  listNgos,
  listUsers,
  reviewDonation,
  reviewDonationRequest,
  updateUserStatus,
  verifyNgo,
} from '../controllers/admin.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { verifyNgoSchema } from '../validators/auth.validator';
import {
  reviewDonationSchema,
  reviewRequestSchema,
  updateUserStatusSchema,
} from '../validators/resource.validator';

const router = Router();

router.use(authenticate, requireRole('admin'));

router.get('/users', listUsers);
router.patch('/users/:id/status', validateBody(updateUserStatusSchema), updateUserStatus);
router.get('/ngos', listNgos);
router.patch('/ngos/:id/verify', validateBody(verifyNgoSchema), verifyNgo);
router.patch('/donations/:id/review', validateBody(reviewDonationSchema), reviewDonation);
router.patch('/requests/:id/review', validateBody(reviewRequestSchema), reviewDonationRequest);
router.get('/activity-logs', listActivityLogs);

export default router;
