import { api } from '@/services/api';
import type {
  AdminAnalyticsData,
  AnalyticsRangePreset,
  DonorAnalyticsData,
  NgoAnalyticsData,
} from '@/types';

export interface AnalyticsQueryParams {
  range?: Exclude<AnalyticsRangePreset, 'custom'>;
  startDate?: string;
  endDate?: string;
  category?: string;
}

function buildCleanParams(params: AnalyticsQueryParams) {
  const cleaned: Record<string, string> = {};
  if (params.startDate) cleaned.startDate = params.startDate;
  if (params.endDate) cleaned.endDate = params.endDate;
  if (!params.startDate && !params.endDate && params.range) {
    cleaned.range = params.range;
  }
  if (params.category) cleaned.category = params.category;
  return cleaned;
}

export async function fetchAdminAnalytics(
  params: AnalyticsQueryParams = {}
): Promise<AdminAnalyticsData> {
  const { data } = await api.get<{ success: boolean } & AdminAnalyticsData>('/analytics/admin', {
    params: buildCleanParams(params),
  });
  return data;
}

export async function fetchDonorAnalytics(
  params: AnalyticsQueryParams = {}
): Promise<DonorAnalyticsData> {
  const { data } = await api.get<{ success: boolean } & DonorAnalyticsData>('/analytics/donor', {
    params: buildCleanParams(params),
  });
  return data;
}

export async function fetchNgoAnalytics(
  params: AnalyticsQueryParams = {}
): Promise<NgoAnalyticsData> {
  const { data } = await api.get<{ success: boolean } & NgoAnalyticsData>('/analytics/ngo', {
    params: buildCleanParams(params),
  });
  return data;
}

export async function downloadAnalyticsCsv(
  dataset: 'donations' | 'requests' | 'distributions',
  params: AnalyticsQueryParams = {}
): Promise<void> {
  const response = await api.get('/analytics/export', {
    params: {
      dataset,
      ...buildCleanParams(params),
    },
    responseType: 'blob',
  });

  const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8;' });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `donatex-${dataset}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}
