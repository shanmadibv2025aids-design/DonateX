import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env';
import {
  askAssistant,
  askRagDocument,
  getAiStatus,
  getRecommendations,
  listRagDocuments,
  suggestCategory,
  uploadRagDocument,
} from '../controllers/ai.controller';
import { authenticate, requireRole } from '../middleware/auth';
import { createUploadMiddleware } from '../middleware/upload';
import { validateBody } from '../middleware/validate';
import {
  assistantSchema,
  categorySuggestSchema,
  ragAskSchema,
  recommendationsSchema,
} from '../validators/ai.validator';

const router = Router();
const ragUpload = createUploadMiddleware('rag');

const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'test' ? 200 : 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many AI requests. Please wait a few minutes before trying again.',
  },
});

router.use(authenticate, aiLimiter);

router.get('/status', getAiStatus);
router.post('/assistant', validateBody(assistantSchema), askAssistant);
router.post(
  '/category-suggest',
  requireRole('donor', 'admin'),
  validateBody(categorySuggestSchema),
  suggestCategory
);
router.post('/recommendations', validateBody(recommendationsSchema), getRecommendations);

router.get('/rag/documents', listRagDocuments);
router.post('/rag/upload', ragUpload.single('file'), uploadRagDocument);
router.post('/rag/ask', validateBody(ragAskSchema), askRagDocument);

export default router;
