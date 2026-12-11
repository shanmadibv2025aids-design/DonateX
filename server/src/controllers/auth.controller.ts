import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { NGO } from '../models/NGO.model';
import { User } from '../models/User.model';
import { recordActivity } from '../services/audit.service';
import { AppError } from '../utils/AppError';
import { clearAuthCookie, setAuthCookie, signAuthToken } from '../utils/jwt';

export async function register(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  let createdUserId: string | null = null;

  try {
    const { name, email, password, role, phone, address, ngoDetails } = req.body;

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return next(new AppError('An account with this email already exists', 409));
    }

    if (role === 'ngo' && ngoDetails) {
      const normalizedReg = ngoDetails.registrationNumber.trim().toUpperCase();
      const existingNgo = await NGO.findOne({ registrationNumber: normalizedReg });
      if (existingNgo) {
        return next(
          new AppError('An NGO with this registration number is already registered', 409)
        );
      }
    }

    const user = await User.create({
      name,
      email,
      password,
      role,
      phone,
      address,
    });
    createdUserId = user._id.toString();

    let ngoProfile = null;
    if (role === 'ngo' && ngoDetails) {
      ngoProfile = await NGO.create({
        user: user._id,
        organizationName: ngoDetails.organizationName,
        registrationNumber: ngoDetails.registrationNumber,
        contactEmail: ngoDetails.contactEmail,
        contactPhone: ngoDetails.contactPhone,
        address: ngoDetails.address,
        mission: ngoDetails.mission,
        website: ngoDetails.website || undefined,
        verificationStatus: 'pending',
      });
    }

    const token = signAuthToken({
      sub: user._id.toString(),
      role: user.role,
      email: user.email,
    });
    setAuthCookie(res, token);

    await recordActivity({
      actor: user._id,
      actorRole: user.role,
      action: 'AUTH_REGISTER',
      targetType: 'User',
      targetId: user._id,
      description: `Registered ${user.role} account (${user.email})`,
      req,
    });

    res.status(201).json({
      success: true,
      message: 'Account registered successfully',
      user: user.toJSON(),
      ngo: ngoProfile,
    });
  } catch (error) {
    // Clean up orphaned User if NGO profile creation failed
    if (createdUserId) {
      await User.findByIdAndDelete(createdUserId).catch(() => undefined);
    }
    next(error);
  }
}

export async function login(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select('+password');
    if (!user) {
      await recordActivity({
        action: 'AUTH_LOGIN_FAILED',
        targetType: 'User',
        description: `Failed login attempt for unknown email (${email})`,
        req,
      });
      return next(new AppError('Invalid email or password', 401));
    }

    const passwordMatches = await user.comparePassword(password);
    if (!passwordMatches) {
      await recordActivity({
        actor: user._id,
        actorRole: user.role,
        action: 'AUTH_LOGIN_FAILED',
        targetType: 'User',
        targetId: user._id,
        description: `Invalid password attempt for ${user.email}`,
        req,
      });
      return next(new AppError('Invalid email or password', 401));
    }

    if (!user.isActive) {
      return next(new AppError('This account has been deactivated by an administrator', 403));
    }

    user.lastLoginAt = new Date();
    await user.save();

    const ngoProfile =
      user.role === 'ngo'
        ? await NGO.findOne({ user: user._id }).populate(
            'documents',
            'originalName mimeType sizeBytes url createdAt'
          )
        : null;

    const token = signAuthToken({
      sub: user._id.toString(),
      role: user.role,
      email: user.email,
    });
    setAuthCookie(res, token);

    await recordActivity({
      actor: user._id,
      actorRole: user.role,
      action: 'AUTH_LOGIN_SUCCESS',
      targetType: 'User',
      targetId: user._id,
      description: `User signed in (${user.email})`,
      req,
    });

    res.status(200).json({
      success: true,
      message: 'Signed in successfully',
      user: user.toJSON(),
      ngo: ngoProfile,
    });
  } catch (error) {
    next(error);
  }
}

export async function logout(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (req.user) {
      await recordActivity({
        actor: req.user._id,
        actorRole: req.user.role,
        action: 'AUTH_LOGOUT',
        targetType: 'User',
        targetId: req.user._id,
        description: `User signed out (${req.user.email})`,
        req,
      });
    }

    clearAuthCookie(res);
    res.status(200).json({
      success: true,
      message: 'Signed out successfully',
    });
  } catch (error) {
    next(error);
  }
}

export async function getMe(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    res.status(200).json({
      success: true,
      user: req.user.toJSON(),
      ngo: req.ngoProfile ?? null,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateProfile(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    const { name, phone, address } = req.body;
    if (name !== undefined) req.user.name = name;
    if (phone !== undefined) req.user.phone = phone;
    if (address !== undefined) req.user.address = address;

    await req.user.save();

    await recordActivity({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'AUTH_PROFILE_UPDATED',
      targetType: 'User',
      targetId: req.user._id,
      description: `Updated profile details (${req.user.email})`,
      req,
    });

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully',
      user: req.user.toJSON(),
      ngo: req.ngoProfile ?? null,
    });
  } catch (error) {
    next(error);
  }
}
