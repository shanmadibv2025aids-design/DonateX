import { NextFunction, Request, Response } from 'express';
import { type UserRole } from '../config/constants';
import '../models/Document.model';
import { INgo, NGO } from '../models/NGO.model';
import { IUser, User } from '../models/User.model';
import { AppError } from '../utils/AppError';
import { AUTH_COOKIE_NAME, verifyAuthToken } from '../utils/jwt';

export interface AuthenticatedRequest extends Request {
  user?: IUser;
  ngoProfile?: INgo | null;
}

export async function authenticate(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = req.cookies?.[AUTH_COOKIE_NAME];
    if (!token || typeof token !== 'string') {
      return next(new AppError('Authentication required', 401));
    }

    let decoded;
    try {
      decoded = verifyAuthToken(token);
    } catch {
      return next(new AppError('Invalid or expired authentication session', 401));
    }

    const user = await User.findById(decoded.sub);
    if (!user) {
      return next(new AppError('Account no longer exists', 401));
    }
    if (!user.isActive) {
      return next(new AppError('Account has been deactivated', 403));
    }

    req.user = user;
    if (user.role === 'ngo') {
      req.ngoProfile = await NGO.findOne({ user: user._id }).populate(
        'documents',
        'originalName mimeType sizeBytes url createdAt'
      );
    }
    next();
  } catch (error) {
    next(error);
  }
}

export async function optionalAuthenticate(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const token = req.cookies?.[AUTH_COOKIE_NAME];
  if (!token || typeof token !== 'string') {
    return next();
  }

  try {
    const decoded = verifyAuthToken(token);
    const user = await User.findById(decoded.sub);
    if (user && user.isActive) {
      req.user = user;
    }
  } catch {
    // Ignore invalid optional tokens
  }
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError('You do not have permission to perform this action', 403));
    }
    next();
  };
}

export function requireVerifiedNgo(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    return next(new AppError('Authentication required', 401));
  }
  if (req.user.role !== 'ngo') {
    return next(new AppError('NGO account required', 403));
  }
  if (!req.ngoProfile || req.ngoProfile.verificationStatus !== 'verified') {
    return next(
      new AppError('Your NGO account must be verified by an administrator before performing this action', 403)
    );
  }
  next();
}
