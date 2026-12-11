export const USER_ROLES = ['admin', 'donor', 'ngo'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const DONATION_CATEGORIES = [
  'Food',
  'Clothes',
  'Books and Education',
  'Medical Supplies',
  'Electronics',
  'Other',
] as const;
export type DonationCategoryName = (typeof DONATION_CATEGORIES)[number];

export const DONATION_STATUSES = [
  'Pending',
  'Approved',
  'Available',
  'Requested',
  'Allocated',
  'Ready for Collection',
  'Collected',
  'Distributed',
  'Rejected',
] as const;
export type DonationStatus = (typeof DONATION_STATUSES)[number];

export const DONATION_CONDITIONS = ['New', 'Like New', 'Good', 'Fair'] as const;
export type DonationCondition = (typeof DONATION_CONDITIONS)[number];

export const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
