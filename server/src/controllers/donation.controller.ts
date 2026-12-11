import { NextFunction, Response } from 'express';
import mongoose from 'mongoose';
import { type DonationStatus } from '../config/constants';
import { AuthenticatedRequest } from '../middleware/auth';
import { Donation } from '../models/Donation.model';
import { DonationRequest } from '../models/DonationRequest.model';
import { ResourceCategory } from '../models/ResourceCategory.model';
import { recordActivity } from '../services/audit.service';
import { ensureDefaultCategories } from '../services/category.service';
import { createNotification, notifyAdmins } from '../services/notification.service';
import { broadcastDonationUpdate } from '../sockets/domainEvents';
import { AppError } from '../utils/AppError';
import {
  getAllowedNextStatuses,
  isValidDonationTransition,
} from '../utils/donationLifecycle';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const ALLOWED_SORT_FIELDS = new Set([
  'createdAt',
  'expiryDate',
  'totalQuantity',
  'remainingQuantity',
  'title',
]);

export async function listDonations(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
    const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const condition = typeof req.query.condition === 'string' ? req.query.condition.trim() : '';
    const expiringSoon = req.query.expiringSoon === 'true';
    const rawSortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'createdAt';
    const sortBy = ALLOWED_SORT_FIELDS.has(rawSortBy) ? rawSortBy : 'createdAt';
    const sortOrder = req.query.sortOrder === 'asc' ? 1 : -1;

    const andClauses: Record<string, unknown>[] = [];

    // Role-based tenant isolation
    if (req.user.role === 'donor') {
      andClauses.push({ donor: req.user._id });
    } else if (req.user.role === 'ngo') {
      const startOfToday = new Date();
      startOfToday.setUTCHours(0, 0, 0, 0);

      andClauses.push({
        status: { $in: ['Available', 'Approved', 'Requested'] },
        remainingQuantity: { $gt: 0 },
        $or: [
          { expiryDate: null },
          { expiryDate: { $exists: false } },
          { expiryDate: { $gte: startOfToday } },
        ],
      });
    }

    if (category && category !== 'all') {
      andClauses.push({ category });
    }

    if (condition && condition !== 'all') {
      andClauses.push({ condition });
    }

    if (status && status !== 'all' && req.user.role !== 'ngo') {
      andClauses.push({ status });
    }

    if (expiringSoon) {
      const now = new Date();
      now.setUTCHours(0, 0, 0, 0);
      const sevenDaysLater = new Date(now);
      sevenDaysLater.setUTCDate(sevenDaysLater.getUTCDate() + 7);
      andClauses.push({
        expiryDate: { $gte: now, $lte: sevenDaysLater },
      });
    }

    if (search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      andClauses.push({
        $or: [{ title: pattern }, { description: pattern }, { pickupLocation: pattern }],
      });
    }

    const filter = andClauses.length > 0 ? { $and: andClauses } : {};

    const [donations, total] = await Promise.all([
      Donation.find(filter)
        .populate('donor', 'name email phone')
        .sort({ [sortBy]: sortOrder })
        .skip((page - 1) * limit)
        .limit(limit),
      Donation.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      donations,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getDonationById(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError('Invalid donation ID', 400));
    }

    const donation = await Donation.findById(req.params.id)
      .populate('donor', 'name email phone')
      .populate('statusHistory.changedBy', 'name role');

    if (!donation) {
      return next(new AppError('Donation not found', 404));
    }

    if (req.user.role === 'donor' && !donation.donor._id.equals(req.user._id)) {
      return next(new AppError('You do not have permission to view this donation', 403));
    }

    if (
      req.user.role === 'ngo' &&
      !['Available', 'Approved', 'Requested', 'Allocated'].includes(donation.status)
    ) {
      return next(new AppError('This donation is not available to NGOs', 403));
    }

    const requestFilter: Record<string, unknown> = { donation: donation._id };
    if (req.user.role === 'ngo' && req.ngoProfile) {
      requestFilter.ngo = req.ngoProfile._id;
    }

    const requests = await DonationRequest.find(requestFilter)
      .populate('ngo', 'organizationName registrationNumber verificationStatus')
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      donation,
      requests,
      allowedNextStatuses:
        req.user.role === 'admin' ? getAllowedNextStatuses(donation.status) : [],
    });
  } catch (error) {
    next(error);
  }
}

