import axios from 'axios';
import type { HealthResponse } from '@/types';

const baseURL = import.meta.env.VITE_API_URL || '/api';

export const api = axios.create({
  baseURL,
  withCredentials: true,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function resolveFileUrl(url: string): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  if (url.startsWith('/api') && baseURL.startsWith('http')) {
    const origin = baseURL.replace(/\/api\/?$/, '');
    return `${origin}${url}`;
  }
  return url;
}

export async function fetchApiHealth(): Promise<HealthResponse> {
  const { data } = await api.get<HealthResponse>('/health');
  return data;
}
