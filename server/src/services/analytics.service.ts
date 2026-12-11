import { DONATION_CATEGORIES, DONATION_STATUSES, type DonationStatus } from '../config/constants';
import { Distribution } from '../models/Distribution.model';
import { Donation } from '../models/Donation.model';
import { DonationRequest } from '../models/DonationRequest.model';
import { type INgo, NGO } from '../models/NGO.model';
import { type IUser, User } from '../models/User.model';
import { ensureDefaultCategories } from './category.service';
import { AppError } from '../utils/AppError';
import { type AnalyticsQueryInput } from '../validators/analytics.validator';

const APPROVED_DONATION_STATUSES: DonationStatus[] = [
  'Approved',
  'Available',
  'Requested',
  'Allocated',
  'Ready for Collection',
  'Collected',
  'Distributed',
];

export interface ResolvedDateWindow {
  startDate: Date | null;
  endDate: Date;
  range: string;
  bucketFormat: '%Y-%m-%d' | '%Y-%m';
  buckets: { key: string; label: string }[];
}

function formatDayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function formatMonthKey(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function resolveDateWindow(input: Partial<AnalyticsQueryInput>): ResolvedDateWindow {
  const now = new Date();
  const range = input.startDate || input.endDate ? 'custom' : input.range || '6m';

  let endDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999));
  if (input.endDate) {
    const parsedEnd = new Date(input.endDate);
    if (!Number.isNaN(parsedEnd.getTime())) {
      endDate = new Date(
        Date.UTC(
          parsedEnd.getUTCFullYear(),
          parsedEnd.getUTCMonth(),
          parsedEnd.getUTCDate(),
          23,
          59,
          59,
          999
        )
      );
    }
  }

  let startDate: Date | null = null;
  if (input.startDate) {
    const parsedStart = new Date(input.startDate);
    if (!Number.isNaN(parsedStart.getTime())) {
      startDate = new Date(
        Date.UTC(
          parsedStart.getUTCFullYear(),
          parsedStart.getUTCMonth(),
          parsedStart.getUTCDate(),
          0,
          0,
          0,
          0
        )
      );
    }
  } else if (range !== 'all') {
    const base = new Date(endDate);
    if (range === '7d') {
      base.setUTCDate(base.getUTCDate() - 6);
    } else if (range === '30d') {
      base.setUTCDate(base.getUTCDate() - 29);
    } else if (range === '90d') {
      base.setUTCDate(base.getUTCDate() - 89);
    } else if (range === '1y') {
      base.setUTCMonth(base.getUTCMonth() - 11);
      base.setUTCDate(1);
    } else {
      // default 6m
      base.setUTCMonth(base.getUTCMonth() - 5);
      base.setUTCDate(1);
    }
    base.setUTCHours(0, 0, 0, 0);
    startDate = base;
  }

  const effectiveStart =
    startDate ??
    new Date(Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth() - 5, 1, 0, 0, 0, 0));

  const spanDays = Math.max(
    1,
    Math.ceil((endDate.getTime() - effectiveStart.getTime()) / (1000 * 60 * 60 * 24))
  );
  const bucketFormat: '%Y-%m-%d' | '%Y-%m' = spanDays <= 45 ? '%Y-%m-%d' : '%Y-%m';

  const buckets: { key: string; label: string }[] = [];
  if (bucketFormat === '%Y-%m-%d') {
    const cursor = new Date(effectiveStart);
    cursor.setUTCHours(0, 0, 0, 0);
    while (cursor.getTime() <= endDate.getTime() && buckets.length < 46) {
      buckets.push({
        key: formatDayKey(cursor),
        label: cursor.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          timeZone: 'UTC',
        }),
      });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
  } else {
    const cursor = new Date(
      Date.UTC(effectiveStart.getUTCFullYear(), effectiveStart.getUTCMonth(), 1)
    );
    const endMonth = new Date(Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth(), 1));
    while (cursor.getTime() <= endMonth.getTime() && buckets.length < 24) {
      buckets.push({
        key: formatMonthKey(cursor),
        label: cursor.toLocaleString('en-US', {
          month: 'short',
          year: '2-digit',
          timeZone: 'UTC',
        }),
      });
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
  }

  return { startDate, endDate, range, bucketFormat, buckets };
}