export async function createDonation(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    await ensureDefaultCategories();
    const { category, title, description, totalQuantity, unit, condition, expiryDate, pickupLocation } =
      req.body;

    const categoryDoc = await ResourceCategory.findOne({ name: category, isActive: true });
    if (!categoryDoc) {
      return next(new AppError(`Category "${category}" is not an active resource category`, 400));
    }

    const donation = await Donation.create({
      donor: req.user._id,
      category: categoryDoc.name,
      categoryRef: categoryDoc._id,
      title,
      description,
      totalQuantity,
      remainingQuantity: totalQuantity,
      unit,
      condition,
      expiryDate: expiryDate ? new Date(expiryDate) : undefined,
      pickupLocation,
      status: 'Pending',
      statusHistory: [
        {
          status: 'Pending',
          changedBy: req.user._id,
          role: req.user.role,
          note: 'Donation created and submitted for administrator review',
          changedAt: new Date(),
        },
      ],
    });

    await recordActivity({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'DONATION_CREATED',
      targetType: 'Donation',
      targetId: donation._id,
      description: `Listed donation "${donation.title}" (${donation.totalQuantity} ${donation.unit})`,
      req,
    });

    await notifyAdmins(
      'New Donation Submitted',
      `${req.user.name} submitted "${donation.title}" (${donation.totalQuantity} ${donation.unit}) for approval.`,
      'info',
      { kind: 'Donation', id: donation._id.toString() }
    );

    broadcastDonationUpdate({
      donationId: donation._id.toString(),
      donorId: donation.donor.toString(),
      status: donation.status,
      action: 'created',
      title: donation.title,
    });

    res.status(201).json({
      success: true,
      message: 'Donation created and submitted for admin approval',
      donation,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateDonation(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError('Invalid donation ID', 400));
    }

    // Explicitly forbid mass-assignment of lifecycle status via general edit endpoint
    if ('status' in req.body || 'donor' in req.body || 'remainingQuantity' in req.body) {
      return next(
        new AppError('Unauthorized field modification. Status changes must use the lifecycle endpoint.', 403)
      );
    }

    const donation = await Donation.findById(req.params.id);
    if (!donation) {
      return next(new AppError('Donation not found', 404));
    }

    if (req.user.role !== 'admin' && !donation.donor.equals(req.user._id)) {
      return next(new AppError('You can only edit your own donations', 403));
    }

    const editableStatuses = ['Pending', 'Available', 'Approved'];
    if (!editableStatuses.includes(donation.status)) {
      return next(
        new AppError(`Donations in "${donation.status}" status cannot be edited`, 400)
      );
    }

    const allocatedAmount = donation.totalQuantity - donation.remainingQuantity;
    const {
      category,
      title,
      description,
      totalQuantity,
      unit,
      condition,
      expiryDate,
      pickupLocation,
    } = req.body;

    if (category !== undefined) {
      await ensureDefaultCategories();
      const categoryDoc = await ResourceCategory.findOne({ name: category, isActive: true });
      if (!categoryDoc) {
        return next(new AppError(`Category "${category}" is not an active resource category`, 400));
      }
      donation.category = categoryDoc.name;
      donation.categoryRef = categoryDoc._id;
    }

    if (totalQuantity !== undefined) {
      if (totalQuantity < allocatedAmount) {
        return next(
          new AppError(
            `Total quantity cannot be less than already allocated quantity (${allocatedAmount})`,
            400
          )
        );
      }
      donation.totalQuantity = totalQuantity;
      donation.remainingQuantity = totalQuantity - allocatedAmount;
    }

    if (title !== undefined) donation.title = title;
    if (description !== undefined) donation.description = description;
    if (unit !== undefined) donation.unit = unit;
    if (condition !== undefined) donation.condition = condition;
    if (expiryDate !== undefined) {
      donation.expiryDate = expiryDate ? new Date(expiryDate) : undefined;
    }
    if (pickupLocation !== undefined) donation.pickupLocation = pickupLocation;

    await donation.save();

    await recordActivity({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'DONATION_UPDATED',
      targetType: 'Donation',
      targetId: donation._id,
      description: `Updated donation "${donation.title}"`,
      req,
    });

    broadcastDonationUpdate({
      donationId: donation._id.toString(),
      donorId: donation.donor.toString(),
      status: donation.status,
      action: 'updated',
      title: donation.title,
    });

    res.status(200).json({
      success: true,
      message: 'Donation updated successfully',
      donation,
    });
  } catch (error) {
    next(error);
  }
}

