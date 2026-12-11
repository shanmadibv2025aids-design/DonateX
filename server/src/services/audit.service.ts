import { Request } from 'express';
import { Types } from 'mongoose';
import { ActivityLog } from '../models/ActivityLog.model';
import { emitToAdmins } from '../sockets/socketServer';
import { logger } from '../utils/logger';

interface LogActivityInput {
  actor?: Types.ObjectId | string;
  actorRole?: string;
  action: string;
  targetType: string;
  targetId?: Types.ObjectId | string;
  description: string;
  req?: Request;
  metadata?: Record<string, unknown>;
}

export async function recordActivity(input: LogActivityInput): Promise<void> {
  try {
    const log = await ActivityLog.create({
      actor: input.actor,
      actorRole: input.actorRole,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      description: input.description,
      ipAddress: input.req?.ip,
      userAgent: input.req?.get('user-agent')?.slice(0, 300),
      metadata: input.metadata,
    });

    emitToAdmins('activity:new', {
      _id: log._id.toString(),
      action: log.action,
      targetType: log.targetType,
      description: log.description,
      actorRole: log.actorRole,
      createdAt: log.createdAt,
    });
  } catch (error) {
    // Audit log persistence should never crash the primary user operation,
    // but failures must be logged for security monitoring.
    logger.error('Failed to persist ActivityLog entry', {
      action: input.action,
      error,
    });
  }
}