function buildCreatedAtMatch(window: ResolvedDateWindow): Record<string, unknown> {
  if (window.startDate) {
    return { createdAt: { $gte: window.startDate, $lte: window.endDate } };
  }
  return { createdAt: { $lte: window.endDate } };
}

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) before quoting RFC-4180 CSV cells.
 */
export function sanitizeCsvCell(raw: unknown): string {
  if (raw === null || raw === undefined) return '""';
  let str = String(raw).replace(/\u0000/g, '').replace(/\r?\n/g, ' ');
  const trimmedLeading = str.replace(/^\s+/, '');
  if (/^[=+\-@\t\r]/.test(trimmedLeading)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

function buildCsvDocument(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map((h) => sanitizeCsvCell(h)).join(',');
  const dataLines = rows.map((row) => row.map((cell) => sanitizeCsvCell(cell)).join(','));
  return [headerLine, ...dataLines].join('\r\n');
}

export async function getAdminAnalyticsData(query: AnalyticsQueryInput) {
  const window = resolveDateWindow(query);
  const dateFilter = buildCreatedAtMatch(window);

  const donationMatch: Record<string, unknown> = {
    ...dateFilter,
    ...(query.category ? { category: query.category } : {}),
  };

  const [
    totalDonations,
    pendingDonations,
    approvedDonations,
    distributedDonations,
    rejectedDonations,
    totalNgos,
    verifiedNgos,
    pendingNgos,
    totalDonors,
    activeDonors,
    totalRequests,
    pendingRequests,
    approvedRequests,
    rejectedRequests,
    quantityTotals,
    distributionStageAgg,
    completedDistributions,
    turnaroundAgg,
    categoryAgg,
    statusAgg,
    donationTrendAgg,
    requestTrendAgg,
    distributionTrendAgg,
  ] = await Promise.all([
    Donation.countDocuments(donationMatch),
    Donation.countDocuments({ ...donationMatch, status: 'Pending' }),
    Donation.countDocuments({ ...donationMatch, status: { $in: APPROVED_DONATION_STATUSES } }),
    Donation.countDocuments({ ...donationMatch, status: 'Distributed' }),
    Donation.countDocuments({ ...donationMatch, status: 'Rejected' }),
    NGO.countDocuments(),
    NGO.countDocuments({ verificationStatus: 'verified' }),
    NGO.countDocuments({ verificationStatus: 'pending' }),
    User.countDocuments({ role: 'donor' }),
    User.countDocuments({ role: 'donor', isActive: true }),
    DonationRequest.countDocuments(dateFilter),
    DonationRequest.countDocuments({ ...dateFilter, status: 'pending' }),
    DonationRequest.countDocuments({ ...dateFilter, status: 'approved' }),
    DonationRequest.countDocuments({ ...dateFilter, status: 'rejected' }),
    Donation.aggregate([
      { $match: donationMatch },
      {
        $group: {
          _id: null,
          pledgedUnits: { $sum: '$totalQuantity' },
          remainingUnits: { $sum: '$remainingQuantity' },
        },
      },
    ]),
    Distribution.aggregate([
      { $match: dateFilter },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          units: { $sum: '$allocatedQuantity' },
        },
      },
    ]),
    Distribution.countDocuments({ ...dateFilter, status: 'Distributed' }),
    Distribution.aggregate([
      {
        $match: {
          ...dateFilter,
          status: 'Distributed',
          distributedAt: { $ne: null },
        },
      },
      {
        $project: {
          hours: {
            $divide: [{ $subtract: ['$distributedAt', '$createdAt'] }, 1000 * 60 * 60],
          },
        },
      },
      {
        $group: {
          _id: null,
          avgHours: { $avg: '$hours' },
        },
      },
    ]),
    Donation.aggregate([
      { $match: donationMatch },
      {
        $group: {
          _id: '$category',
          donations: { $sum: 1 },
          pledgedUnits: { $sum: '$totalQuantity' },
          remainingUnits: { $sum: '$remainingQuantity' },
        },
      },
    ]),
    Donation.aggregate([
      { $match: donationMatch },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          units: { $sum: '$totalQuantity' },
        },
      },
    ]),
    Donation.aggregate([
      { $match: donationMatch },
      {
        $group: {
          _id: { $dateToString: { format: window.bucketFormat, date: '$createdAt' } },
          count: { $sum: 1 },
          units: { $sum: '$totalQuantity' },
        },
      },
    ]),
    DonationRequest.aggregate([
      { $match: dateFilter },
      {
        $group: {
          _id: { $dateToString: { format: window.bucketFormat, date: '$createdAt' } },
          count: { $sum: 1 },
        },
      },
    ]),
    Distribution.aggregate([
      { $match: { ...dateFilter, status: 'Distributed' } },
      {
        $group: {
          _id: { $dateToString: { format: window.bucketFormat, date: '$createdAt' } },
          count: { $sum: 1 },
          units: { $sum: '$allocatedQuantity' },
        },
      },
    ]),
  ]);

  const pledgedUnits = quantityTotals[0]?.pledgedUnits ?? 0;
  const remainingUnits = quantityTotals[0]?.remainingUnits ?? 0;
  const allocatedUnits = Math.max(0, pledgedUnits - remainingUnits);
  const totalDistributions = distributionStageAgg.reduce(
    (sum: number, item: { count: number }) => sum + item.count,
    0
  );
  const collectedDistributions = distributionStageAgg
    .filter((i: { _id: string }) => i._id === 'Collected' || i._id === 'Distributed')
    .reduce((sum: number, item: { count: number }) => sum + item.count, 0);

  const activeCategories = await ensureDefaultCategories();
  const categoryNames = activeCategories.length
    ? activeCategories.map((c) => c.name)
    : [...DONATION_CATEGORIES];
  const categoryMap = new Map(
    categoryAgg.map(
      (c: { _id: string; donations: number; pledgedUnits: number; remainingUnits: number }) => [
        c._id,
        c,
      ]
    )
  );

  const categoryBreakdown = categoryNames.map((cat) => {
    const entry = categoryMap.get(cat);
    const pledged = entry?.pledgedUnits ?? 0;
    const rem = entry?.remainingUnits ?? 0;
    return {
      category: cat,
      shortName: cat.split(' ')[0],
      donations: entry?.donations ?? 0,
      pledgedUnits: pledged,
      allocatedUnits: Math.max(0, pledged - rem),
      remainingUnits: rem,
    };
  });

  const statusMap = new Map(
    statusAgg.map((s: { _id: string; count: number; units: number }) => [s._id, s])
  );
  const statusBreakdown = DONATION_STATUSES.map((status) => ({
    status,
    count: statusMap.get(status)?.count ?? 0,
    units: statusMap.get(status)?.units ?? 0,
  }));

  const distStageMap = new Map(
    distributionStageAgg.map((s: { _id: string; count: number; units: number }) => [s._id, s])
  );
  const distributionPerformance = (
    ['Allocated', 'Ready for Collection', 'Collected', 'Distributed'] as const
  ).map((stage) => ({
    stage,
    count: distStageMap.get(stage)?.count ?? 0,
    units: distStageMap.get(stage)?.units ?? 0,
  }));

  const donTrendMap = new Map(
    donationTrendAgg.map((i: { _id: string; count: number }) => [i._id, i.count])
  );
  const reqTrendMap = new Map(
    requestTrendAgg.map((i: { _id: string; count: number }) => [i._id, i.count])
  );
  const distTrendMap = new Map(
    distributionTrendAgg.map((i: { _id: string; count: number }) => [i._id, i.count])
  );

  const trends = window.buckets.map(({ key, label }) => ({
    period: label,
    donations: donTrendMap.get(key) ?? 0,
    requests: reqTrendMap.get(key) ?? 0,
    distributions: distTrendMap.get(key) ?? 0,
  }));

  return {
    filter: {
      range: window.range,
      startDate: window.startDate?.toISOString().slice(0, 10) ?? null,
      endDate: window.endDate.toISOString().slice(0, 10),
      category: query.category || null,
    },
    summary: {
      totalDonations,
      pendingDonations,
      approvedDonations,
      distributedDonations,
      rejectedDonations,
      totalNgos,
      verifiedNgos,
      pendingNgos,
      totalDonors,
      activeDonors,
      totalRequests,
      pendingRequests,
      approvedRequests,
      rejectedRequests,
      pledgedUnits,
      allocatedUnits,
      remainingUnits,
      allocationRatePercent: pledgedUnits > 0 ? Math.round((allocatedUnits / pledgedUnits) * 100) : 0,
      totalDistributions,
      collectedDistributions,
      completedDistributions,
      distributionCompletionRatePercent:
        totalDistributions > 0
          ? Math.round((completedDistributions / totalDistributions) * 100)
          : 0,
      avgDeliveryHours: Number((turnaroundAgg[0]?.avgHours ?? 0).toFixed(1)),
    },
    trends,
    categoryBreakdown,
    statusBreakdown,
    distributionPerformance,
  };
}

