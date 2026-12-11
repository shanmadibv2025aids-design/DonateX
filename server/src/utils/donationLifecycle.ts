import type { DonationStatus } from '../config/constants';

/**
 * Valid server-enforced donation lifecycle transitions.
 * Prevents arbitrary state jumps and ensures terminal states cannot be reopened improperly.
 */
export const DONATION_TRANSITIONS: Record<DonationStatus, DonationStatus[]> = {
  Pending: ['Approved', 'Available', 'Rejected'],
  Approved: ['Available', 'Requested', 'Allocated', 'Rejected'],
  Available: ['Requested', 'Allocated', 'Rejected'],
  Requested: ['Allocated', 'Available', 'Rejected'],
  Allocated: ['Ready for Collection', 'Collected', 'Distributed'],
  'Ready for Collection': ['Collected', 'Distributed'],
  Collected: ['Distributed'],
  Distributed: [],
  Rejected: [],
};

export function isValidDonationTransition(
  currentStatus: DonationStatus,
  nextStatus: DonationStatus
): boolean {
  if (currentStatus === nextStatus) {
    return false;
  }
  return DONATION_TRANSITIONS[currentStatus]?.includes(nextStatus) ?? false;
}

export function getAllowedNextStatuses(currentStatus: DonationStatus): DonationStatus[] {
  return DONATION_TRANSITIONS[currentStatus] ?? [];
}
