import path from 'path';
import multer from 'multer';
import { MAX_UPLOAD_SIZE_BYTES } from '../config/constants';
import { AppError } from '../utils/AppError';

export type AllowedUploadKind = 'image' | 'document' | 'rag';

const IMAGE_MIME_EXTENSIONS: Record<string, string[]> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
};

const DOC_MIME_EXTENSIONS: Record<string, string[]> = {
  ...IMAGE_MIME_EXTENSIONS,
  'application/pdf': ['.pdf'],
};

const RAG_MIME_EXTENSIONS: Record<string, string[]> = {
  'application/pdf': ['.pdf'],
  'text/plain': ['.txt'],
};

function getAllowedMap(kind: AllowedUploadKind): Record<string, string[]> {
  if (kind === 'image') return IMAGE_MIME_EXTENSIONS;
  if (kind === 'rag') return RAG_MIME_EXTENSIONS;
  return DOC_MIME_EXTENSIONS;
}

export function sanitizeDisplayFilename(rawName: string): string {
  const base = path.basename(rawName || 'upload');
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  return cleaned || 'upload';
}

function verifyMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) {
    return mimeType === 'text/plain' && buffer.length > 0 && !buffer.includes(0x00);
  }

  switch (mimeType) {
    case 'image/jpeg':
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/png':
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    case 'image/webp':
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    case 'application/pdf':
      return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    case 'text/plain':
      // Reject binary files masquerading as plain text
      return !buffer.includes(0x00);
    default:
      return false;
  }
}

export function createUploadMiddleware(kind: AllowedUploadKind) {
  const allowedMap = getAllowedMap(kind);

  return multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_UPLOAD_SIZE_BYTES,
      files: kind === 'image' ? 4 : 3,
    },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const allowedExtensions = allowedMap[file.mimetype];

      if (!allowedExtensions || !allowedExtensions.includes(ext)) {
        return cb(
          new AppError(
            kind === 'image'
              ? 'Only JPG, JPEG, PNG, and WEBP image files up to 5 MB are allowed'
              : kind === 'rag'
                ? 'Only PDF and TXT document files up to 5 MB are allowed'
                : 'Only PDF, JPG, JPEG, PNG, and WEBP files up to 5 MB are allowed',
            400
          )
        );
      }
      cb(null, true);
    },
  });
}

export function validateFileContent(file: Express.Multer.File, kind: AllowedUploadKind): {
  extension: string;
  safeOriginalName: string;
} {
  const allowedMap = getAllowedMap(kind);
  const ext = path.extname(file.originalname || '').toLowerCase();
  const validExts = allowedMap[file.mimetype];

  if (!validExts || !validExts.includes(ext)) {
    throw new AppError('Unsupported file type or extension', 400);
  }

  if (!verifyMagicBytes(file.buffer, file.mimetype)) {
    throw new AppError(
      'File signature does not match its declared type. Malicious or corrupted file rejected.',
      400
    );
  }

  return {
    extension: ext,
    safeOriginalName: sanitizeDisplayFilename(file.originalname),
  };
}