export async function getDonorAnalyticsData(user: IUser, query: AnalyticsQueryInput) {
  const window = resolveDateWindow(query);
  const dateFilter = buildCreatedAtMatch(window);

  const donationMatch: Record<string, unknown> = {
    donor: user._id,
    ...dateFilter,
    ...(query.category ? { category: query.category } : {}),
  };

  const [
    totalDonations,
    pendingDonations,
    approvedDonations,
    distributedDonations,
    rejectedDonations,
    quantityAgg,
    partnerNgosAgg,
    categoryAgg,
    statusAgg,
    donationTrendAgg,
    distributionTrendAgg,
    history,
  ] = await Promise.all([
    Donation.countDocuments(donationMatch),
    Donation.countDocuments({ ...donationMatch, status: 'Pending' }),
    Donation.countDocuments({ ...donationMatch, status: { $in: APPROVED_DONATION_STATUSES } }),
    Donation.countDocuments({ ...donationMatch, status: 'Distributed' }),
    Donation.countDocuments({ ...donationMatch, status: 'Rejected' }),
    Donation.aggregate([
      { $match: donationMatch },
      {
        $group: {
          _id: null,
          pledgedUnits: { $sum: '$totalQuantity' },
          remainingUnits: { $sum: '$remainingQuantity' },
        },
      },
    ]),
    Distribution.distinct('ngo', { donor: user._id, ...dateFilter }),
    Donation.aggregate([
      { $match: donationMatch },
      {
        $group: {
          _id: '$category',
          donations: { $sum: 1 },
          pledgedUnits: { $sum: '$totalQuantity' },
          remainingUnits: { $sum: '$remainingQuantity' },
        },
      },
    ]),
    Donation.aggregate([
      { $match: donationMatch },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Donation.aggregate([
      { $match: donationMatch },
      {
        $group: {
          _id: { $dateToString: { format: window.bucketFormat, date: '$createdAt' } },
          count: { $sum: 1 },
        },
      },
    ]),
    Distribution.aggregate([
      { $match: { donor: user._id, ...dateFilter, status: 'Distributed' } },
      {
        $group: {
          _id: { $dateToString: { format: window.bucketFormat, date: '$createdAt' } },
          count: { $sum: 1 },
        },
      },
    ]),
    Donation.find(donationMatch)
      .select('title category totalQuantity remainingQuantity unit status expiryDate pickupLocation createdAt')
      .sort({ createdAt: -1 })
      .limit(20),
  ]);

  const pledgedUnits = quantityAgg[0]?.pledgedUnits ?? 0;
  const remainingUnits = quantityAgg[0]?.remainingUnits ?? 0;
  const allocatedUnits = Math.max(0, pledgedUnits - remainingUnits);

  const donTrendMap = new Map(
    donationTrendAgg.map((i: { _id: string; count: number }) => [i._id, i.count])
  );
  const distTrendMap = new Map(
    distributionTrendAgg.map((i: { _id: string; count: number }) => [i._id, i.count])
  );

  const trends = window.buckets.map(({ key, label }) => ({
    period: label,
    donations: donTrendMap.get(key) ?? 0,
    distributions: distTrendMap.get(key) ?? 0,
  }));

  const statusMap = new Map(statusAgg.map((s: { _id: string; count: number }) => [s._id, s.count]));

  return {
    filter: {
      range: window.range,
      startDate: window.startDate?.toISOString().slice(0, 10) ?? null,
      endDate: window.endDate.toISOString().slice(0, 10),
      category: query.category || null,
    },
    summary: {
      totalDonations,
      pendingDonations,
      approvedDonations,
      distributedDonations,
      rejectedDonations,
      pledgedUnits,
      allocatedUnits,
      remainingUnits,
      fulfillmentRatePercent: pledgedUnits > 0 ? Math.round((allocatedUnits / pledgedUnits) * 100) : 0,
      partnerNgosSupported: partnerNgosAgg.length,
    },
    trends,
    categoryBreakdown: categoryAgg.map(
      (c: { _id: string; donations: number; pledgedUnits: number; remainingUnits: number }) => ({
        category: c._id,
        shortName: c._id.split(' ')[0],
        donations: c.donations,
        pledgedUnits: c.pledgedUnits,
        allocatedUnits: Math.max(0, c.pledgedUnits - c.remainingUnits),
        remainingUnits: c.remainingUnits,
      })
    ),
    statusBreakdown: DONATION_STATUSES.map((status) => ({
      status,
      count: statusMap.get(status) ?? 0,
    })).filter((s) => s.count > 0),
    history,
  };
}

export async function getNgoAnalyticsData(ngoProfile: INgo, query: AnalyticsQueryInput) {
  const window = resolveDateWindow(query);
  const dateFilter = buildCreatedAtMatch(window);

  const reqMatch: Record<string, unknown> = { ngo: ngoProfile._id, ...dateFilter };
  const distMatch: Record<string, unknown> = { ngo: ngoProfile._id, ...dateFilter };

  const [
    submittedRequests,
    pendingRequests,
    approvedRequests,
    rejectedRequests,
    cancelledRequests,
    requestedUnitsAgg,
    distStageAgg,
    allocatedUnitsAgg,
    turnaroundAgg,
    categoryAgg,
    reqTrendAgg,
    distTrendAgg,
    recentRequests,
    recentDistributions,
  ] = await Promise.all([
    DonationRequest.countDocuments(reqMatch),
    DonationRequest.countDocuments({ ...reqMatch, status: 'pending' }),
    DonationRequest.countDocuments({ ...reqMatch, status: 'approved' }),
    DonationRequest.countDocuments({ ...reqMatch, status: 'rejected' }),
    DonationRequest.countDocuments({ ...reqMatch, status: 'cancelled' }),
    DonationRequest.aggregate([
      { $match: reqMatch },
      { $group: { _id: null, units: { $sum: '$requestedQuantity' } } },
    ]),
    Distribution.aggregate([
      { $match: distMatch },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          units: { $sum: '$allocatedQuantity' },
        },
      },
    ]),
    Distribution.aggregate([
      { $match: distMatch },
      { $group: { _id: null, units: { $sum: '$allocatedQuantity' } } },
    ]),
    Distribution.aggregate([
      {
        $match: {
          ...distMatch,
          status: 'Distributed',
          distributedAt: { $ne: null },
        },
      },
      {
        $project: {
          hours: {
            $divide: [{ $subtract: ['$distributedAt', '$createdAt'] }, 1000 * 60 * 60],
          },
        },
      },
      { $group: { _id: null, avgHours: { $avg: '$hours' } } },
    ]),
    DonationRequest.aggregate([
      { $match: reqMatch },
      {
        $lookup: {
          from: 'donations',
          localField: 'donation',
          foreignField: '_id',
          as: 'don',
        },
      },
      { $unwind: '$don' },
      ...(query.category ? [{ $match: { 'don.category': query.category } }] : []),
      {
        $group: {
          _id: '$don.category',
          requests: { $sum: 1 },
          requestedUnits: { $sum: '$requestedQuantity' },
          approvedUnits: {
            $sum: { $cond: [{ $eq: ['$status', 'approved'] }, '$requestedQuantity', 0] },
          },
        },
      },
    ]),
    DonationRequest.aggregate([
      { $match: reqMatch },
      {
        $group: {
          _id: { $dateToString: { format: window.bucketFormat, date: '$createdAt' } },
          count: { $sum: 1 },
        },
      },
    ]),
    Distribution.aggregate([
      { $match: { ...distMatch, status: 'Distributed' } },
      {
        $group: {
          _id: { $dateToString: { format: window.bucketFormat, date: '$createdAt' } },
          count: { $sum: 1 },
        },
      },
    ]),
    DonationRequest.find(reqMatch)
      .populate('donation', 'title category unit pickupLocation status')
      .sort({ createdAt: -1 })
      .limit(12),
    Distribution.find(distMatch)
      .populate('donation', 'title category unit pickupLocation')
      .sort({ updatedAt: -1 })
      .limit(12),
  ]);

  const stageMap = new Map(
    distStageAgg.map((s: { _id: string; count: number; units: number }) => [s._id, s])
  );
  const distributionBreakdown = (
    ['Allocated', 'Ready for Collection', 'Collected', 'Distributed'] as const
  ).map((stage) => ({
    stage,
    count: stageMap.get(stage)?.count ?? 0,
    units: stageMap.get(stage)?.units ?? 0,
  }));

  const totalDistributions = distributionBreakdown.reduce((s, x) => s + x.count, 0);
  const collectedCount =
    (stageMap.get('Collected')?.count ?? 0) + (stageMap.get('Distributed')?.count ?? 0);
  const distributedCount = stageMap.get('Distributed')?.count ?? 0;

  const reviewedCount = approvedRequests + rejectedRequests;
  const reqMap = new Map(reqTrendAgg.map((i: { _id: string; count: number }) => [i._id, i.count]));
  const distMap = new Map(distTrendAgg.map((i: { _id: string; count: number }) => [i._id, i.count]));

  return {
    filter: {
      range: window.range,
      startDate: window.startDate?.toISOString().slice(0, 10) ?? null,
      endDate: window.endDate.toISOString().slice(0, 10),
      category: query.category || null,
    },
    summary: {
      verificationStatus: ngoProfile.verificationStatus,
      submittedRequests,
      pendingRequests,
      approvedRequests,
      rejectedRequests,
      cancelledRequests,
      approvalRatePercent:
        reviewedCount > 0 ? Math.round((approvedRequests / reviewedCount) * 100) : 0,
      totalRequestedUnits: requestedUnitsAgg[0]?.units ?? 0,
      totalAllocatedUnits: allocatedUnitsAgg[0]?.units ?? 0,
      totalDistributions,
      collectedCount,
      distributedCount,
      distributionCompletionRatePercent:
        totalDistributions > 0 ? Math.round((distributedCount / totalDistributions) * 100) : 0,
      avgFulfillmentHours: Number((turnaroundAgg[0]?.avgHours ?? 0).toFixed(1)),
    },
    trends: window.buckets.map(({ key, label }) => ({
      period: label,
      requests: reqMap.get(key) ?? 0,
      distributions: distMap.get(key) ?? 0,
    })),
    categoryBreakdown: categoryAgg.map(
      (c: { _id: string; requests: number; requestedUnits: number; approvedUnits: number }) => ({
        category: c._id,
        shortName: c._id.split(' ')[0],
        requests: c.requests,
        requestedUnits: c.requestedUnits,
        approvedUnits: c.approvedUnits,
      })
    ),
    distributionBreakdown,
    recentRequests,
    recentDistributions,
  };
}

