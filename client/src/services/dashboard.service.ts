import { api } from '@/services/api';
import type {
  ActivityLogItem,
  AdminDashboardData,
  DistributionItem,
  DistributionStatus,
  Donation,
  DonationCategory,
  DonationCondition,
  DonationDetailResponse,
  DonationRequestItem,
  DonationStatus,
  DonorDashboardData,
  NgoDashboardData,
  NgoProfile,
  NgoVerificationStatus,
  NotificationItem,
  PaginationMeta,
  ResourceCategoryItem,
  UploadedDocumentItem,
  User,
} from '@/types';

export async function fetchAdminDashboard(): Promise<AdminDashboardData> {
  const { data } = await api.get<{ success: boolean } & AdminDashboardData>('/dashboard/admin');
  return data;
}

export async function fetchDonorDashboard(): Promise<DonorDashboardData> {
  const { data } = await api.get<{ success: boolean } & DonorDashboardData>('/dashboard/donor');
  return data;
}

export async function fetchNgoDashboard(): Promise<NgoDashboardData> {
  const { data } = await api.get<{ success: boolean } & NgoDashboardData>('/dashboard/ngo');
  return data;
}

export interface DonationPayload {
  category: DonationCategory;
  title: string;
  description: string;
  totalQuantity: number;
  unit: string;
  condition: DonationCondition;
  expiryDate?: string;
  pickupLocation: string;
}

export async function fetchDonations(params?: {
  page?: number;
  limit?: number;
  q?: string;
  category?: string;
  status?: string;
  condition?: string;
  expiringSoon?: boolean;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}): Promise<{ donations: Donation[]; pagination: PaginationMeta }> {
  const { data } = await api.get<{
    success: boolean;
    donations: Donation[];
    pagination: PaginationMeta;
  }>('/donations', { params });
  return { donations: data.donations, pagination: data.pagination };
}

export async function fetchDonationById(id: string): Promise<DonationDetailResponse> {
  const { data } = await api.get<{ success: boolean } & DonationDetailResponse>(
    `/donations/${id}`
  );
  return {
    donation: data.donation,
    requests: data.requests,
    allowedNextStatuses: data.allowedNextStatuses,
  };
}

export async function transitionDonationStatus(
  id: string,
  payload: { status: DonationStatus; note?: string }
): Promise<{ donation: Donation; allowedNextStatuses: DonationStatus[] }> {
  const { data } = await api.patch<{
    success: boolean;
    donation: Donation;
    allowedNextStatuses: DonationStatus[];
  }>(`/donations/${id}/status`, payload);
  return {
    donation: data.donation,
    allowedNextStatuses: data.allowedNextStatuses,
  };
}

export async function fetchCategories(
  includeInactive = false
): Promise<ResourceCategoryItem[]> {
  const { data } = await api.get<{ success: boolean; categories: ResourceCategoryItem[] }>(
    '/categories',
    { params: includeInactive ? { includeInactive: 'true' } : undefined }
  );
  return data.categories;
}

export async function createCategory(payload: {
  name: string;
  description?: string;
  requiresExpiry?: boolean;
}): Promise<ResourceCategoryItem> {
  const { data } = await api.post<{ success: boolean; category: ResourceCategoryItem }>(
    '/categories',
    payload
  );
  return data.category;
}

export async function updateCategory(
  id: string,
  payload: {
    name?: string;
    description?: string;
    requiresExpiry?: boolean;
    isActive?: boolean;
  }
): Promise<ResourceCategoryItem> {
  const { data } = await api.patch<{ success: boolean; category: ResourceCategoryItem }>(
    `/categories/${id}`,
    payload
  );
  return data.category;
}

export async function deleteCategory(id: string): Promise<void> {
  await api.delete(`/categories/${id}`);
}

export async function createDonation(payload: DonationPayload): Promise<Donation> {
  const { data } = await api.post<{ success: boolean; donation: Donation }>('/donations', payload);
  return data.donation;
}

export async function updateDonation(
  id: string,
  payload: Partial<DonationPayload>
): Promise<Donation> {
  const { data } = await api.patch<{ success: boolean; donation: Donation }>(
    `/donations/${id}`,
    payload
  );
  return data.donation;
}

export async function deleteDonation(id: string): Promise<void> {
  await api.delete(`/donations/${id}`);
}

export async function fetchRequests(status?: string): Promise<DonationRequestItem[]> {
  const { data } = await api.get<{ success: boolean; requests: DonationRequestItem[] }>(
    '/requests',
    { params: status ? { status } : undefined }
  );
  return data.requests;
}

export async function createRequest(payload: {
  donationId: string;
  requestedQuantity: number;
  purpose: string;
}): Promise<DonationRequestItem> {
  const { data } = await api.post<{ success: boolean; request: DonationRequestItem }>(
    '/requests',
    payload
  );
  return data.request;
}

export async function cancelRequest(id: string): Promise<DonationRequestItem> {
  const { data } = await api.patch<{ success: boolean; request: DonationRequestItem }>(
    `/requests/${id}/cancel`
  );
  return data.request;
}

export async function fetchDistributions(): Promise<DistributionItem[]> {
  const { data } = await api.get<{ success: boolean; distributions: DistributionItem[] }>(
    '/distributions'
  );
  return data.distributions;
}

