import { NextFunction, Response } from 'express';
import mongoose from 'mongoose';
import { AuthenticatedRequest } from '../middleware/auth';
import { validateFileContent } from '../middleware/upload';
import { Distribution } from '../models/Distribution.model';
import { DocumentModel, type IDocument } from '../models/Document.model';
import { DocumentChunk } from '../models/DocumentChunk.model';
import { Donation } from '../models/Donation.model';
import { NGO } from '../models/NGO.model';
import { recordActivity } from '../services/audit.service';
import { notifyAdmins } from '../services/notification.service';
import {
  deleteStoredFile,
  readLocalStoredFile,
  saveUploadedBuffer,
} from '../services/storage.service';
import { AppError } from '../utils/AppError';

function buildFileAccessUrl(docId: string, remoteUrl?: string): string {
  return remoteUrl || `/api/uploads/${docId}/file`;
}

export function resolveTenantId(req: AuthenticatedRequest): string {
  if (req.ngoProfile) return `ngo:${req.ngoProfile._id.toString()}`;
  return `user:${req.user?._id.toString() ?? 'unknown'}`;
}

export async function canAccessDocument(
  req: AuthenticatedRequest,
  doc: IDocument
): Promise<boolean> {
  if (!req.user) return false;
  if (req.user.role === 'admin') return true;
  if (doc.uploadedBy.equals(req.user._id)) return true;

  if (doc.purpose === 'ngo_verification' || doc.purpose === 'rag_attachment') {
    return Boolean(req.ngoProfile && doc.ngo && doc.ngo.equals(req.ngoProfile._id));
  }

  if (doc.purpose === 'donation_image' && doc.donation) {
    const donation = await Donation.findById(doc.donation).select('donor status');
    if (!donation) return false;
    if (donation.donor.equals(req.user._id)) return true;
    if (
      req.user.role === 'ngo' &&
      ['Approved', 'Available', 'Requested', 'Allocated', 'Ready for Collection', 'Collected', 'Distributed'].includes(
        donation.status
      )
    ) {
      return true;
    }
    return false;
  }

  if (doc.purpose === 'distribution_evidence' && doc.distribution) {
    const dist = await Distribution.findById(doc.distribution).select('donor ngo');
    if (!dist) return false;
    if (dist.donor.equals(req.user._id)) return true;
    if (req.ngoProfile && dist.ngo.equals(req.ngoProfile._id)) return true;
    return false;
  }

  return false;
}

export async function uploadDonationImages(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }
    if (!mongoose.isValidObjectId(req.params.donationId)) {
      return next(new AppError('Invalid donation ID', 400));
    }

    const files = (req.files as Express.Multer.File[]) || [];
    if (files.length === 0) {
      return next(new AppError('Please attach at least one image file', 400));
    }

    const donation = await Donation.findById(req.params.donationId);
    if (!donation) {
      return next(new AppError('Donation not found', 404));
    }

    if (req.user.role !== 'admin' && !donation.donor.equals(req.user._id)) {
      return next(new AppError('You can only upload images to your own donations', 403));
    }

    if (donation.images.length + files.length > 4) {
      return next(new AppError('A donation can have at most 4 images', 400));
    }

    // Validate all buffers before writing anything to storage
    const validated = files.map((file) => ({
      file,
      meta: validateFileContent(file, 'image'),
    }));

    const createdDocs: IDocument[] = [];

    for (const { file, meta } of validated) {
      const stored = await saveUploadedBuffer(file.buffer, {
        extension: meta.extension,
        mimeType: file.mimetype,
        folder: 'donations',
      });

      const docId = new mongoose.Types.ObjectId();
      const accessUrl = buildFileAccessUrl(docId.toString(), stored.remoteUrl);

      const doc = await DocumentModel.create({
        _id: docId,
        uploadedBy: req.user._id,
        tenantId: `user:${donation.donor.toString()}`,
        purpose: 'donation_image',
        donation: donation._id,
        originalName: meta.safeOriginalName,
        fileName: stored.fileName,
        mimeType: file.mimetype,
        extension: meta.extension,
        sizeBytes: file.size,
        storageProvider: stored.storageProvider,
        storageKey: stored.storageKey,
        url: accessUrl,
      });

      donation.images.push({
        url: accessUrl,
        publicId: stored.storageProvider === 'cloudinary' ? stored.storageKey : undefined,
        documentId: doc._id,
      });

      createdDocs.push(doc);
    }

    await donation.save();

    await recordActivity({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'DONATION_IMAGES_UPLOADED',
      targetType: 'Donation',
      targetId: donation._id,
      description: `Uploaded ${createdDocs.length} image(s) for donation "${donation.title}"`,
      req,
    });

    res.status(201).json({
      success: true,
      message: `${createdDocs.length} image(s) uploaded successfully`,
      documents: createdDocs,
      images: donation.images,
    });
  } catch (error) {
    next(error);
  }
}

