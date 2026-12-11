import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import {
  generateAnalyticsCsvExport,
  getAdminAnalyticsData,
  getDonorAnalyticsData,
  getNgoAnalyticsData,
} from '../services/analytics.service';
import { recordActivity } from '../services/audit.service';
import { AppError } from '../utils/AppError';
import {
  analyticsQuerySchema,
  reportExportQuerySchema,
} from '../validators/analytics.validator';

export async function getAdminAnalytics(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = analyticsQuerySchema.parse(req.query);
    const data = await getAdminAnalyticsData(parsed);

    res.status(200).json({
      success: true,
      ...data,
    });
  } catch (error) {
    next(error);
  }
}

export async function getDonorAnalytics(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    const parsed = analyticsQuerySchema.parse(req.query);
    const data = await getDonorAnalyticsData(req.user, parsed);

    res.status(200).json({
      success: true,
      ...data,
    });
  } catch (error) {
    next(error);
  }
}

export async function getNgoAnalytics(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user || !req.ngoProfile) {
      return next(new AppError('NGO profile not found', 404));
    }

    const parsed = analyticsQuerySchema.parse(req.query);
    const data = await getNgoAnalyticsData(req.ngoProfile, parsed);

    res.status(200).json({
      success: true,
      ...data,
    });
  } catch (error) {
    next(error);
  }
}

export async function exportAnalyticsReport(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    const parsed = reportExportQuerySchema.parse(req.query);
    const result = await generateAnalyticsCsvExport({
      user: req.user,
      ngoProfile: req.ngoProfile,
      dataset: parsed.dataset,
      query: parsed,
    });

    await recordActivity({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'ANALYTICS_REPORT_EXPORTED',
      targetType: 'Report',
      description: `Exported ${parsed.dataset} CSV report (${result.rowCount} row(s))`,
      req,
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(result.csv);
  } catch (error) {
    next(error);
  }
}
