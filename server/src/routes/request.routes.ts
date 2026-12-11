import { Router } from 'express';
import {
  cancelDonationRequest,
  createDonationRequest,
  listDistributions,
  listDonationRequests,
  updateDistributionStatus,
} from '../controllers/request.controller';
import { authenticate, requireRole, requireVerifiedNgo } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import {
  createRequestSchema,
  updateDistributionStatusSchema,
} from '../validators/resource.validator';

const router = Router();

router.get('/requests', authenticate, listDonationRequests);
router.post(
  '/requests',
  authenticate,
  requireRole('ngo'),
  requireVerifiedNgo,
  validateBody(createRequestSchema),
  createDonationRequest
);
router.patch(
  '/requests/:id/cancel',
  authenticate,
  requireRole('ngo'),
  cancelDonationRequest
);

router.get('/distributions', authenticate, listDistributions);
router.patch(
  '/distributions/:id/status',
  authenticate,
  requireRole('ngo', 'admin'),
  validateBody(updateDistributionStatusSchema),
  updateDistributionStatus
);

export default router;
