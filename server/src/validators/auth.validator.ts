import { z } from 'zod';
import { isSafePublicUrl } from '../utils/urlValidator';

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password cannot exceed 128 characters')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/[0-9]/, 'Password must include at least one number')
  .regex(/[^A-Za-z0-9]/, 'Password must include at least one special character');

const ngoDetailsSchema = z.object({
  organizationName: z
    .string()
    .trim()
    .min(2, 'Organization name must be at least 2 characters')
    .max(150, 'Organization name cannot exceed 150 characters'),
  registrationNumber: z
    .string()
    .trim()
    .min(3, 'Registration number must be at least 3 characters')
    .max(60, 'Registration number cannot exceed 60 characters'),
  contactEmail: z.string().trim().email('Valid NGO contact email is required').toLowerCase(),
  contactPhone: z
    .string()
    .trim()
    .min(7, 'NGO contact phone must be at least 7 characters')
    .max(25, 'NGO contact phone cannot exceed 25 characters'),
  address: z
    .string()
    .trim()
    .min(5, 'NGO address must be at least 5 characters')
    .max(250, 'NGO address cannot exceed 250 characters'),
  mission: z.string().trim().max(500, 'Mission cannot exceed 500 characters').optional(),
  website: z
    .string()
    .trim()
    .optional()
    .or(z.literal(''))
    .refine((val) => !val || isSafePublicUrl(val), {
      message: 'Website must be a valid public http:// or https:// URL',
    }),
});

export const registerSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(100, 'Full name cannot exceed 100 characters'),
    email: z.string().trim().email('Please provide a valid email address').toLowerCase(),
    password: passwordSchema,
    // Public registration strictly permits only donor or ngo roles (never admin).
    role: z.enum(['donor', 'ngo']),
    phone: z.string().trim().max(25, 'Phone cannot exceed 25 characters').optional(),
    address: z.string().trim().max(250, 'Address cannot exceed 250 characters').optional(),
    ngoDetails: ngoDetailsSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.role === 'ngo' && !data.ngoDetails) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['ngoDetails'],
        message: 'NGO organization details are required when registering as an NGO',
      });
    }
  });

export const loginSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

export const updateProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(100, 'Full name cannot exceed 100 characters')
    .optional(),
  phone: z.string().trim().max(25, 'Phone cannot exceed 25 characters').optional(),
  address: z.string().trim().max(250, 'Address cannot exceed 250 characters').optional(),
});

export const verifyNgoSchema = z.object({
  status: z.enum(['verified', 'rejected', 'pending']),
  notes: z.string().trim().max(500, 'Notes cannot exceed 500 characters').optional(),
});
