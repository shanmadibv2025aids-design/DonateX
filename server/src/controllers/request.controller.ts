import { NextFunction, Response } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest } from '../middleware/auth';
import { Distribution } from '../models/Distribution.model';
import { Donation } from '../models/Donation.model';
import { DonationRequest } from '../models/DonationRequest.model';
import { recordActivity } from '../services/audit.service';
import { createNotification, notifyAdmins } from '../services/notification.service';
import {
  broadcastDistributionUpdate,
  broadcastDonationUpdate,
  broadcastRequestUpdate,
} from '../sockets/domainEvents';
import { AppError } from '../utils/AppError';

export async function listDonationRequests(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    const filter: Record<string, unknown> = {};
    const statusParam = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    if (statusParam === 'completed') {
      const completedDists = await Distribution.find({ status: 'Distributed' }).select('request');
      filter._id = { $in: completedDists.map((d) => d.request) };
    } else if (statusParam && statusParam !== 'all') {
      filter.status = statusParam;
    }

    if (req.user.role === 'ngo') {
      if (!req.ngoProfile) {
        return next(new AppError('NGO profile not found', 404));
      }
      filter.ngo = req.ngoProfile._id;
    } else if (req.user.role === 'donor') {
      const donorDonations = await Donation.find({ donor: req.user._id }).select('_id');
      filter.donation = { $in: donorDonations.map((d) => d._id) };
    }

    const requests = await DonationRequest.find(filter)
      .populate('donation', 'title category totalQuantity remainingQuantity unit pickupLocation status')
      .populate('ngo', 'organizationName registrationNumber verificationStatus')
      .sort({ createdAt: -1 });

    const requestIds = requests.map((r) => r._id);
    const linkedDistributions = await Distribution.find({ request: { $in: requestIds } }).select(
      'request status allocatedQuantity'
    );
    const distByReqId = new Map(
      linkedDistributions.map((d) => [d.request.toString(), d])
    );

    const enriched = requests.map((r) => {
      const obj = r.toObject();
      const dist = distByReqId.get(r._id.toString());
      return {
        ...obj,
        distributionStatus: dist?.status ?? null,
        distributionId: dist?._id ?? null,
      };
    });

    res.status(200).json({
      success: true,
      requests: enriched,
    });
  } catch (error) {
    next(error);
  }
}

export async function createDonationRequest(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user || !req.ngoProfile) {
      return next(new AppError('NGO profile required', 403));
    }

    const { donationId, requestedQuantity, purpose } = req.body;
    if (!mongoose.isValidObjectId(donationId)) {
      return next(new AppError('Invalid donation ID', 400));
    }

    const donation = await Donation.findById(donationId);
    if (!donation) {
      return next(new AppError('Donation not found', 404));
    }

    if (!['Available', 'Approved', 'Requested'].includes(donation.status)) {
      return next(new AppError('This donation is not currently open for requests', 400));
    }

    if (donation.expiryDate) {
      const startOfToday = new Date();
      startOfToday.setUTCHours(0, 0, 0, 0);
      if (donation.expiryDate < startOfToday) {
        return next(new AppError('This donation has passed its expiry date', 400));
      }
    }

    if (donation.remainingQuantity < requestedQuantity) {
      return next(
        new AppError(
          `Requested quantity (${requestedQuantity}) exceeds available stock (${donation.remainingQuantity})`,
          400
        )
      );
    }

    const existingPending = await DonationRequest.findOne({
      donation: donation._id,
      ngo: req.ngoProfile._id,
      status: 'pending',
    });

    if (existingPending) {
      return next(
        new AppError('You already have a pending request for this donation', 409)
      );
    }

    const donationRequest = await DonationRequest.create({
      donation: donation._id,
      ngo: req.ngoProfile._id,
      requestedBy: req.user._id,
      requestedQuantity,
      purpose,
      status: 'pending',
    });

    if (donation.status === 'Available' || donation.status === 'Approved') {
      donation.status = 'Requested';
      donation.statusHistory.push({
        status: 'Requested',
        changedBy: req.user._id,
        role: req.user.role,
        note: `${req.ngoProfile.organizationName} requested ${requestedQuantity} ${donation.unit}`,
        changedAt: new Date(),
      });
      await donation.save();
    }

    await recordActivity({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'DONATION_REQUEST_CREATED',
      targetType: 'DonationRequest',
      targetId: donationRequest._id,
      description: `${req.ngoProfile.organizationName} requested ${requestedQuantity} ${donation.unit} of "${donation.title}"`,
      req,
    });

    await notifyAdmins(
      'New Resource Request',
      `${req.ngoProfile.organizationName} requested ${requestedQuantity} ${donation.unit} of "${donation.title}".`,
      'info',
      { kind: 'DonationRequest', id: donationRequest._id.toString() }
    );

    await createNotification({
      recipient: donation.donor,
      title: 'NGO Requested Your Donation',
      message: `${req.ngoProfile.organizationName} requested ${requestedQuantity} ${donation.unit} of "${donation.title}".`,
      type: 'info',
      relatedEntity: { kind: 'DonationRequest', id: donationRequest._id.toString() },
    });

    broadcastRequestUpdate({
      requestId: donationRequest._id.toString(),
      donationId: donation._id.toString(),
      donorId: donation.donor.toString(),
      ngoId: req.ngoProfile._id.toString(),
      status: donationRequest.status,
      action: 'created',
    });

    broadcastDonationUpdate({
      donationId: donation._id.toString(),
      donorId: donation.donor.toString(),
      status: donation.status,
      action: 'status_changed',
      title: donation.title,
    });

    res.status(201).json({
      success: true,
      message: 'Resource request submitted for admin approval',
      request: donationRequest,
    });
  } catch (error) {
    next(error);
  }
}