export async function generateAnalyticsCsvExport(options: {
  user: IUser;
  ngoProfile?: INgo | null;
  dataset: 'donations' | 'requests' | 'distributions';
  query: AnalyticsQueryInput;
}): Promise<{ filename: string; csv: string; rowCount: number }> {
  const { user, ngoProfile, dataset, query } = options;
  const window = resolveDateWindow(query);
  const dateFilter = buildCreatedAtMatch(window);

  if (dataset === 'donations') {
    if (user.role === 'ngo') {
      throw new AppError('NGOs can export request or distribution datasets', 403);
    }
    const match: Record<string, unknown> = {
      ...dateFilter,
      ...(user.role === 'donor' ? { donor: user._id } : {}),
      ...(query.category ? { category: query.category } : {}),
    };
    const items = await Donation.find(match)
      .populate('donor', 'name email')
      .sort({ createdAt: -1 })
      .limit(1000);

    const headers = [
      'Donation ID',
      'Title',
      'Category',
      'Status',
      'Total Quantity',
      'Remaining Quantity',
      'Unit',
      'Donor Name',
      'Pickup Location',
      'Expiry Date',
      'Created At',
    ];
    const rows = items.map((d) => {
      const donorObj = d.donor as unknown as { name?: string } | null;
      return [
        d._id.toString(),
        d.title,
        d.category,
        d.status,
        d.totalQuantity,
        d.remainingQuantity,
        d.unit,
        donorObj?.name || 'Donor',
        d.pickupLocation,
        d.expiryDate ? d.expiryDate.toISOString().slice(0, 10) : '',
        d.createdAt.toISOString(),
      ];
    });

    return {
      filename: `donatex-donations-${new Date().toISOString().slice(0, 10)}.csv`,
      csv: buildCsvDocument(headers, rows),
      rowCount: rows.length,
    };
  }

  if (dataset === 'requests') {
    if (user.role === 'donor') {
      throw new AppError('Donors can export donations or distributions datasets', 403);
    }
    if (user.role === 'ngo' && !ngoProfile) {
      throw new AppError('NGO profile not found', 404);
    }

    const match: Record<string, unknown> = {
      ...dateFilter,
      ...(user.role === 'ngo' && ngoProfile ? { ngo: ngoProfile._id } : {}),
    };

    const requests = await DonationRequest.find(match)
      .populate('donation', 'title category unit')
      .populate('ngo', 'organizationName registrationNumber')
      .sort({ createdAt: -1 })
      .limit(1000);

    const headers = [
      'Request ID',
      'Resource Title',
      'Category',
      'NGO',
      'Requested Quantity',
      'Unit',
      'Status',
      'Purpose',
      'Created At',
    ];
    const rows = requests.map((r) => {
      const donObj = r.donation as unknown as { title?: string; category?: string; unit?: string } | null;
      const ngoObj = r.ngo as unknown as { organizationName?: string } | null;
      return [
        r._id.toString(),
        donObj?.title || 'Resource',
        donObj?.category || '',
        ngoObj?.organizationName || '',
        r.requestedQuantity,
        donObj?.unit || 'units',
        r.status,
        r.purpose,
        r.createdAt.toISOString(),
      ];
    });

    return {
      filename: `donatex-requests-${new Date().toISOString().slice(0, 10)}.csv`,
      csv: buildCsvDocument(headers, rows),
      rowCount: rows.length,
    };
  }

  // distributions dataset (all roles, strictly tenant-scoped)
  const distMatch: Record<string, unknown> = { ...dateFilter };
  if (user.role === 'donor') {
    distMatch.donor = user._id;
  } else if (user.role === 'ngo') {
    if (!ngoProfile) {
      throw new AppError('NGO profile not found', 404);
    }
    distMatch.ngo = ngoProfile._id;
  }

  const dists = await Distribution.find(distMatch)
    .populate('donation', 'title category unit')
    .populate('ngo', 'organizationName')
    .sort({ createdAt: -1 })
    .limit(1000);

  const headers = [
    'Distribution ID',
    'Resource Title',
    'Category',
    'NGO',
    'Allocated Quantity',
    'Unit',
    'Status',
    'Collection Date',
    'Distributed At',
    'Beneficiary Summary',
  ];
  const rows = dists.map((dist) => {
    const donObj = dist.donation as unknown as { title?: string; category?: string; unit?: string } | null;
    const ngoObj = dist.ngo as unknown as { organizationName?: string } | null;
    return [
      dist._id.toString(),
      donObj?.title || 'Resource',
      donObj?.category || '',
      ngoObj?.organizationName || '',
      dist.allocatedQuantity,
      donObj?.unit || 'units',
      dist.status,
      dist.collectionDate ? dist.collectionDate.toISOString().slice(0, 10) : '',
      dist.distributedAt ? dist.distributedAt.toISOString().slice(0, 10) : '',
      dist.beneficiarySummary || '',
    ];
  });

  return {
    filename: `donatex-distributions-${new Date().toISOString().slice(0, 10)}.csv`,
    csv: buildCsvDocument(headers, rows),
    rowCount: rows.length,
  };
}