export async function uploadNgoDocuments(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user || !req.ngoProfile) {
      return next(new AppError('NGO profile required', 403));
    }

    const files = (req.files as Express.Multer.File[]) || [];
    if (files.length === 0) {
      return next(new AppError('Please attach at least one verification document', 400));
    }

    const ngo = await NGO.findById(req.ngoProfile._id);
    if (!ngo) {
      return next(new AppError('NGO profile not found', 404));
    }

    if (ngo.documents.length + files.length > 6) {
      return next(new AppError('Maximum 6 verification documents allowed per NGO', 400));
    }

    const validated = files.map((file) => ({
      file,
      meta: validateFileContent(file, 'document'),
    }));

    const createdDocs: IDocument[] = [];

    for (const { file, meta } of validated) {
      const stored = await saveUploadedBuffer(file.buffer, {
        extension: meta.extension,
        mimeType: file.mimetype,
        folder: 'ngo-docs',
      });

      const docId = new mongoose.Types.ObjectId();
      const accessUrl = buildFileAccessUrl(docId.toString(), stored.remoteUrl);

      const doc = await DocumentModel.create({
        _id: docId,
        uploadedBy: req.user._id,
        tenantId: `ngo:${ngo._id.toString()}`,
        purpose: 'ngo_verification',
        ngo: ngo._id,
        originalName: meta.safeOriginalName,
        fileName: stored.fileName,
        mimeType: file.mimetype,
        extension: meta.extension,
        sizeBytes: file.size,
        storageProvider: stored.storageProvider,
        storageKey: stored.storageKey,
        url: accessUrl,
      });

      ngo.documents.push(doc._id);
      createdDocs.push(doc);
    }

    await ngo.save();

    await recordActivity({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'NGO_DOCUMENTS_UPLOADED',
      targetType: 'NGO',
      targetId: ngo._id,
      description: `${ngo.organizationName} uploaded ${createdDocs.length} verification document(s)`,
      req,
    });

    await notifyAdmins(
      'NGO Verification Documents Uploaded',
      `${ngo.organizationName} uploaded ${createdDocs.length} verification document(s) for review.`,
      'info',
      { kind: 'NGO', id: ngo._id.toString() }
    );

    res.status(201).json({
      success: true,
      message: `${createdDocs.length} verification document(s) uploaded`,
      documents: createdDocs,
    });
  } catch (error) {
    next(error);
  }
}