export async function cancelDonationRequest(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user || !req.ngoProfile) {
      return next(new AppError('NGO profile required', 403));
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError('Invalid request ID', 400));
    }

    const donationRequest = await DonationRequest.findById(req.params.id);
    if (!donationRequest) {
      return next(new AppError('Donation request not found', 404));
    }

    if (!donationRequest.ngo.equals(req.ngoProfile._id)) {
      return next(new AppError('You can only cancel your own NGO requests', 403));
    }

    if (donationRequest.status !== 'pending') {
      return next(
        new AppError(`Only pending requests can be cancelled (current: ${donationRequest.status})`, 400)
      );
    }

    donationRequest.status = 'cancelled';
    donationRequest.adminNotes = 'Cancelled by requesting NGO';
    await donationRequest.save();

    const parentDonation = await Donation.findById(donationRequest.donation);
    if (
      parentDonation &&
      parentDonation.status === 'Requested' &&
      parentDonation.remainingQuantity > 0
    ) {
      const otherPendingCount = await DonationRequest.countDocuments({
        donation: parentDonation._id,
        status: 'pending',
      });
      if (otherPendingCount === 0) {
        parentDonation.status = 'Available';
        parentDonation.statusHistory.push({
          status: 'Available',
          changedBy: req.user._id,
          role: req.user.role,
          note: `${req.ngoProfile.organizationName} cancelled pending request; returned to Available`,
          changedAt: new Date(),
        });
        await parentDonation.save();
      }
    }

    await recordActivity({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'DONATION_REQUEST_CANCELLED',
      targetType: 'DonationRequest',
      targetId: donationRequest._id,
      description: `${req.ngoProfile.organizationName} cancelled pending request (${donationRequest._id.toString()})`,
      req,
    });

    await notifyAdmins(
      'Resource Request Cancelled',
      `${req.ngoProfile.organizationName} cancelled its pending request for "${parentDonation?.title ?? 'a donation'}".`,
      'info',
      { kind: 'DonationRequest', id: donationRequest._id.toString() }
    );

    if (parentDonation) {
      broadcastRequestUpdate({
        requestId: donationRequest._id.toString(),
        donationId: parentDonation._id.toString(),
        donorId: parentDonation.donor.toString(),
        ngoId: req.ngoProfile._id.toString(),
        status: donationRequest.status,
        action: 'cancelled',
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
      message: 'Donation request cancelled successfully',
      request: donationRequest,
    });
  } catch (error) {
    next(error);
  }
}

