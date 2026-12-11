import { NextFunction, Response } from 'express';
import { DONATION_CATEGORIES } from '../config/constants';
import { AuthenticatedRequest } from '../middleware/auth';
import { ActivityLog } from '../models/ActivityLog.model';
import { Distribution } from '../models/Distribution.model';
import { Donation } from '../models/Donation.model';
import { DonationRequest } from '../models/DonationRequest.model';
import { NGO } from '../models/NGO.model';
import { User } from '../models/User.model';
import { ensureDefaultCategories } from '../services/category.service';
import { AppError } from '../utils/AppError';

function buildMonthLabels(count: number): { key: string; label: string }[] {
  const result: { key: string; label: string }[] = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
    result.push({ key, label });
  }
  return result;
}

export async function getAdminDashboard(
  _req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setUTCMonth(sixMonthsAgo.getUTCMonth() - 5);
    sixMonthsAgo.setUTCDate(1);
    sixMonthsAgo.setUTCHours(0, 0, 0, 0);

    const [
      totalDonations,
      totalDonors,
      verifiedNgos,
      pendingNgosCount,
      availableResources,
      pendingDonationsCount,
      pendingRequestsCount,
      completedDistributions,
      categoryAgg,
      donationTrendAgg,
      distributionTrendAgg,
      recentActivities,
      pendingNgos,
      pendingDonations,
      pendingRequests,
    ] = await Promise.all([
      Donation.countDocuments(),
      User.countDocuments({ role: 'donor' }),
      NGO.countDocuments({ verificationStatus: 'verified' }),
      NGO.countDocuments({ verificationStatus: 'pending' }),
      Donation.countDocuments({ status: { $in: ['Available', 'Approved'] }, remainingQuantity: { $gt: 0 } }),
      Donation.countDocuments({ status: 'Pending' }),
      DonationRequest.countDocuments({ status: 'pending' }),
      Distribution.countDocuments({ status: 'Distributed' }),
      Donation.aggregate([
        {
          $group: {
            _id: '$category',
            count: { $sum: 1 },
            totalQuantity: { $sum: '$totalQuantity' },
            remainingQuantity: { $sum: '$remainingQuantity' },
          },
        },
      ]),
      Donation.aggregate([
        { $match: { createdAt: { $gte: sixMonthsAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
            count: { $sum: 1 },
          },
        },
      ]),
      Distribution.aggregate([
        { $match: { createdAt: { $gte: sixMonthsAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
            count: { $sum: 1 },
          },
        },
      ]),
      ActivityLog.find()
        .populate('actor', 'name email role')
        .sort({ createdAt: -1 })
        .limit(12),
      NGO.find({ verificationStatus: 'pending' })
        .populate('user', 'name email')
        .sort({ createdAt: -1 })
        .limit(5),
      Donation.find({ status: 'Pending' })
        .populate('donor', 'name email')
        .sort({ createdAt: -1 })
        .limit(5),
      DonationRequest.find({ status: 'pending' })
        .populate('donation', 'title category remainingQuantity unit')
        .populate('ngo', 'organizationName registrationNumber')
        .sort({ createdAt: -1 })
        .limit(5),
    ]);

    const categoryMap = new Map(
      categoryAgg.map((item: { _id: string; count: number; totalQuantity: number; remainingQuantity: number }) => [
        item._id,
        item,
      ])
    );

    const activeCategories = await ensureDefaultCategories();
    const categoryNames = activeCategories.length
      ? activeCategories.map((c) => c.name)
      : [...DONATION_CATEGORIES];

    const categoryDistribution = categoryNames.map((category) => {
      const entry = categoryMap.get(category);
      return {
        category,
        shortName: category.split(' ')[0],
        donations: entry?.count ?? 0,
        totalQuantity: entry?.totalQuantity ?? 0,
        remainingQuantity: entry?.remainingQuantity ?? 0,
      };
    });

    const donMap = new Map(
      donationTrendAgg.map((i: { _id: string; count: number }) => [i._id, i.count])
    );
    const distMap = new Map(
      distributionTrendAgg.map((i: { _id: string; count: number }) => [i._id, i.count])
    );

    const donationTrends = buildMonthLabels(6).map(({ key, label }) => ({
      month: label,
      donations: donMap.get(key) ?? 0,
      distributions: distMap.get(key) ?? 0,
    }));

    res.status(200).json({
      success: true,
      stats: {
        totalDonations,
        totalDonors,
        verifiedNgos,
        pendingNgos: pendingNgosCount,
        availableResources,
        pendingDonations: pendingDonationsCount,
        pendingRequests: pendingRequestsCount,
        completedDistributions,
      },
      donationTrends,
      categoryDistribution,
      recentActivities,
      pendingApprovals: {
        ngos: pendingNgos,
        donations: pendingDonations,
        requests: pendingRequests,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getDonorDashboard(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    const donorId = req.user._id;

    const [
      totalDonations,
      activeDonations,
      completedDonations,
      pendingDonations,
      quantityAgg,
      categoryAgg,
      recentDonations,
      recentActivities,
    ] = await Promise.all([
      Donation.countDocuments({ donor: donorId }),
      Donation.countDocuments({
        donor: donorId,
        status: { $in: ['Approved', 'Available', 'Requested', 'Allocated', 'Ready for Collection', 'Collected'] },
      }),
      Donation.countDocuments({ donor: donorId, status: 'Distributed' }),
      Donation.countDocuments({ donor: donorId, status: 'Pending' }),
      Donation.aggregate([
        { $match: { donor: donorId } },
        {
          $group: {
            _id: null,
            totalUnits: { $sum: '$totalQuantity' },
            remainingUnits: { $sum: '$remainingQuantity' },
          },
        },
      ]),
      Donation.aggregate([
        { $match: { donor: donorId } },
        {
          $group: {
            _id: '$category',
            count: { $sum: 1 },
            units: { $sum: '$totalQuantity' },
          },
        },
      ]),
      Donation.find({ donor: donorId }).sort({ createdAt: -1 }).limit(6),
      ActivityLog.find({ actor: donorId }).sort({ createdAt: -1 }).limit(10),
    ]);

    res.status(200).json({
      success: true,
      stats: {
        totalDonations,
        activeDonations,
        completedDonations,
        pendingDonations,
        totalUnitsDonated: quantityAgg[0]?.totalUnits ?? 0,
        remainingUnits: quantityAgg[0]?.remainingUnits ?? 0,
      },
      categoryBreakdown: categoryAgg.map((c: { _id: string; count: number; units: number }) => ({
        category: c._id,
        shortName: c._id.split(' ')[0],
        count: c.count,
        units: c.units,
      })),
      recentDonations,
      recentActivities,
    });
  } catch (error) {
    next(error);
  }
}

export async function getNgoDashboard(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user || !req.ngoProfile) {
      return next(new AppError('NGO profile not found', 404));
    }

    const ngoId = req.ngoProfile._id;

    const [
      availableResources,
      submittedRequests,
      approvedRequests,
      collectedResources,
      distributedCount,
      recentRequests,
      recentDistributions,
    ] = await Promise.all([
      Donation.countDocuments({
        status: { $in: ['Available', 'Approved'] },
        remainingQuantity: { $gt: 0 },
      }),
      DonationRequest.countDocuments({ ngo: ngoId }),
      DonationRequest.countDocuments({ ngo: ngoId, status: 'approved' }),
      Distribution.countDocuments({ ngo: ngoId, status: { $in: ['Collected', 'Distributed'] } }),
      Distribution.countDocuments({ ngo: ngoId, status: 'Distributed' }),
      DonationRequest.find({ ngo: ngoId })
        .populate('donation', 'title category remainingQuantity unit pickupLocation status')
        .sort({ createdAt: -1 })
        .limit(6),
      Distribution.find({ ngo: ngoId })
        .populate('donation', 'title category unit pickupLocation')
        .sort({ updatedAt: -1 })
        .limit(6),
    ]);

    res.status(200).json({
      success: true,
      ngo: req.ngoProfile,
      stats: {
        availableResources,
        submittedRequests,
        approvedRequests,
        collectedResources,
        distributedCount,
      },
      recentRequests,
      recentDistributions,
    });
  } catch (error) {
    next(error);
  }
}
