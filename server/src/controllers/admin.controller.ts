import { NextFunction, Response } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest } from '../middleware/auth';
import { ActivityLog } from '../models/ActivityLog.model';
import { Distribution } from '../models/Distribution.model';
import { Donation } from '../models/Donation.model';
import { DonationRequest } from '../models/DonationRequest.model';
import { NGO } from '../models/NGO.model';
import { User } from '../models/User.model';
import { recordActivity } from '../services/audit.service';
import { createNotification } from '../services/notification.service';
import {
  broadcastDistributionUpdate,
  broadcastDonationUpdate,
  broadcastRequestUpdate,
  syncNgoVerificationRoom,
} from '../sockets/domainEvents';
import { AppError } from '../utils/AppError';
import { runWithOptionalTransaction } from '../utils/mongoTransaction';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function listUsers(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const role = typeof req.query.role === 'string' ? req.query.role.trim() : '';
    const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const filter: Record<string, unknown> = {};
    if (role === 'admin' || role === 'donor' || role === 'ngo') {
      filter.role = role;
    }
    if (search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ name: pattern }, { email: pattern }];
    }

    const users = await User.find(filter).sort({ createdAt: -1 }).limit(100);
    res.status(200).json({
      success: true,
      users,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateUserStatus(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError('Invalid user ID', 400));
    }
    if (req.user._id.equals(req.params.id)) {
      return next(new AppError('Administrators cannot deactivate their own account', 400));
    }

    const { isActive } = req.body;
    const targetUser = await User.findByIdAndUpdate(
      req.params.id,
      { $set: { isActive } },
      { new: true }
    );

    if (!targetUser) {
      return next(new AppError('User not found', 404));
    }

    await recordActivity({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'ADMIN_USER_STATUS_UPDATED',
      targetType: 'User',
      targetId: targetUser._id,
      description: `${isActive ? 'Activated' : 'Deactivated'} user account (${targetUser.email})`,
      req,
    });

    res.status(200).json({
      success: true,
      message: `User account ${isActive ? 'activated' : 'deactivated'}`,
      user: targetUser,
    });
  } catch (error) {
    next(error);
  }
}

export async function listNgos(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const status = req.query.status;
    const filter: Record<string, unknown> = {};
    if (status === 'pending' || status === 'verified' || status === 'rejected') {
      filter.verificationStatus = status;
    }

    const ngos = await NGO.find(filter)
      .populate('user', 'name email role isActive createdAt')
      .populate('documents', 'originalName mimeType sizeBytes url createdAt')
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      ngos,
    });
  } catch (error) {
    next(error);
  }
}

export async function verifyNgo(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError('Invalid NGO ID', 400));
    }

    const { status, notes } = req.body;
    const ngo = await NGO.findById(req.params.id);
    if (!ngo) {
      return next(new AppError('NGO profile not found', 404));
    }

    ngo.verificationStatus = status;
    ngo.verificationNotes = notes;
    ngo.verifiedBy = req.user._id;
    ngo.verifiedAt = new Date();
    await ngo.save();

    await recordActivity({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'NGO_VERIFICATION_UPDATED',
      targetType: 'NGO',
      targetId: ngo._id,
      description: `Updated NGO ${ngo.organizationName} verification status to ${status}`,
      req,
      metadata: { notes },
    });

    await createNotification({
      recipient: ngo.user,
      title: `NGO Verification ${status === 'verified' ? 'Approved' : status === 'rejected' ? 'Rejected' : 'Updated'}`,
      message:
        status === 'verified'
          ? `${ngo.organizationName} has been verified. You can now submit resource requests.`
          : `Verification status for ${ngo.organizationName} was set to ${status}.${notes ? ` Note: ${notes}` : ''}`,
      type: status === 'verified' ? 'success' : 'warning',
      relatedEntity: { kind: 'NGO', id: ngo._id.toString() },
    });

    syncNgoVerificationRoom(ngo._id.toString(), ngo.verificationStatus);

    res.status(200).json({
      success: true,
      message: `NGO verification status updated to ${status}`,
      ngo,
    });
  } catch (error) {
    next(error);
  }
}