export async function listDistributions(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    const filter: Record<string, unknown> = {};
    if (req.user.role === 'ngo') {
      if (!req.ngoProfile) {
        return next(new AppError('NGO profile not found', 404));
      }
      filter.ngo = req.ngoProfile._id;
    } else if (req.user.role === 'donor') {
      filter.donor = req.user._id;
    }

    const distributions = await Distribution.find(filter)
      .populate('donation', 'title category unit pickupLocation status')
      .populate('ngo', 'organizationName registrationNumber contactPhone')
      .populate('donor', 'name email phone')
      .populate('milestoneHistory.changedBy', 'name role')
      .sort({ updatedAt: -1 });

    res.status(200).json({
      success: true,
      distributions,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateDistributionStatus(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError('Invalid distribution ID', 400));
    }

    const distribution = await Distribution.findById(req.params.id);
    if (!distribution) {
      return next(new AppError('Distribution record not found', 404));
    }

    if (req.user.role === 'ngo') {
      if (!req.ngoProfile || !distribution.ngo.equals(req.ngoProfile._id)) {
        return next(new AppError('You can only update your own NGO distributions', 403));
      }
    }

    const {
      status,
      scheduledCollectionAt,
      collectedByName,
      beneficiarySummary,
      evidenceNote,
      evidenceUrl,
    } = req.body;

    const allowedTransitions: Record<string, string[]> = {
      Allocated: ['Ready for Collection', 'Collected', 'Distributed'],
      'Ready for Collection': ['Collected', 'Distributed'],
      Collected: ['Distributed'],
      Distributed: [],
    };

    if (!allowedTransitions[distribution.status]?.includes(status)) {
      return next(
        new AppError(
          `Cannot transition distribution from "${distribution.status}" to "${status}"`,
          400
        )
      );
    }

    distribution.status = status;
    if (scheduledCollectionAt) {
      distribution.scheduledCollectionAt = new Date(scheduledCollectionAt);
    }
    if (collectedByName !== undefined && collectedByName !== '') {
      distribution.collectedByName = collectedByName;
    }
    if (status === 'Collected') {
      distribution.collectionDate = new Date();
    }
    if (status === 'Distributed') {
      if (!distribution.collectionDate) {
        distribution.collectionDate = new Date();
      }
      distribution.distributedAt = new Date();
    }
    if (beneficiarySummary !== undefined && beneficiarySummary !== '') {
      distribution.beneficiarySummary = beneficiarySummary;
    }
    if (evidenceNote !== undefined && evidenceNote !== '') {
      distribution.evidenceNote = evidenceNote;
    }
    if (evidenceUrl !== undefined && evidenceUrl !== '') {
      distribution.evidenceUrl = evidenceUrl;
    }
    distribution.updatedBy = req.user._id;

    distribution.milestoneHistory.push({
      status,
      note: beneficiarySummary || evidenceNote || `Milestone updated to ${status}`,
      scheduledCollectionAt: scheduledCollectionAt ? new Date(scheduledCollectionAt) : undefined,
      collectedByName: collectedByName || undefined,
      evidenceNote: evidenceNote || undefined,
      evidenceUrl: evidenceUrl || undefined,
      changedBy: req.user._id,
      role: req.user.role,
      changedAt: new Date(),
    });

    await distribution.save();

    const parentDonation = await Donation.findById(distribution.donation);
    if (parentDonation && parentDonation.remainingQuantity === 0) {
      parentDonation.status = status;
      parentDonation.statusHistory.push({
        status,
        changedBy: req.user._id,
        role: req.user.role,
        note: beneficiarySummary || `Distribution status updated to ${status}`,
        changedAt: new Date(),
      });
      await parentDonation.save();
    }

    await recordActivity({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'DISTRIBUTION_STATUS_UPDATED',
      targetType: 'Distribution',
      targetId: distribution._id,
      description: `Updated distribution status to "${status}"`,
      req,
    });

    await createNotification({
      recipient: distribution.donor,
      title: `Distribution Update: ${status}`,
      message: `Allocated resources from "${parentDonation?.title ?? 'your donation'}" are now marked as ${status}.`,
      type: status === 'Distributed' ? 'success' : 'info',
      relatedEntity: { kind: 'Distribution', id: distribution._id.toString() },
    });

    if (status === 'Distributed') {
      await notifyAdmins(
        'Distribution Completed',
        `Allocation for "${parentDonation?.title ?? 'resource'}" has been marked Distributed.`,
        'success',
        { kind: 'Distribution', id: distribution._id.toString() }
      );
    }

    broadcastDistributionUpdate({
      distributionId: distribution._id.toString(),
      donationId: distribution.donation.toString(),
      donorId: distribution.donor.toString(),
      ngoId: distribution.ngo.toString(),
      status: distribution.status,
      action: 'milestone_updated',
    });

    if (parentDonation) {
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
      message: `Distribution marked as ${status}`,
      distribution,
    });
  } catch (error) {
    next(error);
  }
}
