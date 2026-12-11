import { Router } from 'express';
import {
  deleteUploadedFile,
  getAuthorizedFile,
  uploadDistributionEvidence,
  uploadDonationImages,
  uploadNgoDocuments,
} from '../controllers/upload.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { createUploadMiddleware } from '../middleware/upload';

const router = Router();
const imageUpload = createUploadMiddleware('image');
const documentUpload = createUploadMiddleware('document');

router.use(authenticate);

router.post(
  '/donation/:donationId',
  requireRole('donor', 'admin'),
  imageUpload.array('files', 4),
  uploadDonationImages
);

router.post(
  '/ngo',
  requireRole('ngo'),
  documentUpload.array('files', 3),
  uploadNgoDocuments
);

router.post(
  '/distribution/:distributionId',
  requireRole('ngo', 'admin'),
  documentUpload.single('file'),
  uploadDistributionEvidence
);

router.get('/:id/file', getAuthorizedFile);
router.delete('/:id', deleteUploadedFile);

export default router;