export async function uploadDistributionEvidence(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }
    if (!mongoose.isValidObjectId(req.params.distributionId)) {
      return next(new AppError('Invalid distribution ID', 400));
    }

    const file = req.file;
    if (!file) {
      return next(new AppError('Please attach an evidence file', 400));
    }

    const distribution = await Distribution.findById(req.params.distributionId);
    if (!distribution) {
      return next(new AppError('Distribution record not found', 404));
    }

    if (req.user.role === 'ngo') {
      if (!req.ngoProfile || !distribution.ngo.equals(req.ngoProfile._id)) {
        return next(new AppError('You can only upload evidence to your own distributions', 403));
      }
    } else if (req.user.role !== 'admin') {
      return next(new AppError('Insufficient permissions', 403));
    }

    const meta = validateFileContent(file, 'document');
    const stored = await saveUploadedBuffer(file.buffer, {
      extension: meta.extension,
      mimeType: file.mimetype,
      folder: 'evidence',
    });

    const docId = new mongoose.Types.ObjectId();
    const accessUrl = buildFileAccessUrl(docId.toString(), stored.remoteUrl);

    const doc = await DocumentModel.create({
      _id: docId,
      uploadedBy: req.user._id,
      tenantId: `ngo:${distribution.ngo.toString()}`,
      purpose: 'distribution_evidence',
      distribution: distribution._id,
      ngo: distribution.ngo,
      originalName: meta.safeOriginalName,
      fileName: stored.fileName,
      mimeType: file.mimetype,
      extension: meta.extension,
      sizeBytes: file.size,
      storageProvider: stored.storageProvider,
      storageKey: stored.storageKey,
      url: accessUrl,
    });

    distribution.evidenceDocument = doc._id;
    distribution.evidenceUrl = accessUrl;
    distribution.updatedBy = req.user._id;
    await distribution.save();

    await recordActivity({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'DISTRIBUTION_EVIDENCE_UPLOADED',
      targetType: 'Distribution',
      targetId: distribution._id,
      description: `Uploaded distribution evidence "${meta.safeOriginalName}"`,
      req,
    });

    res.status(201).json({
      success: true,
      message: 'Distribution evidence uploaded successfully',
      document: doc,
      evidenceUrl: accessUrl,
    });
  } catch (error) {
    next(error);
  }
}

export async function getAuthorizedFile(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError('Invalid document ID', 400));
    }

    const doc = await DocumentModel.findById(req.params.id);
    if (!doc) {
      return next(new AppError('File not found', 404));
    }

    const allowed = await canAccessDocument(req, doc);
    if (!allowed) {
      return next(new AppError('You do not have permission to access this file', 403));
    }

    if (doc.storageProvider === 'cloudinary' && doc.url.startsWith('https://')) {
      res.redirect(302, doc.url);
      return;
    }

    const buffer = await readLocalStoredFile(doc.storageKey);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${doc.originalName}"`);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.status(200).send(buffer);
  } catch (error) {
    next(error);
  }
}

export async function deleteUploadedFile(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return next(new AppError('Invalid document ID', 400));
    }

    const doc = await DocumentModel.findById(req.params.id);
    if (!doc) {
      return next(new AppError('Document not found', 404));
    }

    const isOwner =
      doc.uploadedBy.equals(req.user._id) ||
      Boolean(req.ngoProfile && doc.ngo && doc.ngo.equals(req.ngoProfile._id));

    if (req.user.role !== 'admin' && !isOwner) {
      return next(new AppError('You do not have permission to delete this file', 403));
    }

    if (doc.purpose === 'donation_image' && doc.donation) {
      await Donation.findByIdAndUpdate(doc.donation, {
        $pull: { images: { documentId: doc._id } },
      });
    } else if (doc.purpose === 'ngo_verification' && doc.ngo) {
      await NGO.findByIdAndUpdate(doc.ngo, {
        $pull: { documents: doc._id },
      });
    } else if (doc.purpose === 'distribution_evidence' && doc.distribution) {
      await Distribution.findByIdAndUpdate(doc.distribution, {
        $unset: { evidenceDocument: 1 },
      });
    }

    await DocumentChunk.deleteMany({ document: doc._id });
    await deleteStoredFile(doc.storageProvider, doc.storageKey, doc.mimeType);
    await doc.deleteOne();

    await recordActivity({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'FILE_DELETED',
      targetType: 'Document',
      targetId: doc._id,
      description: `Deleted uploaded file "${doc.originalName}"`,
      req,
    });

    res.status(200).json({
      success: true,
      message: 'File deleted successfully',
    });
  } catch (error) {
    next(error);
  }
}