export async function updateDistributionStatus(
  id: string,
  payload: {
    status: Exclude<DistributionStatus, 'Allocated'>;
    scheduledCollectionAt?: string;
    collectedByName?: string;
    beneficiarySummary?: string;
    evidenceNote?: string;
    evidenceUrl?: string;
  }
): Promise<DistributionItem> {
  const { data } = await api.patch<{ success: boolean; distribution: DistributionItem }>(
    `/distributions/${id}/status`,
    payload
  );
  return data.distribution;
}

export async function fetchNotifications(unreadOnly = false): Promise<{
  notifications: NotificationItem[];
  unreadCount: number;
}> {
  const { data } = await api.get<{
    success: boolean;
    notifications: NotificationItem[];
    unreadCount: number;
  }>('/notifications', { params: unreadOnly ? { unreadOnly: 'true' } : undefined });
  return { notifications: data.notifications, unreadCount: data.unreadCount };
}

export async function markNotificationRead(id: string): Promise<void> {
  await api.patch(`/notifications/${id}/read`);
}

export async function markAllNotificationsRead(): Promise<void> {
  await api.patch('/notifications/read-all');
}

export async function deleteNotification(id: string): Promise<void> {
  await api.delete(`/notifications/${id}`);
}

export async function uploadDonationImages(
  donationId: string,
  files: File[],
  onProgress?: (percent: number) => void
): Promise<UploadedDocumentItem[]> {
  const formData = new FormData();
  files.forEach((file) => formData.append('files', file));
  const { data } = await api.post<{ success: boolean; documents: UploadedDocumentItem[] }>(
    `/uploads/donation/${donationId}`,
    formData,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (evt) => {
        if (evt.total && onProgress) {
          onProgress(Math.round((evt.loaded * 100) / evt.total));
        }
      },
    }
  );
  return data.documents;
}

export async function uploadNgoDocuments(
  files: File[],
  onProgress?: (percent: number) => void
): Promise<UploadedDocumentItem[]> {
  const formData = new FormData();
  files.forEach((file) => formData.append('files', file));
  const { data } = await api.post<{ success: boolean; documents: UploadedDocumentItem[] }>(
    '/uploads/ngo',
    formData,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (evt) => {
        if (evt.total && onProgress) {
          onProgress(Math.round((evt.loaded * 100) / evt.total));
        }
      },
    }
  );
  return data.documents;
}

export async function uploadDistributionEvidence(
  distributionId: string,
  file: File,
  onProgress?: (percent: number) => void
): Promise<{ document: UploadedDocumentItem; evidenceUrl: string }> {
  const formData = new FormData();
  formData.append('file', file);
  const { data } = await api.post<{
    success: boolean;
    document: UploadedDocumentItem;
    evidenceUrl: string;
  }>(`/uploads/distribution/${distributionId}`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: (evt) => {
      if (evt.total && onProgress) {
        onProgress(Math.round((evt.loaded * 100) / evt.total));
      }
    },
  });
  return { document: data.document, evidenceUrl: data.evidenceUrl };
}

export async function deleteUploadedDocument(documentId: string): Promise<void> {
  await api.delete(`/uploads/${documentId}`);
}

export async function fetchAdminUsers(params?: {
  role?: string;
  q?: string;
}): Promise<User[]> {
  const { data } = await api.get<{ success: boolean; users: User[] }>('/admin/users', { params });
  return data.users;
}

export async function updateAdminUserStatus(id: string, isActive: boolean): Promise<User> {
  const { data } = await api.patch<{ success: boolean; user: User }>(
    `/admin/users/${id}/status`,
    { isActive }
  );
  return data.user;
}

export async function fetchAdminNgos(status?: string): Promise<NgoProfile[]> {
  const { data } = await api.get<{ success: boolean; ngos: NgoProfile[] }>('/admin/ngos', {
    params: status && status !== 'all' ? { status } : undefined,
  });
  return data.ngos;
}

export async function verifyAdminNgo(
  id: string,
  payload: { status: NgoVerificationStatus; notes?: string }
): Promise<NgoProfile> {
  const { data } = await api.patch<{ success: boolean; ngo: NgoProfile }>(
    `/admin/ngos/${id}/verify`,
    payload
  );
  return data.ngo;
}

export async function reviewAdminDonation(
  id: string,
  payload: { decision: 'approve' | 'reject'; notes?: string }
): Promise<Donation> {
  const { data } = await api.patch<{ success: boolean; donation: Donation }>(
    `/admin/donations/${id}/review`,
    payload
  );
  return data.donation;
}

export async function reviewAdminRequest(
  id: string,
  payload: { decision: 'approve' | 'reject'; notes?: string }
): Promise<DonationRequestItem> {
  const { data } = await api.patch<{ success: boolean; request: DonationRequestItem }>(
    `/admin/requests/${id}/review`,
    payload
  );
  return data.request;
}

export async function fetchAdminActivityLogs(
  page = 1
): Promise<{ logs: ActivityLogItem[]; pagination: PaginationMeta }> {
  const { data } = await api.get<{
    success: boolean;
    logs: ActivityLogItem[];
    pagination: PaginationMeta;
  }>('/admin/activity-logs', { params: { page, limit: 15 } });
  return { logs: data.logs, pagination: data.pagination };
}

export async function updateNgoProfile(payload: {
  organizationName?: string;
  mission?: string;
  website?: string;
  contactEmail?: string;
  contactPhone?: string;
  address?: string;
}): Promise<NgoProfile> {
  const { data } = await api.patch<{ success: boolean; ngo: NgoProfile }>('/ngo/profile', payload);
  return data.ngo;
}