export async function transitionDonationStatus(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError('Invalid donation ID', 400));
    }

    const { status: nextStatus, note } = req.body as {
      status: DonationStatus;
      note?: string;
    };

    const donation = await Donation.findById(req.params.id);
    if (!donation) {
      return next(new AppError('Donation not found', 404));
    }

    if (!isValidDonationTransition(donation.status, nextStatus)) {
      return next(
        new AppError(
          `Invalid lifecycle transition from "${donation.status}" to "${nextStatus}"`,
          400
        )
      );
    }

    const previousStatus = donation.status;
    donation.status = nextStatus;
    if (note) {
      donation.adminNotes = note;
    }
    if (previousStatus === 'Pending') {
      donation.reviewedBy = req.user._id;
      donation.reviewedAt = new Date();
    }
    donation.statusHistory.push({
      status: nextStatus,
      changedBy: req.user._id,
      role: req.user.role,
      note: note || `Transitioned from ${previousStatus} to ${nextStatus}`,
      changedAt: new Date(),
    });

    await donation.save();

    await recordActivity({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'DONATION_STATUS_CHANGED',
      targetType: 'Donation',
      targetId: donation._id,
      description: `Transitioned "${donation.title}" from ${previousStatus} to ${nextStatus}`,
      req,
      metadata: { previousStatus, nextStatus, note },
    });

    await createNotification({
      recipient: donation.donor,
      title: `Donation Status: ${nextStatus}`,
      message: `Your donation "${donation.title}" moved from ${previousStatus} to ${nextStatus}.${note ? ` Note: ${note}` : ''}`,
      type: nextStatus === 'Rejected' ? 'warning' : 'success',
      relatedEntity: { kind: 'Donation', id: donation._id.toString() },
    });

    broadcastDonationUpdate({
      donationId: donation._id.toString(),
      donorId: donation.donor.toString(),
      status: donation.status,
      action: 'status_changed',
      title: donation.title,
    });

    res.status(200).json({
      success: true,
      message: `Donation status updated to ${nextStatus}`,
      donation,
      allowedNextStatuses: getAllowedNextStatuses(donation.status),
    });
  } catch (error) {
    next(error);
  }
}

export async function deleteDonation(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError('Invalid donation ID', 400));
    }

    const donation = await Donation.findById(req.params.id);
    if (!donation) {
      return next(new AppError('Donation not found', 404));
    }

    if (req.user.role !== 'admin' && !donation.donor.equals(req.user._id)) {
      return next(new AppError('You can only cancel or delete your own donations', 403));
    }

    if (donation.remainingQuantity < donation.totalQuantity) {
      return next(
        new AppError('Cannot delete a donation that already has allocated quantities', 400)
      );
    }

    const deletableStatuses = ['Pending', 'Available', 'Approved', 'Rejected'];
    if (!deletableStatuses.includes(donation.status)) {
      return next(
        new AppError(`Donations in "${donation.status}" status cannot be cancelled`, 400)
      );
    }

    await DonationRequest.updateMany(
      { donation: donation._id, status: 'pending' },
      { $set: { status: 'cancelled', adminNotes: 'Parent donation was cancelled by donor' } }
    );

    await donation.deleteOne();

    await recordActivity({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'DONATION_DELETED',
      targetType: 'Donation',
      targetId: donation._id,
      description: `Cancelled and removed donation "${donation.title}"`,
      req,
    });

    broadcastDonationUpdate({
      donationId: donation._id.toString(),
      donorId: donation.donor.toString(),
      status: donation.status,
      action: 'deleted',
      title: donation.title,
    });

    res.status(200).json({
      success: true,
      message: 'Donation cancelled and removed successfully',
    });
  } catch (error) {
    next(error);
  }
}
