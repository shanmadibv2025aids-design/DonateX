import { api } from '@/services/api';
import type { UploadedDocumentItem } from '@/types';

export interface AiStatusResponse {
  configured: boolean;
  provider: 'gemini' | 'openai';
  model: string;
  pineconeConfigured: boolean;
  message: string;
}

export interface AiRecommendationItem {
  id: string;
  title: string;
  category: string;
  remainingQuantity?: number;
  unit?: string;
  expiryDate?: string;
  reason: string;
}

export interface RagAnswerResponse {
  documentName: string;
  answer: string;
  citations: { chunkIndex: number; excerpt: string; score: number }[];
  vectorBackend: 'pinecone' | 'mongodb';
}

export async function fetchAiStatus(): Promise<AiStatusResponse> {
  const { data } = await api.get<{ success: boolean } & AiStatusResponse>('/ai/status');
  return data;
}

export async function askAiAssistant(question: string): Promise<string> {
  const { data } = await api.post<{ success: boolean; answer: string }>('/ai/assistant', {
    question,
  });
  return data.answer;
}

export async function suggestDonationCategory(
  title: string,
  description: string
): Promise<{ suggestedCategory: string; requiresExpiry: boolean; reason: string }> {
  const { data } = await api.post<{
    success: boolean;
    suggestedCategory: string;
    requiresExpiry: boolean;
    reason: string;
  }>('/ai/category-suggest', { title, description });
  return data;
}

export async function fetchAiRecommendations(payload: {
  query?: string;
  desiredQuantity?: number;
}): Promise<{ summary: string; recommendations: AiRecommendationItem[] }> {
  const { data } = await api.post<{
    success: boolean;
    summary: string;
    recommendations: AiRecommendationItem[];
  }>('/ai/recommendations', payload);
  return { summary: data.summary, recommendations: data.recommendations };
}

export async function fetchRagDocuments(): Promise<UploadedDocumentItem[]> {
  const { data } = await api.get<{ success: boolean; documents: UploadedDocumentItem[] }>(
    '/ai/rag/documents'
  );
  return data.documents;
}

export async function uploadRagDocument(
  file: File,
  onProgress?: (percent: number) => void
): Promise<{ document: UploadedDocumentItem; chunksIndexed: number; warning?: string }> {
  const formData = new FormData();
  formData.append('file', file);
  const { data } = await api.post<{
    success: boolean;
    document: UploadedDocumentItem;
    chunksIndexed: number;
    warning?: string;
  }>('/ai/rag/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: (evt) => {
      if (evt.total && onProgress) {
        onProgress(Math.round((evt.loaded * 100) / evt.total));
      }
    },
  });
  return {
    document: data.document,
    chunksIndexed: data.chunksIndexed,
    warning: data.warning,
  };
}

export async function askRagDocument(
  documentId: string,
  question: string
): Promise<RagAnswerResponse> {
  const { data } = await api.post<{ success: boolean } & RagAnswerResponse>('/ai/rag/ask', {
    documentId,
    question,
  });
  return data;
}
