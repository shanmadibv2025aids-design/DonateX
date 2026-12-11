import { Router } from 'express';
import {
  createCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from '../controllers/category.controller';
import { authenticate, optionalAuthenticate, requireRole } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { createCategorySchema, updateCategorySchema } from '../validators/resource.validator';

const router = Router();

router.get('/', optionalAuthenticate, listCategories);
router.post('/', authenticate, requireRole('admin'), validateBody(createCategorySchema), createCategory);
router.patch('/:id', authenticate, requireRole('admin'), validateBody(updateCategorySchema), updateCategory);
router.delete('/:id', authenticate, requireRole('admin'), deleteCategory);

export default router;
