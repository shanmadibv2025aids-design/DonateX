export type UserRole = 'admin' | 'donor' | 'ngo';

export type NgoVerificationStatus = 'pending' | 'verified' | 'rejected';

export type DonationCategory = string;

export type DonationCondition = 'New' | 'Like New' | 'Good' | 'Fair';

export interface ResourceCategoryItem {
  _id: string;
  name: string;
  slug: string;
  description?: string;
  requiresExpiry: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DonationStatusHistoryEntry {
  status: DonationStatus;
  changedBy?: string | { _id: string; name: string; role: UserRole };
  role?: string;
  note?: string;
  changedAt: string;
}

export type DonationStatus =
  | 'Pending'
  | 'Approved'
  | 'Available'
  | 'Requested'
  | 'Allocated'
  | 'Ready for Collection'
  | 'Collected'
  | 'Distributed'
  | 'Rejected';

export type RequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export type DistributionStatus =
  | 'Allocated'
  | 'Ready for Collection'
  | 'Collected'
  | 'Distributed';

export interface HealthResponse {
  success: boolean;
  service: string;
  status: string;
  environment: string;
  database: string;
  uptimeSeconds: number;
  timestamp: string;
}

export interface User {
  _id: string;
  name: string;
  email: string;
  role: UserRole;
  phone?: string;
  address?: string;
  isActive: boolean;
  lastLoginAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UploadedDocumentItem {
  _id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  purpose?: string;
  pineconeIndexed?: boolean;
  url: string;
  createdAt: string;
}

export interface NgoProfile {
  _id: string;
  user: string | User;
  organizationName: string;
  registrationNumber: string;
  mission?: string;
  website?: string;
  contactEmail: string;
  contactPhone: string;
  address: string;
  verificationStatus: NgoVerificationStatus;
  verificationNotes?: string;
  verifiedAt?: string;
  documents?: UploadedDocumentItem[];
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponse {
  success: boolean;
  message?: string;
  user: User;
  ngo: NgoProfile | null;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  role: 'donor' | 'ngo';
  phone?: string;
  address?: string;
  ngoDetails?: {
    organizationName: string;
    registrationNumber: string;
    contactEmail: string;
    contactPhone: string;
    address: string;
    mission?: string;
    website?: string;
  };
}

export interface Donation {
  _id: string;
  donor: string | { _id: string; name: string; email: string; phone?: string };
  category: DonationCategory;
  title: string;
  description: string;
  totalQuantity: number;
  remainingQuantity: number;
  unit: string;
  condition: DonationCondition;
  expiryDate?: string;
  pickupLocation: string;
  images: { url: string; publicId?: string; documentId?: string }[];
  status: DonationStatus;
  statusHistory?: DonationStatusHistoryEntry[];
  adminNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DonationDetailResponse {
  donation: Donation;
  requests: DonationRequestItem[];
  allowedNextStatuses: DonationStatus[];
}

export interface DonationRequestItem {
  _id: string;
  donation:
    | string
    | {
        _id: string;
        title: string;
        category: DonationCategory;
        totalQuantity: number;
        remainingQuantity: number;
        unit: string;
        pickupLocation: string;
        status: DonationStatus;
      };
  ngo:
    | string
    | {
        _id: string;
        organizationName: string;
        registrationNumber: string;
        verificationStatus: NgoVerificationStatus;
      };
  requestedQuantity: number;
  purpose: string;
  status: RequestStatus;
  adminNotes?: string;
  distributionStatus?: DistributionStatus | null;
  distributionId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DistributionMilestone {
  status: DistributionStatus;
  note?: string;
  scheduledCollectionAt?: string;
  collectedByName?: string;
  evidenceNote?: string;
  evidenceUrl?: string;
  changedBy?: string | { _id: string; name: string; role: UserRole };
  role?: string;
  changedAt: string;
}

export interface DistributionItem {
  _id: string;
  donation:
    | string
    | {
        _id: string;
        title: string;
        category: DonationCategory;
        unit: string;
        pickupLocation: string;
        status: DonationStatus;
      };
  ngo:
    | string
    | {
        _id: string;
        organizationName: string;
        registrationNumber: string;
        contactPhone: string;
      };
  donor:
    | string
    | {
        _id: string;
        name: string;
        email: string;
        phone?: string;
      };
  allocatedQuantity: number;
  status: DistributionStatus;
  scheduledCollectionAt?: string;
  collectionDate?: string;
  distributedAt?: string;
  collectedByName?: string;
  beneficiarySummary?: string;
  evidenceNote?: string;
  evidenceUrl?: string;
  milestoneHistory?: DistributionMilestone[];
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  _id: string;
  recipient: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning';
  isRead: boolean;
  createdAt: string;
}

export interface ActivityLogItem {
  _id: string;
  actor?: { _id: string; name: string; email: string; role: UserRole } | null;
  actorRole?: string;
  action: string;
  targetType: string;
  description: string;
  createdAt: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface AdminDashboardData {
  stats: {
    totalDonations: number;
    totalDonors: number;
    verifiedNgos: number;
    pendingNgos: number;
    availableResources: number;
    pendingDonations: number;
    pendingRequests: number;
    completedDistributions: number;
  };
  donationTrends: { month: string; donations: number; distributions: number }[];
  categoryDistribution: {
    category: string;
    shortName: string;
    donations: number;
    totalQuantity: number;
    remainingQuantity: number;
  }[];
  recentActivities: ActivityLogItem[];
  pendingApprovals: {
    ngos: NgoProfile[];
    donations: Donation[];
    requests: DonationRequestItem[];
  };
}

export interface DonorDashboardData {
  stats: {
    totalDonations: number;
    activeDonations: number;
    completedDonations: number;
    pendingDonations: number;
    totalUnitsDonated: number;
    remainingUnits: number;
  };
  categoryBreakdown: { category: string; shortName: string; count: number; units: number }[];
  recentDonations: Donation[];
  recentActivities: ActivityLogItem[];
}

export interface NgoDashboardData {
  ngo: NgoProfile;
  stats: {
    availableResources: number;
    submittedRequests: number;
    approvedRequests: number;
    collectedResources: number;
    distributedCount: number;
  };
  recentRequests: DonationRequestItem[];
  recentDistributions: DistributionItem[];
}

export type AnalyticsRangePreset = '7d' | '30d' | '90d' | '6m' | '1y' | 'all' | 'custom';

export interface AnalyticsFilterMeta {
  range: string;
  startDate: string | null;
  endDate: string;
  category: string | null;
}

export interface AdminAnalyticsData {
  filter: AnalyticsFilterMeta;
  summary: {
    totalDonations: number;
    pendingDonations: number;
    approvedDonations: number;
    distributedDonations: number;
    rejectedDonations: number;
    totalNgos: number;
    verifiedNgos: number;
    pendingNgos: number;
    totalDonors: number;
    activeDonors: number;
    totalRequests: number;
    pendingRequests: number;
    approvedRequests: number;
    rejectedRequests: number;
    pledgedUnits: number;
    allocatedUnits: number;
    remainingUnits: number;
    allocationRatePercent: number;
    totalDistributions: number;
    collectedDistributions: number;
    completedDistributions: number;
    distributionCompletionRatePercent: number;
    avgDeliveryHours: number;
  };
  trends: { period: string; donations: number; requests: number; distributions: number }[];
  categoryBreakdown: {
    category: string;
    shortName: string;
    donations: number;
    pledgedUnits: number;
    allocatedUnits: number;
    remainingUnits: number;
  }[];
  statusBreakdown: { status: string; count: number; units: number }[];
  distributionPerformance: { stage: string; count: number; units: number }[];
}

export interface DonorAnalyticsData {
  filter: AnalyticsFilterMeta;
  summary: {
    totalDonations: number;
    pendingDonations: number;
    approvedDonations: number;
    distributedDonations: number;
    rejectedDonations: number;
    pledgedUnits: number;
    allocatedUnits: number;
    remainingUnits: number;
    fulfillmentRatePercent: number;
    partnerNgosSupported: number;
  };
  trends: { period: string; donations: number; distributions: number }[];
  categoryBreakdown: {
    category: string;
    shortName: string;
    donations: number;
    pledgedUnits: number;
    allocatedUnits: number;
    remainingUnits: number;
  }[];
  statusBreakdown: { status: string; count: number }[];
  history: Donation[];
}

export interface NgoAnalyticsData {
  filter: AnalyticsFilterMeta;
  summary: {
    verificationStatus: NgoVerificationStatus;
    submittedRequests: number;
    pendingRequests: number;
    approvedRequests: number;
    rejectedRequests: number;
    cancelledRequests: number;
    approvalRatePercent: number;
    totalRequestedUnits: number;
    totalAllocatedUnits: number;
    totalDistributions: number;
    collectedCount: number;
    distributedCount: number;
    distributionCompletionRatePercent: number;
    avgFulfillmentHours: number;
  };
  trends: { period: string; requests: number; distributions: number }[];
  categoryBreakdown: {
    category: string;
    shortName: string;
    requests: number;
    requestedUnits: number;
    approvedUnits: number;
  }[];
  distributionBreakdown: { stage: string; count: number; units: number }[];
  recentRequests: DonationRequestItem[];
  recentDistributions: DistributionItem[];
}

