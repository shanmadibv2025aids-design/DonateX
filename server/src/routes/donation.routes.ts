import { NextFunction, Request, Response, Router } from 'express';
import {
  createDonation,
  deleteDonation,
  getDonationById,
  listDonations,
  transitionDonationStatus,
  updateDonation,
} from '../controllers/donation.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { AppError } from '../utils/AppError';
import {
  createDonationSchema,
  transitionDonationStatusSchema,
  updateDonationSchema,
} from '../validators/resource.validator';

const router = Router();

function rejectForbiddenDonationFields(req: Request, _res: Response, next: NextFunction): void {
  if (
    req.body &&
    typeof req.body === 'object' &&
    ('status' in req.body || 'donor' in req.body || 'remainingQuantity' in req.body)
  ) {
    return next(
      new AppError(
        'Unauthorized field modification. Status changes must use the lifecycle endpoint.',
        403
      )
    );
  }
  next();
}

router.use(authenticate);

router.get('/', listDonations);
router.get('/:id', getDonationById);
router.post('/', requireRole('donor'), validateBody(createDonationSchema), createDonation);
router.patch(
  '/:id',
  requireRole('donor', 'admin'),
  rejectForbiddenDonationFields,
  validateBody(updateDonationSchema),
  updateDonation
);
router.patch(
  '/:id/status',
  requireRole('admin'),
  validateBody(transitionDonationStatusSchema),
  transitionDonationStatus
);
router.delete('/:id', requireRole('donor', 'admin'), deleteDonation);

export default router;
