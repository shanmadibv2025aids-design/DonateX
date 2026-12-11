import { NextFunction, Response } from 'express';
import mongoose from 'mongoose';
import { canAccessDocument, resolveTenantId } from '../controllers/upload.controller';
import { AuthenticatedRequest } from '../middleware/auth';
import { validateFileContent } from '../middleware/upload';
import { DocumentModel } from '../models/Document.model';
import {
  generateIntelligentRecommendations,
  runRoleAssistant,
  suggestDonationCategory,
} from '../services/aiAssistant.service';
import { getAiConfigurationStatus } from '../services/aiProvider.service';
import { recordActivity } from '../services/audit.service';
import {
  answerDocumentQuestion,
  extractTextFromBuffer,
  indexDocumentForRag,
} from '../services/rag.service';
import { saveUploadedBuffer } from '../services/storage.service';
import { AppError } from '../utils/AppError';

export function getAiStatus(
  _req: AuthenticatedRequest,
  res: Response
): void {
  res.status(200).json({
    success: true,
    ...getAiConfigurationStatus(),
  });
}

export async function askAssistant(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    const { question } = req.body as { question: string };
    const answer = await runRoleAssistant({
      user: req.user,
      ngoProfile: req.ngoProfile,
      question,
    });

    res.status(200).json({
      success: true,
      role: req.user.role,
      answer,
    });
  } catch (error) {
    next(error);
  }
}

export async function suggestCategory(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { title, description } = req.body as { title: string; description: string };
    const suggestion = await suggestDonationCategory({ title, description });

    res.status(200).json({
      success: true,
      ...suggestion,
    });
  } catch (error) {
    next(error);
  }
}

export async function getRecommendations(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    const { query, desiredQuantity } = req.body as {
      query?: string;
      desiredQuantity?: number;
    };

    const result = await generateIntelligentRecommendations({
      user: req.user,
      ngoProfile: req.ngoProfile,
      query,
      desiredQuantity,
    });

    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    next(error);
  }
}

export async function listRagDocuments(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    const filter: Record<string, unknown> = {
      mimeType: { $in: ['application/pdf', 'text/plain'] },
    };

    if (req.user.role === 'ngo') {
      const orClauses: Record<string, unknown>[] = [{ uploadedBy: req.user._id }];
      if (req.ngoProfile) {
        orClauses.push({ ngo: req.ngoProfile._id });
      }
      filter.$or = orClauses;
    } else if (req.user.role === 'donor') {
      filter.uploadedBy = req.user._id;
    }

    const documents = await DocumentModel.find(filter)
      .select('originalName mimeType sizeBytes purpose url pineconeIndexed createdAt')
      .sort({ createdAt: -1 })
      .limit(50);

    res.status(200).json({
      success: true,
      documents,
    });
  } catch (error) {
    next(error);
  }
}

export async function uploadRagDocument(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    const file = req.file;
    if (!file) {
      return next(new AppError('Please attach a PDF or TXT document', 400));
    }

    const meta = validateFileContent(file, 'rag');
    const extractedText = await extractTextFromBuffer(file.buffer, file.mimetype);
    if (!extractedText) {
      return next(new AppError('Document does not contain readable text', 400));
    }

    const stored = await saveUploadedBuffer(file.buffer, {
      extension: meta.extension,
      mimeType: file.mimetype,
      folder: 'rag-docs',
    });

    const docId = new mongoose.Types.ObjectId();
    const accessUrl = stored.remoteUrl || `/api/uploads/${docId.toString()}/file`;

    const doc = await DocumentModel.create({
      _id: docId,
      uploadedBy: req.user._id,
      tenantId: resolveTenantId(req),
      purpose: 'rag_attachment',
      ngo: req.ngoProfile?._id,
      originalName: meta.safeOriginalName,
      fileName: stored.fileName,
      mimeType: file.mimetype,
      extension: meta.extension,
      sizeBytes: file.size,
      storageProvider: stored.storageProvider,
      storageKey: stored.storageKey,
      url: accessUrl,
      extractedText: extractedText.slice(0, 50000),
    });

    let chunksIndexed = 0;
    let indexingWarning: string | undefined;

    if (getAiConfigurationStatus().configured) {
      try {
        chunksIndexed = await indexDocumentForRag(doc, file.buffer);
      } catch (err) {
        indexingWarning =
          err instanceof Error ? err.message : 'Document saved, but vector indexing deferred.';
      }
    } else {
      indexingWarning =
        'Document saved, but AI credentials are not configured yet for vector embedding.';
    }

    await recordActivity({
      actor: req.user._id,
      actorRole: req.user.role,
      action: 'RAG_DOCUMENT_UPLOADED',
      targetType: 'Document',
      targetId: doc._id,
      description: `Uploaded RAG document "${meta.safeOriginalName}"`,
      req,
    });

    res.status(201).json({
      success: true,
      message: 'Document uploaded for Q&A',
      document: {
        _id: doc._id,
        originalName: doc.originalName,
        mimeType: doc.mimeType,
        sizeBytes: doc.sizeBytes,
        purpose: doc.purpose,
        url: doc.url,
        pineconeIndexed: doc.pineconeIndexed,
        createdAt: doc.createdAt,
      },
      chunksIndexed,
      ...(indexingWarning ? { warning: indexingWarning } : {}),
    });
  } catch (error) {
    next(error);
  }
}

export async function askRagDocument(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    const { documentId, question } = req.body as { documentId: string; question: string };
    if (!mongoose.isValidObjectId(documentId)) {
      return next(new AppError('Invalid document ID', 400));
    }

    const doc = await DocumentModel.findById(documentId);
    if (!doc) {
      return next(new AppError('Document not found', 404));
    }

    const allowed = await canAccessDocument(req, doc);
    if (!allowed) {
      return next(new AppError('You do not have permission to query this document', 403));
    }

    if (!['application/pdf', 'text/plain'].includes(doc.mimeType)) {
      return next(
        new AppError('Document Q&A only supports PDF and plain-text documents', 400)
      );
    }

    const result = await answerDocumentQuestion({ doc, question });

    res.status(200).json({
      success: true,
      documentName: doc.originalName,
      ...result,
    });
  } catch (error) {
    next(error);
  }
}
