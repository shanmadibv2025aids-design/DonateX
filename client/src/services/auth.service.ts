import { api } from '@/services/api';
import type { AuthResponse, LoginPayload, RegisterPayload } from '@/types';

export async function registerUser(payload: RegisterPayload): Promise<AuthResponse> {
  const { data } = await api.post<AuthResponse>('/auth/register', payload);
  return data;
}

export async function loginUser(payload: LoginPayload): Promise<AuthResponse> {
  const { data } = await api.post<AuthResponse>('/auth/login', payload);
  return data;
}

export async function logoutUser(): Promise<void> {
  await api.post('/auth/logout');
}

export async function getCurrentUser(): Promise<AuthResponse> {
  const { data } = await api.get<AuthResponse>('/auth/me');
  return data;
}

export async function updateUserProfile(payload: {
  name?: string;
  phone?: string;
  address?: string;
}): Promise<AuthResponse> {
  const { data } = await api.patch<AuthResponse>('/auth/profile', payload);
  return data;
}