export async function reviewDonation(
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

    const { decision, notes } = req.body as { decision: 'approve' | 'reject'; notes?: string };
    const donation = await Donation.findById(req.params.id);
    if (!donation) {
      return next(new AppError('Donation not found', 404));
    }

    if (donation.status !== 'Pending') {
      return next(new AppError('Only Pending donations can be reviewed', 400));
    }

    const nextStatus = decision === 'approve' ? 'Available' : 'Rejected';
    donation.status = nextStatus;
    donation.adminNotes = notes;
    donation.reviewedBy = req.user._id;
    donation.reviewedAt = new Date();
    donation.statusHistory.push({
      status: nextStatus,
      changedBy: req.user._id,
      role: req.user.role,
      note: notes || `Admin ${decision === 'approve' ? 'approved' : 'rejected'} donation`,
      changedAt: new Date(),
    });
    await donation.save();

    await recordActivity({
      actor: req.user._id,
      actorRole: req.user.role,
      action: decision === 'approve' ? 'DONATION_APPROVED' : 'DONATION_REJECTED',
      targetType: 'Donation',
      targetId: donation._id,
      description: `${decision === 'approve' ? 'Approved' : 'Rejected'} donation "${donation.title}"`,
      req,
      metadata: { notes },
    });

    await createNotification({
      recipient: donation.donor,
      title: `Donation ${decision === 'approve' ? 'Approved' : 'Rejected'}`,
      message:
        decision === 'approve'
          ? `Your donation "${donation.title}" is now approved and listed as Available for verified NGOs.`
          : `Your donation "${donation.title}" was rejected.${notes ? ` Reason: ${notes}` : ''}`,
      type: decision === 'approve' ? 'success' : 'warning',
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
      message: `Donation ${decision === 'approve' ? 'approved and published' : 'rejected'}`,
      donation,
    });
  } catch (error) {
    next(error);
  }
}

