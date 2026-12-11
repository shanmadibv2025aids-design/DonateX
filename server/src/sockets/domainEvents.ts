import {
  emitToAdmins,
  emitToNgo,
  emitToUser,
  emitToVerifiedNgos,
  getSocketServer,
} from './socketServer';

const NGO_VISIBLE_STATUSES = new Set([
  'Approved',
  'Available',
  'Requested',
  'Allocated',
  'Ready for Collection',
  'Collected',
  'Distributed',
]);

export function broadcastDonationUpdate(input: {
  donationId: string;
  donorId: string;
  status: string;
  action: 'created' | 'updated' | 'status_changed' | 'deleted';
  title?: string;
}): void {
  const payload = {
    donationId: input.donationId,
    status: input.status,
    action: input.action,
    title: input.title,
    timestamp: new Date().toISOString(),
  };

  emitToAdmins('donation:updated', payload);
  emitToUser(input.donorId, 'donation:updated', payload);

  if (NGO_VISIBLE_STATUSES.has(input.status)) {
    emitToVerifiedNgos('donation:updated', payload);
  }
}

export function broadcastRequestUpdate(input: {
  requestId: string;
  donationId: string;
  donorId: string;
  ngoId: string;
  status: string;
  action: 'created' | 'approved' | 'rejected' | 'cancelled';
}): void {
  const payload = {
    requestId: input.requestId,
    donationId: input.donationId,
    status: input.status,
    action: input.action,
    timestamp: new Date().toISOString(),
  };

  emitToAdmins('request:updated', payload);
  emitToUser(input.donorId, 'request:updated', payload);
  emitToNgo(input.ngoId, 'request:updated', payload);
}

export function broadcastDistributionUpdate(input: {
  distributionId: string;
  donationId: string;
  donorId: string;
  ngoId: string;
  status: string;
  action: 'allocated' | 'milestone_updated';
}): void {
  const payload = {
    distributionId: input.distributionId,
    donationId: input.donationId,
    status: input.status,
    action: input.action,
    timestamp: new Date().toISOString(),
  };

  emitToAdmins('distribution:updated', payload);
  emitToUser(input.donorId, 'distribution:updated', payload);
  emitToNgo(input.ngoId, 'distribution:updated', payload);
}

export function syncNgoVerificationRoom(ngoId: string, verificationStatus: string): void {
  const io = getSocketServer();
  if (!io) return;

  if (verificationStatus === 'verified') {
    io.in(`ngo:${ngoId}`).socketsJoin('ngo:verified');
  } else {
    io.in(`ngo:${ngoId}`).socketsLeave('ngo:verified');
  }

  emitToNgo(ngoId, 'ngo:verification_updated', {
    ngoId,
    verificationStatus,
    timestamp: new Date().toISOString(),
  });
}
