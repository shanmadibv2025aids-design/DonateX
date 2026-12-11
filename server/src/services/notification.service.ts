import { Types } from 'mongoose';
import { Notification, type NotificationType } from '../models/Notification.model';
import { User } from '../models/User.model';
import { emitToUser } from '../sockets/socketServer';
import { logger } from '../utils/logger';

interface CreateNotificationInput {
  recipient: Types.ObjectId | string;
  title: string;
  message: string;
  type?: NotificationType;
  relatedEntity?: {
    kind: string;
    id: string;
  };
}

export async function createNotification(input: CreateNotificationInput): Promise<void> {
  try {
    const doc = await Notification.create({
      recipient: input.recipient,
      title: input.title,
      message: input.message,
      type: input.type ?? 'info',
      relatedEntity: input.relatedEntity,
    });

    emitToUser(input.recipient.toString(), 'notification:new', doc.toObject());
  } catch (error) {
    logger.error('Failed to create notification', { error, title: input.title });
  }
}

export async function notifyAdmins(
  title: string,
  message: string,
  type: NotificationType = 'info',
  relatedEntity?: { kind: string; id: string }
): Promise<void> {
  try {
    const admins = await User.find({ role: 'admin', isActive: true }).select('_id');
    if (admins.length === 0) return;

    const inserted = await Notification.insertMany(
      admins.map((admin) => ({
        recipient: admin._id,
        title,
        message,
        type,
        relatedEntity,
      }))
    );

    for (const doc of inserted) {
      emitToUser(doc.recipient.toString(), 'notification:new', doc.toObject());
    }
  } catch (error) {
    logger.error('Failed to notify admins', { error, title });
  }
}
