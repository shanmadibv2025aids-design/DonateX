import { NextFunction, Response } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest } from '../middleware/auth';
import { Donation } from '../models/Donation.model';
import { ResourceCategory } from '../models/ResourceCategory.model';
import { recordActivity } from '../services/audit.service';
import { ensureDefaultCategories, slugifyCategoryName } from '../services/category.service';
import { AppError } from '../utils/AppError';

export async function listCategories(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    await ensureDefaultCategories();
    const includeInactive = req.query.includeInactive === 'true' && req.user?.role === 'admin';
    const filter = includeInactive ? {} : { isActive: true };
    const categories = await ResourceCategory.find(filter).sort({ name: 1 });

    res.status(200).json({
      success: true,
      categories,
    });
  } catch (error) {
    next(error);
  }
}

export async function createCategory(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    const { name, description, requiresExpiry } = req.body;
    const slug = slugifyCategoryName(name);
    const existing = await ResourceCategory.findOne({ $or: [{ name }, { slug }] });
    if (existing) {
      return next(new AppError('A category with this name already exists', 409));
    }

    const category = await ResourceCategory.create({
      name,
      slug,
      description,
      requiresExpiry: Boolean(requiresExpiry),
      isActive: true,
    });

    await recordActivity({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'CATEGORY_CREATED',
      targetType: 'ResourceCategory',
      targetId: category._id,
      description: `Created resource category "${category.name}"`,
      req,
    });

    res.status(201).json({
      success: true,
      message: 'Resource category created',
      category,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateCategory(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError('Invalid category ID', 400));
    }

    const category = await ResourceCategory.findById(req.params.id);
    if (!category) {
      return next(new AppError('Category not found', 404));
    }

    const { name, description, requiresExpiry, isActive } = req.body;
    if (name !== undefined && name !== category.name) {
      const slug = slugifyCategoryName(name);
      const duplicate = await ResourceCategory.findOne({
        _id: { $ne: category._id },
        $or: [{ name }, { slug }],
      });
      if (duplicate) {
        return next(new AppError('Another category with this name already exists', 409));
      }
      category.name = name;
      category.slug = slug;
    }

    if (description !== undefined) category.description = description;
    if (requiresExpiry !== undefined) category.requiresExpiry = requiresExpiry;
    if (isActive !== undefined) category.isActive = isActive;

    await category.save();

    await recordActivity({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'CATEGORY_UPDATED',
      targetType: 'ResourceCategory',
      targetId: category._id,
      description: `Updated resource category "${category.name}"`,
      req,
    });

    res.status(200).json({
      success: true,
      message: 'Resource category updated',
      category,
    });
  } catch (error) {
    next(error);
  }
}

export async function deleteCategory(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError('Invalid category ID', 400));
    }

    const category = await ResourceCategory.findById(req.params.id);
    if (!category) {
      return next(new AppError('Category not found', 404));
    }

    const referencedDonations = await Donation.countDocuments({
      $or: [{ categoryRef: category._id }, { category: category.name }],
    });

    if (referencedDonations > 0) {
      return next(
        new AppError(
          `Cannot delete category "${category.name}" while ${referencedDonations} donation(s) reference it; deactivate it instead`,
          409
        )
      );
    }

    await category.deleteOne();

    await recordActivity({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'CATEGORY_DELETED',
      targetType: 'ResourceCategory',
      targetId: category._id,
      description: `Deleted resource category "${category.name}"`,
      req,
    });

    res.status(200).json({
      success: true,
      message: 'Resource category deleted',
    });
  } catch (error) {
    next(error);
  }
}