export async function reviewDonationRequest(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError('Invalid request ID', 400));
    }

    const adminUser = req.user;
    const { decision, notes } = req.body as { decision: 'approve' | 'reject'; notes?: string };

    const existingReq = await DonationRequest.findById(req.params.id);
    if (!existingReq) {
      return next(new AppError('Donation request not found', 404));
    }

    if (decision === 'reject') {
      const rejectedReq = await DonationRequest.findOneAndUpdate(
        { _id: req.params.id, status: 'pending' },
        {
          $set: {
            status: 'rejected',
            adminNotes: notes,
            reviewedBy: adminUser._id,
            reviewedAt: new Date(),
          },
        },
        { new: true }
      );

      if (!rejectedReq) {
        return next(new AppError('This request has already been reviewed', 409));
      }

      const parentDonation = await Donation.findById(rejectedReq.donation);
      if (
        parentDonation &&
        parentDonation.status === 'Requested' &&
        parentDonation.remainingQuantity > 0
      ) {
        const remainingPending = await DonationRequest.countDocuments({
          donation: parentDonation._id,
          status: 'pending',
        });
        if (remainingPending === 0) {
          parentDonation.status = 'Available';
          parentDonation.statusHistory.push({
            status: 'Available',
            changedBy: adminUser._id,
            role: adminUser.role,
            note: 'Pending request rejected; returned to Available',
            changedAt: new Date(),
          });
          await parentDonation.save();
        }
      }

      await recordActivity({
        actor: adminUser._id,
        actorRole: adminUser.role,
        action: 'DONATION_REQUEST_REJECTED',
        targetType: 'DonationRequest',
        targetId: rejectedReq._id,
        description: `Rejected NGO resource request (${rejectedReq._id.toString()})`,
        req,
        metadata: { notes },
      });

      await createNotification({
        recipient: rejectedReq.requestedBy,
        title: 'Resource Request Rejected',
        message: `Your resource request was rejected.${notes ? ` Reason: ${notes}` : ''}`,
        type: 'warning',
        relatedEntity: { kind: 'DonationRequest', id: rejectedReq._id.toString() },
      });

      if (parentDonation) {
        broadcastRequestUpdate({
          requestId: rejectedReq._id.toString(),
          donationId: parentDonation._id.toString(),
          donorId: parentDonation.donor.toString(),
          ngoId: rejectedReq.ngo.toString(),
          status: rejectedReq.status,
          action: 'rejected',
        });
        broadcastDonationUpdate({
          donationId: parentDonation._id.toString(),
          donorId: parentDonation.donor.toString(),
          status: parentDonation.status,
          action: 'status_changed',
          title: parentDonation.title,
        });
      }

      res.status(200).json({
        success: true,
        message: 'Resource request rejected',
        request: rejectedReq,
      });
      return;
    }

    const result = await runWithOptionalTransaction(async (session) => {
      const claimedReq = await DonationRequest.findOneAndUpdate(
        { _id: req.params.id, status: 'pending' },
        {
          $set: {
            status: 'approved',
            adminNotes: notes,
            reviewedBy: adminUser._id,
            reviewedAt: new Date(),
          },
        },
        { new: true, session }
      );

      if (!claimedReq) {
        throw new AppError('This request has already been reviewed', 409);
      }

      const updatedDonation = await Donation.findOneAndUpdate(
        {
          _id: claimedReq.donation,
          status: { $in: ['Available', 'Approved', 'Requested'] },
          remainingQuantity: { $gte: claimedReq.requestedQuantity },
        },
        {
          $inc: { remainingQuantity: -claimedReq.requestedQuantity },
        },
        { new: true, session }
      );

      if (!updatedDonation) {
        if (!session) {
          await DonationRequest.findByIdAndUpdate(claimedReq._id, {
            $set: { status: 'pending' },
            $unset: { adminNotes: 1, reviewedBy: 1, reviewedAt: 1 },
          });
        }
        throw new AppError(
          'Insufficient remaining quantity or donation is no longer available for allocation',
          409
        );
      }

      let nextDonationStatus: 'Allocated' | 'Requested' | 'Available' = 'Available';
      if (updatedDonation.remainingQuantity === 0) {
        nextDonationStatus = 'Allocated';
      } else {
        const otherPending = await DonationRequest.countDocuments({
          donation: updatedDonation._id,
          status: 'pending',
        }).session(session ?? null);
        nextDonationStatus = otherPending > 0 ? 'Requested' : 'Available';
      }

      updatedDonation.status = nextDonationStatus;
      updatedDonation.statusHistory.push({
        status: nextDonationStatus,
        changedBy: adminUser._id,
        role: adminUser.role,
        note: `Allocated ${claimedReq.requestedQuantity} ${updatedDonation.unit} to NGO`,
        changedAt: new Date(),
      });
      await updatedDonation.save({ session });

      const [distribution] = await Distribution.create(
        [
          {
            donation: updatedDonation._id,
            request: claimedReq._id,
            ngo: claimedReq.ngo,
            donor: updatedDonation.donor,
            allocatedQuantity: claimedReq.requestedQuantity,
            status: 'Allocated',
            milestoneHistory: [
              {
                status: 'Allocated',
                note: notes || `Allocated ${claimedReq.requestedQuantity} ${updatedDonation.unit}`,
                changedBy: adminUser._id,
                role: adminUser.role,
                changedAt: new Date(),
              },
            ],
            updatedBy: adminUser._id,
          },
        ],
        { session }
      );

      return { claimedReq, updatedDonation, distribution };
    });

    await recordActivity({
      actor: adminUser._id,
      actorRole: adminUser.role,
      action: 'DONATION_ALLOCATED',
      targetType: 'Distribution',
      targetId: result.distribution._id,
      description: `Allocated ${result.claimedReq.requestedQuantity} ${result.updatedDonation.unit} of "${result.updatedDonation.title}"`,
      req,
    });

    await Promise.all([
      createNotification({
        recipient: result.claimedReq.requestedBy,
        title: 'Resource Request Approved',
        message: `Your request for ${result.claimedReq.requestedQuantity} ${result.updatedDonation.unit} of "${result.updatedDonation.title}" has been allocated.`,
        type: 'success',
        relatedEntity: { kind: 'Distribution', id: result.distribution._id.toString() },
      }),
      createNotification({
        recipient: result.updatedDonation.donor,
        title: 'Donation Allocated to Verified NGO',
        message: `${result.claimedReq.requestedQuantity} ${result.updatedDonation.unit} of "${result.updatedDonation.title}" has been allocated for collection.`,
        type: 'success',
        relatedEntity: { kind: 'Distribution', id: result.distribution._id.toString() },
      }),
    ]);

    broadcastRequestUpdate({
      requestId: result.claimedReq._id.toString(),
      donationId: result.updatedDonation._id.toString(),
      donorId: result.updatedDonation.donor.toString(),
      ngoId: result.claimedReq.ngo.toString(),
      status: result.claimedReq.status,
      action: 'approved',
    });

    broadcastDistributionUpdate({
      distributionId: result.distribution._id.toString(),
      donationId: result.updatedDonation._id.toString(),
      donorId: result.updatedDonation.donor.toString(),
      ngoId: result.claimedReq.ngo.toString(),
      status: result.distribution.status,
      action: 'allocated',
    });

    broadcastDonationUpdate({
      donationId: result.updatedDonation._id.toString(),
      donorId: result.updatedDonation.donor.toString(),
      status: result.updatedDonation.status,
      action: 'status_changed',
      title: result.updatedDonation.title,
    });

    res.status(200).json({
      success: true,
      message: 'Resource request approved and allocated',
      request: result.claimedReq,
      distribution: result.distribution,
      donation: result.updatedDonation,
    });
  } catch (error) {
    next(error);
  }
}

export async function listActivityLogs(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));

    const [logs, total] = await Promise.all([
      ActivityLog.find()
        .populate('actor', 'name email role')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      ActivityLog.countDocuments(),
    ]);

    res.status(200).json({
      success: true,
      logs,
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
