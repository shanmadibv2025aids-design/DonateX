import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { recordActivity } from '../services/audit.service';
import { AppError } from '../utils/AppError';

export async function getNgoProfile(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.ngoProfile) {
      return next(new AppError('NGO profile not found', 404));
    }

    res.status(200).json({
      success: true,
      ngo: req.ngoProfile,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateNgoProfile(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user || !req.ngoProfile) {
      return next(new AppError('NGO profile not found', 404));
    }

    const { organizationName, mission, website, contactEmail, contactPhone, address } = req.body;

    if (organizationName !== undefined) req.ngoProfile.organizationName = organizationName;
    if (mission !== undefined) req.ngoProfile.mission = mission;
    if (website !== undefined) req.ngoProfile.website = website || undefined;
    if (contactEmail !== undefined) req.ngoProfile.contactEmail = contactEmail;
    if (contactPhone !== undefined) req.ngoProfile.contactPhone = contactPhone;
    if (address !== undefined) req.ngoProfile.address = address;

    await req.ngoProfile.save();

    await recordActivity({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'NGO_PROFILE_UPDATED',
      targetType: 'NGO',
      targetId: req.ngoProfile._id,
      description: `Updated NGO profile for ${req.ngoProfile.organizationName}`,
      req,
    });

    res.status(200).json({
      success: true,
      message: 'NGO profile updated successfully',
      ngo: req.ngoProfile,
    });
  } catch (error) {
    next(error);
  }
}
