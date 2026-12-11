import { Router } from 'express';
import { getNgoProfile, updateNgoProfile } from '../controllers/ngo.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { updateNgoProfileSchema } from '../validators/resource.validator';

const router = Router();

router.use(authenticate, requireRole('ngo'));

router.get('/profile', getNgoProfile);
router.patch('/profile', validateBody(updateNgoProfileSchema), updateNgoProfile);

export default router;
