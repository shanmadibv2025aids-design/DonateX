import { z } from 'zod';

export const assistantSchema = z.object({
  question: z
    .string()
    .trim()
    .min(3, 'Question must be at least 3 characters')
    .max(1000, 'Question cannot exceed 1000 characters'),
});

export const categorySuggestSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters').max(140),
  description: z.string().trim().max(1500).optional().default(''),
});

export const recommendationsSchema = z.object({
  query: z.string().trim().max(500).optional(),
  desiredQuantity: z.coerce.number().int().min(1).max(1000000).optional(),
});

export const ragAskSchema = z.object({
  documentId: z.string().trim().min(1, 'Document ID is required'),
  question: z
    .string()
    .trim()
    .min(3, 'Question must be at least 3 characters')
    .max(1000, 'Question cannot exceed 1000 characters'),
});
