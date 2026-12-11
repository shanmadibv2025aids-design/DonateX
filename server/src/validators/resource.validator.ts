import { z } from 'zod';
import { DONATION_CONDITIONS, DONATION_STATUSES } from '../config/constants';
import { isSafePublicUrl } from '../utils/urlValidator';

const expiryDateSchema = z
  .string()
  .optional()
  .or(z.literal(''))
  .refine(
    (val) => {
      if (!val) return true;
      const parsed = new Date(val);
      return !Number.isNaN(parsed.getTime());
    },
    { message: 'Invalid expiry date' }
  )
  .refine(
    (val) => {
      if (!val) return true;
      const parsed = new Date(val);
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      return parsed >= today;
    },
    { message: 'Expiry date cannot be in the past' }
  );

export const createDonationSchema = z.object({
  category: z.string().trim().min(2, 'Category is required').max(80),
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(140),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(1500),
  totalQuantity: z.coerce.number().int().min(1, 'Quantity must be at least 1').max(1000000),
  unit: z.string().trim().min(1, 'Unit is required').max(30).default('units'),
  condition: z.enum(DONATION_CONDITIONS).default('Good'),
  expiryDate: expiryDateSchema,
  pickupLocation: z
    .string()
    .trim()
    .min(5, 'Pickup location must be at least 5 characters')
    .max(250),
});

export const updateDonationSchema = createDonationSchema.partial();

export const transitionDonationStatusSchema = z.object({
  status: z.enum(DONATION_STATUSES),
  note: z.string().trim().max(500).optional(),
});

export const reviewDonationSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  notes: z.string().trim().max(500).optional(),
});

export const createCategorySchema = z.object({
  name: z.string().trim().min(2, 'Category name must be at least 2 characters').max(80),
  description: z.string().trim().max(300).optional(),
  requiresExpiry: z.boolean().optional().default(false),
});

export const updateCategorySchema = z.object({
  name: z.string().trim().min(2, 'Category name must be at least 2 characters').max(80).optional(),
  description: z.string().trim().max(300).optional(),
  requiresExpiry: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const createRequestSchema = z.object({
  donationId: z.string().trim().min(1, 'Donation ID is required'),
  requestedQuantity: z.coerce.number().int().min(1, 'Requested quantity must be at least 1'),
  purpose: z.string().trim().min(5, 'Purpose must be at least 5 characters').max(500),
});

export const reviewRequestSchema = z
  .object({
    decision: z.enum(['approve', 'reject']),
    notes: z.string().trim().max(500).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.decision === 'reject' && (!data.notes || data.notes.trim().length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['notes'],
        message: 'A rejection reason of at least 5 characters is required',
      });
    }
  });

export const updateDistributionStatusSchema = z.object({
  status: z.enum(['Ready for Collection', 'Collected', 'Distributed']),
  scheduledCollectionAt: z
    .string()
    .optional()
    .or(z.literal(''))
    .refine(
      (val) => {
        if (!val) return true;
        const parsed = new Date(val);
        return !Number.isNaN(parsed.getTime());
      },
      { message: 'Invalid scheduled collection date' }
    ),
  collectedByName: z.string().trim().max(100).optional(),
  beneficiarySummary: z.string().trim().max(500).optional(),
  evidenceNote: z.string().trim().max(500).optional(),
  evidenceUrl: z
    .string()
    .trim()
    .optional()
    .or(z.literal(''))
    .refine((val) => !val || isSafePublicUrl(val), {
      message: 'Evidence URL must be a valid public http:// or https:// URL',
    }),
});

export const updateUserStatusSchema = z.object({
  isActive: z.boolean(),
});

export const updateNgoProfileSchema = z.object({
  organizationName: z.string().trim().min(2).max(150).optional(),
  mission: z.string().trim().max(500).optional(),
  website: z
    .string()
    .trim()
    .optional()
    .or(z.literal(''))
    .refine((val) => !val || isSafePublicUrl(val), {
      message: 'Website must be a valid public http:// or https:// URL',
    }),
  contactEmail: z.string().trim().email().toLowerCase().optional(),
  contactPhone: z.string().trim().min(7).max(25).optional(),
  address: z.string().trim().min(5).max(250).optional(),
});
